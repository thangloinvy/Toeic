import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dna,
  Eye,
  EyeOff,
  Sparkles,
  Zap,
} from 'lucide-react';
import { getTagLabel } from '../../constants/errorTaxonomy';
import type { GitHubReleaseAsset } from '../../services/audioUrlService';
import {
  getChoicesForPart,
  type AssignmentRecord,
  type ErrorBankRecord,
  type QuestionRecord,
  type SavedAnswerLoopRange,
  type StudentRecord,
  type SubmissionAnswerRecord,
  type SubmissionRecord,
  type ToeicPart,
} from '../../types';
import { resolveQuestionAudioUrl } from '../../utils/audioSourceResolver';
import {
  recordErrorInterventions,
  type ErrorInterventionMap,
} from '../../utils/errorInterventionStore';
import type { ErrorTaughtMap } from '../../utils/errorTaughtStore';
import {
  buildLessonAgenda,
  LESSON_AGENDA_PRESETS,
  type AgendaQuestionItem,
  type LessonAgendaPresetId,
} from '../../utils/lessonAgendaBuilder';
import {
  isPlaceholderListeningQuestionText,
  parsePart2Script,
  resolveListeningScript,
} from '../../utils/listeningScriptParser';
import {
  buildWorkspaceQuestionLookup,
  extractCanonicalQuestionCode,
} from '../../utils/questionAudioResolver';
import { Modal } from '../ui/Modal';
import { SmartAnswerLoopAudioPlayer } from '../ui/SmartAnswerLoopAudioPlayer';

export interface LiveErrorTeachingModalProps {
  open: boolean;
  onClose: () => void;
  student: StudentRecord;
  errorBank: readonly ErrorBankRecord[];
  questions: readonly QuestionRecord[];
  assignments: readonly AssignmentRecord[];
  submissions: readonly SubmissionRecord[];
  submissionAnswers: readonly SubmissionAnswerRecord[];
  interventionsMap: ErrorInterventionMap;
  taughtMap: ErrorTaughtMap;
  githubAssets?: readonly GitHubReleaseAsset[];
  initialPreset?: LessonAgendaPresetId;
  onToggleTaught?: (item: ErrorBankRecord) => Promise<void> | void;
  onSaveLoopRange?: (
    item: ErrorBankRecord,
    range: SavedAnswerLoopRange | null
  ) => Promise<void> | void;
  onInterventionRecorded?: () => void;
  onOpenTwinGenerator?: (params: {
    part: ToeicPart;
    skillTag: string | null;
    items: ErrorBankRecord[];
  }) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const LiveErrorTeachingModal: React.FC<LiveErrorTeachingModalProps> = ({
  open,
  onClose,
  student,
  errorBank,
  questions,
  assignments,
  submissions,
  submissionAnswers,
  interventionsMap,
  taughtMap,
  githubAssets = [],
  initialPreset = 'standard_30m',
  onToggleTaught,
  onSaveLoopRange,
  onInterventionRecorded,
  onOpenTwinGenerator,
  onNotify,
}) => {
  const [preset, setPreset] = useState<LessonAgendaPresetId>(initialPreset);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [sessionNote, setSessionNote] = useState('');
  const [recordedIds, setRecordedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    setPreset(initialPreset);
    setActiveIdx(0);
    setShowAnswer(false);
    setSessionNote('');
    setRecordedIds({});
  }, [open, initialPreset, student.id]);

  const workspaceLookup = useMemo(
    () => buildWorkspaceQuestionLookup(questions),
    [questions]
  );

  const agenda = useMemo(
    () =>
      buildLessonAgenda({
        studentId: student.id,
        errorBank,
        preset,
        submissions,
        submissionAnswers,
        interventionsMap,
        taughtMap,
      }),
    [
      student.id,
      errorBank,
      preset,
      submissions,
      submissionAnswers,
      interventionsMap,
      taughtMap,
    ]
  );

  // ArrowLeft / ArrowRight keyboard navigation when not typing in a field
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setShowAnswer(false);
        setActiveIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setShowAnswer(false);
        setActiveIdx((i) => Math.min(Math.max(0, agenda.items.length - 1), i + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, agenda.items.length]);

