const AUDIO_BASE_KEY = 'toeic_cbt_audio_base_url_v1';
const LEGACY_R2_KEY = 'toeic_cbt_r2_public_url_v1';

export interface GitHubReleaseAsset {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
}

export interface GitHubReleaseSummary {
  tagName: string;
  name: string;
  publishedAt: string | null;
  downloadBaseUrl: string;
  assets: GitHubReleaseAsset[];
}

export const BASE64_MEDIA_BLOCK_MESSAGE =
  'Để bảo vệ dung lượng Database (Supabase Free Tier), hệ thống không lưu trực tiếp file MP3/Video dạng Base64. Vui lòng upload audio lên GitHub Releases (chọn tag TOEIC / IELTS / Speaking) hoặc dán đường dẫn URL ngoài (https://...).';

export function isBlockedBase64MediaUrl(url?: string | null): boolean {
  const val = String(url ?? '').trim();
  return /^data:(?:audio|video)\//i.test(val);
}

export function assertNoBase64MediaUrl(url?: string | null): void {
  if (isBlockedBase64MediaUrl(url)) {
    throw new Error(BASE64_MEDIA_BLOCK_MESSAGE);
  }
}

export interface ParsedGitHubReleaseInput {
  owner: string;
  repo: string;
  tag: string | null; // null -> fetch latest
}

/**
 * Hỗ trợ nhiều dạng nhập linh hoạt từ giáo viên:
 * - https://github.com/owner/repo/releases/tag/ets22-t1
 * - https://github.com/owner/repo/releases/download/ets22-t1
 * - https://github.com/owner/repo/releases/latest
 * - https://github.com/owner/repo
 * - owner/repo
 */
export function parseGitHubReleaseInput(raw: string): ParsedGitHubReleaseInput | null {
  const s = raw.trim().replace(/\/+$/, '');
  if (!s) return null;

  const shortMatch = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2], tag: null };
  }

  try {
    const url = new URL(s);
    if (!url.hostname.includes('github.com')) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/, '');

    if (parts[2] === 'releases') {
      if (parts[3] === 'tag' && parts[4]) {
        return { owner, repo, tag: decodeURIComponent(parts[4]) };
      }
      if (parts[3] === 'download' && parts[4]) {
        return { owner, repo, tag: decodeURIComponent(parts[4]) };
      }
      return { owner, repo, tag: null };
    }

    return { owner, repo, tag: null };
  } catch {
    return null;
  }
}

export function buildGitHubReleaseDownloadBase(
  owner: string,
  repo: string,
  tag: string | null
): string {
  if (!tag) {
    return `https://github.com/${owner}/${repo}/releases/latest/download`;
  }
  return `https://github.com/${owner}/${repo}/releases/download/${encodeURIComponent(tag)}`;
}

export function normalizeAudioBaseInput(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const gh = parseGitHubReleaseInput(trimmed);
  if (gh) {
    return buildGitHubReleaseDownloadBase(gh.owner, gh.repo, gh.tag);
  }
  return trimmed;
}

export function getSavedAudioBaseUrl(): string {
  const envUrl = String(
    import.meta.env.VITE_AUDIO_BASE_URL ??
      import.meta.env.NEXT_PUBLIC_AUDIO_BASE_URL ??
      ''
  ).trim();
  if (envUrl) return normalizeAudioBaseInput(envUrl);

  try {
    const saved =
      localStorage.getItem(AUDIO_BASE_KEY) ||
      localStorage.getItem(LEGACY_R2_KEY) ||
      '';
    return normalizeAudioBaseInput(saved);
  } catch {
    return '';
  }
}

export function saveAudioBaseUrl(url: string): string {
  const normalized = normalizeAudioBaseInput(url);
  try {
    if (normalized) localStorage.setItem(AUDIO_BASE_KEY, normalized);
    else localStorage.removeItem(AUDIO_BASE_KEY);
    localStorage.removeItem(LEGACY_R2_KEY);
  } catch {
    // ignore
  }
  return normalized;
}

export function resolveAudioUrl(
  raw: string | null | undefined,
  customBaseUrl?: string
): string | null {
  const val = String(raw ?? '').trim();
  if (!val) return null;
  if (
    val.startsWith('tts://') ||
    val.startsWith('http://') ||
    val.startsWith('https://')
  ) {
    return val;
  }
  const base = normalizeAudioBaseInput(customBaseUrl ?? getSavedAudioBaseUrl());
  if (!base) return val;
  const cleanRel = val.replace(/^\/+/, '');
  return `${base}/${cleanRel}`;
}

const AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|aac|webm)$/i;

export async function fetchGitHubReleaseAudioAssets(
  releaseInput: string
): Promise<{
  tagName: string;
  downloadBaseUrl: string;
  assets: GitHubReleaseAsset[];
}> {
  const parsed = parseGitHubReleaseInput(releaseInput);
  if (!parsed) {
    throw new Error(
      'Link GitHub Release chưa đúng định dạng (VD: https://github.com/user/repo/releases/tag/v1).'
    );
  }

  const endpoint = parsed.tag
    ? `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases/tags/${encodeURIComponent(parsed.tag)}`
    : `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases/latest`;

  const res = await fetch(endpoint, {
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (res.status === 404) {
    throw new Error(
      'Không tìm thấy Release này trên GitHub. Hãy chắc chắn Repo ở chế độ Public và đã bấm "Publish release".'
    );
  }
  if (!res.ok) {
    throw new Error(`Không thể đọc dữ liệu từ GitHub API (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    tag_name?: string;
    assets?: Array<{
      name?: string;
      browser_download_url?: string;
      size?: number;
    }>;
  };

  const tagName = data.tag_name || parsed.tag || 'latest';
  const assets: GitHubReleaseAsset[] = (data.assets ?? [])
    .filter((a) => a.name && a.browser_download_url && AUDIO_EXT_RE.test(a.name))
    .map((a) => ({
      name: a.name!,
      downloadUrl: a.browser_download_url!,
      sizeBytes: Number(a.size ?? 0),
    }))
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );

  const downloadBaseUrl = buildGitHubReleaseDownloadBase(
    parsed.owner,
    parsed.repo,
    tagName
  );

  return {
    tagName,
    downloadBaseUrl,
    assets,
  };
}

/**
 * Lấy danh sách tất cả các Release tags của repo GitHub để giáo viên phân loại & lọc
 * theo từng kho audio (TOEIC, IELTS, Speaking Zalo...).
 */
export async function fetchGitHubReleasesList(
  repoInput: string
): Promise<GitHubReleaseSummary[]> {
  const parsed = parseGitHubReleaseInput(repoInput);
  if (!parsed) {
    throw new Error(
      'Địa chỉ GitHub chưa hợp lệ (VD: https://github.com/user/repo hoặc user/repo).'
    );
  }

  const endpoint = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases?per_page=30`;
  const res = await fetch(endpoint, {
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (res.status === 404) {
    throw new Error(
      'Không tìm thấy Repo hoặc chưa có GitHub Release nào được Public.'
    );
  }
  if (!res.ok) {
    throw new Error(`Không thể tải danh sách Release từ GitHub (HTTP ${res.status}).`);
  }

  const rawList = (await res.json()) as Array<{
    tag_name?: string;
    name?: string;
    published_at?: string | null;
    draft?: boolean;
    assets?: Array<{
      name?: string;
      browser_download_url?: string;
      size?: number;
    }>;
  }>;

  if (!Array.isArray(rawList)) return [];

  return rawList
    .filter((rel) => !rel.draft && Boolean(rel.tag_name))
    .map((rel) => {
      const tagName = rel.tag_name!;
      const assets: GitHubReleaseAsset[] = (rel.assets ?? [])
        .filter((a) => a.name && a.browser_download_url && AUDIO_EXT_RE.test(a.name))
        .map((a) => ({
          name: a.name!,
          downloadUrl: a.browser_download_url!,
          sizeBytes: Number(a.size ?? 0),
        }))
        .sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
        );

      return {
        tagName,
        name: rel.name?.trim() || tagName,
        publishedAt: rel.published_at ?? null,
        downloadBaseUrl: buildGitHubReleaseDownloadBase(
          parsed.owner,
          parsed.repo,
          tagName
        ),
        assets,
      };
    });
}

/**
 * Đã vô hiệu hóa đọc file MP3 cục bộ sang Base64 để bảo vệ dung lượng Free Tier.
 */
export function readAudioFileAsDataUrl(_file: File): Promise<string> {
  return Promise.reject(new Error(BASE64_MEDIA_BLOCK_MESSAGE));
}
