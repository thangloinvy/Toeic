import React, { useState } from 'react';
import {
  AlertTriangle,
  BookPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Eye,
  Flag,
  Highlighter,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  getTagShortLabel,
  getTagsForPart,
  normalizeLegacyTag,
} from '../../constants/errorTaxonomy';
import {
  ChunkType,
  ErrorBankRecord,
  ErrorTag,
  getChoicesForPart,
  VisualChunkSpan,
} from '../../types';
import { CHUNK_PALETTE, upsertChunkSpan } from '../../utils/chunking';
import { AnalyzedAnswerRow } from '../../utils/reporting';
import { ActiveChunkTool, VisualChunkText } from '../practice/VisualChunkText';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';

interface LiveReviewOverlayProps {
  rows: AnalyzedAnswerRow[];
  initialIndex?: number;
  onClose: () => void;
  onUpdateChunks: (errorBankId: string, chunks: VisualChunkSpan[]) => void;
  onToggleErrorTag: (row: AnalyzedAnswerRow, tag: ErrorTag) => void;
  onRequestQuickVocab?: (draft: QuickAddVocabDraft) => void;
}

export const LiveReviewOverlay: React.FC<LiveReviewOverlayProps> = ({
  rows,
  initialIndex = 0,
  onClose,
  onUpdateChunks,
  onToggleErrorTag,
  onRequestQuickVocab,
}) => {
  const [idx, setIdx] = useState(initialIndex);
  const [chunkingOn, setChunkingOn] = useState(false);
  const [vocabMode, setVocabMode] = useState(false);
  const [activeTool, setActiveTool] = useState<ActiveChunkTool>('subject');
  const [revealState, setRevealState] = useState<
    Record<string, { answer: boolean; explanation: boolean; evidence: boolean }>
  >({});

  // Local fallback chunks for questions that weren't in errorBank (e.g., correct questions)
  const [ephemeralChunks, setEphemeralChunks] = useState<Record<string, VisualChunkSpan[]>>({});

  const current = rows[idx];
  if (!current) return null;

  const q = current.question;
  const ans = current.answer;
  const eb: ErrorBankRecord | undefined = current.errorItem;
  const spans = eb ? eb.visual_chunks : ephemeralChunks[q.id] ?? [];

  const rev = revealState[q.id] ?? { answer: false, explanation: false, evidence: false };
  const patchReveal = (patch: Partial<typeof rev>) => {
    setRevealState((prev) => ({
      ...prev,
      [q.id]: { ...(prev[q.id] ?? { answer: false, explanation: false, evidence: false }), ...patch },
    }));
  };

  const handleAddChunk = (spanWithoutId: Omit<VisualChunkSpan, 'id'>) => {
    const next = upsertChunkSpan(spans, {
      ...spanWithoutId,
      id: `vc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    });
    if (eb) onUpdateChunks(eb.id, next);
    else setEphemeralChunks((p) => ({ ...p, [q.id]: next }));
  };

  const handleRemoveChunk = (spanId: string) => {
    const next = spans.filter((s) => s.id !== spanId);
    if (eb) onUpdateChunks(eb.id, next);
    else setEphemeralChunks((p) => ({ ...p, [q.id]: next }));
  };

  const handleClearChunks = () => {
    if (eb) onUpdateChunks(eb.id, []);
    else setEphemeralChunks((p) => ({ ...p, [q.id]: [] }));
  };

  const hasPassage = Boolean(q.passage_text);

  return (
    <div className="fixed inset-0 z-50 bg-slate-50 flex flex-col overflow-hidden no-print">
      {/* Top Bar */}
      <div className="bg-white border-b border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
          >
            <X className="w-4 h-4" />
            <span>Thoát trình chiếu</span>
          </button>
          <div>
            <div className="text-sm font-bold text-slate-900">
              Chế độ Chữa bài 1-1 — Câu {idx + 1} / {rows.length} (Part {q.part})
            </div>
            <div className="text-xs text-slate-500">{q.source_label}</div>
          </div>
        </div>

        {/* Telemetry Summary Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {q.part >= 5 && ans.time_spent_seconds > 0 ? (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border tabular-nums ${
                current.isSlowPart5 || current.isRushedPart5
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{ans.time_spent_seconds} giây</span>
            </span>
          ) : null}
          {ans.is_lucky_guess ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-300">
              <Flag className="w-3 h-3" /> HS tích Khoanh đại
            </span>
          ) : null}
          {current.switchedCorrectToWrong ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
              <AlertTriangle className="w-3 h-3" /> Đổi Đúng ({ans.initial_option}) → Sai ({ans.selected_option})
            </span>
          ) : null}
        </div>
      </div>

      {/* Visual Chunking Toolbar */}
      <div className="bg-white border-b border-slate-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setChunkingOn((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              chunkingOn
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
          >
            <Highlighter className="w-3.5 h-3.5" />
            <span>Visual Chunking: {chunkingOn ? 'BẬT' : 'TẮT'}</span>
          </button>

          {chunkingOn ? (
            <>
              <div className="h-5 w-px bg-slate-200" />
              {(['subject', 'verb', 'distractor', 'evidence'] as ChunkType[]).map((cType) => {
                const meta = CHUNK_PALETTE[cType];
                const active = !vocabMode && activeTool === cType;
                return (
                  <button
                    key={cType}
                    type="button"
                    onClick={() => {
                      setVocabMode(false);
                      setActiveTool(cType);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                      active
                        ? `${meta.badgeClass} ring-2 ring-offset-1 ring-slate-400 font-semibold`
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${meta.dotColor}`} />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setVocabMode(false);
                  setActiveTool('eraser');
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                  !vocabMode && activeTool === 'eraser'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Tẩy</span>
              </button>
              {onRequestQuickVocab ? (
                <button
                  type="button"
                  onClick={() => setVocabMode((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                    vocabMode
                      ? 'bg-blue-600 text-white border-blue-600 ring-2 ring-offset-1 ring-blue-300'
                      : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                  }`}
                  title="Tô đen từ/cụm từ để lưu vào Bộ từ vựng"
                >
                  <BookPlus className="w-3.5 h-3.5" />
                  <span>+ Lưu từ vựng</span>
                </button>
              ) : null}
              {spans.length > 0 ? (
                <button
                  type="button"
                  onClick={handleClearChunks}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                  title="Xóa hết tô màu"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </>
          ) : null}
        </div>
        <span className="text-xs text-slate-500">
          {chunkingOn
            ? 'Bôi đen cụm từ trên câu hỏi hoặc đoạn văn để tô màu trực tiếp'
            : 'Bấm BẬT Visual Chunking để gạch tách cụm S–V–O khi giảng bài'}
        </span>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto clean-scroll p-5">
        <HighlightVocabContainer
          enabled={Boolean(onRequestQuickVocab) && (!chunkingOn || vocabMode)}
          onRequestQuickAdd={(draft) => onRequestQuickVocab?.(draft)}
          className={`max-w-[1360px] mx-auto ${
            hasPassage ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start' : 'max-w-3xl'
          }`}
        >
          {hasPassage ? (
            <div
              data-vocab-source={q.source_label}
              className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 lg:max-h-[calc(100vh-230px)] lg:overflow-y-auto clean-scroll"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Đoạn văn Part {q.part}
              </div>
              <VisualChunkText
                text={q.passage_text ?? ''}
                target="passage"
                spans={spans}
                enabled={chunkingOn}
                activeTool={vocabMode ? null : activeTool}
                onAddSpan={handleAddChunk}
                onRemoveSpan={handleRemoveChunk}
                className="text-[15px] leading-7 text-slate-800"
              />
            </div>
          ) : null}

          <div
            data-vocab-source={q.source_label}
            className={`${
              hasPassage ? 'lg:col-span-6' : ''
            } bg-white border border-slate-200 rounded-2xl p-6 space-y-5`}
          >
            {/* Question */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <VisualChunkText
                text={q.question_text}
                target="question"
                spans={spans}
                enabled={chunkingOn}
                activeTool={vocabMode ? null : activeTool}
                onAddSpan={handleAddChunk}
                onRemoveSpan={handleRemoveChunk}
                className="text-base font-medium leading-7 text-slate-900"
              />
            </div>

            {/* Options */}
            <div className="space-y-2">
              {getChoicesForPart(q.part).map((opt) => {
                const isSelected = ans.selected_option === opt;
                const isCorrect = q.correct_option === opt;
                let cls = 'bg-white border-slate-200 text-slate-800';
                if (rev.answer) {
                  if (isCorrect) cls = 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold';
                  else if (isSelected && !isCorrect) cls = 'bg-rose-50 border-rose-300 text-rose-900';
                } else if (isSelected) {
                  cls = 'bg-blue-50 border-blue-400 text-blue-950 font-medium';
                }

                return (
                  <div
                    key={opt}
                    className={`px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-sm ${cls}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs font-bold">
                        {opt}
                      </span>
                      <span>{q.options[opt]}</span>
                    </div>
                    {isSelected ? (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/80 border border-slate-200">
                        HS chọn
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Step-by-step On-Click Reveal */}
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => patchReveal({ answer: !rev.answer })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    rev.answer
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>1. {rev.answer ? 'Ẩn' : 'Hiện'} đáp án đúng</span>
                </button>
                <button
                  type="button"
                  onClick={() => patchReveal({ explanation: !rev.explanation })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    rev.explanation
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>2. {rev.explanation ? 'Ẩn' : 'Hiện'} giải thích</span>
                </button>
                {q.evidence_sentence ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !rev.evidence;
                      patchReveal({ evidence: next });
                      if (next) setChunkingOn(true);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      rev.evidence
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Highlighter className="w-3.5 h-3.5" />
                    <span>3. {rev.evidence ? 'Ẩn' : 'Hiện'} câu bằng chứng</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    if (rev.answer && rev.explanation) {
                      patchReveal({ answer: false, explanation: false, evidence: false });
                    } else {
                      patchReveal({ answer: true, explanation: true, evidence: true });
                      setChunkingOn(true);
                    }
                  }}
                  className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{rev.answer && rev.explanation ? 'Thu gọn' : 'Hiện tất cả'}</span>
                </button>
              </div>

              {rev.explanation ? (
                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-sm text-slate-800 leading-relaxed">
                  <b>Giải thích:</b> {q.explanation || 'Chưa có giải thích.'}
                </div>
              ) : null}

              {rev.evidence && q.evidence_sentence ? (
                <div className="p-3 rounded-xl bg-yellow-50 border border-yellow-300 text-xs text-yellow-950">
                  <b>Câu bằng chứng:</b> "{q.evidence_sentence}"
                </div>
              ) : null}

              {/* Inline Tagging if linked in Error Bank */}
              {eb ? (
                <div className="pt-2">
                  <div className="text-xs font-semibold text-slate-600 mb-1.5">
                    Gắn nhanh nhãn lỗi vào Kho Câu yếu:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {getTagsForPart(q.part).map((meta) => {
                      const active = eb.error_tags.some(
                        (t) => normalizeLegacyTag(t, q.part) === meta.id
                      );
                      return (
                        <button
                          key={meta.id}
                          type="button"
                          onClick={() => onToggleErrorTag(current, meta.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {getTagShortLabel(meta.id)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </HighlightVocabContainer>
      </div>

      {/* Footer Nav */}
      <div className="bg-white border-t border-slate-200 px-5 py-3 flex items-center justify-between">
        <button
          type="button"
          disabled={idx === 0}
          onClick={() => setIdx((i) => Math.max(0, i - 1))}
          className="inline-flex items-center gap-1 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Câu trước</span>
        </button>

        <div className="flex items-center gap-1.5">
          {rows.map((r, i) => (
            <button
              key={r.question.id}
              type="button"
              onClick={() => setIdx(i)}
              className={`w-7 h-7 rounded-md text-xs font-bold border ${
                i === idx
                  ? 'bg-slate-900 text-white border-slate-900'
                  : !r.answer.is_correct
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : r.answer.is_lucky_guess
                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {i + 1}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={idx >= rows.length - 1}
          onClick={() => setIdx((i) => Math.min(rows.length - 1, i + 1))}
          className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40"
        >
          <span>Câu tiếp</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
