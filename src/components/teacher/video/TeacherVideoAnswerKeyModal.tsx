import { videoPrompt, videoTruthToken } from '../../../utils/videoTrueFalse';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { CheckSquare, FileText, KeyRound, Sparkles } from 'lucide-react';
import { videoWorksheetService } from '../../../services/modules/videoWorksheetService';
import {
  VIDEO_WORKSHEET_LIMITS,
  type VideoWorksheet,
  type VideoWorksheetAnswerKeyMap,
  type VideoWorksheetGradingTier,
  type VideoWorksheetQuestionKind,
} from '../../../types/videoWorksheet';
import {
  classifyVideoQuestionGradingTier,
  countAnswerKeyStats,
  extractWorksheetSlotSections,
  parseBulkVideoAnswerKeysDetailed,
} from '../../../utils/videoWorksheetGrading';
import {
  buildWorksheetAuthorLayout,
  resolveWorksheetInlineAnswers,
  type InlineAnswerLayout,
} from '../../../utils/videoWorksheetInlineAnswers';
import { TeacherVideoDialog, videoTeacherButton, videoTeacherInput, videoTeacherPrimary } from './TeacherVideoDialog';

const QUICK_MCQ_CHOICES = ['A', 'B', 'C', 'D', 'True', 'False'] as const;

const TIER_LABEL: Record<VideoWorksheetGradingTier, string> = {
  exact: 'Chính xác',
  variant: 'Biến thể',
  semantic: 'Ngữ nghĩa',
  creative: 'Sáng tạo',
};

type RowKeyState = {
  kind: VideoWorksheetQuestionKind;
  answer: string;
  acceptedVariants: string;
  gradingTier?: VideoWorksheetGradingTier;
};

function toRowStates(
  questions: readonly string[],
  keys: VideoWorksheetAnswerKeyMap
): RowKeyState[] {
  return Array.from({ length: questions.length }, (_, idx) => {
    const entry = keys[String(idx)];
    return {
      kind: videoPrompt(questions[idx]).type ? 'mcq' : entry?.kind ?? 'open',
      answer: entry?.correct_answer ?? '',
      acceptedVariants: (entry?.accepted_variants ?? []).join(' | '),
      gradingTier: entry?.grading_tier,
    };
  });
}

function toAnswerKeyMap(rows: readonly RowKeyState[]): VideoWorksheetAnswerKeyMap {
  const out: VideoWorksheetAnswerKeyMap = {};
  rows.forEach((row, idx) => {
    const clean = row.answer.trim();
    const variants = row.acceptedVariants
      .split(/[|;]/)
      .map((v) => v.trim())
      .filter(Boolean);
    if (clean) {
      out[String(idx)] = {
        kind: row.kind,
        correct_answer: clean,
        ...(variants.length > 0 ? { accepted_variants: variants } : {}),
        ...(row.gradingTier ? { grading_tier: row.gradingTier } : {}),
      };
    }
  });
  return out;
}

