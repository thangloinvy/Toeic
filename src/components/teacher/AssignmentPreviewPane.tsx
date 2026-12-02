import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Pencil,
  Volume2,
} from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS,
  AssignmentType,
  getChoicesForPart,
} from '../../types';
import { EditableQuestionDraft } from '../../utils/bulkParser';
import {
  extractQuestionNumber,
  groupQuestionsForDisplay,
} from '../../utils/questionGrouping';

interface AssignmentPreviewPaneProps {
  title: string;
  code: string;
  type: AssignmentType;
  timeLimit: number;
  studentName?: string;
  showResultImmediately: boolean;
  questions: EditableQuestionDraft[];
  onEditQuestion: (idx: number) => void;
  onBackToEdit: () => void;
}

export const AssignmentPreviewPane: React.FC<AssignmentPreviewPaneProps> = ({
  title,
  code,
  type,
  timeLimit,
  studentName,
  showResultImmediately,
  questions,
  onEditQuestion,
  onBackToEdit,
}) => {
  const [showAnswerKey, setShowAnswerKey] = useState(true);

  return (
    <div className="space-y-4">
      {/* Top Preview Summary & Answer Key Toggle */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 text-[11px] font-bold bg-blue-100 text-blue-800 rounded-full">
              {ASSIGNMENT_TYPE_LABELS[type]}
            </span>
            <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-white border border-slate-200 text-slate-700 rounded">
              {code || 'CHƯA CÓ MÃ'}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <b>{timeLimit} phút</b>
            </span>
            <span className="text-xs text-slate-600">
              • <b>{questions.length}</b> câu
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900">
            {title.trim() || '(Chưa đặt tên bài tập)'}
          </h3>
          <div className="text-xs text-slate-500">
            Giao cho: <b className="text-slate-700">{studentName || 'Tất cả'}</b> •{' '}
            {showResultImmediately ? 'Hiện đáp án sau khi nộp' : 'Ẩn đáp án sau khi nộp'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAnswerKey((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              showAnswerKey
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {showAnswerKey ? (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>Đang hiện đáp án GV</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>Chế độ học sinh (ẩn đáp án)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {questions.length === 0 ? (
        <div className="py-12 px-4 text-center border border-dashed border-slate-300 rounded-xl bg-white space-y-3">
          <div className="text-sm font-medium text-slate-600">
            Chưa có câu hỏi nào trong đề để xem trước.
          </div>
          <button
            type="button"
            onClick={onBackToEdit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại thêm câu hỏi</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3 max-h-[54vh] overflow-y-auto clean-scroll pr-1">
          {(() => {
            const renderSingleQuestionCard = (
              q: EditableQuestionDraft,
              idx: number,
              hideAudio = false,
              groupMeta?: { pos: number; total: number }
            ) => {
              const visibleChoices = getChoicesForPart(q.part);
              const qNum = extractQuestionNumber(q, idx + 1);
              return (
                <div
                  key={q.id ?? `${q.source_label}-${idx}`}
                  className="p-4 bg-white border border-slate-200 rounded-xl space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 text-xs font-bold bg-slate-900 text-white rounded">
                        Câu {qNum}
                      </span>
                      {groupMeta ? (
                        <span className="text-xs font-medium text-slate-500">
                          (Câu {groupMeta.pos + 1}/{groupMeta.total} trong đoạn nghe)
                        </span>
                      ) : null}
                      <span className="px-2 py-0.5 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded">
                        Part {q.part}
                      </span>
                      <span className="text-xs font-medium text-slate-600">
                        {q.source_label}
                      </span>
                      {q.correct_option_missing ? (
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300 rounded">
                          ⚠️ Chưa chọn đáp án đúng
                        </span>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditQuestion(idx)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Sửa câu này</span>
                    </button>
                  </div>

                  {/* Audio Preview */}
                  {q.audio_url && !hideAudio ? (
                    <div className="p-2.5 rounded-lg bg-blue-50/60 border border-blue-200 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-blue-900">
                        <span className="inline-flex items-center gap-1">
                          <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                          <span>Audio nghe thử</span>
                        </span>
                        <span className="truncate max-w-xs font-mono text-[10px] text-blue-700">
                          {q.audio_url}
                        </span>
                      </div>
                      <audio controls preload="none" src={q.audio_url} className="w-full h-9" />
                    </div>
                  ) : !hideAudio && q.part <= 4 ? (
                    <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      Lưu ý: Câu Listening Part {q.part} hiện chưa có link Audio MP3.
                    </div>
                  ) : null}

                  {/* Passage Preview */}
                  {q.passage_text ? (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                      {q.passage_text}
                    </div>
                  ) : null}

                  {/* Question Stem */}
                  <div className="text-sm font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
                    {q.question_text}
                  </div>

                  {/* Options */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {visibleChoices.map((opt) => {
                      const isCorrect = !q.correct_option_missing && q.correct_option === opt;
                      const highlight = showAnswerKey && isCorrect;
                      return (
                        <div
                          key={opt}
                          className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-xs ${
                            highlight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                              highlight
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {opt}
                          </span>
                          <span className="flex-1 pt-0.5">{q.options[opt]}</span>
                          {highlight ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {/* Explanation & Evidence */}
                  {showAnswerKey && (q.explanation || q.evidence_sentence) ? (
                    <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-200/70 text-xs text-slate-700 space-y-1">
                      {q.explanation ? (
                        <div>
                          <b className="text-emerald-900">Giải thích:</b> {q.explanation}
                        </div>
                      ) : null}
                      {q.evidence_sentence ? (
                        <div>
                          <b className="text-emerald-900">Dẫn chứng:</b>{' '}
                          <span className="italic">{q.evidence_sentence}</span>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            };

            const units = groupQuestionsForDisplay(questions);
            return units.map((unit) => {
              if (unit.kind === 'group') {
                const rangeLabel =
                  unit.startNumber === unit.endNumber
                    ? `Câu ${unit.startNumber}`
                    : `Câu ${unit.startNumber} – ${unit.endNumber}`;
                return (
                  <div
                    key={`grp-${unit.indices[0]}-${unit.sharedAudioUrl ?? 'noaudio'}`}
                    className="p-3.5 rounded-xl bg-blue-50/40 border border-blue-200 space-y-3"
                  >
                    <div className="p-2.5 rounded-lg bg-white border border-blue-200 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-blue-900">
                        <span className="inline-flex items-center gap-1.5">
                          <Volume2 className="w-4 h-4 text-blue-600" />
                          <span>
                            PART {unit.part} · Audio cho {rangeLabel} ({unit.questions.length} câu)
                          </span>
                        </span>
                        {unit.sharedAudioUrl ? (
                          <span className="truncate max-w-xs font-mono text-[10px] text-blue-700">
                            {unit.sharedAudioUrl}
                          </span>
                        ) : null}
                      </div>
                      {unit.sharedAudioUrl ? (
                        <audio controls preload="none" src={unit.sharedAudioUrl} className="w-full h-9" />
                      ) : (
                        <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1">
                          Chưa gắn file Audio cho cụm câu hỏi này.
                        </div>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      {unit.questions.map((gq, offset) =>
                        renderSingleQuestionCard(gq, unit.indices[offset], true, {
                          pos: offset,
                          total: unit.questions.length,
                        })
                      )}
                    </div>
                  </div>
                );
              }
              return renderSingleQuestionCard(unit.questions[0], unit.indices[0], false);
            });
          })()}
        </div>
      )}
    </div>
  );
};
