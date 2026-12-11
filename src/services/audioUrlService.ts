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
  const envObj = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
  const envUrl = String(
    envObj?.VITE_AUDIO_BASE_URL ??
      envObj?.NEXT_PUBLIC_AUDIO_BASE_URL ??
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

export function normalizeDirectShareAudioUrl(rawUrl: string): string {
  const val = rawUrl.trim();
  if (!val) return '';

  // Google Drive: /file/d/<ID>/view or ?id=<ID> -> direct download/stream endpoint
  const driveFileMatch = val.match(
    /^https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i
  );
  if (driveFileMatch?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${driveFileMatch[1]}`;
  }
  const driveOpenMatch = val.match(
    /^https?:\/\/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i
  );
  if (driveOpenMatch?.[1] && !/export=download/i.test(val)) {
    return `https://drive.google.com/uc?export=download&id=${driveOpenMatch[1]}`;
  }

  // Dropbox share link: ?dl=0 or ?dl=1 -> ?raw=1
  if (/^https?:\/\/(?:www\.)?dropbox\.com\//i.test(val)) {
    if (/[?&]dl=[01]\b/i.test(val)) {
      return val.replace(/([?&])dl=[01]\b/i, '$1raw=1');
    }
    if (!/[?&]raw=1\b/i.test(val)) {
      return `${val}${val.includes('?') ? '&' : '?'}raw=1`;
    }
  }

  // GitHub web blob URL -> raw.githubusercontent.com
  const ghBlobMatch = val.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^?#]+)/i
  );
  if (ghBlobMatch) {
    return `https://raw.githubusercontent.com/${ghBlobMatch[1]}/${ghBlobMatch[2]}/${ghBlobMatch[3]}`;
  }

  return val;
}

export function resolveAudioUrl(
  raw: string | null | undefined,
  customBaseUrl?: string
): string | null {
  const val = String(raw ?? '').trim();
  if (!val) return null;
  if (val.startsWith('tts://')) {
    return val;
  }
  if (val.startsWith('http://') || val.startsWith('https://')) {
    return normalizeDirectShareAudioUrl(val);
  }
  const base = normalizeAudioBaseInput(customBaseUrl ?? getSavedAudioBaseUrl());
  if (!base) return val;
  const cleanRel = val.replace(/^\/+/, '');
  return `${base}/${cleanRel}`;
}

export const SUPPORTED_AUDIO_EXTENSIONS = [
  '.mp3',
  '.m4a',
  '.aac',
  '.wav',
  '.ogg',
  '.webm',
] as const;

export const SPEAKING_RECOMMENDED_RELEASE_TAGS = [
  'shadowing-models',
  'speaking-zalo',
] as const;

const AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|aac|webm)$/i;
const CACHE_TTL_MS = 5 * 60 * 1000;

export function isSupportedAudioFilename(name: string): boolean {
  return AUDIO_EXT_RE.test(name.trim());
}

export function normalizeVietnameseText(input: string): string {
  return String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function filterAndRankGitHubAssets(
  assets: readonly GitHubReleaseAsset[],
  options?: { studentName?: string; query?: string }
): Array<GitHubReleaseAsset & { matchesStudent: boolean }> {
  const normQuery = normalizeVietnameseText(options?.query ?? '');
  const queryTokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];

  const normStudent = normalizeVietnameseText(options?.studentName ?? '');
  const studentTokens = normStudent
    ? normStudent.split(' ').filter((t) => t.length >= 2)
    : [];

  const enriched = assets
    .filter((asset) => {
      if (queryTokens.length === 0) return true;
      const hay = normalizeVietnameseText(asset.name);
      return queryTokens.every((tok) => hay.includes(tok));
    })
    .map((asset) => {
      const hay = normalizeVietnameseText(asset.name);
      const compactHay = hay.replace(/\s+/g, '');
      const compactStudent = normStudent.replace(/\s+/g, '');
      const matchesStudent =
        studentTokens.length > 0 &&
        (compactStudent.length >= 3 && compactHay.includes(compactStudent)
          ? true
          : studentTokens.length >= 2
            ? studentTokens.every((tok) => hay.includes(tok))
            : hay.includes(studentTokens[0]));
      return {
        ...asset,
        matchesStudent,
      };
    });

  return enriched.sort((a, b) => {
    if (a.matchesStudent !== b.matchesStudent) {
      return a.matchesStudent ? -1 : 1;
    }
    return a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

const singleReleaseCache = new Map<
  string,
  {
    expiresAt: number;
    value: {
      tagName: string;
      downloadBaseUrl: string;
      assets: GitHubReleaseAsset[];
    };
  }
>();

const releasesListCache = new Map<
  string,
  { expiresAt: number; value: GitHubReleaseSummary[] }
>();

export async function fetchGitHubReleaseAudioAssets(
  releaseInput: string,
  options?: { bypassCache?: boolean }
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

  const cacheKey = `${parsed.owner}/${parsed.repo}@${parsed.tag ?? 'latest'}`;
  if (options?.bypassCache) {
    singleReleaseCache.delete(cacheKey);
  } else {
    const cached = singleReleaseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const endpoint = parsed.tag
    ? `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases/tags/${encodeURIComponent(parsed.tag)}`
    : `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases/latest`;

  const res = await fetch(endpoint, {
    headers: { Accept: 'application/vnd.github+json' },
    ...(options?.bypassCache ? { cache: 'no-store' as RequestCache } : {}),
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

  const result = {
    tagName,
    downloadBaseUrl,
    assets,
  };
  singleReleaseCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: result,
  });

  return result;
}

/**
 * Lấy danh sách tất cả các Release tags của repo GitHub để giáo viên phân loại & lọc
 * theo từng kho audio (TOEIC, IELTS, Speaking Zalo...).
 */
export async function fetchGitHubReleasesList(
  repoInput: string,
  options?: { bypassCache?: boolean }
): Promise<GitHubReleaseSummary[]> {
  const parsed = parseGitHubReleaseInput(repoInput);
  if (!parsed) {
    throw new Error(
      'Địa chỉ GitHub chưa hợp lệ (VD: https://github.com/user/repo hoặc user/repo).'
    );
  }

  const cacheKey = `${parsed.owner}/${parsed.repo}`;
  if (options?.bypassCache) {
    releasesListCache.delete(cacheKey);
  } else {
    const cached = releasesListCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const endpoint = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases?per_page=30`;
  const res = await fetch(endpoint, {
    headers: { Accept: 'application/vnd.github+json' },
    ...(options?.bypassCache ? { cache: 'no-store' as RequestCache } : {}),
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

  const result = rawList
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

  releasesListCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: result,
  });

  return result;
}

/**
 * Đã vô hiệu hóa đọc file MP3 cục bộ sang Base64 để bảo vệ dung lượng Free Tier.
 */
export function readAudioFileAsDataUrl(_file: File): Promise<string> {
  return Promise.reject(new Error(BASE64_MEDIA_BLOCK_MESSAGE));
}