  useEffect(() => {
    if (activeIdx >= agenda.items.length && agenda.items.length > 0) {
      setActiveIdx(0);
    }
  }, [agenda.items.length, activeIdx]);

  const activeItem: AgendaQuestionItem | undefined = agenda.items[activeIdx];

  const resolvedMedia = useMemo(() => {
    if (!activeItem) return null;
    const eb = activeItem.error;
    const audioUrl =
      eb.part <= 4
        ? resolveQuestionAudioUrl(
            {
              id: eb.id,
              question_id: eb.question_id,
              assignment_id: eb.assignment_id,
              group_id: eb.group_id,
              part: eb.part,
              source_label: eb.source_label,
              question_text: eb.question_text,
              audio_url: eb.audio_url,
              audio_script: eb.audio_script,
            },
            assignments,
            {
              allQuestions: questions,
              workspaceLookup,
              githubAssets,
            }
          )
        : null;
    const resolvedScriptObj =
      eb.part <= 4
        ? resolveListeningScript({
            part: eb.part,
            question_text: eb.question_text,
            passage_text: eb.passage_text,
            audio_script: eb.audio_script,
            audio_url: audioUrl ?? eb.audio_url,
            explanation: eb.explanation,
            options: eb.options,
          })
        : { script: '', source: 'none' as const };
    const canonical = extractCanonicalQuestionCode(
      eb.source_label,
      eb.question_text,
      audioUrl ?? eb.audio_url
    );
    return {
      audioUrl,
      script: resolvedScriptObj.script,
      canonicalCode: canonical.fullCode ?? canonical.testCode ?? null,
    };
  }, [activeItem, assignments, questions, workspaceLookup, githubAssets]);

  const completedInSessionCount = agenda.items.filter(
    (it) => it.isTaught || it.hasIntervention || recordedIds[it.error.id]
  ).length;

  const handleRecordSingleIntervention = async (item: AgendaQuestionItem) => {
    const eb = item.error;
    const cleanNote =
      sessionNote.trim() ||
      `Giảng trực tiếp 1:1 (${agenda.preset.shortLabel}) · ${item.primaryReasonBadge}`;
    recordErrorInterventions(
      student.id,
      [eb.id],
      eb.question_id ? [eb.question_id] : [],
      {
        kind: 'live_teaching_note',
        title: `Ca dạy 1:1 · ${eb.source_label || `Part ${eb.part}`}`,
        code: agenda.preset.id.toUpperCase(),
        note: cleanNote,
        assignedAt: new Date().toISOString(),
      }
    );
    setRecordedIds((prev) => ({ ...prev, [eb.id]: true }));
    if (!item.isTaught && onToggleTaught) {
      await onToggleTaught(eb);
    }
    onInterventionRecorded?.();
    onNotify(
      `Đã ghi nhận can thiệp ca dạy cho câu ${eb.source_label || `Part ${eb.part}`}.`,
      'success'
    );
  };

