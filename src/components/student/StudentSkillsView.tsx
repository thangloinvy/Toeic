import React, { Suspense } from 'react';
import { BarChart3, Layers } from 'lucide-react';
import { ErrorBankRecord, StudentFeedbackNotificationRecord, StudentHubPayload, StudentReadingBookSummary } from '../../types';
import { FcElasticTabItem, FcElasticTabs } from '../ui/patterns';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { WorkspacePanelSkeleton } from '../ui/Skeleton';
import { StudentErrorBoundary } from './StudentErrorBoundary';
import { StudentWorkspaceNavBar } from './StudentWorkspaceNavBar';
import { type PrimaryNavTab, type StudentHubTabId } from './studentHubHelpers';

const StudentReadingTab = lazyWithRetry(
  () => import('../reading/StudentReadingTab').then((m) => ({ default: m.StudentReadingTab })),
  'StudentReadingTab',
);

const StudentSpeedReadingTab = lazyWithRetry(
  () =>
    import('../speed-reading/StudentSpeedReadingTab').then((m) => ({
      default: m.StudentSpeedReadingTab,
    })),
  'StudentSpeedReadingTab',
);
const StudentWritingTab = lazyWithRetry(
  () =>
    import('../writing/StudentWritingTab').then((m) => ({
      default: m.StudentWritingTab,
    })),
  'StudentWritingTab',
);
const StudentSpeakingPortal = lazyWithRetry(
  () =>
    import('../speaking/StudentSpeakingPortal').then((m) => ({
      default: m.StudentSpeakingPortal,
    })),
  'StudentSpeakingPortal',
);

