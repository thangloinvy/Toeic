import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Loader2,
  Pencil,
  Plus,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import {
  CONTENT_SOURCE_KIND_META,
  DISTRIBUTION_STATUS_META,
  type ContentDistributionInput,
  type ContentDistributionRecord,
  type ContentSourceKind,
  type DistributionStatus,
} from '../../../types/library';
import { isTestStudentAccount, type ClassRecord, type StudentRecord } from '../../../types';
import { formatDistributionAudience } from '../../../utils/contentLibrary';
import { LibraryTagChips } from './LibraryTagChips';

interface DistributionManagerModalProps {
  open: boolean;
  onClose: () => void;
  sourceKind: ContentSourceKind;
  sourceId: string;
  sourceTitle: string;
  sourceMeta?: string;
  sourceTags?: readonly string[];
  folderPath?: string;
  distributions: readonly ContentDistributionRecord[];
  classes: readonly ClassRecord[];
  students: readonly StudentRecord[];
  onSaveDistribution: (input: ContentDistributionInput) => Promise<void>;
  onDeleteDistribution: (dist: ContentDistributionRecord) => Promise<void>;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const DistributionManagerModal: React.FC<DistributionManagerModalProps> = ({
  open,
  onClose,
  sourceKind,
  sourceId,
  sourceTitle,
  sourceMeta,
  sourceTags = [],
  folderPath,
  distributions,
  classes,
  students,
  onSaveDistribution,
  onDeleteDistribution,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [classIds, setClassIds] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [dueAt, setDueAt] = useState('');
  const [status, setStatus] = useState<DistributionStatus>('published');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  const activeClasses = useMemo(() => classes.filter((c) => !c.is_archived), [classes]);
  const realStudents = useMemo(
    () => students.filter((s) => !isTestStudentAccount(s)),
    [students]
  );

  const resetForm = () => {
    setEditingId(null);
    setLabel('');
    setClassIds([]);
    setStudentIds([]);
    setDueAt('');
    setStatus('published');
    setNotes('');
    setFormError('');
  };

  useEffect(() => {
    if (open) {
      resetForm();
    }
  }, [open, sourceId]);

  const startEdit = (dist: ContentDistributionRecord) => {
    setEditingId(dist.id);
    setLabel(dist.label);
    setClassIds([...(dist.target_class_ids ?? [])]);
    setStudentIds([...(dist.assigned_student_ids ?? [])]);
    setDueAt(toDatetimeLocalValue(dist.due_at));
    setStatus(dist.status);
    setNotes(dist.notes ?? '');
    setFormError('');
  };

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (classIds.length === 0 && studentIds.length === 0) {
      setFormError('Chọn ít nhất 1 lớp học hoặc 1 học viên nhận đợt giao này.');
      return;
    }
    const autoLabel =
      label.trim() ||
      [
        ...classIds.map((id) => activeClasses.find((c) => c.id === id)?.name).filter(Boolean),
        ...studentIds.map((id) => realStudents.find((s) => s.id === id)?.name).filter(Boolean),
      ]
        .slice(0, 2)
        .join(' · ') ||
      `Đợt ${distributions.length + 1}`;

    setSaving(true);
    setFormError('');
    try {
      await onSaveDistribution({
        id: editingId ?? undefined,
        source_kind: sourceKind,
        source_id: sourceId,
        target_class_ids: classIds,
        assigned_student_ids: studentIds,
        label: autoLabel,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        status,
        notes: notes.trim() || null,
      });
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu lượt giao bài.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Quản lý lượt giao bài (không nhân bản nội dung)"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Master item header */}
        <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/60 p-3.5 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--fc-study-primary)] px-2.5 py-0.5 text-[11px] font-bold text-white">
              Kho bài gốc · {CONTENT_SOURCE_KIND_META[sourceKind].shortLabel}
            </span>
            {folderPath ? (
              <span className="text-xs font-medium text-[var(--fc-ui-muted)]">
                Thư mục: {folderPath}
              </span>
            ) : null}
          </div>
          <h3 className="text-base font-bold text-[var(--fc-ui-text)]">{sourceTitle}</h3>
          {sourceMeta ? (
            <p className="text-xs text-[var(--fc-ui-muted)]">{sourceMeta}</p>
          ) : null}
          {sourceTags.length > 0 ? <LibraryTagChips tags={sourceTags} /> : null}
        </div>

        {/* Existing delivery waves */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
              Các lượt giao hiện có ({distributions.length})
            </h4>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
              >
                + Tạo lượt giao mới
              </button>
            ) : null}
          </div>

