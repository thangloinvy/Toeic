import { SunCoachMascot } from '../../mascots/SunCoachMascot';
import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileSearch,
  Headphones,
  HelpCircle,
  Lock,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  AnswerOption,
  ErrorRedoTaskRecord,
  ShuffledQuestionOptionMap,
  StudentRecord,
  TargetedRedoItemPayload,
  TargetedRedoStudentAnswerEntry,
} from '../../../types';
import { errorRedoService } from '../../../services/modules/errorRedoService';
import {
  gradeShuffledSelection,
  shuffleQuestionOptions,
} from '../../../utils/optionShuffler';
import {
  getListeningOptionLabelText,
  resolveListeningMaskDisplay,
} from '../../../utils/listeningMaskPolicy';
import {
  buildPart6ClozeSegments,
  extractQuestionNumber,
  groupTargetedRedoItems,
  type TargetedRedoContextGroup,
} from '../../../utils/passageContextResolver';
import { splitReadingPassages } from '../../../utils/questionGrouping';
import { AudioPlayer } from '../AudioPlayer';
import {
  LucianQuestionFeedbackButton,
  LucianSentenceFocus,
} from '../../ui/lucian';

interface StudentTargetedRedoPlayerProps {
  task: ErrorRedoTaskRecord;
  student: Pick<StudentRecord, 'id' | 'name'>;
  onCompleted?: (result: {
    task: ErrorRedoTaskRecord;
    upgradedCount: number;
    masteredErrorBankIds: string[];
  }) => void;
  onExit: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function getSafePlainHtmlFallback(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getItemKey(item: TargetedRedoItemPayload, idx = 0): string {
  return item.error_bank_id || item.question_id || `item-${idx}`;
}

export const StudentTargetedRedoPlayer: React.FC<
  StudentTargetedRedoPlayerProps
> = ({
  task,
  student,
  onCompleted,
  onExit,
  onNotify,
}) => {
  const [submitResult, setSubmitResult] = useState<{
    task: ErrorRedoTaskRecord;
    upgradedCount: number;
    masteredErrorBankIds: string[];
  } | null>(
    task.workflow_status === 'completed'
      ? { task, upgradedCount: 0, masteredErrorBankIds: [] }
      : null
  );
  const effectiveTask = submitResult?.task ?? task;
  const alreadyCompleted = effectiveTask.workflow_status === 'completed';
  // Fresh per-open attempt seed so A/B/C/D rotates every time student opens the task (locked once completed)
  const [attemptSeed] = useState(
    () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  );
  const [listeningRevealMap, setListeningRevealMap] = useState<
    Record<string, boolean>
  >({});

  // Build deterministic/session-locked option maps keyed by getItemKey(item, idx)
  const shuffleMapsByItemKey = useMemo<
    Record<string, ShuffledQuestionOptionMap>
  >(() => {
    const out: Record<string, ShuffledQuestionOptionMap> = {};
    effectiveTask.items.forEach((item, idx) => {
      const key = getItemKey(item, idx);
      const savedEntry =
        effectiveTask.student_answers?.[key] ??
        (item.question_id
          ? effectiveTask.student_answers?.[item.question_id]
          : undefined);
      const built = shuffleQuestionOptions({
        questionId: item.question_id ?? key,
        part: item.part,
        questionFormat: item.question_format,
        questionText: item.question_text,
        options: item.options ?? {},
        correctOption: item.correct_option ?? '',
        previousWrongOption: item.original_wrong_option,
        enableShuffle: effectiveTask.shuffle_options && item.can_shuffle,
        seed: alreadyCompleted
          ? `${effectiveTask.id}::${key}::${idx}`
          : `${effectiveTask.id}::${attemptSeed}::${key}::${idx}`,
      });

      if (savedEntry?.display_to_original && alreadyCompleted) {
        const orderEntries = (['A', 'B', 'C', 'D'] as AnswerOption[])
          .filter((l) => savedEntry.display_to_original?.[l])
          .map((displayLetter) => {
            const origKey = savedEntry.display_to_original![displayLetter]!;
            const existing = built.entries.find((e) => e.originalKey === origKey);
            return {
              displayLetter,
              originalKey: origKey,
              cleanText:
                existing?.cleanText ?? String(item.options?.[origKey] ?? ''),
            };
          });
        if (orderEntries.length > 0) {
          const originalToDisplay: Partial<Record<AnswerOption, AnswerOption>> =
            {};
          orderEntries.forEach((e) => {
            originalToDisplay[e.originalKey] = e.displayLetter;
          });
          out[key] = {
            ...built,
            entries: orderEntries,
            displayToOriginal: savedEntry.display_to_original,
            originalToDisplay,
          };
          return;
        }
      }
      out[key] = built;
    });
    return out;
  }, [effectiveTask, alreadyCompleted, attemptSeed]);

  const contextGroups = useMemo<TargetedRedoContextGroup[]>(
    () => groupTargetedRedoItems(effectiveTask.items),
    [effectiveTask.items]
  );

  const [pickedDisplayByKey, setPickedDisplayByKey] = useState<
    Record<string, AnswerOption>
  >(() => {
    if (task.workflow_status !== 'completed' || !task.student_answers) return {};
    const initial: Record<string, AnswerOption> = {};
    task.items.forEach((item, idx) => {
      const k = getItemKey(item, idx);
      const entry =
        task.student_answers[k] ??
        (item.question_id ? task.student_answers[item.question_id] : undefined);
      if (entry?.selected_display_letter) {
        initial[k] = entry.selected_display_letter;
      }
    });
    return initial;
  });

  const [evidenceByKey, setEvidenceByKey] = useState<Record<string, string>>(
    () => {
      if (task.workflow_status !== 'completed' || !task.student_answers) return {};
      const initial: Record<string, string> = {};
      task.items.forEach((item, idx) => {
        const k = getItemKey(item, idx);
        const entry =
          task.student_answers[k] ??
          (item.question_id ? task.student_answers[item.question_id] : undefined);
        if (entry?.evidence_quote) initial[k] = entry.evidence_quote;
      });
      return initial;
    }
  );

  const [audioReplays, setAudioReplays] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);

  const [openScriptsByGroup, setOpenScriptsByGroup] = useState<
    Record<string, boolean>
  >({});
  const [activeEvidenceByGroup, setActiveEvidenceByGroup] = useState<
    Record<string, string | null>
  >({});

  const isReviewMode = Boolean(submitResult);
  const answeredCount = effectiveTask.items.filter((it, idx) =>
    Boolean(pickedDisplayByKey[getItemKey(it, idx)])
  ).length;
  const allAnswered =
    effectiveTask.items.length > 0 && answeredCount === effectiveTask.items.length;

  const handleSelectOption = (itemKey: string, letter: AnswerOption) => {
    if (isReviewMode || submitting) return;
    setPickedDisplayByKey((prev) => ({ ...prev, [itemKey]: letter }));
  };

  const handleSubmit = async () => {
    if (!allAnswered || submitting || isReviewMode) return;
    setSubmitting(true);
    try {
      const answersPayload: Record<string, TargetedRedoStudentAnswerEntry> = {};
      let scoreCorrect = 0;

      task.items.forEach((item, idx) => {
        const k = getItemKey(item, idx);
        const pickedDisplay = pickedDisplayByKey[k];
        const map = shuffleMapsByItemKey[k];
        const graded = gradeShuffledSelection(
          pickedDisplay,
          map.displayToOriginal,
          item.correct_option ?? ''
        );
        if (graded.isCorrect) scoreCorrect += 1;

        answersPayload[k] = {
          error_bank_id: item.error_bank_id,
          question_id: item.question_id,
          selected_display_letter: pickedDisplay,
          selected_original_key: graded.selectedOriginalKey ?? pickedDisplay,
          is_correct: graded.isCorrect,
          option_mapping: map.displayToOriginal,
          display_to_original: map.displayToOriginal,
          shuffled_entries: map.entries,
          evidence_quote: evidenceByKey[k]?.trim() || null,
        };
      });

      const res = await errorRedoService.submitStudentTask({
        taskId: task.id,
        studentId: student.id,
        answers: answersPayload,
        scoreCorrect,
        scoreTotal: task.items.length,
      });

      setSubmitResult(res);
      onCompleted?.(res);

      const finalCorrect = res.task.score_correct;
      const finalTotal = res.task.score_total || res.task.items.length || task.items.length;

      if (res.masteredErrorBankIds.length > 0) {
        onNotify?.(
          `🎉 Tuyệt vời! Em đã hoàn thành kiểm chứng lại ${res.masteredErrorBankIds.length} câu yếu! (Đúng ${finalCorrect}/${finalTotal} câu)`,
          'success'
        );
      } else {
        onNotify?.(
          `Đã nộp bài Làm lại! Đúng ${finalCorrect}/${finalTotal} câu.`,
          'success'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể nộp bài làm lại.';
      onNotify?.(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const renderPassagePane = (group: TargetedRedoContextGroup) => {
    const rawPassageText =
      group.passageText?.trim() ||
      (group.passageHtml ? getSafePlainHtmlFallback(group.passageHtml) : '');
    const targetNums = group.items
      .map(
        (it, i) =>
          it.question_number ??
          extractQuestionNumber(it.source_label, it.question_text, i + 1)
      )
      .filter((n): n is number => n !== null);
    const hasPart6NonTargetBlanks =
      group.items.some((it) => it.part === 6) &&
      group.nonTargetBlanks.length > 0 &&
      Boolean(rawPassageText);

    const activeEvidence = activeEvidenceByGroup[group.groupKey] ?? null;

    return (
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden lg:sticky lg:top-4">
        <div className="px-4 py-3 bg-violet-50/90 border-b border-violet-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-violet-950">
            {group.audioUrl ? (
              <Headphones className="w-4 h-4 text-violet-700 shrink-0" />
            ) : (
              <BookOpen className="w-4 h-4 text-violet-700 shrink-0" />
            )}
            <span>
              Đoạn văn tham chiếu · Chỉ làm lại {group.items.length} câu được giao
            </span>
          </div>
          {group.groupRangeLabel ? (
            <span className="px-2 py-0.5 rounded-full bg-white border border-violet-200 text-[11px] font-bold text-violet-700">
              Ngữ cảnh gốc: {group.groupRangeLabel}
            </span>
          ) : null}
        </div>

        <div className="p-4 sm:p-5 max-h-[52vh] lg:max-h-[calc(100vh-8rem)] overflow-y-auto clean-scroll space-y-4">
          {group.audioUrl ? (
            <div className="space-y-2">
              <AudioPlayer
                audioUrl={group.audioUrl}
                replayCount={audioReplays[group.groupKey] ?? 0}
                onIncrementReplay={() =>
                  setAudioReplays((prev) => ({
                    ...prev,
                    [group.groupKey]: (prev[group.groupKey] ?? 0) + 1,
                  }))
                }
                reviewMode={isReviewMode}
              />
            </div>
          ) : null}

          {group.imageUrl ? (
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
              <img
                src={group.imageUrl}
                alt="Minh họa câu hỏi"
                className="w-full max-h-80 object-contain mx-auto"
              />
            </div>
          ) : null}

          {hasPart6NonTargetBlanks ? (
            <div className="text-[15px] leading-relaxed text-slate-900 whitespace-pre-wrap font-normal">
              {buildPart6ClozeSegments(
                rawPassageText,
                targetNums,
                group.nonTargetBlanks
              ).map((seg, sIdx) => {
                if (seg.type === 'target_blank') {
                  return (
                    <span
                      key={sIdx}
                      className="inline-flex items-center px-2 py-0.5 mx-0.5 rounded-md bg-violet-100 text-violet-900 border border-violet-300 font-extrabold text-[13px]"
                    >
                      [{seg.questionNumber}] ______
                    </span>
                  );
                }
                if (seg.type === 'filled_blank') {
                  return (
                    <span
                      key={sIdx}
                      title={`Ô [${seg.questionNumber}] không nằm trong bài làm lại — đã điền sẵn từ đúng để giữ mạch văn`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[13px]"
                    >
                      <span className="font-bold text-slate-400">
                        [{seg.questionNumber}]
                      </span>
                      <span className="font-semibold text-slate-600">
                        {seg.content}
                      </span>
                    </span>
                  );
                }
                return <React.Fragment key={sIdx}>{seg.content}</React.Fragment>;
              })}
              <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                <span>
                  Các chỗ trống màu xám là câu bạn đã làm đúng / không giao lại, được điền sẵn để giữ nguyên mạch văn.
                </span>
              </div>
            </div>
          ) : rawPassageText ? (
            (() => {
              const passages = splitReadingPassages(rawPassageText);
              return passages.length > 1 ? (
                <div className="space-y-3">
                  {passages.map((pText, pIdx) => (
                    <div
                      key={pIdx}
                      className="p-3.5 rounded-xl bg-slate-50/75 border border-slate-200 space-y-1.5"
                    >
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700">
                        Đoạn văn {pIdx + 1}
                      </div>
                      <div className="text-[15px] leading-relaxed text-slate-900">
                        <LucianSentenceFocus
                          text={pText}
                          highlightSubstring={activeEvidence}
                          fontSize="15px"
                          compactHeader
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[15px] leading-relaxed text-slate-900">
                  <LucianSentenceFocus
                    text={passages[0] ?? rawPassageText}
                    highlightSubstring={activeEvidence}
                    fontSize="15px"
                    compactHeader
                  />
                </div>
              );
            })()
          ) : null}

          {isReviewMode && group.audioScript ? (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  setOpenScriptsByGroup((prev) => ({
                    ...prev,
                    [group.groupKey]: !prev[group.groupKey],
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-bold text-slate-700"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-indigo-600" />
                  Audio Script (Xem lại sau khi nộp)
                </span>
                {openScriptsByGroup[group.groupKey] ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {openScriptsByGroup[group.groupKey] ? (
                <div className="p-3 text-xs leading-relaxed text-slate-700 bg-white whitespace-pre-wrap border-t border-slate-100">
                  {group.audioScript}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  const renderQuestionCard = (
    item: TargetedRedoItemPayload,
    groupKey: string,
    globalIdx: number
  ) => {
    const itemKey = getItemKey(item, globalIdx);
    const map = shuffleMapsByItemKey[itemKey];
    const pickedDisplay = pickedDisplayByKey[itemKey] ?? null;
    const savedAnswer =
      effectiveTask.student_answers?.[itemKey] ??
      (item.question_id
        ? effectiveTask.student_answers?.[item.question_id]
        : undefined);
    const corKey = String(item.correct_option ?? '')
      .trim()
      .toUpperCase() as AnswerOption;
    const correctDisplayLetter = map.originalToDisplay[corKey];
    const qNum =
      item.question_number ??
      extractQuestionNumber(item.source_label, item.question_text);
    const maskState = resolveListeningMaskDisplay({
      part: item.part,
      maskMode: task.listening_mask_mode ?? 'exam_standard',
      allowStudentToggle: task.allow_student_toggle_mask ?? true,
      studentShowTextOverride: isReviewMode ? true : (listeningRevealMap[itemKey] ?? null),
    });

    const cardBorder = isReviewMode
      ? savedAnswer?.is_correct || pickedDisplay === correctDisplayLetter
        ? 'border-emerald-300 bg-emerald-50/20'
        : 'border-rose-300 bg-rose-50/20'
      : pickedDisplay
        ? 'border-violet-300 bg-white'
        : 'border-slate-200 bg-white';

    return (
      <div
        key={itemKey}
        className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 shadow-2xs transition-colors ${cardBorder}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-xs font-extrabold tabular-nums">
              {qNum ? `Câu ${qNum}` : `Câu #${globalIdx + 1}`}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
              Part {item.part}
            </span>
            {item.source_label ? (
              <span className="text-[11px] text-slate-500 font-medium">
                {item.source_label}
              </span>
            ) : null}
            {map.wasShuffled ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold">
                <Shuffle className="w-2.5 h-2.5" /> Đã xáo trộn A–D
              </span>
            ) : map.lockReason ? (
              <span
                title={map.lockReason}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold"
              >
                <Lock className="w-2.5 h-2.5" /> Giữ thứ tự gốc
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            {maskState.isListening && maskState.canStudentToggle && !isReviewMode ? (
              <button
                type="button"
                onClick={() =>
                  setListeningRevealMap((prev) => ({
                    ...prev,
                    [itemKey]: maskState.maskStem,
                  }))
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-indigo-200 bg-indigo-50 text-indigo-800 text-[11px] font-bold hover:bg-indigo-100"
              >
                {maskState.maskStem ? (
                  <>
                    <Eye className="w-3 h-3" />
                    <span>👁 Hiện chữ câu hỏi</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3 h-3" />
                    <span>🙈 Che chữ (Luyện tai)</span>
                  </>
                )}
              </button>
            ) : null}
            <LucianQuestionFeedbackButton
            moduleType="weakness_drill"
            containerId={task.id}
            containerTitle={task.title}
            itemId={item.question_id || item.error_bank_id}
            itemLabel={qNum ? `Câu ${qNum}` : `Câu #${globalIdx + 1}`}
            studentId={student.id}
            studentName={student.name}
            contextSnapshot={{
              question_text: item.question_text,
              options: item.options,
              student_answer: pickedDisplay,
              system_correct_answer: item.correct_option ?? null,
              extra_note: `Part ${item.part}${item.source_label ? ` · ${item.source_label}` : ''}`,
            }}
            compact
            />
          </div>
        </div>

        {maskState.maskStem && !isReviewMode ? (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-950 font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <Headphones className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Đang che chữ câu hỏi để luyện tai — Nghe audio &amp; bấm chọn phương án bên dưới.
              </span>
            </span>
          </div>
        ) : (
          <p className="text-sm sm:text-[15px] font-semibold text-slate-900 leading-relaxed whitespace-pre-wrap">
            {item.question_text || `Câu hỏi Part ${item.part}`}
          </p>
        )}

        <div className="space-y-2">
          {map.entries.map((entry) => {
            const isPicked = pickedDisplay === entry.displayLetter;
            const isCorrectChoice = entry.originalKey === corKey;
            const optionLabel = maskState.isListening && !isReviewMode
              ? getListeningOptionLabelText(
                  item.part,
                  entry.displayLetter,
                  entry.cleanText,
                  maskState.maskOptionText
                )
              : entry.cleanText || `Phương án ${entry.displayLetter}`;

            let optClass =
              'border-slate-200 bg-white hover:border-violet-300 hover:bg-violet-50/40 text-slate-800';
            let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';

            if (!isReviewMode && isPicked) {
              optClass =
                'border-violet-600 bg-violet-50 text-violet-950 ring-1 ring-violet-500/30';
              badgeClass = 'bg-violet-600 text-white border-violet-600';
            } else if (isReviewMode) {
              if (isCorrectChoice) {
                optClass =
                  'border-emerald-500 bg-emerald-50 text-emerald-950';
                badgeClass = 'bg-emerald-600 text-white border-emerald-600';
              } else if (isPicked && !isCorrectChoice) {
                optClass = 'border-rose-400 bg-rose-50 text-rose-950';
                badgeClass = 'bg-rose-600 text-white border-rose-600';
              } else {
                optClass = 'border-slate-200 bg-slate-50/50 text-slate-500';
              }
            }

            return (
              <button
                key={entry.displayLetter}
                type="button"
                disabled={isReviewMode || submitting}
                onClick={() => handleSelectOption(itemKey, entry.displayLetter)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-start gap-3 ${optClass}`}
              >
                <span
                  className={`shrink-0 w-7 h-7 rounded-lg border text-xs font-extrabold flex items-center justify-center ${badgeClass}`}
                >
                  {entry.displayLetter}
                </span>
                <span className="flex-1 text-sm leading-snug pt-0.5">
                  {optionLabel}
                </span>
                {isReviewMode && isCorrectChoice ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                ) : isReviewMode && isPicked && !isCorrectChoice ? (
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-1" />
                ) : null}
              </button>
            );
          })}
        </div>

        {(task.require_evidence || evidenceByKey[itemKey]) && (
          <div className="pt-1">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              <span className="inline-flex items-center gap-1">
                <FileSearch className="w-3.5 h-3.5 text-violet-600" />
                {task.require_evidence
                  ? 'Bằng chứng / từ khóa trong đoạn văn (Bắt buộc hoặc khuyến khích):'
                  : 'Ghi chú bằng chứng của bạn:'}
              </span>
            </label>
            <input
              type="text"
              disabled={isReviewMode}
              value={evidenceByKey[itemKey] ?? ''}
              onChange={(e) =>
                setEvidenceByKey((prev) => ({
                  ...prev,
                  [itemKey]: e.target.value,
                }))
              }
              placeholder="Gõ từ khóa hoặc câu bằng chứng giúp chọn đáp án..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:border-violet-400 outline-none"
            />
          </div>
        )}

        {isReviewMode ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-bold">
                <span className="text-emerald-700">
                  Đáp án đúng trên màn hình: (
                  {correctDisplayLetter ?? item.correct_option})
                </span>
                {pickedDisplay ? (
                  <span
                    className={
                      pickedDisplay === correctDisplayLetter
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }
                  >
                    · Bạn chọn: ({pickedDisplay})
                  </span>
                ) : null}
              </div>
              {item.evidence_sentence ? (
                <button
                  type="button"
                  onClick={() =>
                    setActiveEvidenceByGroup((prev) => ({
                      ...prev,
                      [groupKey]:
                        prev[groupKey] === item.evidence_sentence
                          ? null
                          : item.evidence_sentence ?? null,
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold"
                >
                  <Sparkles className="w-3 h-3" /> Soi câu bằng chứng
                </button>
              ) : null}
            </div>

            {item.explanation ? (
              <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                {item.explanation}
              </p>
            ) : (
              <p className="text-slate-500 italic">
                Chưa có giải thích chi tiết từ giáo viên cho câu này.
              </p>
            )}

            {item.evidence_sentence ? (
              <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
                <strong>Bằng chứng chuẩn:</strong> “{item.evidence_sentence}”
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  let runningIndex = 0;

  return (
    <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-4 space-y-5">
      {/* Top Focus Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại Nhiệm vụ học tập</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
              {task.title}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800 text-xs font-extrabold">
              Làm lại chọn lọc · {task.items.length} câu
            </span>
          </div>
          {task.teacher_note ? (
            <p className="text-xs text-slate-600">
              <strong>Lời nhắn của Giáo viên:</strong> {task.teacher_note}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-right">
            <div className="text-[11px] font-semibold text-slate-500">
              Tiến độ câu hỏi
            </div>
            <div className="text-sm font-extrabold text-slate-900 tabular-nums">
              {answeredCount} / {task.items.length} câu
            </div>
          </div>
        </div>
      </div>

      {/* The mascot accompanies intentional practice, never grades an answer as it is typed. */}
      {(!isReviewMode || (effectiveTask.score_total ?? 0) > (effectiveTask.score_correct ?? 0)) && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-100 bg-amber-50/70 px-3 sm:px-4">
          <SunCoachMascot key={isReviewMode ? 'result' : task.id} pose="retry" still={alreadyCompleted && task.workflow_status === 'completed'} className="size-24 sm:size-28" />
          <p className="min-w-0 py-2 text-sm leading-snug text-slate-700">
            {isReviewMode
              ? 'Chỗ nào còn vướng, em xem lại phần giải thích rồi thử từng câu nhé.'
              : 'Mình làm lại từng câu nhé. Em cứ đọc kỹ đề rồi chọn đáp án.'}
          </p>
        </div>
      )}

      {/* Result Banner */}
      {submitResult ? (
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <div className="text-sm sm:text-base font-extrabold text-emerald-950">
                Kết quả Làm lại chọn lọc: Đúng {effectiveTask.score_correct}/
                {effectiveTask.score_total || task.items.length} câu (
                {Math.round(
                  ((effectiveTask.score_correct ?? 0) /
                    Math.max(
                      1,
                      effectiveTask.score_total || task.items.length
                    )) *
                    100
                )}
                %)
              </div>
              <div className="text-xs text-emerald-800 mt-0.5">
                {submitResult.upgradedCount > 0
                  ? `Đã ghi nhận +1 lượt đúng liên tiếp cho ${submitResult.upgradedCount} câu yếu.`
                  : 'Hãy kiểm tra lại đáp án chuẩn và giải thích chi tiết bên dưới.'}
                {submitResult.masteredErrorBankIds.length > 0
                  ? ` 🎉 Xuất sắc! ${submitResult.masteredErrorBankIds.length} câu đã đạt trạng thái ĐÃ LÀM CHỦ!`
                  : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold shadow-xs"
          >
            ← Hoàn tất & Quay lại danh sách
          </button>
        </div>
      ) : null}

      {/* Context Groups */}
      <div className="space-y-6">
        {contextGroups.map((group) => {
          const hasSplitContext = Boolean(
            group.passageText?.trim() ||
              group.passageHtml?.trim() ||
              group.imageUrl?.trim() ||
              group.audioUrl?.trim() ||
              (isReviewMode && group.audioScript?.trim())
          );

          const groupStartIndex = runningIndex;
          runningIndex += group.items.length;

          if (hasSplitContext) {
            return (
              <div
                key={group.groupKey}
                className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
              >
                <div className="lg:col-span-7">{renderPassagePane(group)}</div>
                <div className="lg:col-span-5 space-y-4">
                  {group.items.map((item, idx) =>
                    renderQuestionCard(
                      item,
                      group.groupKey,
                      groupStartIndex + idx
                    )
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              key={group.groupKey}
              className="max-w-3xl mx-auto space-y-4"
            >
              {group.items.map((item, idx) =>
                renderQuestionCard(item, group.groupKey, groupStartIndex + idx)
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Submit Action */}
      {!isReviewMode ? (
        <div className="sticky bottom-3 z-10 bg-white/95 backdrop-blur border border-slate-200 rounded-2xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <HelpCircle className="w-4 h-4 text-violet-600 shrink-0" />
            <span>
              {allAnswered
                ? 'Bạn đã chọn đủ tất cả câu hỏi. Bấm Nộp bài để chấm điểm & cập nhật Kho câu yếu!'
                : `Còn ${task.items.length - answeredCount} câu chưa chọn đáp án.`}
            </span>
          </div>
          <button
            type="button"
            disabled={!allAnswered || submitting}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-45 text-white text-sm font-extrabold shadow-xs transition-colors"
          >
            {submitting ? (
              <RotateCcw className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? 'Đang chấm & cập nhật...'
                : `Nộp bài (${answeredCount}/${task.items.length})`}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
};
