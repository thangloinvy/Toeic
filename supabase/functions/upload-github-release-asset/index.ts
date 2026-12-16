// Supabase Edge Function: upload-github-release-asset
// Teacher-only uploader that compresses/stores Reading WebP images on a GitHub Release
// using server-side GITHUB_TOKEN + GITHUB_MEDIA_REPO (owner/repo) Secrets.

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const JSON_HEADERS = {
  ...CORS_HEADERS,
  'Content-Type': 'application/json',
};

const MAX_DECODED_BYTES = 4 * 1024 * 1024; // 4 MB

class HttpError extends Error {
  status: number;
  errorCode: string;
  constructor(status: number, errorCode: string, message: string) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

async function verifyTeacherJwt(req: Request): Promise<{ teacherId: string }> {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim().replace(/\/+$/, '');
  const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim();
  const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();

  if (!supabaseUrl || (!anonKey && !serviceRoleKey)) {
    throw new HttpError(
      500,
      'SERVER_ENV_MISSING',
      'Thiếu biến môi trường SUPABASE_URL hoặc KEY trong Edge Function.'
    );
  }

  const authHeader = (req.headers.get('authorization') ?? '').trim();
  if (!/^Bearer\s+.+/i.test(authHeader)) {
    throw new HttpError(
      401,
      'UNAUTHORIZED_TEACHER_ACCESS',
      'Chỉ tài khoản Giáo viên đã đăng nhập mới được upload ảnh.'
    );
  }

  const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: anonKey || serviceRoleKey,
      Authorization: authHeader,
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (!authRes.ok) {
    throw new HttpError(
      401,
      'UNAUTHORIZED_TEACHER_ACCESS',
      'Phiên đăng nhập Giáo viên không hợp lệ hoặc đã hết hạn.'
    );
  }

  const user = (await authRes.json()) as { id?: string; role?: string } | null;
  if (!user?.id || user.role !== 'authenticated') {
    throw new HttpError(
      403,
      'FORBIDDEN_ROLE',
      'Chỉ tài khoản Giáo viên mới được sử dụng tính năng này.'
    );
  }

  if (serviceRoleKey) {
    const checkUrl = new URL(`${supabaseUrl}/rest/v1/approved_teachers`);
    checkUrl.searchParams.set('select', 'teacher_id');
    checkUrl.searchParams.set('teacher_id', `eq.${user.id}`);
    checkUrl.searchParams.set('limit', '1');
    const approvedRes = await fetch(checkUrl.toString(), {
      method: 'GET',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      signal: AbortSignal.timeout(5_000),
    });
    if (approvedRes.ok) {
      const rows = (await approvedRes.json().catch(() => [])) as unknown[];
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new HttpError(
          403,
          'TEACHER_NOT_APPROVED',
          'Tài khoản này chưa được phê duyệt quyền tải lên tài nguyên.'
        );
      }
    }
  }

  return { teacherId: user.id };
}

function validateImageMagicBytes(bytes: Uint8Array, contentType: string): void {
  const isWebp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const isJpeg =
    bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  if (
    (contentType === 'image/webp' && !isWebp) ||
    (contentType === 'image/png' && !isPng) ||
    (contentType === 'image/jpeg' && !isJpeg)
  ) {
    throw new HttpError(
      415,
      'INVALID_IMAGE_SIGNATURE',
      'Nội dung tệp không khớp định dạng ảnh WebP/PNG/JPEG hợp lệ.'
    );
  }
}

function decodeBase64ToBytes(rawBase64: string): Uint8Array {
  const clean = rawBase64
    .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/i, '')
    .replace(/\s+/g, '');
  const binStr = atob(clean);
  if (binStr.length === 0 || binStr.length > MAX_DECODED_BYTES) {
    throw new HttpError(
      400,
      'INVALID_FILE_SIZE',
      'Kích thước file ảnh phải > 0 và ≤ 4 MB.'
    );
  }
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