          {distributions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/50 px-3.5 py-4 text-center text-xs text-[var(--fc-ui-muted)]">
              Bài gốc này chưa có lượt giao riêng nào. Thêm đợt giao bên dưới để giao cho nhiều lớp / học viên khác nhau mà không cần nhân bản bài.
            </p>
          ) : (
            <ul className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {distributions.map((dist) => {
                const stMeta = DISTRIBUTION_STATUS_META[dist.status];
                const toneClass =
                  stMeta.tone === 'success'
                    ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                    : stMeta.tone === 'pending'
                      ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                      : 'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)]';
                return (
                  <li
                    key={dist.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm font-bold text-[var(--fc-ui-text)]">
                          {dist.label}
                        </strong>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${toneClass}`}>
                          {stMeta.label}
                        </span>
                      </div>
                      <p className="inline-flex items-center gap-1.5 text-xs text-[var(--fc-ui-muted)]">
                        <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{formatDistributionAudience(dist, classes, students)}</span>
                      </p>
                      {dist.due_at ? (
                        <p className="flex items-center gap-1.5 text-xs text-[var(--fc-ui-muted)] tabular-nums">
                          <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            Hạn nộp:{' '}
                            {new Date(dist.due_at).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </p>
                      ) : null}
                      {dist.notes ? (
                        <p className="text-xs italic text-[var(--fc-ui-muted)]">
                          {dist.notes}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Sửa lượt giao ${dist.label}`}
                        onClick={() => startEdit(dist)}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:border-[var(--fc-study-primary)] hover:text-[var(--fc-study-primary)]"
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === dist.id}
                        aria-label={`Xóa lượt giao ${dist.label}`}
                        onClick={async () => {
                          setDeletingId(dist.id);
                          try {
                            await onDeleteDistribution(dist);
                          } finally {
                            setDeletingId(null);
                          }
                        }}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:border-[var(--fc-study-error)]/40 hover:bg-[var(--fc-study-error-bg)] hover:text-[var(--fc-study-error)] disabled:opacity-45"
                      >
                        {deletingId === dist.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Add / Edit wave form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/55 p-3.5"
        >
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-ui-text)]">
            <Plus className="w-4 h-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
            <span>{editingId ? 'Cập nhật lượt giao' : 'Giao thêm đợt mới'}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <label className="sm:col-span-5 text-xs font-semibold text-[var(--fc-ui-text)]">
              Tên đợt giao
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="VD: Đợt 1 · Lớp tối 2-4-6"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-sm font-normal"
              />
            </label>
            <label className="sm:col-span-4 text-xs font-semibold text-[var(--fc-ui-text)]">
              Hạn nộp (tùy chọn)
              <input
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-normal tabular-nums"
              />
            </label>
            <label className="sm:col-span-3 text-xs font-semibold text-[var(--fc-ui-text)]">
              Trạng thái
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as DistributionStatus)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold"
              >
                <option value="published">Đang giao</option>
                <option value="draft">Bản nháp</option>
                <option value="archived">Lưu trữ</option>
              </select>
            </label>
          </div>

          {activeClasses.length > 0 ? (
            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--fc-ui-text)]">
                Chọn lớp nhận bài
              </span>
              <div className="flex flex-wrap gap-1.5">
                {activeClasses.map((cls) => {
                  const picked = classIds.includes(cls.id);
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => setClassIds((prev) => toggleId(prev, cls.id))}
                      className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors ${
                        picked
                          ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-primary)] text-white'
                          : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]'
                      }`}
                    >
                      {cls.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {realStudents.length > 0 ? (
            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--fc-ui-text)]">
                Hoặc chọn học viên lẻ
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {realStudents.map((stu) => {
                  const picked = studentIds.includes(stu.id);
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => setStudentIds((prev) => toggleId(prev, stu.id))}
                      className={`min-h-8 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                        picked
                          ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] font-bold'
                          : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                      }`}
                    >
                      {stu.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ghi chú riêng cho đợt giao này (tùy chọn)..."
            className="min-h-[38px] w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-xs"
          />

          {formError ? (
            <p role="alert" className="text-xs font-semibold text-[var(--fc-study-error)]">
              {formError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[40px] rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-3.5 text-xs font-semibold text-[var(--fc-ui-text)]"
              >
                Hủy sửa
              </button>
            ) : null}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-55"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{editingId ? 'Cập nhật đợt giao' : 'Tạo lượt giao'}</span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
