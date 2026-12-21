import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  BookOpenCheck,
  Clock,
  Gamepad2,
  Layers,
  RefreshCw,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import { visitService } from '../../../services/modules/visitService';
import {
  VISIT_DEVICE_LABELS,
  formatLastSeen,
  formatStudyDuration,
  formatTimestampVi,
  labelAssignmentKind,
  labelVisitTab,
  labelVocabGameType,
  type StudentActivityDetail,
  type StudentAssignmentActivity,
} from '../../../utils/visitInsights';

interface StudentActivityDetailCardProps {
  studentId: string;
  studentName: string;
  onClose: () => void;
}

type DetailSubTab = 'timeline' | 'assignments' | 'vocab';
type AssignmentFilter = 'all' | 'exam' | 'reading' | 'writing_speaking' | 'other';

const DAYS_OPTIONS = [7, 14, 30, 60] as const;

function statusBadgeMeta(status: string): { label: string; className: string } {
  switch (status) {
    case 'completed':
    case 'reviewed':
    case 'graded':
      return { label: 'Đã hoàn thành', className: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25' };
    case 'needs_redo':
      return { label: 'Cần sửa lại', className: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25' };
    case 'submitted_pending':
    case 'submitted':
      return { label: 'Đã nộp', className: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]' };
    case 'in_progress':
      return { label: 'Đang làm dở', className: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25' };
    default:
      return { label: status, className: 'bg-fc-workspace text-fc-text border-[var(--fc-ui-divider)]' };
  }
}

function matchesAssignmentFilter(item: StudentAssignmentActivity, filter: AssignmentFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'exam') return item.kind === 'exam';
  if (filter === 'reading') return item.kind === 'reading' || item.kind === 'worksheet';
  if (filter === 'writing_speaking') {
    return (
      item.kind === 'writing' ||
      item.kind === 'structure_clinic' ||
      item.kind === 'speaking'
    );
  }
  return (
    item.kind === 'video_worksheet' ||
    item.kind === 'speed_reading' ||
    item.kind === 'listening_redo' ||
    item.kind === 'error_redo'
  );
}

export const StudentActivityDetailCard: React.FC<StudentActivityDetailCardProps> = ({
  studentId,
  studentName,
  onClose,
}) => {
  const [days, setDays] = useState<(typeof DAYS_OPTIONS)[number]>(30);
  const [subTab, setSubTab] = useState<DetailSubTab>('timeline');
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>('all');
  const [vocabSearch, setVocabSearch] = useState('');
  const [detail, setDetail] = useState<StudentActivityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await visitService.fetchTeacherStudentActivityDetail(studentId, days);
      setDetail(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không tải được chi tiết hoạt động học tập.'
      );
    } finally {
      setLoading(false);
    }
  }, [studentId, days]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const filteredAssignments = useMemo(
    () =>
      (detail?.assignments ?? []).filter((a) =>
        matchesAssignmentFilter(a, assignmentFilter)
      ),
    [detail?.assignments, assignmentFilter]
  );

  const filteredWords = useMemo(() => {
    const q = vocabSearch.trim().toLowerCase();
    const list = detail?.vocab.words ?? [];
    if (!q) return list;
    return list.filter(
      (w) =>
        w.word.toLowerCase().includes(q) ||
        w.toeic_meaning.toLowerCase().includes(q) ||
        (w.source_label ?? '').toLowerCase().includes(q)
    );
  }, [detail?.vocab.words, vocabSearch]);

  const vocabAccuracyPct = useMemo(() => {
    const rev = detail?.vocab.review_count ?? 0;
    const ok = detail?.vocab.correct_count ?? 0;
    if (rev <= 0) return null;
    return Math.round((ok / rev) * 100);
  }, [detail?.vocab.review_count, detail?.vocab.correct_count]);

  return (
    <div
      data-testid="student-activity-detail-card"
      className="rounded-2xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/30 p-4 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--fc-study-primary)] text-white font-extrabold text-sm flex items-center justify-center shrink-0">
            {studentName.trim().slice(0, 1).toUpperCase() || 'H'}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[var(--fc-ui-text)] truncate">
              Chi tiết hoạt động: {studentName}
            </h3>
            <p className="text-[11px] text-fc-muted">
              Xem học viên đã vào lúc nào, làm bài tập nào và học những từ vựng nào trong {days} ngày qua.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-[var(--fc-ui-divider)] bg-white p-0.5">
            {DAYS_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setDays(opt)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors ${
                  days === opt
                    ? 'bg-[var(--fc-study-primary)] text-white'
                    : 'text-fc-muted hover:bg-[var(--fc-study-workspace)]'
                }`}
              >
                {opt}N
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadDetail()}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-text disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Tải lại</span>
          </button>

          <button
            type="button"
            data-testid="close-student-activity-detail"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-text"
          >
            <X className="w-3.5 h-3.5" />
            <span>Đóng</span>
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 p-3 text-xs text-[var(--fc-study-error)]"
        >
          {error}{' '}
          <button type="button" onClick={() => void loadDetail()} className="font-bold underline">
            Thử lại
          </button>
        </div>
      ) : null}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3">
          <div className="text-[11px] font-semibold text-fc-muted flex items-center gap-1.5">
            <BookOpenCheck className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
            <span>Bài tập đã làm / đang làm</span>
          </div>
          <div className="mt-1 text-xl font-extrabold text-[var(--fc-ui-text)] tabular-nums">
            {loading && !detail ? '…' : detail?.assignments.length ?? 0}
            <span className="ml-1 text-xs font-semibold text-fc-muted">bài</span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3">
          <div className="text-[11px] font-semibold text-fc-muted flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
            <span>Từ vựng SRS đã ôn</span>
          </div>
          <div className="mt-1 text-xl font-extrabold text-[var(--fc-ui-text)] tabular-nums">
            {loading && !detail ? '…' : detail?.vocab.unique_words_count ?? 0}
            <span className="ml-1 text-xs font-semibold text-fc-muted">
              từ ({detail?.vocab.review_count ?? 0} lượt
              {vocabAccuracyPct !== null ? ` · ${vocabAccuracyPct}% đúng` : ''})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3">
          <div className="text-[11px] font-semibold text-fc-muted flex items-center gap-1.5">
            <Gamepad2 className="w-3.5 h-3.5 text-[var(--fc-study-error)]" />
            <span>Trò chơi Từ vựng</span>
          </div>
          <div className="mt-1 text-xl font-extrabold text-[var(--fc-ui-text)] tabular-nums">
            {loading && !detail ? '…' : detail?.vocab.game_count ?? 0}
            <span className="ml-1 text-xs font-semibold text-fc-muted">ván đã chơi</span>
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="Chi tiết hoạt động học viên"
        className="flex flex-wrap items-center gap-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'timeline'}
          data-testid="activity-tab-timeline"
          onClick={() => setSubTab('timeline')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
            subTab === 'timeline'
              ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
              : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Nhật ký theo giờ ({detail?.timeline.length ?? 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'assignments'}
          data-testid="activity-tab-assignments"
          onClick={() => setSubTab('assignments')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
            subTab === 'assignments'
              ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
              : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Bài tập đã làm ({detail?.assignments.length ?? 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'vocab'}
          data-testid="activity-tab-vocab"
          onClick={() => setSubTab('vocab')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
            subTab === 'vocab'
              ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
              : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>
            Từ vựng đã học ({detail?.vocab.unique_words_count ?? 0} từ ·{' '}
            {detail?.vocab.game_count ?? 0} game)
          </span>
        </button>
      </div>

      {/* Body */}
      {loading && !detail ? (
        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-6 text-center text-xs text-fc-muted">
          Đang tổng hợp bài tập, từ vựng và nhật ký truy cập của {studentName}...
        </div>
      ) : subTab === 'timeline' ? (
        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden">
          {!detail || detail.timeline.length === 0 ? (
            <div className="p-6 text-center text-xs text-fc-muted">
              Chưa ghi nhận hoạt động học tập hay lượt truy cập nào trong {days} ngày gần đây.
            </div>
          ) : (
            <ul className="divide-y divide-fc-divider max-h-[420px] overflow-y-auto">
              {detail.timeline.map((ev) => {
                const badge = ev.status ? statusBadgeMeta(ev.status) : null;
                const kindLabel =
                  ev.kind === 'visit'
                    ? labelVisitTab(ev.category)
                    : ev.kind === 'assignment'
                      ? labelAssignmentKind(ev.category)
                      : ev.kind === 'vocab_game'
                        ? labelVocabGameType(ev.category)
                        : 'Ôn Từ vựng SRS';
                const kindTone =
                  ev.kind === 'assignment'
                    ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                    : ev.kind === 'vocab_srs'
                      ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25'
                      : ev.kind === 'vocab_game'
                        ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                        : 'bg-fc-workspace text-fc-text border-[var(--fc-ui-divider)]';

                return (
                  <li key={ev.id} className="p-3 hover:bg-[var(--fc-study-workspace)]/70 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold ${kindTone}`}
                        >
                          {kindLabel}
                        </span>
                        <span className="text-xs font-bold text-[var(--fc-ui-text)]">{ev.title}</span>
                        {badge ? (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        ) : null}
                      </div>

                      <span className="text-[11px] text-fc-muted whitespace-nowrap inline-flex items-center gap-1 tabular-nums">
                        {ev.device ? (
                          <>
                            <Smartphone className="w-3 h-3 text-fc-muted" />
                            <span>{VISIT_DEVICE_LABELS[ev.device]} ·</span>
                          </>
                        ) : null}
                        <Clock className="w-3 h-3 text-fc-muted" />
                        <span title={formatLastSeen(ev.ts)}>{formatTimestampVi(ev.ts)}</span>
                      </span>
                    </div>

                    {ev.detail ? (
                      <div className="text-xs text-fc-muted">{ev.detail}</div>
                    ) : null}

                    {ev.words && ev.words.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="text-[10px] font-semibold text-fc-muted">
                          {ev.kind === 'vocab_game' ? 'Từ làm sai:' : 'Các từ đã ôn:'}
                        </span>
                        {ev.words.map((w, i) => (
                          <span
                            key={`${w}-${i}`}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${
                              ev.kind === 'vocab_game'
                                ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                                : 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25'
                            }`}
                          >
                            {w}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : subTab === 'assignments' ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'Tất cả'],
                ['exam', 'Đề thi'],
                ['reading', 'Đọc mở rộng / Phiếu'],
                ['writing_speaking', 'Writing / Cấu trúc / Nói'],
                ['other', 'Video / Đọc nhanh / Redo'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setAssignmentFilter(k)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                  assignmentFilter === k
                    ? 'bg-fc-rail text-white border-fc-rail'
                    : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden">
            {filteredAssignments.length === 0 ? (
              <div className="p-6 text-center text-xs text-fc-muted">
                Không có bài tập nào thuộc nhóm này trong {days} ngày qua.
              </div>
            ) : (
              <ul className="divide-y divide-fc-divider max-h-[420px] overflow-y-auto">
                {filteredAssignments.map((a) => {
                  const badge = statusBadgeMeta(a.status);
                  const dur = formatStudyDuration(a.duration_seconds);
                  return (
                    <li
                      key={a.id}
                      className="p-3 hover:bg-[var(--fc-study-workspace)]/70 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-[10px] font-bold">
                            {labelAssignmentKind(a.kind)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {a.wpm ? (
                            <span className="px-2 py-0.5 rounded-md bg-fc-selected text-fc-pressed border border-fc-selected-border text-[10px] font-bold tabular-nums">
                              {a.wpm} WPM
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs font-bold text-[var(--fc-ui-text)]">
                          {a.title}
                          {a.subtitle ? (
                            <span className="font-normal text-fc-muted"> · {a.subtitle}</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="text-right shrink-0 space-y-0.5">
                        {a.score_label ? (
                          <div className="text-xs font-extrabold text-[var(--fc-study-primary)] tabular-nums">
                            {a.score_label}
                          </div>
                        ) : null}
                        <div className="text-[11px] text-fc-muted tabular-nums">
                          {formatTimestampVi(a.activity_at)}
                          {dur ? ` · ${dur}` : ''}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Searched SRS Words */}
          <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden">
            <div className="p-3 border-b border-fc-divider flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[var(--fc-ui-text)]">
                Từ vựng đã ôn Flashcard SRS ({filteredWords.length})
              </div>
              <div className="relative w-full sm:w-60">
                <Search className="w-3.5 h-3.5 text-fc-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={vocabSearch}
                  onChange={(e) => setVocabSearch(e.target.value)}
                  placeholder="Tìm từ hoặc nghĩa..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-lg focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {filteredWords.length === 0 ? (
              <div className="p-6 text-center text-xs text-fc-muted">
                {(detail?.vocab.words.length ?? 0) === 0
                  ? `Học viên chưa ôn thẻ từ vựng nào trong ${days} ngày qua.`
                  : 'Không có từ vựng nào khớp với từ khóa tìm kiếm.'}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                <table className="w-full text-xs border-collapse min-w-[520px]">
                  <thead className="sticky top-0 bg-[var(--fc-study-workspace)] text-fc-muted text-left border-b border-[var(--fc-ui-divider)]">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Từ tiếng Anh</th>
                      <th className="py-2 px-3 font-semibold">Nghĩa</th>
                      <th className="py-2 px-3 font-semibold text-center">Lượt ôn (Đúng/Sai)</th>
                      <th className="py-2 px-3 font-semibold text-center">Mức nhớ</th>
                      <th className="py-2 px-3 font-semibold text-right">Ôn gần nhất</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-fc-divider">
                    {filteredWords.map((w) => (
                      <tr key={w.card_id} className="hover:bg-[var(--fc-study-workspace)]/60">
                        <td className="py-2 px-3">
                          <div className="font-bold text-[var(--fc-ui-text)]">
                            {w.word}
                            {w.part_of_speech ? (
                              <span className="ml-1 font-normal text-fc-muted">
                                ({w.part_of_speech})
                              </span>
                            ) : null}
                          </div>
                          {w.source_label ? (
                            <div className="text-[10px] text-fc-muted">{w.source_label}</div>
                          ) : null}
                        </td>
                        <td className="py-2 px-3 text-fc-text">{w.toeic_meaning || '—'}</td>
                        <td className="py-2 px-3 text-center tabular-nums whitespace-nowrap">
                          <span className="font-bold text-fc-text">{w.review_count} lượt</span>
                          <span className="ml-1.5 text-[11px]">
                            (<span className="text-[var(--fc-study-success-ink)] font-semibold">{w.correct_count} đúng</span>
                            {w.wrong_count > 0 ? (
                              <>
                                {' / '}
                                <span className="text-[var(--fc-study-error)] font-semibold">{w.wrong_count} sai</span>
                              </>
                            ) : null}
                            )
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center tabular-nums">
                          <span className="px-2 py-0.5 rounded-full bg-fc-workspace text-fc-text text-[11px] font-bold">
                            Cấp {w.mastery_after}/5
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right text-fc-muted whitespace-nowrap tabular-nums">
                          {formatTimestampVi(w.last_reviewed_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Vocab Game Sessions */}
          <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden">
            <div className="p-3 border-b border-fc-divider text-xs font-bold text-[var(--fc-ui-text)]">
              Trò chơi Từ vựng đã chơi ({detail?.vocab.games.length ?? 0})
            </div>
            {!detail || detail.vocab.games.length === 0 ? (
              <div className="p-5 text-center text-xs text-fc-muted">
                Chưa có lượt chơi Game Từ vựng nào trong {days} ngày qua.
              </div>
            ) : (
              <ul className="divide-y divide-fc-divider max-h-[260px] overflow-y-auto">
                {detail.vocab.games.map((g) => {
                  const dur = formatStudyDuration(g.duration_seconds);
                  return (
                    <li key={g.id} className="p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 text-[10px] font-bold">
                            {labelVocabGameType(g.game_type)}
                          </span>
                          {g.song_title ? (
                            <span className="text-xs font-bold text-[var(--fc-ui-text)]">
                              {g.song_title}
                            </span>
                          ) : null}
                          <span className="text-xs font-extrabold text-[var(--fc-study-primary)] tabular-nums">
                            {g.score.toLocaleString('vi-VN')} điểm
                          </span>
                          {g.accuracy !== null ? (
                            <span className="text-xs text-fc-muted tabular-nums">
                              · {Math.round(g.accuracy)}% đúng
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[11px] text-fc-muted tabular-nums">
                          {formatTimestampVi(g.played_at)}
                          {dur ? ` · ${dur}` : ''}
                        </span>
                      </div>

                      {g.missed_words.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] font-semibold text-[var(--fc-study-error)]">
                            Từ làm sai:
                          </span>
                          {g.missed_words.map((mw, idx) => (
                            <span
                              key={`${mw}-${idx}`}
                              className="px-2 py-0.5 rounded-md bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 text-[11px] font-mono font-semibold"
                            >
                              {mw}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
