import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FolderGit2,
  Music2,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  GitHubReleaseAsset,
  GitHubReleaseSummary,
  SPEAKING_RECOMMENDED_RELEASE_TAGS,
  fetchGitHubReleasesList,
  filterAndRankGitHubAssets,
  getSavedAudioBaseUrl,
} from '../../services/audioUrlService';

interface GitHubAudioAssetPickerProps {
  repoUrl?: string;
  preferredTag?: string;
  studentName?: string;
  selectedUrl?: string | null;
  onSelectAsset: (asset: GitHubReleaseAsset, tagName: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const GitHubAudioAssetPicker: React.FC<GitHubAudioAssetPickerProps> = ({
  repoUrl,
  preferredTag,
  studentName,
  selectedUrl,
  onSelectAsset,
  onNotify,
}) => {
  const [repoInput, setRepoInput] = useState(
    () => repoUrl?.trim() || getSavedAudioBaseUrl() || ''
  );
  const [releases, setReleases] = useState<GitHubReleaseSummary[]>([]);
  const [activeTag, setActiveTag] = useState<string>(preferredTag ?? '');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadReleases = async (bypassCache = false) => {
    const cleanRepo = repoInput.trim();
    if (!cleanRepo) {
      setErrorMsg(
        'Nhập địa chỉ GitHub Repo hoặc Release (VD: username/toeic-audio hoặc link https://github.com/user/repo).'
      );
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await fetchGitHubReleasesList(cleanRepo, { bypassCache });
      setReleases(list);
      if (list.length > 0) {
        const pref = preferredTag
          ? list.find(
              (r) => r.tagName.toLowerCase() === preferredTag.toLowerCase()
            )
          : undefined;
        setActiveTag((curr) => {
          if (curr && list.some((r) => r.tagName === curr)) return curr;
          return pref?.tagName ?? list[0].tagName;
        });
      }
      if (bypassCache) {
        onNotify?.(`Đã làm mới ${list.length} Release từ GitHub.`, 'info');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách Release từ GitHub.';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (repoInput.trim()) {
      void loadReleases(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentRelease = useMemo(
    () => releases.find((r) => r.tagName === activeTag) ?? releases[0] ?? null,
    [releases, activeTag]
  );

  const rankedAssets = useMemo(() => {
    if (!currentRelease) return [];
    return filterAndRankGitHubAssets(currentRelease.assets, {
      studentName,
      query: searchQuery,
    });
  }, [currentRelease, studentName, searchQuery]);

  return (
    <div className="border border-slate-200 rounded-xl bg-slate-50/80 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <FolderGit2 className="w-4 h-4 text-indigo-600" />
          <span>Kho Audio GitHub Releases (.mp3, .m4a, .aac, .wav, .ogg, .webm)</span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadReleases(true)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới danh sách Release</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          value={repoInput}
          onChange={(e) => setRepoInput(e.target.value)}
          placeholder="VD: username/audio-repo hoặc https://github.com/username/repo"
          className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadReleases(false)}
          className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? 'Đang tải...' : 'Tải kho GitHub'}
        </button>
      </div>

      {/* Recommended Speaking Release Tag quick-select + fetched release tags */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold text-slate-500">Tag gợi ý:</span>
        {SPEAKING_RECOMMENDED_RELEASE_TAGS.map((tag) => {
          const found = releases.find(
            (r) => r.tagName.toLowerCase() === tag.toLowerCase()
          );
          return (
            <button
              key={tag}
              type="button"
              disabled={!found}
              onClick={() => found && setActiveTag(found.tagName)}
              title={
                found
                  ? `Chọn tag ${found.tagName}`
                  : `Chưa thấy tag "${tag}" trong repo này`
              }
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border transition-colors ${
                found && activeTag === found.tagName
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : found
                    ? 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                    : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
              }`}
            >
              {tag}
            </button>
          );
        })}

        {releases.length > 0 ? (
          <select
            value={activeTag}
            onChange={(e) => setActiveTag(e.target.value)}
            className="ml-auto px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-700"
          >
            {releases.map((rel) => (
              <option key={rel.tagName} value={rel.tagName}>
                {rel.tagName} ({rel.assets.length} file audio)
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {errorMsg ? (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {errorMsg}
        </div>
      ) : null}

      {currentRelease ? (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                studentName
                  ? `Tìm nhanh file hoặc khớp tên "${studentName}"...`
                  : 'Tìm theo tên file audio hoặc tên học sinh...'
              }
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>

          <div className="max-h-56 overflow-y-auto space-y-1.5 clean-scroll pr-1">
            {rankedAssets.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-4 bg-white rounded-lg border border-slate-200">
                Không có file audio nào khớp từ khóa trong Release "{currentRelease.tagName}".
              </div>
            ) : (
              rankedAssets.map((asset) => {
                const isSelected = selectedUrl === asset.downloadUrl;
                return (
                  <div
                    key={asset.downloadUrl}
                    className={`p-2 rounded-lg border bg-white space-y-1.5 transition-colors ${
                      isSelected
                        ? 'border-indigo-500 ring-1 ring-indigo-300'
                        : asset.matchesStudent
                          ? 'border-emerald-300 bg-emerald-50/30'
                          : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Music2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {asset.name}
                        </span>
                        {asset.matchesStudent ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                            <Sparkles className="w-2.5 h-2.5" /> Khớp tên HS
                          </span>
                        ) : null}
                        {asset.sizeBytes > 0 ? (
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {formatBytes(asset.sizeBytes)}
                          </span>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onSelectAsset(asset, currentRelease.tagName)
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                          isSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-indigo-600 text-white hover:bg-indigo-700'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{isSelected ? 'Đang chọn' : 'Chọn file này'}</span>
                      </button>
                    </div>
                    {/* KHÔNG gắn crossOrigin="anonymous" để browser tự theo 302 redirect sang objects.githubusercontent.com */}
                    <audio
                      controls
                      preload="none"
                      src={asset.downloadUrl}
                      className="w-full h-8"
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
