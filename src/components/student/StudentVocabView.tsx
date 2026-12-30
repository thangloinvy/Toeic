import React, { Suspense } from 'react';
import { BarChart3, BookOpen, PenTool } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { ErrorBankRecord, StudentHubPayload, VocabCardRecord, VocabGameSessionRecord, isTestStudentAccount } from '../../types';
import { FcElasticTabItem, FcElasticTabs } from '../ui/patterns';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { WorkspacePanelSkeleton } from '../ui/Skeleton';
import { StudentErrorBoundary } from './StudentErrorBoundary';
import { StudentWorkspaceNavBar } from './StudentWorkspaceNavBar';
import { type PrimaryNavTab, type StudentHubTabId } from './studentHubHelpers';
import type { StudentReadingShelfModel } from '../../utils/studentReadingShelf';

const StudentVocabPortal = lazyWithRetry(
  () => import('./StudentVocabPortal').then((m) => ({ default: m.StudentVocabPortal })),
  'StudentVocabPortal',
);
const StudentParaphraseLibrary = lazyWithRetry(() => import('../paraphrase/ParaphraseMatrixLibrary'), 'StudentParaphraseLibrary');

const VocabArcadeTab = lazyWithRetry(
  () => import('../vocab/arcade/VocabArcadeTab').then((m) => ({ default: m.VocabArcadeTab })),
  'VocabArcadeTab',
);

interface StudentVocabViewProps {
  isAuditionPlaying: boolean;
  handlePrimaryTabChange: (next: PrimaryNavTab) => void;
  vocabSubTabItems: readonly FcElasticTabItem<"srs" | "arcade" | "paraphrase">[];
  activeTab: StudentHubTabId;
  setStartDueParaphrase: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  readingShelf: StudentReadingShelfModel;
  writingPendingCount: number;
  speakingPendingCount: number;
  setActiveSelfPractice: React.Dispatch<React.SetStateAction<{ title: string; subtitle?: string | undefined; items: ErrorBankRecord[]; batchEndIndex?: number | undefined; } | null>>;
  hubData: StudentHubPayload;
  activePin: string;
  srsFocusWords: string[] | null;
  setSrsFocusWords: React.Dispatch<React.SetStateAction<string[] | null>>;
  handleCardsUpdated: (nextCards: VocabCardRecord[]) => void;
  onGoToTeacherPortal: () => void;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  paraphraseStudentId: string | undefined;
  startDueParaphrase: boolean;
  setDueParaphraseCount: React.Dispatch<React.SetStateAction<number>>;
  handleSessionSaved: (session: VocabGameSessionRecord) => void;
  handleReviewMissedInFlashcard: (words: string[]) => void;
  setIsAuditionPlaying: React.Dispatch<React.SetStateAction<boolean>>;
}

export function StudentVocabView({ isAuditionPlaying, handlePrimaryTabChange, vocabSubTabItems, activeTab, setStartDueParaphrase,
  setActiveTab, readingShelf, writingPendingCount, speakingPendingCount, setActiveSelfPractice,
  hubData, activePin, srsFocusWords, setSrsFocusWords, handleCardsUpdated, onGoToTeacherPortal,
  onNotify, paraphraseStudentId, startDueParaphrase, setDueParaphraseCount, handleSessionSaved,
  handleReviewMissedInFlashcard, setIsAuditionPlaying }: StudentVocabViewProps) {
  return (
    <StudentErrorBoundary key="vocab" scope="Từ vựng" compact>
    <div className="space-y-4">
      {!isAuditionPlaying && (
      <StudentWorkspaceNavBar
        onBackHome={() => handlePrimaryTabChange('assignments')}
        centerSlot={
          <FcElasticTabs
            items={vocabSubTabItems}
            value={activeTab}
            onChange={(sub) => {
              if (sub !== 'paraphrase') setStartDueParaphrase(false);
              setActiveTab(sub);
            }}
          />
        }
        quickLinks={[
          {
            id: 'reading',
            label: 'Đọc mở rộng',
            icon: BookOpen,
            badge: readingShelf.activeCount > 0 ? readingShelf.activeCount : null,
            onClick: () => handlePrimaryTabChange('reading'),
          },
          {
            id: 'writing',
            label: 'Kỹ năng',
            icon: PenTool,
            badge:
              writingPendingCount + speakingPendingCount > 0
                ? writingPendingCount + speakingPendingCount
                : null,
            onClick: () => handlePrimaryTabChange('writing'),
          },
          {
            id: 'insights',
            label: 'Phân tích',
            icon: BarChart3,
            onClick: () => {
              setActiveSelfPractice(null);
              setActiveTab('insights');
            },
          },
        ]}
      />
      )}

      {activeTab === 'srs' ? (
        <div className="max-w-3xl mx-auto">
          <Suspense
            fallback={
              <div className="fc-card p-8 text-center text-sm text-[var(--fc-ui-muted)]">
                Đang tải Flashcard SRS...
              </div>
            }
          >
            <StudentVocabPortal
              embedded
              studentId={hubData.student.id}
              embeddedStudent={{
                id: hubData.student.id,
                name: hubData.student.name,
                vocab_study_direction: hubData.student.vocab_study_direction,
              }}
              embeddedCards={hubData.vocab_cards}
              embeddedPendingCards={hubData.pending_vocab_cards ?? []}
              embeddedPin={activePin}
              focusWords={srsFocusWords}
              onClearFocusWords={() => setSrsFocusWords(null)}
              onCardsChange={handleCardsUpdated}
              onGoToExamPortal={() => setActiveTab('assignments')}
              onGoToTeacherPortal={onGoToTeacherPortal}
              onNotify={onNotify}
            />
          </Suspense>
        </div>
      ) : activeTab === 'paraphrase' ? (
        <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Bản đồ Paraphrase..." />}>
          <StudentParaphraseLibrary demo={!dataService.isLiveSupabase()} key={hubData.student.id} studentId={paraphraseStudentId}
            readOnly={!paraphraseStudentId} initialDue={startDueParaphrase} onDueCount={setDueParaphraseCount} />
        </Suspense>
      ) : (
        <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Vocab Arcade..." />}>
          <VocabArcadeTab
            cards={hubData.vocab_cards}
            pin={activePin}
            studentId={hubData.student.id}
            studentName={hubData.student.name}
            isTestAccount={Boolean(
              isTestStudentAccount(hubData.student) ||
                activePin.trim().toUpperCase() === '5678'
            )}
            gameSessions={hubData.recent_game_sessions}
            onSessionSaved={handleSessionSaved}
            onReviewMissedInFlashcard={handleReviewMissedInFlashcard}
            onAuditionPlayingChange={setIsAuditionPlaying}
            onNotify={onNotify}
          />
        </Suspense>
      )}
    </div>
    </StudentErrorBoundary>
  );
}
