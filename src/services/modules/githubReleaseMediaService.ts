import {
  buildGitHubReleaseDownloadBase,
  fetchGitHubReleaseAudioAssets,
  parseGitHubReleaseInput,
} from '../audioUrlService';
import { getSupabaseClient, getSupabaseConfig, isLiveSupabaseMode } from '../supabaseClient';

export interface UploadGitHubAssetResult {
  ok: true;
  downloadUrl: string;
  tag: string;
  repo: string;
}

export class GitHubReleaseNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GitHubReleaseNotConfiguredError';
  }
}

export const githubReleaseMediaService = {
  async uploadWebpAsset(params: {
    tag: string;
    fileName: string;
    base64Data: string;
  }): Promise<UploadGitHubAssetResult> {
    if (!isLiveSupabaseMode()) {
      throw new GitHubReleaseNotConfiguredError(
        'Upload tự động lên GitHub Release chỉ hoạt động khi kết nối Supabase Live. Hãy dùng chế độ Tải ZIP WebP.'
      );
    }

    const sb = getSupabaseClient();
    const cfg = getSupabaseConfig();
    if (!sb || !cfg.url || !cfg.anonKey) {
      throw new Error('Thiếu cấu hình Supabase client.');
    }

    const { data: sessData } = await sb.auth.getSession();
    const accessToken = sessData?.session?.access_token?.trim();
    if (!accessToken) {
      throw new Error('Bạn cần đăng nhập tài khoản Giáo viên để upload ảnh.');
    }

    const res = await fetch(`${cfg.url}/functions/v1/upload-github-release-asset`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        tag: params.tag,
        fileName: params.fileName,
        contentType: 'image/webp',
        base64Data: params.base64Data,
      }),
    });

    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      error_code?: string;
      downloadUrl?: string;
      tag?: string;
      repo?: string;
    } | null;

    if (!res.ok || !json?.ok || !json.downloadUrl) {
      if (json?.error_code === 'GITHUB_RELEASE_NOT_CONFIGURED' || res.status === 503) {
        throw new GitHubReleaseNotConfiguredError(
          json?.error ||
            'Chưa cấu hình GITHUB_TOKEN & GITHUB_MEDIA_REPO trong Supabase Edge Function Secrets.'
        );
      }
      throw new Error(json?.error || `Upload GitHub Release thất bại (HTTP ${res.status}).`);
    }

    return {
      ok: true,
      downloadUrl: json.downloadUrl,
      tag: json.tag ?? params.tag,
      repo: json.repo ?? '',
    };
  },

  async buildGitHubReleaseAssetUrlMap(
    releaseInput: string,
    fileNames: string[]
  ): Promise<Map<string, string>> {
    const parsed = parseGitHubReleaseInput(releaseInput);
    if (!parsed) {
      throw new Error(
        'Link GitHub Release không hợp lệ. Ví dụ đúng: https://github.com/ten/repo/releases/tag/robin-hood'
      );
    }

    const baseUrl = buildGitHubReleaseDownloadBase(
      parsed.owner,
      parsed.repo,
      parsed.tag
    );

    const map = new Map<string, string>();
    // Best-effort inspect real release assets to match exact URLs when tag exists publicly
    try {
      const summary = await fetchGitHubReleaseAudioAssets(releaseInput);
      const byLowerName = new Map<string, string>();
      // fetchGitHubReleaseAudioAssets filters audio only; check raw GitHub API URL as direct deterministic base
      if (summary.downloadBaseUrl) {
        for (const f of fileNames) {
          byLowerName.set(
            f.toLowerCase(),
            `${summary.downloadBaseUrl}/${encodeURIComponent(f)}`
          );
        }
        for (const f of fileNames) {
          const hit = byLowerName.get(f.toLowerCase());
          if (hit) map.set(f, hit);
        }
        if (map.size === fileNames.length) return map;
      }
    } catch {
      // Fallback to direct deterministic release download URL below
    }

    for (const f of fileNames) {
      map.set(f, `${baseUrl}/${encodeURIComponent(f)}`);
    }
    return map;
  },
};