  const handleRecordFullSession = async () => {
    if (agenda.items.length === 0) return;
    const ebIds = agenda.items.map((it) => it.error.id);
    const qIds = agenda.items
      .map((it) => it.error.question_id)
      .filter((x): x is string => Boolean(x));
    const cleanNote =
      sessionNote.trim() ||
      `Hoàn tất ${agenda.preset.label} (${agenda.items.length} câu, ${agenda.distinctSkillTagCount} nhóm kỹ năng)`;

    recordErrorInterventions(student.id, ebIds, qIds, {
      kind: 'live_teaching_note',
      title: `Hoàn tất ${agenda.preset.label}`,
      code: agenda.preset.id.toUpperCase(),
      note: cleanNote,
      assignedAt: new Date().toISOString(),
    });

    const nextRecorded: Record<string, boolean> = { ...recordedIds };
    for (const it of agenda.items) {
      nextRecorded[it.error.id] = true;
      if (!it.isTaught && onToggleTaught) {
        await onToggleTaught(it.error);
      }
    }
    setRecordedIds(nextRecorded);
    onInterventionRecorded?.();
    onNotify(
      `Đã ghi nhận hoàn tất ${agenda.preset.label} (${agenda.items.length} câu) lên hồ sơ ${student.name}!`,
      'success'
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Giáo án Ca dạy 1:1 Hôm nay · ${student.name}`}
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        {/* Preset Selector & Session Controls */}
        <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-fc-pending uppercase tracking-wide mr-1">
              <Zap className="w-4 h-4" />
              <span>Thời lượng ca dạy:</span>
            </span>
            {(Object.keys(LESSON_AGENDA_PRESETS) as LessonAgendaPresetId[]).map(
              (pid) => {
                const cfg = LESSON_AGENDA_PRESETS[pid];
                const active = preset === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => {
                      setPreset(pid);
                      setActiveIdx(0);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                      active
                        ? 'bg-fc-mark text-fc-text shadow-xs'
                        : 'bg-white/10 text-fc-disabled hover:bg-white/20'
                    }`}
                  >
                    {cfg.label}
                  </button>
                );
              }
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-white/10 text-xs font-bold tabular-nums">
              Tiến độ: {completedInSessionCount}/{agenda.items.length} câu ·{' '}
              {agenda.distinctSkillTagCount} kỹ năng
            </span>
            <button
              type="button"
              onClick={() => setShowAnswer((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-colors ${
                showAnswer
                  ? 'bg-[var(--fc-study-success)] text-white border-fc-success'
                  : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
              }`}
            >
              {showAnswer ? (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Đang hiện đáp án</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Chế độ giảng bài (đang ẩn đáp án)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {agenda.items.length === 0 ? (
          <div className="rounded-2xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)] p-8 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-[var(--fc-study-success)] mx-auto" />
            <div className="text-sm font-extrabold text-[var(--fc-study-success-ink)]">
              {student.name} không còn câu yếu chưa làm chủ nào cần giảng!
            </div>
            <p className="text-xs text-[var(--fc-study-success-ink)]">
              Hãy dùng nút <b>Tạo câu tương tự</b> để kiểm tra kỹ năng bằng câu hỏi mới.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Sequential Playlist */}
            <aside className="lg:col-span-4 space-y-2 max-h-[540px] overflow-y-auto pr-1">
              <div className="text-xs font-extrabold uppercase tracking-wide text-fc-muted px-1 flex items-center justify-between">
                <span>Danh sách phát ưu tiên ({agenda.items.length})</span>
                <span>Điểm nguy hiểm</span>
              </div>
              {agenda.items.map((it, idx) => {
                const isSelected = idx === activeIdx;
                const isDone =
                  it.isTaught || it.hasIntervention || recordedIds[it.error.id];
                return (
                  <button
                    key={it.error.id}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`w-full text-left rounded-xl border p-3 transition-all space-y-1.5 ${
                      isSelected
                        ? 'border-fc-primary bg-[var(--fc-study-selected)]/70 ring-2 ring-fc-selected-border'
                        : 'border-[var(--fc-ui-divider)] bg-white hover:border-[var(--fc-study-primary)]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                        #{idx + 1} · Part {it.error.part} ·{' '}
                        {it.error.source_label || 'Câu yếu'}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {isDone ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
                        ) : null}
                        <span className="px-1.5 py-0.5 rounded bg-fc-rail text-white text-[10px] font-bold tabular-nums">
                          {it.priorityScore}đ
                        </span>
                      </div>
                    </div>
                    <div className="text-[11px] font-bold text-[var(--fc-study-error)] leading-snug">
                      {it.primaryReasonBadge}
                    </div>
                    <div className="text-[10.5px] font-semibold text-fc-muted">
                      Kỹ năng: {it.skillTagLabel}
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => void handleRecordFullSession()}
                className="w-full py-2.5 px-3 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-2xs"
              >
                <Check className="w-4 h-4" />
                <span>Ghi nhận hoàn tất cả {agenda.items.length} câu</span>
              </button>
            </aside>

            {/* Active Teaching Stage */}
            {activeItem ? (() => {
              const eb = activeItem.error;
              const p2 =
                eb.part === 2
                  ? parsePart2Script(resolvedMedia?.script || '')
                  : null;
              const stemText =
                eb.part === 2 && p2?.promptText
                  ? p2.promptText
                  : !isPlaceholderListeningQuestionText(eb.question_text)
                    ? eb.question_text
                    : 'Nghe audio và hướng dẫn học sinh nhận diện bẫy:';
              const isItemRecorded = Boolean(
                activeItem.isTaught ||
                  activeItem.hasIntervention ||
                  recordedIds[eb.id]
              );

              return (
                <section className="lg:col-span-8 rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 sm:p-5 space-y-4">
                  {/* Reason badges + Skill header */}
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-fc-divider">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-0.5 rounded-full bg-fc-rail text-white text-xs font-extrabold">
                          Câu #{activeIdx + 1}/{agenda.items.length} · Part{' '}
                          {eb.part}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-xs font-bold">
                          {activeItem.skillTag
                            ? getTagLabel(activeItem.skillTag)
                            : `Part ${eb.part}`}
                        </span>
                        {isItemRecorded ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] text-xs font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Đã ghi nhận can thiệp</span>
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeItem.reasons.map((r, rIdx) => (
                          <span
                            key={rIdx}
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              r.kind === 'relapsed'
                                ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35'
                                : r.kind === 'changed_right_wrong' ||
                                    r.kind === 'abnormal_stall'
                                  ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30'
                                  : 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                            }`}
                          >
                            {r.kind === 'relapsed' ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : r.kind === 'abnormal_stall' ||
                              r.kind === 'changed_right_wrong' ? (
                              <Clock className="w-3 h-3" />
                            ) : (
                              <Sparkles className="w-3 h-3" />
                            )}
                            <span>{r.label}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {onOpenTwinGenerator ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenTwinGenerator({
                            part: eb.part,
                            skillTag: activeItem.skillTag,
                            items: [eb],
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-extrabold shadow-2xs shrink-0"
                      >
                        <Dna className="w-3.5 h-3.5" />
                        <span>Tạo câu tương tự</span>
                      </button>
                    ) : null}
                  </div>

                  {/* Smart Audio Loop (Listening Parts 1-4) */}
                  {eb.part <= 4 && resolvedMedia?.audioUrl ? (
                    <SmartAnswerLoopAudioPlayer
                      src={resolvedMedia.audioUrl}
                      part={eb.part}
                      audioScript={resolvedMedia.script || eb.audio_script}
                      options={eb.options}
                      correctOption={eb.correct_option}
                      selectedOption={
                        eb.last_selected_option ?? eb.selected_option
                      }
                      explanation={eb.explanation}
                      evidenceSentence={eb.evidence_sentence}
                      diagnosticEvidence={eb.diagnostic_evidence}
                      questionId={eb.question_id}
                      errorItemId={eb.id}
                      canonicalCode={resolvedMedia.canonicalCode}
                      isCoSittingMode={!showAnswer}
                      label="Trình nghe chữa bài 1:1 (nạp sẵn đoạn lặp A–B)"
                      compact
                      onSaveLoopRange={
                        onSaveLoopRange
                          ? (range) => onSaveLoopRange(eb, range)
                          : undefined
                      }
                    />
                  ) : null}

                  {/* Passage if Reading */}
                  {eb.passage_text?.trim() ? (
                    <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3.5 text-xs sm:text-sm text-fc-text whitespace-pre-line max-h-44 overflow-y-auto leading-relaxed">
                      <div className="text-[11px] font-extrabold uppercase text-[var(--fc-study-primary)] mb-1 flex items-center gap-1">
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Ngữ cảnh / Đoạn văn</span>
                      </div>
                      {eb.passage_text}
                    </div>
                  ) : null}

                  {/* Question Stem & Options */}
                  <div className="space-y-3">
                    <div className="text-base font-bold text-[var(--fc-ui-text)] leading-relaxed">
                      {stemText}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {getChoicesForPart(eb.part).map((opt) => {
                        const optText =
                          eb.part === 2 && opt !== 'D' && p2?.responses[opt]
                            ? p2.responses[opt]
                            : eb.options?.[opt];
                        const picked = String(
                          eb.last_selected_option ?? eb.selected_option ?? ''
                        )
                          .trim()
                          .toUpperCase();
                        const isCor = showAnswer && opt === eb.correct_option;
                        const isWrongPick =
                          showAnswer &&
                          picked === opt &&
                          opt !== eb.correct_option;
                        return (
                          <div
                            key={opt}
                            className={`rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed ${
                              isCor
                                ? 'bg-[var(--fc-study-success-bg)] border-2 border-fc-success text-[var(--fc-study-success-ink)] font-bold'
                                : isWrongPick
                                  ? 'bg-[var(--fc-study-error-bg)] border-2 border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)]'
                                  : 'bg-white border-[var(--fc-ui-divider)] text-fc-text'
                            }`}
                          >
                            <span className="font-bold mr-1.5">({opt})</span>
                            <span>{optText || `Phương án ${opt}`}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {showAnswer && eb.explanation?.trim() ? (
                    <div className="rounded-xl bg-[var(--fc-study-success-bg)]/80 border border-[var(--fc-study-success)]/25 p-3.5 text-xs sm:text-sm text-[var(--fc-study-success-ink)] whitespace-pre-line leading-relaxed">
                      <b>Giải thích chuẩn:</b> {eb.explanation}
                    </div>
                  ) : null}

                  {/* 1-Click Session Intervention Footer */}
                  <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={sessionNote}
                        onChange={(e) => setSessionNote(e.target.value)}
                        placeholder="Ghi chú nhanh buổi chữa bài (tùy chọn)..."
                        className="flex-1 min-w-[200px] min-h-[40px] px-3 py-2 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await handleRecordSingleIntervention(activeItem);
                            setShowAnswer(false);
                            setActiveIdx((i) => Math.min(agenda.items.length - 1, i + 1));
                          }}
                          className="inline-flex min-h-[40px] items-center gap-1.5 px-3.5 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Đã hiểu</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onNotify('Đã đánh dấu cần ôn lại câu này.', 'info');
                            setShowAnswer(false);
                            setActiveIdx((i) => Math.min(agenda.items.length - 1, i + 1));
                          }}
                          className="inline-flex min-h-[40px] items-center gap-1.5 px-3.5 rounded-xl border border-[var(--fc-study-pending)]/40 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-xs font-bold hover:brightness-95"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Cần ôn lại</span>
                        </button>
                        <button
                          type="button"
                          disabled={activeIdx >= agenda.items.length - 1}
                          onClick={() => {
                            setShowAnswer(false);
                            setActiveIdx((i) => Math.min(agenda.items.length - 1, i + 1));
                          }}
                          className="inline-flex min-h-[40px] items-center px-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] disabled:opacity-40"
                        >
                          Bỏ qua
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={activeIdx <= 0}
                          onClick={() => {
                            setShowAnswer(false);
                            setActiveIdx((i) => Math.max(0, i - 1));
                          }}
                          className="inline-flex min-h-[40px] items-center gap-1 px-3 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-xs font-bold text-fc-text hover:bg-fc-workspace disabled:opacity-40"
                        >
                          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                          <span>Trước</span>
                        </button>
                        <button
                          type="button"
                          disabled={activeIdx >= agenda.items.length - 1}
                          onClick={() => {
                            setShowAnswer(false);
                            setActiveIdx((i) => Math.min(agenda.items.length - 1, i + 1));
                          }}
                          className="inline-flex min-h-[40px] items-center gap-1 px-3 rounded-lg bg-fc-rail text-white text-xs font-bold hover:opacity-90 disabled:opacity-40"
                        >
                          <span>Tiếp</span>
                          <ChevronRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-[var(--fc-ui-muted)]">
                      Mẹo: dùng phím mũi tên ← / → để chuyển nhanh giữa các câu.
                    </p>
                  </div>
                </section>
              );
            })() : null}
          </div>
        )}
      </div>
    </Modal>
  );
};
