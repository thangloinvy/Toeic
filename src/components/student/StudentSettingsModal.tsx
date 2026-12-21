import React, { useEffect, useState } from 'react';
import { LogOut, RotateCcw, Target, UserRound } from 'lucide-react';
import { Modal } from '../ui/Modal';
import {
  loadStudentFontScale,
  StudentFontScaleControl,
  type StudentFontScale,
} from './StudentFontScaleControl';
import {
  resetStudentDisplayAndReadingPrefs,
  type StudentDisplayPrefs,
} from '../../utils/studentDisplayPrefs';
import { TRACK_META, type StudentTrackId } from '../../types';

export interface StudentSettingsGoalBadge {
  track: StudentTrackId;
  label: string;
  currentLabel?: string | null;
  targetLabel: string;
  shortBadge: string;
}

interface StudentSettingsModalProps {
  open: boolean;
  onClose: () => void;
  studentName: string;
  classNames: string[];
  activeTracks: StudentTrackId[];
  trackGoals: StudentSettingsGoalBadge[];
  isTestStudent?: boolean;
  displayPrefs: StudentDisplayPrefs;
  onUpdatePrefs: (patch: Partial<StudentDisplayPrefs>) => void;
  onLogout: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const SPLIT_PRESETS: Array<{ label: string; value: number; hint: string }> = [
  { label: '50 / 50', value: 50, hint: 'Cân bằng hai cột' },
  { label: '54 / 46', value: 54, hint: 'Mặc định đọc dễ' },
  { label: '65 / 35', value: 65, hint: 'Ưu tiên cột đọc' },
];

export const StudentSettingsModal: React.FC<StudentSettingsModalProps> = ({
  open,
  onClose,
  studentName,
  classNames,
  activeTracks,
  trackGoals,
  isTestStudent = false,
  displayPrefs,
  onUpdatePrefs,
  onLogout,
  onNotify,
}) => {
  const [previewScale, setPreviewScale] = useState<StudentFontScale>(() => loadStudentFontScale());

  useEffect(() => {
    if (!open) return;
    setPreviewScale(loadStudentFontScale());
    const onSync = (e: Event) => {
      const next = (e as CustomEvent<StudentFontScale>).detail;
      if (next) setPreviewScale(next);
    };
    window.addEventListener('student-font-scale-changed', onSync);
    return () => window.removeEventListener('student-font-scale-changed', onSync);
  }, [open]);

  const previewFontSizeMap: Record<StudentFontScale, string> = {
    sm: '1.05rem',
    md: '1.15rem',
    lg: '1.28rem',
    xl: '1.42rem',
  };

  const handleReset = () => {
    const defaults = resetStudentDisplayAndReadingPrefs();
    onUpdatePrefs(defaults);
    setPreviewScale('md');
    onNotify?.('Đã đặt lại cỡ chữ và tùy chỉnh hiển thị về mặc định.', 'info');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cá nhân & Cài đặt"
      subtitle="Áp dụng ngay và tự lưu trên thiết bị này — không cần bấm nút Lưu riêng"
      maxWidthClass="max-w-xl"
      bodyClassName="p-5 sm:p-6 space-y-6"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <button
            type="button"
            onClick={handleReset}
            className="fc-press-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>Đặt lại mặc định</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="fc-press-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--fc-study-error)] hover:opacity-90"
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>Đăng xuất mã PIN</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="fc-press-btn inline-flex min-h-[42px] items-center rounded-xl bg-[var(--fc-study-primary)] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[var(--fc-study-hover)]"
            >
              Xong
            </button>
          </div>
        </div>
      }
    >
      {/* 1. Hồ sơ học sinh */}
      <section className="space-y-3" aria-labelledby="bp12-profile-heading">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-ui-muted)]">
          <UserRound className="size-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
          <h3 id="bp12-profile-heading">Hồ sơ học sinh</h3>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--fc-ui-divider)] pb-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-bold text-[var(--fc-ui-text)] truncate">
                {studentName}
              </p>
              {isTestStudent ? (
                <span className="inline-flex items-center rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 px-2.5 py-0.5 text-[11px] font-bold text-[var(--fc-study-pending)]">
                  Tài khoản Học sinh Test
                </span>
              ) : null}
            </div>
            <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)]">
              {classNames.length > 0 ? classNames.join(' · ') : 'Cổng tự học 1-1'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeTracks.map((tr) => {
              const meta = TRACK_META[tr];
              return (
                <span
                  key={tr}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
              );
            })}
            {trackGoals.map((goal) => {
              const meta = TRACK_META[goal.track];
              return (
                <span
                  key={`goal-${goal.track}`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold tabular-nums ${meta.badgeClass}`}
                >
                  <Target className="w-3 h-3 shrink-0" aria-hidden="true" />
                  {goal.currentLabel
                    ? `${goal.label} ${goal.currentLabel} → ${goal.targetLabel}`
                    : goal.shortBadge}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Cỡ chữ đọc (sm / md / lg / xl) + xem trước */}
      <section className="space-y-3 border-b border-[var(--fc-ui-divider)] pb-5" aria-labelledby="bp12-font-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="bp12-font-heading" className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-ui-muted)]">
            Cỡ chữ đọc
          </h3>
          <StudentFontScaleControl />
        </div>
        <div
          data-testid="settings-live-preview"
          className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-paper)] px-4 py-3 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--fc-ui-muted)]">
            <span>Xem trước trực tiếp · Áp dụng ngay</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[var(--fc-ui-divider)] px-2 py-0.5 text-[var(--fc-ui-text)]">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${
                  displayPrefs.reduceMotion
                    ? 'bg-[var(--fc-study-pending)]'
                    : 'bg-[var(--fc-study-success)] animate-pulse'
                }`}
              />
              {displayPrefs.reduceMotion ? 'Chuyển động: Tắt (Instant)' : 'Chuyển động: Mượt'}
            </span>
          </div>
          <p
            style={{
              fontFamily: 'var(--fc-font-display)',
              fontSize: previewFontSizeMap[previewScale],
              transition: displayPrefs.reduceMotion ? 'none' : 'font-size 160ms ease',
            }}
            className="leading-[1.65] text-[var(--fc-ui-text)]"
          >
            “Rosalia opened the last box in her new apartment and found a little red sketchbook.”
          </p>
        </div>
      </section>

      {/* 3. Hiển thị & Chuyển động */}
      <section className="space-y-3 border-b border-[var(--fc-ui-divider)] pb-5" aria-labelledby="bp12-display-heading">
        <h3 id="bp12-display-heading" className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-ui-muted)]">
          Hiển thị &amp; chuyển động
        </h3>
        <div className="divide-y divide-[var(--fc-ui-divider)]">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--fc-ui-text)]">
                Không gian khám phá sáng
              </p>
              <p className="text-xs text-[var(--fc-ui-muted)]">
                Dùng nền sáng thay cho nền Midnight Navy ở trang Hôm nay và kệ sách nổi bật.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              data-testid="settings-toggle-explore-light"
              aria-checked={displayPrefs.exploreSurface === 'light'}
              aria-label="Không gian khám phá sáng"
              onClick={() =>
                onUpdatePrefs({
                  exploreSurface: displayPrefs.exploreSurface === 'light' ? 'night' : 'light',
                })
              }
              className="fc-switch"
            >
              <span className="fc-switch-thumb" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--fc-ui-text)]">
                Giảm chuyển động
              </p>
              <p className="text-xs text-[var(--fc-ui-muted)]">
                Tắt hiệu ứng nâng bìa, ánh nền và cuộn mượt để giữ tĩnh hoàn toàn trang học.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              data-testid="settings-toggle-reduce-motion"
              aria-checked={displayPrefs.reduceMotion}
              aria-label="Giảm chuyển động"
              onClick={() =>
                onUpdatePrefs({ reduceMotion: !displayPrefs.reduceMotion })
              }
              className="fc-switch"
            >
              <span className="fc-switch-thumb" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* 4. Mặc định khi đọc sách */}
      <section className="space-y-3" aria-labelledby="bp12-reading-heading">
        <h3 id="bp12-reading-heading" className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-ui-muted)]">
          Mặc định khi đọc sách
        </h3>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--fc-ui-text)]">
              Ẩn hình minh họa mặc định
            </p>
            <p className="text-xs text-[var(--fc-ui-muted)]">
              Chỉ hiển thị chữ khi mở chương mới (vẫn bật lại được bằng nút “Hiện hình”).
            </p>
          </div>
          <button
            type="button"
            role="switch"
            data-testid="settings-toggle-hide-images"
            aria-checked={displayPrefs.hideIllustrations}
            aria-label="Ẩn hình minh họa mặc định"
            onClick={() =>
              onUpdatePrefs({ hideIllustrations: !displayPrefs.hideIllustrations })
            }
            className="fc-switch"
          >
            <span className="fc-switch-thumb" aria-hidden="true" />
          </button>
        </div>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[var(--fc-ui-text)]">
            Tỷ lệ cột bài đọc / câu hỏi (Desktop)
          </span>
          <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-1" role="group" aria-label="Chọn tỷ lệ hai cột">
            {SPLIT_PRESETS.map((preset) => {
              const active = Math.abs(displayPrefs.splitRatioPct - preset.value) <= 2;
              return (
                <button
                  key={preset.value}
                  type="button"
                  title={preset.hint}
                  aria-pressed={active}
                  onClick={() => onUpdatePrefs({ splitRatioPct: preset.value })}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold tabular-nums transition-colors ${
                    active
                      ? 'bg-[var(--fc-study-primary)] text-white shadow-2xs'
                      : 'text-[var(--fc-ui-muted)] hover:bg-white hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </Modal>
  );
};
