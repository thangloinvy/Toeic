import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  FlaskConical,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { StudentRecord, isTestStudentAccount } from '../../../types';
import { dataService } from '../../../services/dataService';
import { buildStudentHubLink } from '../../../utils/routing';

interface TestStudentControlCardProps {
  teacherId: string;
  students: StudentRecord[];
  onReloadWorkspace: () => Promise<void>;
  onRefreshModules?: () => void;
  onEditStudent?: (student: StudentRecord) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  compact?: boolean;
}

export const TestStudentControlCard: React.FC<TestStudentControlCardProps> = ({
  teacherId,
  students,
  onReloadWorkspace,
  onRefreshModules,
  onEditStudent,
  onNotify,
  compact = false,
}) => {
  const testStudents = useMemo(
    () => students.filter((s) => isTestStudentAccount(s)),
    [students]
  );

  const [selectedId, setSelectedId] = useState<string>('');
  const activeTestStudent = useMemo(
    () =>
      testStudents.find((s) => s.id === selectedId) ?? testStudents[0] ?? null,
    [testStudents, selectedId]
  );

  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmResetArmed, setConfirmResetArmed] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const confirmTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!confirmResetArmed) return;
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirmResetArmed(false);
    }, 4000);
    return () => {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
    };
  }, [confirmResetArmed]);

  useEffect(() => {
    setConfirmResetArmed(false);
  }, [activeTestStudent?.id]);

  const handleQuickCreateTestStudent = async () => {
    setCreating(true);
    try {
      const created = await dataService.createQuickTestStudent(teacherId);
      setSelectedId(created.id);
      await onReloadWorkspace();
      onNotify(
        `Đã tạo "${created.name}" (PIN: ${created.pin_code}). Mở Cổng HS trên cửa sổ Ẩn danh để kiểm thử ngay!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Không thể tạo Tài khoản Học sinh Test.',
        'error'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCopyPin = async () => {
    if (!activeTestStudent) return;
    try {
      await navigator.clipboard.writeText(activeTestStudent.pin_code);
      setCopiedPin(true);
      window.setTimeout(() => setCopiedPin(false), 1800);
      onNotify(`Đã copy mã PIN Test: ${activeTestStudent.pin_code}`, 'success');
    } catch {
      onNotify(`Mã PIN Test là: ${activeTestStudent.pin_code}`, 'info');
    }
  };

  const handleCopyStudentLink = async () => {
    const hubUrl = buildStudentHubLink();
    try {
      await navigator.clipboard.writeText(hubUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
      onNotify('Đã copy link Cổng Học sinh (/student)!', 'success');
    } catch {
      onNotify(`Link Cổng Học sinh: ${hubUrl}`, 'info');
    }
  };

  const handleResetButtonClick = async () => {
    if (!activeTestStudent || resetting) return;
    if (!confirmResetArmed) {
      setConfirmResetArmed(true);
      return;
    }

    setConfirmResetArmed(false);
    setResetting(true);
    try {
      const res = await dataService.resetTestStudentData(activeTestStudent.id);
      await onReloadWorkspace();
      onRefreshModules?.();
      onNotify(
        `Đã dọn sạch dữ liệu Test của ${activeTestStudent.name} (${res.total_deleted} bản ghi: ${res.deleted_submissions} bài nộp, ${res.deleted_error_bank} câu yếu, ${res.deleted_vocab_cards} thẻ từ). Phiên PIN vẫn được giữ nguyên!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Không thể reset dữ liệu Học sinh Test.',
        'error'
      );
    } finally {
      setResetting(false);
    }
  };

  if (!activeTestStudent) {
    return (
      <div className="bg-gradient-to-r from-violet-50 via-indigo-50/70 to-white border border-fc-selected-border rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--fc-study-primary)] text-white flex items-center justify-center shrink-0 shadow-2xs">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-fc-selected border border-fc-selected-border text-[10px] font-extrabold tracking-wide text-fc-pressed">
                [TEST]
              </span>
              <h2 className="text-sm font-bold text-[var(--fc-ui-text)]">
                Tài khoản Học sinh Test (Kiểm thử Đề bài 1-Chạm)
              </h2>
            </div>
            <p className="text-xs text-fc-muted leading-relaxed max-w-2xl">
              Tài khoản thử nghiệm mở được <strong>mọi đề vừa soạn</strong> (kể cả đề Nháp và không cần gán vào lớp học nào), tách biệt hoàn toàn khỏi sĩ số và thống kê lớp thật.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={creating}
          onClick={() => void handleQuickCreateTestStudent()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-50 text-white text-xs font-bold shadow-xs shrink-0 transition-colors"
        >
          {creating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>
            {creating
              ? 'Đang khởi tạo...'
              : 'Tạo nhanh Học sinh Test (1 chạm)'}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`bg-gradient-to-r from-violet-50/90 via-white to-indigo-50/50 border border-fc-selected-border rounded-2xl ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      } space-y-3`}
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--fc-study-primary)] text-white flex items-center justify-center shrink-0">
            <FlaskConical className="w-4 h-4" />
          </div>

          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--fc-study-primary)] text-white text-[10px] font-extrabold tracking-wide">
                [TEST]
              </span>
              {testStudents.length > 1 ? (
                <select
                  value={activeTestStudent.id}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="px-2 py-0.5 text-sm font-bold text-[var(--fc-ui-text)] bg-white border border-fc-selected-border rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary"
                >
                  {testStudents.map((ts) => (
                    <option key={ts.id} value={ts.id}>
                      {ts.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm font-bold text-[var(--fc-ui-text)] truncate">
                  {activeTestStudent.name}
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white border border-fc-selected-border font-mono text-xs font-extrabold text-fc-pressed tabular-nums">
                PIN: {activeTestStudent.pin_code}
              </span>

              <button
                type="button"
                onClick={() => void handleCopyPin()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-fc-selected border border-fc-selected-border text-xs font-semibold text-fc-pressed transition-colors"
                title="Copy mã PIN Học sinh Test"
              >
                {copiedPin ? (
                  <Check className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedPin ? 'Đã copy PIN' : 'Copy PIN'}</span>
              </button>

              {onEditStudent ? (
                <button
                  type="button"
                  onClick={() => onEditStudent(activeTestStudent)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-fc-workspace"
                  title="Đổi tên / PIN hoặc tắt cờ Học sinh Test"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Sửa</span>
                </button>
              ) : null}
            </div>

            <p className="text-[11px] text-fc-muted">
              💡 Mở trên cửa sổ <strong>Ẩn danh / Profile trình duyệt riêng</strong> để kiểm thử đúng quyền học sinh (không làm lệch thống kê lớp thật).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyStudentLink()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-xs font-bold text-[var(--fc-study-primary)] transition-colors"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
            ) : (
              <Link2 className="w-3.5 h-3.5" />
            )}
            <span>
              {copiedLink ? 'Đã copy /student' : 'Copy link Cổng HS (/student)'}
            </span>
          </button>

          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleResetButtonClick()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 ${
              confirmResetArmed
                ? 'bg-[var(--fc-study-error)] hover:opacity-90 text-white shadow-sm ring-2 ring-fc-error/30'
                : 'bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25'
            }`}
          >
            {resetting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            <span>
              {resetting
                ? 'Đang dọn dữ liệu...'
                : confirmResetArmed
                  ? 'Xác nhận xóa sạch dữ liệu test?'
                  : 'Reset dữ liệu Test'}
            </span>
          </button>

          {confirmResetArmed && !resetting ? (
            <button
              type="button"
              onClick={() => setConfirmResetArmed(false)}
              className="px-2.5 py-2 rounded-xl bg-white border border-[var(--fc-ui-divider)] text-xs font-semibold text-fc-muted hover:bg-[var(--fc-study-workspace)]"
            >
              Hủy
            </button>
          ) : (
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleQuickCreateTestStudent()}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white hover:bg-fc-selected border border-fc-selected-border text-xs font-semibold text-fc-hover disabled:opacity-50"
              title="Tạo thêm 1 tài khoản Học sinh Test khác"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm HS Test</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
