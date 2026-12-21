import React, { useEffect, useState } from 'react';
import { CheckCircle2, Database, FolderGit2, RefreshCw, Trash2 } from 'lucide-react';
import {
  fetchGitHubReleaseAudioAssets,
  getSavedAudioBaseUrl,
  saveAudioBaseUrl,
} from '../../services/audioUrlService';
import {
  clearForceDemoMode,
  clearSupabaseConfig,
  getSupabaseConfig,
  hasSupabaseEnvConfig,
  isForceDemoEnabled,
  isLiveSupabaseMode,
  isSupabaseConfigured,
  saveSupabaseConfig,
} from '../../services/supabaseClient';
import { Modal } from '../ui/Modal';

interface SupabaseSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onConfigChanged: (msg: string, requiresReauth?: boolean) => void;
}

export const SupabaseSettingsModal: React.FC<SupabaseSettingsModalProps> = ({
  open,
  onClose,
  onConfigChanged,
}) => {
  const [tab, setTab] = useState<'supabase' | 'github-audio'>('supabase');

  // Supabase state
  const current = getSupabaseConfig();
  const [url, setUrl] = useState(current.url);
  const [anonKey, setAnonKey] = useState(current.anonKey);
  const hasEnv = hasSupabaseEnvConfig();

  // GitHub Releases Audio state
  const [audioBaseUrl, setAudioBaseUrl] = useState(() => getSavedAudioBaseUrl());
  const [checkingGh, setCheckingGh] = useState(false);
  const [ghCheckMsg, setGhCheckMsg] = useState('');
  const [ghCheckErr, setGhCheckErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setAudioBaseUrl(getSavedAudioBaseUrl());
    setGhCheckMsg('');
    setGhCheckErr('');
  }, [open]);

  const handleSaveSupabase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || !anonKey.trim()) return;
    saveSupabaseConfig(url, anonKey);
    onConfigChanged('Đã lưu cấu hình Supabase Live! Hệ thống đang chuyển sang Supabase.', true);
    onClose();
  };

  const handleSwitchDemo = () => {
    clearSupabaseConfig();
    setUrl('');
    setAnonKey('');
    onConfigChanged('Đã chuyển về Chế độ Demo cục bộ.', true);
    onClose();
  };

  const handleResumeLiveSupabase = () => {
    clearForceDemoMode();
    onConfigChanged('Đã tắt Chế độ Demo và kết nối lại Supabase Live!', true);
    onClose();
  };

  const handleSaveAudioBase = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveAudioBaseUrl(audioBaseUrl);
    setAudioBaseUrl(saved);
    onConfigChanged(
      saved ? 'Đã lưu đường dẫn GitHub Releases Audio!' : 'Đã xóa đường dẫn Audio mặc định.',
      false
    );
    onClose();
  };

  const handleTestGitHubRelease = async () => {
    if (!audioBaseUrl.trim()) {
      setGhCheckErr('Hãy dán link GitHub Release vào ô trên trước.');
      return;
    }
    setCheckingGh(true);
    setGhCheckMsg('');
    setGhCheckErr('');
    try {
      const res = await fetchGitHubReleaseAudioAssets(audioBaseUrl);
      const saved = saveAudioBaseUrl(res.downloadBaseUrl);
      setAudioBaseUrl(saved);
      setGhCheckMsg(
        `Kết nối thành công Release "${res.tagName}" — tìm thấy ${res.assets.length} file audio (.mp3/.wav/.m4a)!`
      );
    } catch (err) {
      setGhCheckErr(
        err instanceof Error ? err.message : 'Không kiểm tra được GitHub Release.'
      );
    } finally {
      setCheckingGh(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kết nối Cloud (Supabase & GitHub Releases Audio)"
      subtitle="CSDL Supabase miễn phí & kho chứa file nghe MP3 không cần thẻ trên GitHub Releases"
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Tabs */}
        <div className="inline-flex bg-fc-workspace p-0.5 rounded-lg border border-[var(--fc-ui-divider)]">
          <button
            type="button"
            onClick={() => setTab('supabase')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              tab === 'supabase' ? 'bg-white text-[var(--fc-ui-text)] shadow-xs' : 'text-fc-muted'
            }`}
          >
            <Database className="w-3.5 h-3.5 text-fc-primary" />
            <span>1. Cơ sở dữ liệu Supabase</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('github-audio')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              tab === 'github-audio' ? 'bg-white text-[var(--fc-ui-text)] shadow-xs' : 'text-fc-muted'
            }`}
          >
            <FolderGit2 className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
            <span>2. Kho Audio GitHub Releases</span>
          </button>
        </div>

        {tab === 'supabase' ? (
          <div className="space-y-4">
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                isLiveSupabaseMode()
                  ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
                  : 'bg-fc-selected border-fc-selected-border text-fc-pressed'
              }`}
            >
              {isLiveSupabaseMode() ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
              ) : (
                <Database className="w-4 h-4 text-fc-primary shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-semibold">
                  Trạng thái:{' '}
                  {isLiveSupabaseMode()
                    ? 'Đang kết nối Supabase Live'
                    : 'Đang chạy Demo cục bộ (Local Sandbox)'}
                </div>
                <p className="mt-0.5 opacity-90">
                  {isLiveSupabaseMode()
                    ? 'Dữ liệu Auth, bài nộp học sinh và Kho Câu yếu đồng bộ trực tiếp với PostgreSQL trên Supabase.'
                    : 'Toàn bộ bảng Supabase đang được mô phỏng đầy đủ trên trình duyệt.'}
                </p>
              </div>
            </div>

            <div className="p-3 bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl text-xs text-fc-muted space-y-1">
              <div className="font-semibold text-fc-text">
                Hướng dẫn chạy Online (Supabase + Vercel):
              </div>
              <ol className="list-decimal pl-4 space-y-0.5">
                <li>
                  Mở Supabase Dashboard → <b>SQL Editor</b>, chạy toàn bộ file{' '}
                  <code className="font-mono bg-white px-1 rounded border border-[var(--fc-ui-divider)]">
                    supabase/schema.sql
                  </code>
                  .
                </li>
                <li>
                  Tạo tài khoản giáo viên trong <b>Authentication → Users</b>.
                </li>
                <li>
                  Kết nối Supabase Integration trên Vercel hoặc thêm{' '}
                  <code className="font-mono bg-white px-1 rounded border border-[var(--fc-ui-divider)]">
                    VITE_SUPABASE_URL
                  </code>{' '}
                  &{' '}
                  <code className="font-mono bg-white px-1 rounded border border-[var(--fc-ui-divider)]">
                    VITE_SUPABASE_ANON_KEY
                  </code>
                  .
                </li>
              </ol>
            </div>

            <form onSubmit={handleSaveSupabase} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-fc-text mb-1">
                  Supabase Project URL
                </label>
                <input
                  type={hasEnv ? 'text' : 'url'}
                  required
                  disabled={hasEnv}
                  value={hasEnv ? 'Đã cấu hình qua biến môi trường hệ thống' : url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://your-project-id.supabase.co"
                  className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary disabled:bg-fc-workspace"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fc-text mb-1">
                  Supabase Anon Public Key
                </label>
                <input
                  type={hasEnv ? 'password' : 'text'}
                  required
                  disabled={hasEnv}
                  value={hasEnv ? '••••••••••••••••••••••••••••••••' : anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  className="w-full px-3 py-2 text-xs font-mono border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary disabled:bg-fc-workspace"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fc-divider">
                {isSupabaseConfigured() && !hasEnv ? (
                  <button
                    type="button"
                    onClick={handleSwitchDemo}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--fc-study-error)] bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 rounded-lg hover:bg-[var(--fc-study-error-bg)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Ngắt kết nối & Về Demo</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]"
                  >
                    Đóng
                  </button>
                  {isForceDemoEnabled() && isSupabaseConfigured() ? (
                    <button
                      type="button"
                      onClick={handleResumeLiveSupabase}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[var(--fc-study-success)] rounded-lg hover:bg-[var(--fc-study-success-ink)]"
                    >
                      Tắt Demo &amp; Về Supabase Live
                    </button>
                  ) : null}
                  {!hasEnv ? (
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-fc-primary rounded-lg hover:bg-fc-hover"
                    >
                      Kết nối Supabase Live
                    </button>
                  ) : null}
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl border bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] text-xs flex items-start gap-2.5">
              <FolderGit2 className="w-4 h-4 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  GitHub Releases Audio (0đ — Không thẻ tín dụng — Không giới hạn băng thông)
                </div>
                <p className="mt-0.5 opacity-90">
                  Mỗi Release chứa tối đa 1.000 file MP3 đã cắt (≤ 2 GB/file). Dán link Release
                  của bạn vào bên dưới để web tự động lấy danh sách MP3 và ghép đường dẫn nhanh.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveAudioBase} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-fc-text mb-1">
                  Link GitHub Release mặc định (hoặc <code className="font-mono">owner/repo</code>)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={audioBaseUrl}
                    onChange={(e) => setAudioBaseUrl(e.target.value)}
                    placeholder="https://github.com/ten-github/toeic-clips/releases/tag/ets22-t1"
                    className="flex-1 min-w-[240px] px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary"
                  />
                  <button
                    type="button"
                    disabled={checkingGh}
                    onClick={() => void handleTestGitHubRelease()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-fc-text bg-fc-workspace border border-[var(--fc-ui-divider)] rounded-lg hover:bg-fc-divider disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingGh ? 'animate-spin' : ''}`} />
                    <span>{checkingGh ? 'Đang kiểm tra...' : 'Kiểm tra Release'}</span>
                  </button>
                </div>
              </div>

              {ghCheckMsg ? (
                <div className="p-2.5 rounded-lg bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs text-[var(--fc-study-success-ink)] font-medium">
                  {ghCheckMsg}
                </div>
              ) : null}

              {ghCheckErr ? (
                <div className="p-2.5 rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs text-[var(--fc-study-error)] font-medium">
                  {ghCheckErr}
                </div>
              ) : null}

              <div className="p-3.5 bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl text-xs text-fc-text space-y-1.5">
                <div className="font-semibold text-[var(--fc-ui-text)]">
                  Quy trình 3 bước up file MP3 đã cắt lên GitHub Releases:
                </div>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>
                    Tạo 1 repo <b>Public</b> trên GitHub (VD: <code className="font-mono">toeic-clips</code>).
                  </li>
                  <li>
                    Ở cột phải trang repo, bấm <b>Releases → Create a new release</b> → đặt Tag (VD:{' '}
                    <code className="font-mono">ets22-t1</code>) → kéo thả các file <code className="font-mono">.mp3</code> đã
                    cắt vào khung <b>Attach binaries</b> → bấm <b>Publish release</b>.
                  </li>
                  <li>
                    Copy link trang Release đó dán vào ô trên (hoặc dán thẳng trong màn hình{' '}
                    <b>Tạo bài tập mới</b> để lấy toàn bộ danh sách file MP3 tự động).
                  </li>
                </ol>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-fc-divider">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-fc-primary rounded-lg hover:bg-fc-hover"
                >
                  Lưu đường dẫn Audio
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </Modal>
  );
};