export function TeacherVideoAnswerKeyModal({
  assignment,
  onDismiss,
  onSaved,
}: {
  assignment: VideoWorksheet;
  onDismiss: () => void;
  onSaved?: (keys: VideoWorksheetAnswerKeyMap) => void;
}) {
  const prefix = useId();
  const [rows, setRows] = useState<RowKeyState[]>(() =>
    toRowStates(assignment.questions, {})
  );
  const [savedSnapshot, setSavedSnapshot] = useState<VideoWorksheetAnswerKeyMap>({});
  const [labels, setLabels] = useState<string[]>(assignment.questions);
  const [worksheetSource, setWorksheetSource] = useState<string>(assignment.instructions);
  const [worksheetLayout, setWorksheetLayout] = useState<InlineAnswerLayout | null>(null);
  const [hiddenIndexes, setHiddenIndexes] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [bulkInput, setBulkInput] = useState('');
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkWarnings, setBulkWarnings] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [discard, setDiscard] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (discard) keepRef.current?.focus();
  }, [discard]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const questionList = assignment.questions;
    setLoading(true);
    setLoadError('');

    const loadAll = async () => {
      const [keyRecord, revDetail] = await Promise.all([
        videoWorksheetService.getTeacherAnswerKeys(assignment.id, controller.signal),
        assignment.status === 'published'
          ? videoWorksheetService.getTeacherRevision(assignment.id, controller.signal).catch(() => null)
          : Promise.resolve(null),
      ]);
      const src = revDetail?.editable_source ?? revDetail?.assignment.instructions ?? assignment.instructions;
      const authored = buildWorksheetAuthorLayout(src);
      const resolvedLayout = authored.kind === 'inline'
        ? authored.layout
        : await resolveWorksheetInlineAnswers(src, questionList).catch(() => null);
      if (!active) return;

      setSavedSnapshot(keyRecord.keys);
      setRows(toRowStates(questionList, keyRecord.keys));
      setWorksheetSource(src);
      setWorksheetLayout(resolvedLayout);
      if (revDetail) {
        setHiddenIndexes(revDetail.hidden_answer_indexes ?? []);
      }
      if (authored.kind === 'inline' && authored.questions.length === questionList.length) {
        setLabels(authored.questions);
      }
    };

    loadAll()
      .catch(reason => {
        if (active) {
          setLoadError(reason instanceof Error ? reason.message : 'Chưa tải được đáp án của bài.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [assignment.id, assignment.instructions, assignment.questions.length, assignment.status]);

  const slotSections = useMemo(
    () => extractWorksheetSlotSections(worksheetSource, worksheetLayout),
    [worksheetSource, worksheetLayout]
  );

  const currentMap = useMemo(() => toAnswerKeyMap(rows), [rows]);
  const dirty = useMemo(
    () => JSON.stringify(currentMap) !== JSON.stringify(savedSnapshot),
    [currentMap, savedSnapshot]
  );
  const hiddenSet = useMemo(() => new Set(hiddenIndexes), [hiddenIndexes]);
  const stats = useMemo(
    () => countAnswerKeyStats(currentMap, hiddenIndexes),
    [currentMap, hiddenIndexes]
  );
  const visibleQuestionCount = assignment.questions.length - hiddenSet.size;
  const missingMcqIndexes = useMemo(
    () =>
      rows
        .map((row, idx) => (!hiddenSet.has(idx) && row.kind === 'mcq' && !row.answer.trim() ? idx : -1))
        .filter(idx => idx >= 0),
    [rows, hiddenSet]
  );

  function applyBulkKeys() {
    const parsed = parseBulkVideoAnswerKeysDetailed(bulkInput, assignment.questions.length, {
      instructions: worksheetSource,
      layout: worksheetLayout,
    });
    const touchedCount = Object.keys(parsed.entries).length;
    setBulkWarnings(parsed.warnings);
    if (!touchedCount) {
      setBulkStatus(
        'Không nhận diện được đáp án hợp lệ. Có thể dán theo cấu trúc Teacher’s Book (# 1 BEFORE YOU WATCH, a-b Answers will vary., c 1 give 2 do...) hoặc danh sách 1. A  2. B.'
      );
      return;
    }
    setRows(prev =>
      prev.map((row, idx) => {
        const incoming = parsed.entries[String(idx)];
        return incoming !== undefined
          ? {
              kind: videoPrompt(assignment.questions[idx]).type ? 'mcq' : incoming.kind,
              answer: incoming.correct_answer,
              acceptedVariants: (incoming.accepted_variants ?? []).join(' | '),
              gradingTier: incoming.grading_tier,
            }
          : row;
      })
    );
    setBulkInput('');
    setSavedMsg('');
    setError('');

    const parts: string[] = [];
    if (parsed.mcqCount > 0) parts.push(`${parsed.mcqCount} câu chấm nhanh`);
    if (parsed.openWithRefCount > 0) parts.push(`${parsed.openWithRefCount} tự luận có đáp án gợi ý`);
    if (parsed.openVaryCount > 0) parts.push(`${parsed.openVaryCount} câu "Answers will vary" giữ tự luận mở`);
    const alignNote = parsed.alignedBySections ? ' (đã căn đúng theo mục của bài)' : '';
    setBulkStatus(
      `Đã áp dụng ${parts.join(', ')}${alignNote}. Kiểm tra lại từng câu bên dưới rồi bấm Lưu đáp án.`
    );
  }

  function updateRow(idx: number, patch: Partial<RowKeyState>) {
    setRows(prev => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
    setSavedMsg('');
    setError('');
  }

  function setAllKind(kind: VideoWorksheetQuestionKind) {
    setRows(prev => prev.map((row, i) => videoPrompt(assignment.questions[i]).type ? row : { ...row, kind }));
    setSavedMsg('');
    setError('');
  }

  function clearAllKeys() {
    setRows(toRowStates(assignment.questions, {}));
    setSavedMsg('');
    setError('');
    setBulkStatus('');
    setBulkWarnings([]);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading) return;
    if (rows.some((row, i) => !hiddenSet.has(i) && videoPrompt(assignment.questions[i]).type &&
        (row.kind !== 'mcq' || !videoTruthToken(row.answer)))) {
      setError('Hãy chọn True hoặc False cho từng câu Đúng/Sai.');
      return;
    }
    if (missingMcqIndexes.length > 0) {
      setError(
        `Câu ${missingMcqIndexes.map(i => i + 1).join(', ')} đang chọn Trắc nghiệm nhưng chưa nhập đáp án đúng.`
      );
      return;
    }
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const saved = await videoWorksheetService.saveTeacherAnswerKeys(assignment.id, currentMap);
      setSavedSnapshot(saved.keys);
      setRows(toRowStates(assignment.questions, saved.keys));
      setSavedMsg('Đã lưu đáp án. Các bài trắc nghiệm sẽ được chấm nhanh tự động; câu tự luận luôn chờ giáo viên chấm & xác nhận.');
      onSaved?.(saved.keys);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Chưa lưu được đáp án.');
    } finally {
      setSaving(false);
    }
  }

  function requestClose() {
    if (saving) return;
    if (dirty) setDiscard(true);
    else onDismiss();
  }

  return (
    <TeacherVideoDialog
      title="Đáp án & chấm nhanh"
      description={assignment.title}
      busy={saving}
      onDismiss={requestClose}
    >
      <form id={`${prefix}-form`} onSubmit={event => void handleSave(event)}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
        {loading ? (
          <p role="status" className="text-sm text-[var(--fc-ui-muted)]">Đang tải cấu hình đáp án…</p>
        ) : loadError ? (
          <p role="alert" className="text-sm text-[var(--fc-study-error)]">{loadError}</p>
        ) : (
          <>
            <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] p-3 text-sm space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold text-[var(--fc-ui-text)]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckSquare className="size-4" aria-hidden="true" />
                  {stats.mcqCount} Chấm nhanh tự động (Trắc nghiệm / Điền ngắn)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="size-4" aria-hidden="true" />
                  {Math.max(0, visibleQuestionCount - stats.mcqCount)} Tự luận (GV chấm &amp; xác nhận)
                </span>
                {hiddenSet.size > 0 && (
                  <span className="rounded-full bg-[var(--fc-ui-workspace)] px-2 py-0.5 text-xs font-medium text-[var(--fc-ui-muted)]">
                    {visibleQuestionCount} câu hiển thị · {hiddenSet.size} câu đã ẩn
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--fc-ui-muted)]">
                Đáp án tuyệt đối không gửi về máy học sinh trước khi nộp bài. Chế độ Trắc nghiệm hỗ trợ cả A/B/C/D, True/False lẫn đáp án điền từ ngắn hoặc số (VD: 1/one, 40,000). Với câu Tự luận, đáp án gợi ý giúp đối chiếu nhanh nhưng kết quả luôn cần giáo viên xác nhận.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--fc-ui-divider)] p-3">
              <label htmlFor={`${prefix}-bulk`} className="flex items-center gap-1.5 text-sm font-bold">
                <Sparkles className="size-4" aria-hidden="true" /> Nhập nhanh đáp án hàng loạt
              </label>
              <textarea
                id={`${prefix}-bulk`}
                rows={4}
                disabled={saving}
                value={bulkInput}
                onChange={e => { setBulkInput(e.target.value); setBulkStatus(''); setBulkWarnings([]); }}
                placeholder={'Hỗ trợ cả đáp án sách giáo viên theo từng phần hoặc danh sách đơn:\n# 1 BEFORE YOU WATCH\na-b Answers will vary.\nc 1 give 2 do 3 go on ...\nHoặc: 1. A   2. True   3. [Tự luận] Ý chính...'}
                className={`${videoTeacherInput} resize-y font-mono text-xs`}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={videoTeacherButton} disabled={!bulkInput.trim() || saving} onClick={applyBulkKeys}>
                  Áp dụng vào danh sách
                </button>
                <button type="button" className={videoTeacherButton} disabled={saving} onClick={() => setAllKind('mcq')}>
                  Tất cả Trắc nghiệm
                </button>
                <button type="button" className={videoTeacherButton} disabled={saving} onClick={() => setAllKind('open')}>
                  Tất cả Tự luận
                </button>
                <button type="button" className={videoTeacherButton} disabled={saving} onClick={clearAllKeys}>
                  Xóa hết đáp án
                </button>
              </div>
              {bulkStatus && <p role="status" className="text-xs font-medium text-[var(--fc-ui-text)]">{bulkStatus}</p>}
              {bulkWarnings.length > 0 && (
                <ul className="space-y-0.5 rounded-lg border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)] px-2.5 py-2 text-xs text-[var(--fc-study-pending)]">
                  {bulkWarnings.map((warning, wIdx) => (
                    <li key={wIdx}>• {warning}</li>
                  ))}
                </ul>
              )}
            </div>

            <ol className="space-y-3" aria-label="Danh sách câu hỏi và đáp án">
              {assignment.questions.map((rawQuestion, idx) => {
                const row = rows[idx] ?? { kind: 'open', answer: '', acceptedVariants: '' };
                const isMcq = row.kind === 'mcq';
                const tf = videoPrompt(rawQuestion).type;
                const label = videoPrompt(labels[idx] || rawQuestion).statement;
                const missingMcq = !hiddenSet.has(idx) && isMcq && !row.answer.trim();
                const isHidden = hiddenSet.has(idx);
                const sectionBadge = slotSections.bySlot.get(idx)?.label;
                const effectiveTier = classifyVideoQuestionGradingTier({
                  kind: row.kind,
                  correctAnswer: row.answer,
                  questionPrompt: label,
                  acceptedVariants: row.acceptedVariants
                    .split(/[|;]/)
                    .map((v) => v.trim())
                    .filter(Boolean),
                  explicitTier: row.gradingTier,
                });

                return (
                  <li key={idx} className="space-y-2.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fc-ui-muted)]">
                          <span className="font-bold text-[var(--fc-ui-text)]">Câu {idx + 1}</span>
                          {sectionBadge && (
                            <span className="rounded bg-[var(--fc-ui-paper)] border border-[var(--fc-ui-divider)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--fc-ui-text)]">
                              Mục {sectionBadge}
                            </span>
                          )}
                          <span className="rounded bg-[var(--fc-study-selected)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--fc-study-primary)]">
                            {TIER_LABEL[effectiveTier]}
                          </span>
                          {isHidden && (
                            <span className="rounded bg-[var(--fc-study-pending-bg)] px-1.5 py-0.5 font-semibold text-[var(--fc-study-pending)]">
                              Đang ẩn với học viên
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 break-words text-sm font-semibold [overflow-wrap:anywhere]">{label}</p>
                      </div>
                      {!tf && <div role="group" aria-label={`Loại câu ${idx + 1}`} className="inline-flex shrink-0 rounded-lg border border-[var(--fc-ui-divider)] p-0.5 bg-[var(--fc-ui-paper)]">
                        <button
                          type="button"
                          aria-pressed={isMcq}
                          disabled={saving}
                          onClick={() => updateRow(idx, { kind: 'mcq' })}
                          className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            isMcq
                              ? 'bg-[var(--fc-ui-text)] text-white'
                              : 'text-[var(--fc-ui-text)] hover:bg-white'
                          }`}>
                          Trắc nghiệm
                        </button>
                        <button
                          type="button"
                          aria-pressed={!isMcq}
                          disabled={saving}
                          onClick={() => updateRow(idx, { kind: 'open' })}
                          className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            !isMcq
                              ? 'bg-[var(--fc-ui-text)] text-white'
                              : 'text-[var(--fc-ui-text)] hover:bg-white'
                          }`}>
                          Tự luận
                        </button>
                      </div>}
                    </div>

                    {tf ? (
                      <select className={videoTeacherInput} aria-label={`Đáp án câu ${idx + 1}`} disabled={saving}
                        value={videoTruthToken(row.answer) ?? ''}
                        onChange={e => updateRow(idx, { kind: 'mcq', answer: e.target.value, acceptedVariants: '' })}>
                        <option value="">Chọn đáp án</option>
                        <option value="true">True</option>
                        <option value="false">False</option>
                      </select>
                    ) : isMcq ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-[var(--fc-ui-muted)] mr-1">Chọn nhanh:</span>
                          {QUICK_MCQ_CHOICES.map(choice => {
                            const selected = row.answer.trim().toUpperCase() === choice.toUpperCase();
                            return (
                              <button
                                key={choice}
                                type="button"
                                aria-pressed={selected}
                                disabled={saving}
                                onClick={() => updateRow(idx, { answer: choice })}
                                className={`min-h-8 min-w-8 rounded-md border px-2 text-xs font-bold ${
                                  selected
                                    ? 'border-[var(--fc-ui-text)] bg-[var(--fc-ui-text)] text-white'
                                    : 'border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] text-[var(--fc-ui-text)] hover:bg-white'
                                }`}>
                                {choice}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="text"
                          disabled={saving}
                          maxLength={VIDEO_WORKSHEET_LIMITS.question}
                          value={row.answer}
                          aria-label={`Đáp án trắc nghiệm câu ${idx + 1}`}
                          onChange={e => updateRow(idx, { answer: e.target.value })}
                          placeholder="Nhập đáp án đúng (VD: A, True, give, 1/one, 40,000, hoặc A|C)"
                          className={`${videoTeacherInput} ${missingMcq ? 'border-fc-error' : ''}`}
                        />
                        <input
                          type="text"
                          disabled={saving}
                          maxLength={600}
                          value={row.acceptedVariants}
                          aria-label={`Biến thể chấp nhận câu ${idx + 1}`}
                          onChange={e => updateRow(idx, { acceptedVariants: e.target.value })}
                          placeholder="Biến thể chấp nhận khác (không bắt buộc, cách nhau bởi dấu | — VD: give your time)"
                          className="block w-full min-h-9 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2.5 py-1.5 text-xs text-[var(--fc-ui-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--fc-focus)]"
                        />
                        {missingMcq && (
                          <p className="text-xs font-medium text-[var(--fc-study-error)]">
                            Nhập hoặc chọn đáp án đúng cho câu chấm nhanh này.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div>
                        <textarea
                          rows={row.answer.includes('\n') ? Math.min(6, row.answer.split('\n').length + 1) : 2}
                          disabled={saving}
                          maxLength={VIDEO_WORKSHEET_LIMITS.question}
                          value={row.answer}
                          aria-label={`Đáp án gợi ý tự luận câu ${idx + 1}`}
                          onChange={e => updateRow(idx, { answer: e.target.value })}
                          placeholder="Đáp án gợi ý cho giáo viên (không bắt buộc — không chấm tự động)"
                          className={`${videoTeacherInput} resize-y`}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </form>

      <footer className="shrink-0 space-y-2 border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-4 py-3 sm:px-6">
        {discard ? (
          <>
            <p role="status" className="text-sm font-semibold">Có thay đổi đáp án chưa lưu. Bỏ các thay đổi này?</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" ref={keepRef} className={videoTeacherButton} onClick={() => setDiscard(false)}>
                Tiếp tục sửa
              </button>
              <button type="button" className={videoTeacherPrimary} onClick={onDismiss}>
                Bỏ thay đổi
              </button>
            </div>
          </>
        ) : (
          <>
            {error && <p role="alert" className="text-sm font-semibold text-[var(--fc-study-error)]">{error}</p>}
            {savedMsg && <p role="status" className="text-sm font-semibold text-[var(--fc-study-success)]">{savedMsg}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={videoTeacherButton} disabled={saving} onClick={requestClose}>
                Đóng
              </button>
              <button
                type="submit"
                form={`${prefix}-form`}
                className={videoTeacherPrimary}
                disabled={saving || loading || Boolean(loadError) || !dirty}
              >
                <KeyRound className="size-4" aria-hidden="true" />
                {saving ? 'Đang lưu đáp án…' : 'Lưu đáp án'}
              </button>
            </div>
          </>
        )}
      </footer>
    </TeacherVideoDialog>
  );
}
