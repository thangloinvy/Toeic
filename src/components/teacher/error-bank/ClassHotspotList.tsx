import React from 'react';
import { Flame, Search } from 'lucide-react';
import { type GitHubReleaseAsset } from '../../../services/audioUrlService';
import { extractCanonicalQuestionCode, resolveQuestionRealAudioAndScript } from '../../../utils/questionAudioResolver';
import { AssignmentRecord, ErrorBankRecord, QuestionRecord, SavedAnswerLoopRange, StudentRecord, ToeicPart } from '../../../types';
import { resolveQuestionAudioUrl } from '../../../utils/audioSourceResolver';
import { resolveListeningScript } from '../../../utils/listeningScriptParser';
import { GradingQuestionOptionsPanel } from '../GradingQuestionOptionsPanel';
import { ClassHotspotCard } from './ClassHotspotCard';
import { type ClassHotspotGroup } from './errorBankTabTypes';
import type { WorkspaceQuestionLookup } from '../../../utils/questionAudioResolver';

interface ClassHotspotListProps {
  classHotspots: ClassHotspotGroup[];
  scopedStudents: StudentRecord[];
  multiStudentHotspotsCount: number;
  hotspotMultiOnly: boolean;
  setHotspotMultiOnly: React.Dispatch<React.SetStateAction<boolean>>;
  search: string;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  setPartFilter: React.Dispatch<React.SetStateAction<"all" | ToeicPart>>;
  partFilter: "all" | ToeicPart;
  visibleClassHotspots: ClassHotspotGroup[];
  workspaceQuestionLookup: WorkspaceQuestionLookup;
  githubAssets: GitHubReleaseAsset[];
  assignments: AssignmentRecord[];
  questions: QuestionRecord[];
  openDetailById: Record<string, boolean>;
  openKeyEditorById: Record<string, boolean>;
  setOpenDetailById: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setOpenKeyEditorById: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setProjectionShowAnswer: React.Dispatch<React.SetStateAction<boolean>>;
  setProjectionHotspot: React.Dispatch<React.SetStateAction<ClassHotspotGroup | null>>;
  handleBuildHotspotDrill: (hotspot: ClassHotspotGroup) => void;
  resolveLinkedQuestion: (item: ErrorBankRecord) => QuestionRecord | undefined;
  isCoSittingMode: boolean;
  handleSaveAnswerLoopRange: (item: ErrorBankRecord, range: SavedAnswerLoopRange | null) => Promise<void>;
  handleChangeErrorCorrectOption: (item: ErrorBankRecord, newKey: string, opts?: { isTextEntry?: boolean | undefined; acceptedAnswersInput?: string | undefined; editorStateKey?: string | undefined; } | undefined) => Promise<void>;
}

