import React from 'react';
import { type GitHubReleaseAsset } from '../../../services/audioUrlService';
import { AssignmentRecord, AssignmentTrack, ClinicPrefillDraft, ErrorBankRecord, ErrorRedoTaskRecord, QuestionRecord, SavedAnswerLoopRange, StructureClinicRecord, StudentRecord, SubmissionAnswerRecord, SubmissionRecord, ToeicPart, VocabCardRecord } from '../../../types';
import type { DraftQuestionInput } from '../../../utils/bulkParser';
import { readErrorInterventions, type ErrorInterventionMap } from '../../../utils/errorInterventionStore';
import { type ErrorTaughtMap } from '../../../utils/errorTaughtStore';
import { type LessonAgendaPresetId } from '../../../utils/lessonAgendaBuilder';
import { Suspense } from 'react';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import { ModalLoadingSkeleton } from '../../ui/Skeleton';
import type { ListeningRedoCandidateInput } from '../listening-redo/AssignListeningRedoModal';

const AssignListeningRedoModal = lazyWithRetry(
  () =>
    import('../listening-redo/AssignListeningRedoModal').then((m) => ({
      default: m.AssignListeningRedoModal,
    })),
  'AssignListeningRedoModal',
);
const AssignReadingRedoModal = lazyWithRetry(
  () =>
    import('../AssignReadingRedoModal').then((m) => ({
      default: m.AssignReadingRedoModal,
    })),
  'AssignReadingRedoModal',
);
const AssignTargetedRedoModal = lazyWithRetry(
  () =>
    import('../AssignTargetedRedoModal').then((m) => ({
      default: m.AssignTargetedRedoModal,
    })),
  'AssignTargetedRedoModal',
);
const TargetedBoosterModal = lazyWithRetry(
  () =>
    import('../TargetedBoosterModal').then((m) => ({
      default: m.TargetedBoosterModal,
    })),
  'TargetedBoosterModal',
);
const LiveErrorTeachingModal = lazyWithRetry(
  () =>
    import('../LiveErrorTeachingModal').then((m) => ({
      default: m.LiveErrorTeachingModal,
    })),
  'LiveErrorTeachingModal',
);
const TwinQuestionGeneratorModal = lazyWithRetry(
  () =>
    import('../TwinQuestionGeneratorModal').then((m) => ({
      default: m.TwinQuestionGeneratorModal,
    })),
  'TwinQuestionGeneratorModal',
);

interface ErrorAssignmentDialogsProps {
  activeStudent: StudentRecord | null;
  listeningRedoModalOpen: boolean;
  setListeningRedoModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setListeningRedoSeedIds: React.Dispatch<React.SetStateAction<string[] | null>>;
  setInterventionsMap: React.Dispatch<React.SetStateAction<ErrorInterventionMap>>;
  onRefreshModules: (() => void) | undefined;
  selectedTrack: "all" | AssignmentTrack;
  listeningRedoCandidatesForActiveStudent: ListeningRedoCandidateInput[];
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  onCreateAssignment: ((assignment: Omit<AssignmentRecord, "id" | "created_at">, questions: DraftQuestionInput[]) => Promise<AssignmentRecord>) | undefined;
  readingRedoModalOpen: boolean;
  setReadingRedoModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  readingRedoSeedItems: ErrorBankRecord[];
  questions: QuestionRecord[];
  boosterTarget: { part: ToeicPart; tag: string | null; items: ErrorBankRecord[]; } | null;
  setBoosterTarget: React.Dispatch<React.SetStateAction<{ part: ToeicPart; tag: string | null; items: ErrorBankRecord[]; } | null>>;
  teacherId: string;
  assignments: AssignmentRecord[];
  submissions: SubmissionRecord[];
  submissionAnswers: SubmissionAnswerRecord[];
  activeStudentErrors: ErrorBankRecord[];
  structureClinics: StructureClinicRecord[];
  vocabCards: VocabCardRecord[];
  onSaveVocabCard: ((card: Omit<VocabCardRecord, "id" | "created_at"> & { id?: string | undefined; }) => Promise<void>) | undefined;
  onOpenStructureClinicBuilder: ((prefill: ClinicPrefillDraft) => void) | undefined;
  targetedRedoItems: ErrorBankRecord[] | null;
  setTargetedRedoItems: React.Dispatch<React.SetStateAction<ErrorBankRecord[] | null>>;
  effectiveErrorRedos: ErrorRedoTaskRecord[];
  resolveActiveTrackForDrill: (items: ErrorBankRecord[]) => AssignmentTrack;
  setFetchedErrorRedos: React.Dispatch<React.SetStateAction<ErrorRedoTaskRecord[]>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  flashJustAssigned: (ids: string[]) => void;
  liveAgendaOpen: boolean;
  setLiveAgendaOpen: React.Dispatch<React.SetStateAction<boolean>>;
  interventionsMap: ErrorInterventionMap;
  taughtMap: ErrorTaughtMap;
  githubAssets: GitHubReleaseAsset[];
  liveAgendaPreset: LessonAgendaPresetId;
  handleToggleTaught: (item: ErrorBankRecord) => Promise<void>;
  handleSaveAnswerLoopRange: (item: ErrorBankRecord, range: SavedAnswerLoopRange | null) => Promise<void>;
  setTwinTarget: React.Dispatch<React.SetStateAction<{ deadline?: number | undefined; part: ToeicPart; skillTag: string | null; items: ErrorBankRecord[]; } | null>>;
  twinTarget: { deadline?: number | undefined; part: ToeicPart; skillTag: string | null; items: ErrorBankRecord[]; } | null;
}

