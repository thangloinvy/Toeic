import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  MapPin,
  XCircle,
} from 'lucide-react';
import { AnswerOption, StudentSubmissionResult } from '../../types';
import { findEvidenceRangeInText } from '../../utils/evidenceHighlight';
import {
  QuestionDisplayUnit,
  extractQuestionNumber,
  splitReadingPassages,
} from '../../utils/questionGrouping';
import { LucianQuestionFeedbackButton, LucianSentenceFocus } from '../ui/lucian';

type ReviewItem = StudentSubmissionResult['review_items'][number];

interface PassageSplitReviewBlockProps {
  unit: QuestionDisplayUnit<ReviewItem>;
  reviewFontPx: string;
  isPreviewMode: boolean;
  assignmentId?: string;
  assignmentTitle?: string;
  studentId?: string | null;
  studentName?: string;
  audioReplays: Record<string, number>;
  timeSpentByQ: Record<string, number>;
  showAllExplanations: boolean;
  expandedExplanations: Record<string, boolean>;
  onToggleExplanation: (questionId: string, nextOpen: boolean) => void;
}

export const PassageSplitReviewBlock: React.FC<PassageSplitReviewBlockProps> = ({
  unit,
  reviewFontPx,
  isPreviewMode,
  assignmentId,
  assignmentTitle,
  studentId,
  studentName,
  audioReplays,
  timeSpentByQ,
  showAllExplanations,
  expandedExplanations,
  onToggleExplanation,
}) => {
  const [mobilePassageCollapsed, setMobilePassageCollapsed] = useState(false);
  const [activeEvidenceQId, setActiveEvidenceQId] = useState<string | null>(null);
  const [scrollPulse, setScrollPulse] = useState(0);

  const activeMarkRef = useRef<HTMLElement | null>(null);
  const questionCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const passages = useMemo(
    () => splitReadingPassages(unit.sharedPassageText),
    [unit.sharedPassageText]
  );

  const correctCount = useMemo(
    () => unit.questions.filter((q) => q.is_correct).length,
    [unit.questions]
  );

  // Đồng bộ highlight khi giáo viên/học sinh bấm "Ẩn tất cả giải thích"
  useEffect(() => {
    if (!showAllExplanations) {
      const anyStillOpen = unit.questions.some(
        (q) => expandedExplanations[q.question_id] === true
      );
      if (!anyStillOpen) {
        setActiveEvidenceQId(null);
      }
    }
  }, [showAllExplanations, expandedExplanations, unit.questions]);

  const activeEvidenceItem = useMemo(() => {
    if (!activeEvidenceQId) return null;
    return unit.questions.find((q) => q.question_id === activeEvidenceQId) ?? null;
  }, [activeEvidenceQId, unit.questions]);

  const activeEvidenceNum = useMemo(() => {
    if (!activeEvidenceItem) return null;
    const idx = unit.questions.findIndex(
      (q) => q.question_id === activeEvidenceItem.question_id
    );
    return extractQuestionNumber(
      activeEvidenceItem,
      (unit.indices[idx] ?? idx) + 1
    );
  }, [activeEvidenceItem, unit.questions, unit.indices]);

  // Tự động cuộn khung đoạn văn bên trái tới vị trí bằng chứng được highlight
  useEffect(() => {
    if (!activeEvidenceQId) return;
    const timer = window.setTimeout(() => {
      activeMarkRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeEvidenceQId, scrollPulse, mobilePassageCollapsed]);

  const focusEvidenceForQuestion = (item: ReviewItem) => {
    if (!item.evidence_sentence?.trim()) return;
    setMobilePassageCollapsed(false);
    setActiveEvidenceQId(item.question_id);
    setScrollPulse((n) => n + 1);
  };

  const handleToggleItemExplain = (item: ReviewItem, currentOpen: boolean) => {
    const nextOpen = !currentOpen;
    onToggleExplanation(item.question_id, nextOpen);

    if (nextOpen && item.evidence_sentence?.trim()) {
      focusEvidenceForQuestion(item);
    } else if (!nextOpen && activeEvidenceQId === item.question_id) {
      // Nếu đóng giải thích câu đang highlight, chuyển sang câu khác trong cụm đang mở (nếu có)
      const fallbackOpen = unit.questions.find(
        (q) =>
          q.question_id !== item.question_id &&
          (expandedExplanations[q.question_id] ?? showAllExplanations) &&
          Boolean(q.evidence_sentence?.trim())
      );
      setActiveEvidenceQId(fallbackOpen ? fallbackOpen.question_id : null);
    }
  };

  const firstMatchedPassageIdx = useMemo(() => {
    if (!activeEvidenceItem?.evidence_sentence) return -1;
    return passages.findIndex((p) =>
      Boolean(findEvidenceRangeInText(p, activeEvidenceItem.evidence_sentence))
    );
  }, [passages, activeEvidenceItem]);

  const clusterBadgeStyle =
    correctCount === unit.questions.length
      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
      : correctCount === 0
        ? 'bg-rose-100 text-rose-900 border-rose-300'
        : 'bg-amber-100 text-amber-900 border-amber-300';

  const clusterTitle =
    unit.startNumber === unit.endNumber
      ? `PART ${unit.part} · Câu ${unit.startNumber}`
      : `PART ${unit.part} · Câu ${unit.startNumber} – ${unit.endNumber}`;

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-5 space-y-4">
      {/* Cluster Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs sm:text-sm font-extrabold tracking-wide">
            <BookOpen className="w-3.5 h-3.5" />
            <span>{clusterTitle}</span>
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold border tabular-nums ${clusterBadgeStyle}`}
          >
            Đúng {correctCount}/{unit.questions.length} câu
          </span>
          {passages.length > 1 ? (
            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-600">
              {passages.length === 2 ? 'Double Passage' : `${passages.length} Passages`}
            </span>
          ) : null}
        </div>

        {/* Quick Jump Anchor Bar when multiple questions in cluster */}
        {unit.questions.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500 mr-0.5 hidden sm:inline">
              Nhảy nhanh:
            </span>
            {unit.questions.map((q, idx) => {
              const qNum = extractQuestionNumber(q, (unit.indices[idx] ?? idx) + 1);
              const isHighlighted = activeEvidenceQId === q.question_id;
              return (
                <button
                  key={q.question_id}
                  type="button"
                  onClick={() => {
                    questionCardRefs.current[q.question_id]?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border tabular-nums transition-colors ${
                    isHighlighted
                      ? 'ring-2 ring-amber-400 '
                      : ''
                  }${
                    q.is_correct
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                      : !q.selected_option
                        ? 'bg-orange-50 text-orange-800 border-orange-300 hover:bg-orange-100'
                        : 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                  }`}
                >
                  <span>{qNum}</span>
                  <span>{q.is_correct ? '✓' : !q.selected_option ? '—' : '✗'}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Split-Screen Grid: Left Sticky Passage (6 cols) | Right Questions (6 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Sticky Independent-Scroll Passage */}
        <div className="lg:col-span-6 lg:sticky lg:top-20">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Đoạn văn Part {unit.part}
                </span>
                {activeEvidenceNum !== null && firstMatchedPassageIdx >= 0 ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                    <MapPin className="w-3 h-3" />
                    <span>Bằng chứng Câu {activeEvidenceNum}</span>
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => setMobilePassageCollapsed((v) => !v)}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700"
              >
                {mobilePassageCollapsed ? (
                  <>
                    <span>Mở rộng đoạn văn</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <span>Thu gọn đoạn văn</span>
                    <ChevronUp className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>

            {!mobilePassageCollapsed ? (
              <div
                style={{ fontSize: reviewFontPx }}
                className="p-4 sm:p-5 max-h-[42vh] lg:max-h-[calc(100vh-7rem)] overflow-y-auto clean-scroll space-y-4"
              >
                {passages.length > 1 ? (
                  passages.map((pText, pIdx) => (
                    <div
                      key={pIdx}
                      className="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2"
                    >
                      <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                        Đoạn văn {pIdx + 1}
                      </div>
                      <div className="text-[1em] leading-relaxed text-slate-900">
                        <LucianSentenceFocus
                          text={pText}
                          highlightSubstring={
                            pIdx === firstMatchedPassageIdx
                              ? activeEvidenceItem?.evidence_sentence
                              : null
                          }
                          activeHighlightRef={
                            pIdx === firstMatchedPassageIdx ? activeMarkRef : undefined
                          }
                          fontSize={reviewFontPx}
                          compactHeader
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-[1em] leading-relaxed text-slate-900">
                    <LucianSentenceFocus
                      text={passages[0] ?? unit.sharedPassageText ?? ''}
                      highlightSubstring={
                        firstMatchedPassageIdx === 0
                          ? activeEvidenceItem?.evidence_sentence
                          : null
                      }
                      activeHighlightRef={
                        firstMatchedPassageIdx === 0 ? activeMarkRef : undefined
                      }
                      fontSize={reviewFontPx}
                      compactHeader
                    />
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* RIGHT COLUMN: Questions & Answers */}
        <div
          style={{ fontSize: reviewFontPx }}
          className="lg:col-span-6 space-y-4"
        >
          {unit.questions.map((item, idx) => {
            const qNum = extractQuestionNumber(item, (unit.indices[idx] ?? idx) + 1);
            const unanswered = !item.selected_option;
            const optionKeys = ['A', 'B', 'C', 'D'] as AnswerOption[];
            const hasExplainContent = Boolean(
              item.explanation?.trim() || item.evidence_sentence?.trim()
            );
            const isExplainOpen =
              expandedExplanations[item.question_id] ?? showAllExplanations;
            const hasMatchedEvidenceInPassage = Boolean(
              item.evidence_sentence?.trim() &&
                passages.some((p) =>
                  Boolean(findEvidenceRangeInText(p, item.evidence_sentence))
                )
            );
            const isEvidenceHighlighted = activeEvidenceQId === item.question_id;

            return (
              <div
                key={item.question_id}
                ref={(el) => {
                  questionCardRefs.current[item.question_id] = el;
                }}
                className={`scroll-mt-24 p-4 sm:p-5 rounded-xl border space-y-3 transition-shadow ${
                  isEvidenceHighlighted ? 'ring-2 ring-amber-400/80 ' : ''
                }${
                  item.is_correct && !item.is_lucky_guess
                    ? 'bg-emerald-50/40 border-emerald-200'
                    : item.is_lucky_guess
                      ? 'bg-amber-50/50 border-amber-200'
                      : 'bg-rose-50/40 border-rose-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[0.88em] font-bold text-slate-900">
                      Câu {qNum} · Part {item.part}
                    </span>
                    <span className="text-[0.75em] text-slate-500">
                      ({item.source_label})
                    </span>
                    {unanswered ? (
                      <span className="px-2 py-0.5 text-[0.72em] font-bold bg-orange-100 text-orange-800 border border-orange-300 rounded-full">
                        Chưa chọn đáp án
                      </span>
                    ) : null}
                    {item.is_lucky_guess ? (
                      <span className="px-2 py-0.5 text-[0.72em] font-bold bg-amber-100 text-amber-900 border border-amber-400 rounded-full">
                        Không chắc / Khoanh đại
                      </span>
                    ) : null}
                    {isPreviewMode ? (
                      <span className="px-2 py-0.5 text-[0.72em] font-medium bg-slate-100 text-slate-600 rounded-full">
                        Nghe lại: {audioReplays[item.question_id] ?? 0}x •{' '}
                        {timeSpentByQ[item.question_id] ?? 0}s
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[0.82em] font-bold">
                    <span className="text-slate-500">
                      Chọn: {item.selected_option ?? '—'} → Đúng: {item.correct_option}
                    </span>
                    {item.is_correct ? (
                      <span className="text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> Đúng
                      </span>
                    ) : unanswered ? (
                      <span className="text-orange-700">Bỏ trống</span>
                    ) : (
                      <span className="text-rose-700 inline-flex items-center gap-1">
                        <XCircle className="w-4 h-4" /> Sai
                      </span>
                    )}
                    <LucianQuestionFeedbackButton
                      compact
                      moduleType="exam"
                      containerId={assignmentId}
                      containerTitle={assignmentTitle || `Bài tập TOEIC (Part ${item.part})`}
                      itemId={item.question_id}
                      itemLabel={`Câu ${qNum} (Part ${item.part})`}
                      studentId={studentId}
                      studentName={studentName}
                      isPreviewMode={isPreviewMode}
                      contextSnapshot={{
                        mode: 'review',
                        part: item.part,
                        questionNumber: qNum,
                        questionText: item.question_text,
                        passageExcerpt: (item.passage_text ?? unit.sharedPassageText ?? '').slice(0, 400),
                        selectedOption: item.selected_option,
                        correctOption: item.correct_option,
                        sourceLabel: item.source_label,
                      }}
                    />
                  </div>
                </div>

                <p className="text-[1em] leading-relaxed text-slate-900 font-medium">
                  {item.question_text}
                </p>

                <div className="space-y-2">
                  {optionKeys.map((key) => {
                    const isSel = item.selected_option === key;
                    const isCorr = item.correct_option === key;
                    let cls = 'bg-white border border-slate-200 text-slate-700';
                    let badge: string | null = null;
                    let icon: React.ReactNode = null;
                    if (isSel && isCorr) {
                      cls =
                        'bg-emerald-50 border-2 border-emerald-500 font-semibold text-emerald-950';
                      badge = 'Em chọn · Đáp án đúng';
                      icon = (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      );
                    } else if (isSel) {
                      cls =
                        'bg-rose-50 border-2 border-rose-500 font-medium text-rose-950';
                      badge = 'Em đã chọn (Sai)';
                      icon = <XCircle className="w-5 h-5 text-rose-600 shrink-0" />;
                    } else if (isCorr) {
                      cls =
                        'bg-emerald-50 border-2 border-emerald-500 font-semibold text-emerald-950';
                      badge = 'Đáp án đúng';
                      icon = (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      );
                    }
                    return (
                      <div
                        key={key}
                        className={`px-3.5 py-2.5 rounded-xl flex items-start justify-between gap-2.5 text-[0.95em] leading-relaxed ${cls}`}
                      >
                        <div className="flex items-start gap-2">
                          {icon}
                          <span>
                            <b className="mr-1.5">({key})</b>
                            {item.options?.[key] ?? ''}
                          </span>
                        </div>
                        {badge ? (
                          <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/80 border border-current text-[11px] font-bold">
                            {badge}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                {hasExplainContent ? (
                  <div className="pt-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleItemExplain(item, isExplainOpen)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                          isExplainOpen
                            ? 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                            : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                      >
                        {isExplainOpen ? (
                          <>
                            <EyeOff className="w-4 h-4" />
                            <span>Ẩn giải thích</span>
                            <ChevronUp className="w-4 h-4" />
                          </>
                        ) : (
                          <>
                            <Eye className="w-4 h-4" />
                            <span>Xem giải thích</span>
                            <ChevronDown className="w-4 h-4" />
                          </>
                        )}
                      </button>

                      {hasMatchedEvidenceInPassage ? (
                        <button
                          type="button"
                          onClick={() => focusEvidenceForQuestion(item)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                            isEvidenceHighlighted
                              ? 'bg-amber-200 text-amber-950 border-amber-400'
                              : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>Tìm bằng chứng trong bài</span>
                        </button>
                      ) : null}
                    </div>

                    {isExplainOpen ? (
                      <div className="space-y-2">
                        {item.explanation ? (
                          <p className="text-[0.9em] leading-relaxed text-slate-800 bg-white p-3.5 rounded-lg border border-slate-200">
                            <b>Giải thích:</b> {item.explanation}
                          </p>
                        ) : null}

                        {item.evidence_sentence ? (
                          <p className="text-[0.9em] leading-relaxed text-slate-800 italic bg-amber-50/80 px-3.5 py-2.5 rounded-lg border border-amber-200/80">
                            <b>Bằng chứng:</b> &ldquo;{item.evidence_sentence}&rdquo;
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
