import React from 'react';
import { BookOpen, Check, Eye, EyeOff, Flame } from 'lucide-react';
import {
  getChoicesForPart,
  type AssignmentRecord,
  type ErrorBankRecord,
  type QuestionRecord,
  type SavedAnswerLoopRange,
} from '../../../types';
import type { GitHubReleaseAsset } from '../../../services/audioUrlService';
import {
  extractCanonicalQuestionCode,
  type buildWorkspaceQuestionLookup,
} from '../../../utils/questionAudioResolver';
import { resolveQuestionAudioUrl } from '../../../utils/audioSourceResolver';
import {
  isPlaceholderListeningQuestionText,
  parsePart2Script,
  resolveListeningScript,
} from '../../../utils/listeningScriptParser';
import { SmartAnswerLoopAudioPlayer } from '../../ui/SmartAnswerLoopAudioPlayer';
import { Modal } from '../../ui/Modal';
import type { ClassHotspotGroup } from './errorBankTabTypes';

export interface AnonymousProjectionModalProps {
  projectionHotspot: ClassHotspotGroup | null;
  onClose: () => void;
  showAnswer: boolean;
  onToggleShowAnswer: () => void;
  assignments: AssignmentRecord[];
  questions: QuestionRecord[];
  workspaceQuestionLookup: ReturnType<typeof buildWorkspaceQuestionLookup>;
  githubAssets: GitHubReleaseAsset[];
  onSaveAnswerLoopRange: (
    item: ErrorBankRecord,
    range: SavedAnswerLoopRange | null
  ) => Promise<void>;
}