export function ErrorAssignmentDialogs({ activeStudent, listeningRedoModalOpen, setListeningRedoModalOpen, setListeningRedoSeedIds,
  setInterventionsMap, onRefreshModules, selectedTrack, listeningRedoCandidatesForActiveStudent,
  onNotify, onCreateAssignment, readingRedoModalOpen, setReadingRedoModalOpen, readingRedoSeedItems,
  questions, boosterTarget, setBoosterTarget, teacherId, assignments, submissions, submissionAnswers,
  activeStudentErrors, structureClinics, vocabCards, onSaveVocabCard, onOpenStructureClinicBuilder,
  targetedRedoItems, setTargetedRedoItems, effectiveErrorRedos, resolveActiveTrackForDrill,
  setFetchedErrorRedos, setSelectedIds, flashJustAssigned, liveAgendaOpen, setLiveAgendaOpen,
  interventionsMap, taughtMap, githubAssets, liveAgendaPreset, handleToggleTaught,
  handleSaveAnswerLoopRange, setTwinTarget, twinTarget }: ErrorAssignmentDialogsProps) {
  return (
    <>
      {activeStudent && listeningRedoModalOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Giao bài Nghe yếu..." />}>
          <AssignListeningRedoModal
            open={listeningRedoModalOpen}
            onClose={() => {
              setListeningRedoModalOpen(false);
              setListeningRedoSeedIds(null);
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            student={activeStudent}
            defaultTitle={`Làm lại Câu Nghe yếu · ${activeStudent.name}`}
            track={
              selectedTrack !== 'all' && selectedTrack !== 'speed_reading'
                ? selectedTrack
                : 'toeic'
            }
            candidates={listeningRedoCandidatesForActiveStudent}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {activeStudent && onCreateAssignment && readingRedoModalOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Giao bài Đọc yếu..." />}>
          <AssignReadingRedoModal
            open={readingRedoModalOpen}
            onClose={() => setReadingRedoModalOpen(false)}
            student={activeStudent}
            items={readingRedoSeedItems}
            allQuestions={questions}
            onCreateAssignment={onCreateAssignment}
            onAssigned={() => {
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}

      {activeStudent && boosterTarget && onCreateAssignment ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Booster..." />}>
          <TargetedBoosterModal
            open={Boolean(boosterTarget)}
            onClose={() => setBoosterTarget(null)}
            teacherId={teacherId}
            student={activeStudent}
            targetPart={boosterTarget.part}
            targetTag={boosterTarget.tag}
            sourceErrors={boosterTarget.items}
            allQuestions={questions}
            allAssignments={assignments}
            studentSubmissions={submissions}
            studentSubmissionAnswers={submissionAnswers}
            studentErrorBank={activeStudentErrors}
            structureClinics={structureClinics}
            vocabCards={vocabCards}
            onCreateAssignment={onCreateAssignment}
            onSaveVocabCard={onSaveVocabCard}
            onOpenStructureClinicBuilder={onOpenStructureClinicBuilder}
            onRefreshModules={onRefreshModules}
            onAssigned={() => {
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}

      {activeStudent && targetedRedoItems && targetedRedoItems.length > 0 ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Giao làm lại câu sai..." />}>
          <AssignTargetedRedoModal
            open={true}
            onClose={() => setTargetedRedoItems(null)}
            teacherId={teacherId}
            student={activeStudent}
            selectedErrors={targetedRedoItems}
            allAssignments={assignments}
            allQuestions={questions}
            existingErrorRedos={effectiveErrorRedos}
            track={resolveActiveTrackForDrill(targetedRedoItems)}
            onAssigned={(created) => {
              const assignedItemIds = created.items
                .map((it) => it.error_bank_id)
                .filter(Boolean);
              setFetchedErrorRedos((prev) => [
                created,
                ...prev.filter((r) => r.id !== created.id),
              ]);
              setInterventionsMap(readErrorInterventions());
              setSelectedIds({});
              setTargetedRedoItems(null);
              flashJustAssigned(assignedItemIds);
              onRefreshModules?.();
            }}
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}

      {activeStudent && liveAgendaOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang soạn Giáo án Ca dạy 1:1..." />}>
          <LiveErrorTeachingModal
            open={liveAgendaOpen}
            onClose={() => setLiveAgendaOpen(false)}
            student={activeStudent}
            errorBank={activeStudentErrors}
            questions={questions}
            assignments={assignments}
            submissions={submissions}
            submissionAnswers={submissionAnswers}
            interventionsMap={interventionsMap}
            taughtMap={taughtMap}
            githubAssets={githubAssets}
            initialPreset={liveAgendaPreset}
            onToggleTaught={handleToggleTaught}
            onSaveLoopRange={handleSaveAnswerLoopRange}
            onInterventionRecorded={() => {
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            onOpenTwinGenerator={
              onCreateAssignment
                ? (target) => setTwinTarget(target)
                : undefined
            }
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}

      {activeStudent && twinTarget && onCreateAssignment ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở công cụ tạo câu tương tự..." />}>
          <TwinQuestionGeneratorModal
            open={Boolean(twinTarget)}
            onClose={() => setTwinTarget(null)}
            student={activeStudent}
            deadline={twinTarget.deadline}
            targetPart={twinTarget.part}
            targetSkillTag={twinTarget.skillTag}
            sourceErrors={twinTarget.items}
            track={resolveActiveTrackForDrill(twinTarget.items)}
            onCreateAssignment={onCreateAssignment}
            onAssigned={() => {
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}
    </>
  );
}