async function getOrCreateGitHubRelease(
  owner: string,
  repo: string,
  tag: string,
  token: string
): Promise<{
  id: number;
  upload_url: string;
  assets: Array<{ id: number; name: string }>;
}> {
  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'toeic-1on1-coach-edge',
  };

  const getRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`,
    { headers: ghHeaders }
  );

  if (getRes.ok) {
    return (await getRes.json()) as {
      id: number;
      upload_url: string;
      assets: Array<{ id: number; name: string }>;
    };
  }

  if (getRes.status !== 404) {
    const errText = await getRes.text().catch(() => '');
    throw new HttpError(
      502,
      'GITHUB_API_ERROR',
      `Không đọc được GitHub Release (${getRes.status}): ${errText.slice(0, 160)}`
    );
  }

  const createRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases`, {
    method: 'POST',
    headers: {
      ...ghHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tag_name: tag,
      name: `Reading Media (${tag})`,
      body: 'Ảnh minh họa WebP tối ưu tự động cho phân hệ Đọc mở rộng.',
      draft: false,
      prerelease: false,
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new HttpError(
      502,
      'GITHUB_API_ERROR',
      `Không tạo được GitHub Release mới (${createRes.status}): ${errText.slice(0, 160)}`
    );
  }

  return (await createRes.json()) as {
    id: number;
    upload_url: string;
    assets: Array<{ id: number; name: string }>;
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Method Not Allowed' });
  }

  try {
    await verifyTeacherJwt(req);

    const token = (Deno.env.get('GITHUB_TOKEN') ?? '').trim();
    const repoRaw = (Deno.env.get('GITHUB_MEDIA_REPO') ?? '').trim();
    if (!token || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoRaw)) {
      throw new HttpError(
        503,
        'GITHUB_RELEASE_NOT_CONFIGURED',
        'Chưa cấu hình Secrets GITHUB_TOKEN và GITHUB_MEDIA_REPO (owner/repo) cho Edge Function.'
      );
    }
    const [owner, repo] = repoRaw.split('/');

    const body = (await req.json().catch(() => null)) as {
      tag?: string;
      fileName?: string;
      contentType?: string;
      base64Data?: string;
    } | null;

    const tag = String(body?.tag ?? '').trim();
    const fileName = String(body?.fileName ?? '').trim();
    const rawContentType = String(body?.contentType ?? 'image/webp').trim().toLowerCase() || 'image/webp';
    const contentType =
      rawContentType === 'image/jpg' ? 'image/jpeg' : rawContentType;
    const base64Data = String(body?.base64Data ?? '').trim();

    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(tag)) {
      throw new HttpError(400, 'INVALID_TAG', 'Tên tag Release không hợp lệ.');
    }
    if (!/^[a-zA-Z0-9._-]{1,120}\.(webp|png|jpg|jpeg)$/i.test(fileName)) {
      throw new HttpError(400, 'INVALID_FILENAME', 'Tên file ảnh không hợp lệ.');
    }
    if (!['image/webp', 'image/png', 'image/jpeg'].includes(contentType)) {
      throw new HttpError(415, 'UNSUPPORTED_CONTENT_TYPE', 'Chỉ hỗ trợ định dạng ảnh WebP, PNG hoặc JPEG.');
    }
    if (!base64Data) {
      throw new HttpError(400, 'MISSING_FILE_DATA', 'Thiếu dữ liệu ảnh.');
    }

    const bytes = decodeBase64ToBytes(base64Data);
    validateImageMagicBytes(bytes, contentType);
    const release = await getOrCreateGitHubRelease(owner, repo, tag, token);

    const existingAsset = (release.assets ?? []).find(
      (a) => a.name.toLowerCase() === fileName.toLowerCase()
    );
    if (existingAsset) {
      await fetch(
        `https://api.github.com/repos/${owner}/${repo}/releases/assets/${existingAsset.id}`,
        {
          method: 'DELETE',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'toeic-1on1-coach-edge',
          },
        }
      );
    }

    const uploadBase = release.upload_url.replace(/\{\?name,label\}$/, '');
    const uploadRes = await fetch(
      `${uploadBase}?name=${encodeURIComponent(fileName)}`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': contentType,
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'toeic-1on1-coach-edge',
        },
        body: new Blob([new Uint8Array(bytes)], { type: contentType }),
      }
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text().catch(() => '');
      throw new HttpError(
        502,
        'GITHUB_UPLOAD_FAILED',
        `Upload asset thất bại (${uploadRes.status}): ${errText.slice(0, 160)}`
      );
    }

    const uploaded = (await uploadRes.json()) as {
      browser_download_url?: string;
    };
    const downloadUrl =
      uploaded.browser_download_url ||
      `https://github.com/${owner}/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(fileName)}`;

    return jsonResponse(200, {
      ok: true,
      downloadUrl,
      tag,
      repo: repoRaw,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(err.status, {
        ok: false,
        error_code: err.errorCode,
        error: err.message,
      });
    }
    return jsonResponse(500, {
      ok: false,
      error_code: 'INTERNAL_ERROR',
      error: err instanceof Error ? err.message : 'Lỗi máy chủ không xác định.',
    });
  }
});
