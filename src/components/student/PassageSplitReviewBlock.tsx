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
import { StudentSubmissionResult } from '../../types';
import { findEvidenceRangeInText } from '../../utils/evidenceHighlight';
import { shouldReduceMotion } from '../../utils/studentDisplayPrefs';
import {
  QuestionDisplayUnit,
  extractQuestionNumber,
  splitReadingPassages,
} from '../../utils/questionGrouping';
import { FcQuestionFeedbackButton, FcSentenceFocus } from '../ui/patterns';
import { ExamReviewChoices } from './ExamReviewChoices';
import { reviewAnswerText } from './examResultReview';

type ReviewItem = StudentSubmissionResult['review_items'][number];

interface PassageSplitReviewBlockProps {
  unit: QuestionDisplayUnit<ReviewItem>;
  reviewFontPx: string;
  assignmentId?: string;
  assignmentTitle?: string;
  studentId?: string | null;
  studentName?: string;
  showAllExplanations: boolean;
  expandedExplanations: Record<string, boolean>;
  onToggleExplanation: (questionId: string, nextOpen: boolean) => void;
}

export const PassageSplitReviewBlock: React.FC<PassageSplitReviewBlockProps> = ({
  unit,
  reviewFontPx,
  assignmentId,
  assignmentTitle,
  studentId,
  studentName,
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
        behavior: shouldReduceMotion() ? 'instant' : 'smooth',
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
      ? 'bg-fc-success-bg text-fc-success-ink border-fc-success/30'
      : correctCount === 0
        ? 'bg-fc-error-bg text-fc-error border-fc-error/30'
        : 'bg-fc-pending-bg text-fc-pending border-fc-pending/30';

  const clusterTitle =
    unit.startNumber === unit.endNumber
      ? `PART ${unit.part} · Câu ${unit.startNumber}`
      : `PART ${unit.part} · Câu ${unit.startNumber} – ${unit.endNumber}`;

  return (
    <div className="exercise-section space-y-4">
      {/* Cluster Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-fc-divider/80">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-fc-primary text-white text-xs sm:text-sm font-extrabold tracking-wide">
            <BookOpen className="w-3.5 h-3.5" />
            <span>{clusterTitle}</span>
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold border tabular-nums ${clusterBadgeStyle}`}
          >
            Đúng {correctCount}/{unit.questions.length} câu
          </span>
          {passages.length > 1 ? (
            <span className="px-2 py-0.5 rounded-full bg-white border border-fc-divider text-xs font-semibold text-fc-muted">
              {passages.length === 2 ? 'Double Passage' : `${passages.length} Passages`}
            </span>
          ) : null}
        </div>

        {/* Quick Jump Anchor Bar when multiple questions in cluster */}
        {unit.questions.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-fc-muted mr-0.5 hidden sm:inline">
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
                      behavior: shouldReduceMotion() ? 'instant' : 'smooth',
                      block: 'start',
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border tabular-nums transition-colors ${
                    isHighlighted
                      ? 'ring-2 ring-fc-pending '
                      : ''
                  }${
                    q.is_correct
                      ? 'bg-fc-success-bg text-fc-success-ink border-fc-success/30 hover:bg-fc-success-bg'
                      : !reviewAnswerText(q)
                        ? 'bg-fc-pending-bg text-fc-pending border-fc-pending/30 hover:bg-fc-pending-bg'
                        : 'bg-fc-error-bg text-fc-error border-fc-error/30 hover:bg-fc-error-bg'
                  }`}
                >
                  <span>{qNum}</span>
                  <span>{q.is_correct ? '✓' : !reviewAnswerText(q) ? '—' : '✗'}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Split-Screen Grid: Left Sticky Passage (6 cols) | Right Questions (6 cols) */}
      <div className="grid grid-cols-1 exercise-spread lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: Sticky Independent-Scroll Passage */}
        <div className="lg:col-span-6 lg:sticky lg:top-20">
          <div className="exercise-prompt overflow-hidden">
            <div className="px-4 py-2.5 bg-fc-workspace border-b border-fc-divider flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-fc-muted">
                  Đoạn văn Part {unit.part}
                </span>
                {activeEvidenceNum !== null && firstMatchedPassageIdx >= 0 ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-pending-bg text-fc-pending border border-fc-pending/30 text-[11px] font-bold">
                    <MapPin className="w-3 h-3" />
                    <span>Bằng chứng Câu {activeEvidenceNum}</span>
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => setMobilePassageCollapsed((v) => !v)}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-fc-divider text-xs font-semibold text-fc-text"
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
                      className="p-4 rounded-xl bg-fc-workspace/70 border border-fc-divider space-y-2"
                    >
                      <div className="text-xs font-extrabold uppercase tracking-wider text-fc-hover">
                        Đoạn văn {pIdx + 1}
                      </div>
                      <div className="text-[1em] leading-relaxed text-fc-text">
                        <FcSentenceFocus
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
                  <div className="text-[1em] leading-relaxed text-fc-text">
                    <FcSentenceFocus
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
            const answerText = reviewAnswerText(item);
            const unanswered = !answerText;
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
                data-review-question={item.question_id}
                tabIndex={-1}
                role="group"
                aria-label={`Câu ${qNum} · Part ${item.part}`}
                ref={(el) => {
                  questionCardRefs.current[item.question_id] = el;
                }}
                className={`exercise-question space-y-3 ${isEvidenceHighlighted ? 'ring-2 ring-fc-pending/80' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[0.88em] font-bold text-fc-text">
                      Câu {qNum} · Part {item.part}
                    </span>
                    <span className="text-[0.75em] text-fc-muted">
                      ({item.source_label})
                    </span>
                    {unanswered ? (
                      <span className="px-2 py-0.5 text-[0.72em] font-bold bg-fc-pending-bg text-fc-pending border border-fc-pending/30 rounded-full">
                        Chưa chọn đáp án
                      </span>
                    ) : null}
                    {item.is_lucky_guess ? (
                      <span className="px-2 py-0.5 text-[0.72em] font-bold bg-fc-pending-bg text-fc-pending border border-fc-pending rounded-full">
                        Chưa chắc
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[0.82em] font-bold">
                    <span className="text-fc-muted">
                      Trả lời: {answerText || '—'} → Đáp án: {item.accepted_answers?.join(' / ') || item.correct_option || '—'}
                    </span>
                    {item.is_correct ? (
                      <span className="text-fc-success-ink inline-flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> Đúng
                      </span>
                    ) : unanswered ? (
                      <span className="text-fc-pending">Bỏ trống</span>
                    ) : (
                      <span className="text-fc-error inline-flex items-center gap-1">
                        <XCircle className="w-4 h-4" /> Sai
                      </span>
                    )}
                    <FcQuestionFeedbackButton
                      compact
                      moduleType="exam"
                      containerId={assignmentId}
                      containerTitle={assignmentTitle || `Bài tập TOEIC (Part ${item.part})`}
                      itemId={item.question_id}
                      itemLabel={`Câu ${qNum} (Part ${item.part})`}
                      studentId={studentId}
                      studentName={studentName}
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

                <p className="text-[1em] leading-relaxed text-fc-text font-medium">
                  {item.question_text}
                </p>

                <ExamReviewChoices item={item} />

                {hasExplainContent ? (
                  <div className="pt-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleItemExplain(item, isExplainOpen)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                          isExplainOpen
                            ? 'bg-fc-workspace text-fc-text border-fc-control hover:bg-fc-divider'
                            : 'bg-white text-fc-hover border-fc-selected-border hover:bg-fc-selected'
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
                              ? 'bg-fc-pending-bg text-fc-pending border-fc-pending'
                              : 'bg-fc-pending-bg text-fc-pending border-fc-pending/30 hover:bg-fc-pending-bg'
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
                          <p className="text-[0.9em] leading-relaxed text-fc-text bg-white p-3.5 rounded-lg border border-fc-divider">
                            <b>Giải thích:</b> {item.explanation}
                          </p>
                        ) : null}

                        {item.evidence_sentence ? (
                          <p className="text-[0.9em] leading-relaxed text-fc-text italic bg-fc-pending-bg/80 px-3.5 py-2.5 rounded-lg border border-fc-pending/80">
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