export const AnonymousProjectionModal: React.FC<AnonymousProjectionModalProps> = ({
  projectionHotspot,
  onClose,
  showAnswer,
  onToggleShowAnswer,
  assignments,
  questions,
  workspaceQuestionLookup,
  githubAssets,
  onSaveAnswerLoopRange,
}) => {
  return (
    <Modal
      open={Boolean(projectionHotspot)}
      onClose={onClose}
      title={`Chiếu chữa chung trên lớp · Part ${projectionHotspot?.part ?? ''}`}
      subtitle={
        projectionHotspot
          ? `${projectionHotspot.sourceLabel} (Chế độ ẩn danh học sinh — chữ lớn dễ trình chiếu)`
          : undefined
      }
      maxWidthClass="max-w-3xl"
    >
      {projectionHotspot ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-fc-divider">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25">
              <Flame className="w-3.5 h-3.5" />
              <span>
                Câu hỏi cần thảo luận ({projectionHotspot.uniqueStudents.length} bạn mắc bẫy
                {projectionHotspot.topWrongOption
                  ? ` · nhiều nhất chọn (${projectionHotspot.topWrongOption})`
                  : ''}
                )
              </span>
            </span>

            <button
              type="button"
              onClick={onToggleShowAnswer}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                showAnswer
                  ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                  : 'bg-white text-fc-text border-fc-control hover:bg-[var(--fc-study-workspace)]'
              }`}
            >
              {showAnswer ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Ẩn đáp án</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Hiện đáp án &amp; Giải thích</span>
                </>
              )}
            </button>
          </div>

          {projectionHotspot.passageText ? (
            <div className="rounded-xl bg-[var(--fc-ui-paper)] border border-[var(--fc-ui-divider)] p-4 text-base leading-relaxed text-fc-text whitespace-pre-line max-h-60 overflow-y-auto clean-scroll">
              <div className="text-xs font-extrabold uppercase text-[var(--fc-ui-primary)] mb-1 flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Ngữ cảnh / Đoạn văn</span>
              </div>
              {projectionHotspot.passageText}
            </div>
          ) : null}

          {(() => {
            const p2 =
              projectionHotspot.part === 2
                ? parsePart2Script(
                    resolveListeningScript({
                      part: projectionHotspot.part,
                      question_text: projectionHotspot.questionText,
                      passage_text: projectionHotspot.passageText,
                      audio_script: projectionHotspot.audioScript,
                      audio_url: projectionHotspot.audioUrl,
                      explanation: projectionHotspot.explanation,
                      options: projectionHotspot.options,
                    }).script
                  )
                : null;
            const stemText =
              projectionHotspot.part === 2 && p2?.promptText
                ? p2.promptText
                : !isPlaceholderListeningQuestionText(projectionHotspot.questionText)
                  ? projectionHotspot.questionText
                  : 'Nghe và chọn phương án chính xác nhất:';

            const projRep = projectionHotspot.items[0];
            const projResolvedAudioUrl =
              projectionHotspot.part <= 4
                ? resolveQuestionAudioUrl(
                    {
                      id: projRep?.id,
                      question_id: projectionHotspot.questionId,
                      assignment_id: projRep?.assignment_id,
                      group_id: projRep?.group_id,
                      part: projectionHotspot.part,
                      source_label: projectionHotspot.sourceLabel,
                      question_text: projectionHotspot.questionText,
                      audio_url: projectionHotspot.audioUrl,
                      audio_script: projectionHotspot.audioScript,
                    },
                    assignments,
                    {
                      allQuestions: questions,
                      workspaceLookup: workspaceQuestionLookup,
                      githubAssets,
                    }
                  )
                : null;
            const projCanonical = extractCanonicalQuestionCode(
              projectionHotspot.sourceLabel,
              projectionHotspot.questionText,
              projResolvedAudioUrl
            );

            return (
              <>
                {projectionHotspot.part <= 4 && projResolvedAudioUrl ? (
                  <SmartAnswerLoopAudioPlayer
                    src={projResolvedAudioUrl}
                    part={projectionHotspot.part}
                    audioScript={projectionHotspot.audioScript}
                    options={projectionHotspot.options}
                    correctOption={projectionHotspot.correctOption}
                    selectedOption={projectionHotspot.topWrongOption}
                    explanation={projectionHotspot.explanation}
                    evidenceSentence={projectionHotspot.evidenceSentence}
                    diagnosticEvidence={projRep?.diagnostic_evidence}
                    questionId={projectionHotspot.questionId}
                    errorItemId={projRep?.id ?? null}
                    canonicalCode={projCanonical.fullCode ?? projCanonical.testCode ?? null}
                    isCoSittingMode={!showAnswer}
                    label="Trình nghe chữa bài trên lớp (hỗ trợ lặp A–B)"
                    compact
                    onSaveLoopRange={
                      projRep ? (range) => onSaveAnswerLoopRange(projRep, range) : undefined
                    }
                  />
                ) : null}
                <div className="text-lg sm:text-xl font-bold text-[var(--fc-ui-text)] leading-relaxed">
                  {stemText}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {getChoicesForPart(projectionHotspot.part).map((opt) => {
                    const optText =
                      projectionHotspot.part === 2 && opt !== 'D' && p2?.responses[opt]
                        ? p2.responses[opt]
                        : projectionHotspot.options[opt];
                    const isCor = showAnswer && opt === projectionHotspot.correctOption;
                    return (
                      <div
                        key={opt}
                        className={`rounded-xl border px-4 py-3 text-base sm:text-lg leading-relaxed ${
                          isCor
                            ? 'bg-[var(--fc-study-success-bg)] border-2 border-[var(--fc-study-success)] text-[var(--fc-study-success-ink)] font-bold'
                            : 'bg-white border-[var(--fc-ui-divider)] text-fc-text'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span>
                            <b className="mr-1.5">({opt})</b>
                            {optText || `Phương án ${opt}`}
                          </span>
                          {isCor ? <Check className="w-5 h-5 shrink-0 mt-0.5" /> : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}

          {showAnswer && projectionHotspot.explanation ? (
            <div className="rounded-xl bg-[var(--fc-study-success-bg)]/70 border border-[var(--fc-study-success)]/25 p-4 text-sm sm:text-base leading-relaxed text-[var(--fc-study-success-ink)] whitespace-pre-line">
              <b>Giải thích chuẩn:</b> {projectionHotspot.explanation}
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
};