export function ClassHotspotList({ classHotspots, scopedStudents, multiStudentHotspotsCount, hotspotMultiOnly, setHotspotMultiOnly,
  search, setSearch, setPartFilter, partFilter, visibleClassHotspots, workspaceQuestionLookup,
  githubAssets, assignments, questions, openDetailById, openKeyEditorById, setOpenDetailById,
  setOpenKeyEditorById, setProjectionShowAnswer, setProjectionHotspot, handleBuildHotspotDrill,
  resolveLinkedQuestion, isCoSittingMode, handleSaveAnswerLoopRange, handleChangeErrorCorrectOption }: ClassHotspotListProps) {
  return (
    <div className="space-y-4">
      <div className="bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-extrabold text-[var(--fc-ui-text)] inline-flex items-center gap-2">
              <Flame className="w-4 h-4 text-[var(--fc-study-error)] shrink-0" />
              <span>Điểm nóng theo lớp</span>
            </h2>
            <p className="text-xs text-fc-muted leading-relaxed">
              Gom các câu mà nhiều học viên cùng sai, cho biết các bạn đã chọn đáp án nào để
              chữa chung đúng chỗ. Hiện có{' '}
              <b className="tabular-nums">{classHotspots.length}</b> câu từ{' '}
              <b className="tabular-nums">{scopedStudents.length}</b> học viên,{' '}
              <b className="tabular-nums text-[var(--fc-study-error)]">{multiStudentHotspotsCount}</b> câu có từ 2
              bạn cùng sai.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-fc-text cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hotspotMultiOnly}
              onChange={(e) => setHotspotMultiOnly(e.target.checked)}
              className="rounded border-fc-control text-[var(--fc-ui-primary)]"
            />
            <span>Chỉ hiện câu từ 2 bạn trở lên cùng sai</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-fc-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm câu điểm nóng..."
              className="pl-8 pr-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Lọc theo Part">
            <button
              type="button"
              onClick={() => setPartFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                partFilter === 'all'
                  ? 'bg-fc-rail text-white border-fc-rail'
                  : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
              }`}
            >
              Tất cả Part
            </button>
            {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPartFilter(p)}
                className={`px-2 py-1 rounded-lg text-xs font-bold border ${
                  partFilter === p
                    ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)]'
                    : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
                }`}
              >
                P{p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {visibleClassHotspots.length === 0 ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-fc-muted space-y-2">
          <p className="font-semibold text-fc-text">
            {classHotspots.length === 0
              ? 'Chưa ghi nhận điểm nóng câu sai chung nào trong lớp / hệ học đang chọn.'
              : 'Không có câu nào có từ 2 bạn trở lên cùng sai.'}
          </p>
          {hotspotMultiOnly && classHotspots.length > 0 ? (
            <button
              type="button"
              onClick={() => setHotspotMultiOnly(false)}
              className="text-xs font-bold text-[var(--fc-ui-primary)] hover:underline"
            >
              Hiện cả các câu mới 1 bạn sai ({classHotspots.length})
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleClassHotspots.map((hotspot, hIdx) => {
            const crossHotspotMedia =
              hotspot.part <= 4
                ? resolveQuestionRealAudioAndScript(
                    {
                      id: hotspot.items[0]?.id,
                      question_id: hotspot.questionId,
                      part: hotspot.part,
                      source_label: hotspot.sourceLabel,
                      question_text: hotspot.questionText,
                      audio_url: hotspot.audioUrl,
                      audio_script: hotspot.audioScript,
                    },
                    workspaceQuestionLookup,
                    githubAssets
                  )
                : null;
            const repHotspotItem = hotspot.items[0];
            const resolvedTier4HotspotAudio =
              hotspot.part <= 4
                ? resolveQuestionAudioUrl(
                    {
                      id: repHotspotItem?.id,
                      question_id: hotspot.questionId,
                      assignment_id: repHotspotItem?.assignment_id,
                      group_id: repHotspotItem?.group_id,
                      part: hotspot.part,
                      source_label: hotspot.sourceLabel,
                      question_text: hotspot.questionText,
                      audio_url: crossHotspotMedia?.audioUrl ?? hotspot.audioUrl,
                      audio_script: hotspot.audioScript,
                    },
                    assignments,
                    {
                      allQuestions: questions,
                      workspaceLookup: workspaceQuestionLookup,
                      githubAssets,
                    }
                  )
                : null;
            const hotspotAudioUrl =
              resolvedTier4HotspotAudio ??
              crossHotspotMedia?.audioUrl ??
              hotspot.audioUrl ??
              null;
            const hotspotRawScript =
              hotspot.audioScript?.trim() ||
              crossHotspotMedia?.inheritedScript ||
              null;
            const resolved =
              hotspot.part <= 4
                ? resolveListeningScript({
                    part: hotspot.part,
                    question_text: hotspot.questionText,
                    passage_text: hotspot.passageText,
                    audio_script: hotspotRawScript,
                    audio_url: hotspotAudioUrl,
                    explanation: hotspot.explanation,
                    options: hotspot.options,
                  })
                : { script: '', source: 'none' as const };

            return (
              <ClassHotspotCard
                key={hotspot.key}
                rank={hIdx + 1}
                hotspot={hotspot}
                picks={hotspot.uniqueStudents.map((u) => ({
                  student: u.student,
                  info: u.pickInfo,
                  wrongCount: u.wrongCount,
                }))}
                classSize={scopedStudents.length}
                expanded={Boolean(openDetailById[hotspot.key])}
                keyEditorOpen={Boolean(openKeyEditorById[hotspot.key])}
                onToggleExpanded={() =>
                  setOpenDetailById((prev) => {
                    const nextOpen = !(prev[hotspot.key] || openKeyEditorById[hotspot.key]);
                    if (!nextOpen) {
                      setOpenKeyEditorById((k) => ({ ...k, [hotspot.key]: false }));
                    }
                    return { ...prev, [hotspot.key]: nextOpen };
                  })
                }
                onToggleKeyEditor={() =>
                  setOpenKeyEditorById((prev) => ({
                    ...prev,
                    [hotspot.key]: !prev[hotspot.key],
                  }))
                }
                onProject={() => {
                  setProjectionShowAnswer(false);
                  setProjectionHotspot(hotspot);
                }}
                onBuildDrill={() => handleBuildHotspotDrill(hotspot)}
              >
                {(() => {
                  const repItem = hotspot.items[0];
                  const linkedHotspotQ = repItem ? resolveLinkedQuestion(repItem) : undefined;
                  const hotspotCanonical = extractCanonicalQuestionCode(
                    hotspot.sourceLabel,
                    hotspot.questionText,
                    hotspotAudioUrl
                  );
                  return (
                    <GradingQuestionOptionsPanel
                      part={hotspot.part}
                      questionFormat={linkedHotspotQ?.question_format}
                      acceptedAnswers={linkedHotspotQ?.accepted_answers ?? null}
                      questionText={hotspot.questionText}
                      options={hotspot.options}
                      correctOption={hotspot.correctOption}
                      selectedOption={hotspot.topWrongOption}
                      isCorrect={false}
                      audioUrl={hotspotAudioUrl}
                      audioScript={hotspotRawScript}
                      resolvedScript={resolved.script}
                      passageText={hotspot.passageText}
                      explanation={hotspot.explanation}
                      evidenceSentence={hotspot.evidenceSentence}
                      showDiagnosisCallout={false}
                      canEditScript={false}
                      isCoSittingMode={isCoSittingMode}
                      paraphraseSource="error_bank"
                      questionId={hotspot.questionId}
                      errorItemId={repItem?.id ?? null}
                      canonicalCode={
                        hotspotCanonical.fullCode ?? hotspotCanonical.testCode ?? null
                      }
                      onSaveAnswerLoopRange={
                        repItem
                          ? (range) => handleSaveAnswerLoopRange(repItem, range)
                          : undefined
                      }
                      externalKeyPickerOpen={Boolean(openKeyEditorById[hotspot.key])}
                      onExternalKeyPickerOpenChange={(open) =>
                        setOpenKeyEditorById((prev) => ({
                          ...prev,
                          [hotspot.key]: open,
                        }))
                      }
                      showBottomKeyButton={false}
                      onChangeCorrectOption={
                        repItem
                          ? (newOpt) =>
                              handleChangeErrorCorrectOption(repItem, newOpt, {
                                editorStateKey: hotspot.key,
                              })
                          : undefined
                      }
                      onChangeAcceptedAnswers={
                        repItem
                          ? (rawAcc) =>
                              handleChangeErrorCorrectOption(repItem, rawAcc, {
                                isTextEntry: true,
                                acceptedAnswersInput: rawAcc,
                                editorStateKey: hotspot.key,
                              })
                          : undefined
                      }
                    />
                  );
                })()}
              </ClassHotspotCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