interface StudentSkillsViewProps {
  inWorksheet: boolean;
  activeTab: StudentHubTabId;
  handlePrimaryTabChange: (next: PrimaryNavTab) => void;
  skillSubTabItems: readonly FcElasticTabItem<"speed-reading" | "writing" | "speaking">[];
  setStartDueParaphrase: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  dueVocabCount: number;
  setActiveSelfPractice: React.Dispatch<React.SetStateAction<{ title: string; subtitle?: string | undefined; items: ErrorBankRecord[]; batchEndIndex?: number | undefined; } | null>>;
  hubData: StudentHubPayload;
  readingFocusBookId: string | null;
  readingBooks: StudentReadingBookSummary[];
  readingBooksState: "error" | "loading" | "ready" | "idle";
  loadReadingBooks: (pinToUse: string, stuId?: string | null | undefined) => Promise<void>;
  activePin: string;
  setReadingFocusBookId: React.Dispatch<React.SetStateAction<string | null>>;
  setReadingFocusSectionId: React.Dispatch<React.SetStateAction<string | null>>;
  loadUnifiedExtras: (pinToUse: string, stuId?: string | null | undefined) => Promise<void>;
  studentInitials: string;
  setSettingsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  readingFocusSectionId: string | null;
  readingFocusFeedbackToken: number;
  feedbackNotifications: StudentFeedbackNotificationRecord[];
  handleFeedbackReceiptUpdated: (updated: StudentFeedbackNotificationRecord) => void;
  setHubData: React.Dispatch<React.SetStateAction<StudentHubPayload | null>>;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  speedReadingFocusTaskId: string | null;
  setSpeedReadingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  writingInitialSection: "essays" | "clinic" | undefined;
  writingFocusTaskId: string | null;
  writingFocusToken: number;
  writingInitialClinicId: string | null;
  setWritingInitialSection: React.Dispatch<React.SetStateAction<"essays" | "clinic" | undefined>>;
  setWritingInitialClinicId: React.Dispatch<React.SetStateAction<string | null>>;
  setWritingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  speakingFocusTaskId: string | null;
  speakingFocusToken: number;
  setSpeakingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function StudentSkillsView({ inWorksheet, activeTab, handlePrimaryTabChange, skillSubTabItems, setStartDueParaphrase,
  setActiveTab, dueVocabCount, setActiveSelfPractice, hubData, readingFocusBookId, readingBooks,
  readingBooksState, loadReadingBooks, activePin, setReadingFocusBookId, setReadingFocusSectionId,
  loadUnifiedExtras, studentInitials, setSettingsModalOpen, readingFocusSectionId,
  readingFocusFeedbackToken, feedbackNotifications, handleFeedbackReceiptUpdated, setHubData,
  onNotify, speedReadingFocusTaskId, setSpeedReadingFocusTaskId, writingInitialSection,
  writingFocusTaskId, writingFocusToken, writingInitialClinicId, setWritingInitialSection,
  setWritingInitialClinicId, setWritingFocusTaskId, speakingFocusTaskId, speakingFocusToken,
  setSpeakingFocusTaskId }: StudentSkillsViewProps) {
  return (
    <div className="space-y-4">
      {!inWorksheet && activeTab !== 'reading' && (
        <StudentWorkspaceNavBar
          onBackHome={() => handlePrimaryTabChange('assignments')}
          centerSlot={
            <FcElasticTabs
              mobileGrid
              items={skillSubTabItems}
              value={
                activeTab === 'speaking' ||
                activeTab === 'speed-reading'
                  ? activeTab
                  : 'writing'
              }
              onChange={(sub) => {
                setStartDueParaphrase(false);
                setActiveTab(sub);
              }}
            />
          }
          quickLinks={[
            {
              id: 'vocab',
              label: 'Từ vựng',
              icon: Layers,
              badge: dueVocabCount > 0 ? dueVocabCount : null,
              onClick: () => handlePrimaryTabChange('vocab'),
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

      <StudentErrorBoundary key={`skills-${activeTab}`} scope="Kỹ năng" compact>
      {activeTab === 'reading' ? (
        <Suspense fallback={<WorkspacePanelSkeleton title={inWorksheet ? 'Đang mở phiếu bài tập...' : 'Đang mở Đọc mở rộng...'} />}>
          <StudentReadingTab
            key={hubData.student.id + ':' + (readingFocusBookId ?? '')}
            shelf={{
              books: readingBooks,
              state: readingBooksState,
              refresh: () => void loadReadingBooks(activePin, hubData.student.id),
            }}
            onExitBook={() => {
              setReadingFocusBookId(null);
              setReadingFocusSectionId(null);
            }}
            onWorksheetExit={() => {
              setReadingFocusBookId(null);
              setReadingFocusSectionId(null);
              handlePrimaryTabChange('assignments');
            }}
            onWorksheetSubmitted={() => {
              void loadUnifiedExtras(activePin, hubData.student.id);
            }}
            onNavigateTab={(tab) => {
              setReadingFocusBookId(null);
              setReadingFocusSectionId(null);
              if (tab === 'assignments') handlePrimaryTabChange('assignments');
              else if (tab === 'reading') setActiveTab('reading');
              else if (tab === 'writing') setActiveTab('writing');
              else if (tab === 'srs') setActiveTab('srs');
            }}
            onOpenSpeedReading={() => {
              setReadingFocusBookId(null);
              setReadingFocusSectionId(null);
              setActiveTab('speed-reading');
            }}
            onOpenProgress={() => {
              setReadingFocusBookId(null);
              setReadingFocusSectionId(null);
              setActiveSelfPractice(null);
              setActiveTab('insights');
            }}
            studentInitials={studentInitials}
            onOpenSettings={() => setSettingsModalOpen(true)}
            student={{
              id: hubData.student.id,
              name: hubData.student.name,
            }}
            pin={activePin}
            initialBookId={readingFocusBookId}
            initialSectionId={readingFocusSectionId}
            focusFeedbackToken={readingFocusFeedbackToken}
            feedbackNotifications={feedbackNotifications}
            onFeedbackReceiptUpdated={handleFeedbackReceiptUpdated}
            vocabCards={hubData.vocab_cards}
            onVocabCardSaved={(savedCard) =>
              setHubData((prev) => {
                if (!prev) return prev;
                if (savedCard.status === 'pending') {
                  const list = prev.pending_vocab_cards ?? [];
                  const existsPending = list.some((c) => c.id === savedCard.id);
                  return {
                    ...prev,
                    pending_vocab_cards: existsPending
                      ? list.map((c) => (c.id === savedCard.id ? savedCard : c))
                      : [savedCard, ...list],
                  };
                }
                const exists = prev.vocab_cards.some((c) => c.id === savedCard.id);
                return {
                  ...prev,
                  vocab_cards: exists
                    ? prev.vocab_cards.map((c) => (c.id === savedCard.id ? savedCard : c))
                    : [savedCard, ...prev.vocab_cards],
                };
              })
            }
            onNotify={onNotify}
          />
        </Suspense>
      ) : activeTab === 'speed-reading' ? (
        <Suspense
          fallback={
            <div className="fc-card p-10 text-center text-sm text-[var(--fc-ui-muted)]">
              Đang mở Trạm Luyện Đọc Nhanh...
            </div>
          }
        >
          <StudentSpeedReadingTab
            student={{
              id: hubData.student.id,
              name: hubData.student.name,
            }}
            pin={activePin}
            initialTaskId={speedReadingFocusTaskId}
            onInitialTaskConsumed={() => setSpeedReadingFocusTaskId(null)}
            onNotify={onNotify}
          />
        </Suspense>
      ) : activeTab === 'writing' ? (
        <Suspense
          fallback={
            <div className="fc-card p-10 text-center text-sm text-[var(--fc-ui-muted)]">
              Đang mở Phòng Luyện Viết IELTS Writing...
            </div>
          }
        >
          <StudentWritingTab
            student={{
              id: hubData.student.id,
              name: hubData.student.name,
            }}
            pin={activePin}
            initialSection={writingInitialSection}
            initialTaskId={writingFocusTaskId}
            focusFeedbackToken={writingFocusToken}
            initialClinicId={writingInitialClinicId}
            feedbackNotifications={feedbackNotifications}
            onFeedbackReceiptUpdated={handleFeedbackReceiptUpdated}
            onInitialClinicConsumed={() => {
              setWritingInitialSection(undefined);
              setWritingInitialClinicId(null);
              setWritingFocusTaskId(null);
            }}
            onNotify={onNotify}
          />
        </Suspense>
      ) : (
        <Suspense
          fallback={
            <div className="fc-card p-10 text-center text-sm text-[var(--fc-ui-muted)]">
              Đang mở Trung tâm Luyện Nói &amp; Shadowing...
            </div>
          }
        >
          <StudentSpeakingPortal
            student={{
              id: hubData.student.id,
              name: hubData.student.name,
            }}
            pin={activePin}
            initialTaskId={speakingFocusTaskId}
            focusFeedbackToken={speakingFocusToken}
            feedbackNotifications={feedbackNotifications}
            onFeedbackReceiptUpdated={handleFeedbackReceiptUpdated}
            onInitialTaskConsumed={() => setSpeakingFocusTaskId(null)}
            onNotify={onNotify}
          />
        </Suspense>
      )}
      </StudentErrorBoundary>
    </div>
  );
}
