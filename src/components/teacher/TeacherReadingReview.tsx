import type { ReadingBookRecord } from '../../types';
import React from 'react';
import { ReadingActivityRecord, ReadingManualEvaluationEntry, ReadingSectionRecord, ReadingSubmissionRecord, ReadingTeacherItemNotesMap, StudentFeedbackNotificationRecord, isReadingFeedbackModule } from '../../types';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { TeacherReadingGradingModal } from './reading/TeacherReadingGradingModal';
import { TeacherGradingDesk } from './inbox/TeacherGradingDesk';
import type { UnifiedInboxItem } from '../../utils/inboxClassifier';
import type { StudentRecord } from '../../types/index';

interface TeacherReadingReviewProps {
  reviewCell: { studentId: string; sectionId: string; focusActivityId?: string | null | undefined; } | null;
  activeReviewStudent: StudentRecord | null;
  activeReviewSection: ReadingSectionRecord | null;
  gradingQueue: { studentId: string; sectionId: string; needsReview: boolean; }[];
  trackedStudents: StudentRecord[];
  bookSections: ReadingSectionRecord[];
  selectedBook: ReadingBookRecord | null;
  matrixRailCollapsed: boolean;
  setMatrixRailCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  quickVocabDraft: QuickAddVocabDraft | null;
  resetConfirmOpen: boolean;
  savingReview: boolean;
  openReviewDrawer: (studentId: string, sectionId: string, focusActivityId?: string | null | undefined) => void;
  setReviewCell: React.Dispatch<React.SetStateAction<{ studentId: string; sectionId: string; focusActivityId?: string | null | undefined; } | null>>;
  activeReviewSub: ReadingSubmissionRecord | null;
  feedbackReceipts: StudentFeedbackNotificationRecord[];
  onMarkFollowupSeen: ((notificationId: string) => void | Promise<void>) | undefined;
  activeReviewActivities: ReadingActivityRecord[];
  feedbackDraft: string;
  itemNotesDraft: ReadingTeacherItemNotesMap;
  manualEvaluationsDraft: Record<string, ReadingManualEvaluationEntry>;
  prevQueueCell: { studentId: string; sectionId: string; needsReview: boolean; } | null;
  nextPendingQueueCell: { studentId: string; sectionId: string; needsReview: boolean; } | null;
  pendingQueueItems: { studentId: string; sectionId: string; needsReview: boolean; }[];
  setFeedbackDraft: React.Dispatch<React.SetStateAction<string>>;
  setItemNotesDraft: React.Dispatch<React.SetStateAction<ReadingTeacherItemNotesMap>>;
  setManualEvaluationsDraft: React.Dispatch<React.SetStateAction<Record<string, ReadingManualEvaluationEntry>>>;
  handleSaveTeacherReview: (options?: { redoRequired?: boolean | undefined; markAllRemainingGraded?: boolean | undefined; keepPendingPartial?: boolean | undefined; overrideItemNotes?: ReadingTeacherItemNotesMap | undefined; manualEvaluations?: Record<string, ReadingManualEvaluationEntry> | undefined; } | undefined) => Promise<void>;
  setResetConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setQuickVocabDraft: React.Dispatch<React.SetStateAction<QuickAddVocabDraft | null>>;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
}

export function TeacherReadingReview({ reviewCell, activeReviewStudent, activeReviewSection, gradingQueue, trackedStudents, bookSections,
  selectedBook, matrixRailCollapsed, setMatrixRailCollapsed, quickVocabDraft, resetConfirmOpen,
  savingReview, openReviewDrawer, setReviewCell, activeReviewSub, feedbackReceipts,
  onMarkFollowupSeen, activeReviewActivities, feedbackDraft, itemNotesDraft, manualEvaluationsDraft,
  prevQueueCell, nextPendingQueueCell, pendingQueueItems, setFeedbackDraft, setItemNotesDraft,
  setManualEvaluationsDraft, handleSaveTeacherReview, setResetConfirmOpen, setQuickVocabDraft,
  onNotify }: TeacherReadingReviewProps) {
  return (
    <>
      {reviewCell && activeReviewStudent && activeReviewSection ? (() => {
        const bookDeskQueue: UnifiedInboxItem[] = gradingQueue.map((item) => {
          const stu = trackedStudents.find((s) => s.id === item.studentId);
          const sec = bookSections.find((s) => s.id === item.sectionId);
          return {
            id: `${item.studentId}__${item.sectionId}`,
            rawSubmissionId: `${item.studentId}__${item.sectionId}`,
            skill: 'reading',
            reviewState: item.needsReview ? 'needs_manual_grading' : 'reviewed_completed',
            targetTab: 'reading',
            studentId: item.studentId,
            studentName: stu?.name ?? 'Học sinh',
            isDemoStudent: false,
            isTestStudent: Boolean(stu?.is_test_student),
            classIds: [],
            classNames: [],
            track: 'ielts',
            title: sec?.title ?? 'Mục đọc',
            submittedAt: new Date().toISOString(),
            waitHours: 0,
            scoreLabel: '',
            readingBookTitle: selectedBook?.title ?? 'Reading',
          } satisfies UnifiedInboxItem;
        });
        const currentDeskKey = `${activeReviewStudent.id}__${activeReviewSection.id}`;
        return (
          <TeacherGradingDesk
            scopeLabel={selectedBook?.title ?? 'Đọc mở rộng'}
            returnLabel="Ma trận tiến độ"
            studioTitle={`${activeReviewStudent.name} · ${selectedBook?.title ?? 'Reading'} · ${activeReviewSection.title}`}
            currentKey={currentDeskKey}
            queue={bookDeskQueue}
            queueLabel={`Lọc theo sách: ${selectedBook?.title ?? 'Reading'}`}
            resolveSkill={() => 'Đọc mở rộng'}
            resolveStatus={(it) =>
              it.reviewState === 'needs_manual_grading' ? 'Chờ chấm' : 'Đã chấm'
            }
            forceRailCollapsed={matrixRailCollapsed}
            onRailCollapsedChange={setMatrixRailCollapsed}
            suspended={Boolean(quickVocabDraft || resetConfirmOpen)}
            busy={savingReview}
            onPick={(it) => {
              const [stuId, secId] = it.id.split('__');
              if (stuId && secId) openReviewDrawer(stuId, secId);
            }}
            onBack={() => setReviewCell(null)}
          >
            <TeacherReadingGradingModal
              embedded
              shortcutsPaused={Boolean(quickVocabDraft || resetConfirmOpen)}
              open
              bookTitle={selectedBook?.title ?? 'Reading'}
              section={activeReviewSection}
              student={activeReviewStudent}
              submission={activeReviewSub}
              feedbackReceipt={
                activeReviewSub
                  ? feedbackReceipts.find(
                      (r) =>
                        isReadingFeedbackModule(r.module_type) &&
                        r.student_id === activeReviewStudent.id &&
                        r.source_id === activeReviewSub.id
                    ) ?? null
                  : null
              }
              onMarkFollowupSeen={onMarkFollowupSeen}
              activities={activeReviewActivities}
              initialFocusActivityId={reviewCell.focusActivityId ?? null}
              feedbackDraft={feedbackDraft}
              itemNotesDraft={itemNotesDraft}
              manualEvaluationsDraft={manualEvaluationsDraft}
              savingReview={savingReview}
              hasPrevInQueue={Boolean(prevQueueCell)}
              hasNextPendingInQueue={Boolean(nextPendingQueueCell)}
              pendingCountLabel={
                pendingQueueItems.length > 0 ? String(pendingQueueItems.length) : undefined
              }
              onChangeFeedbackDraft={setFeedbackDraft}
              onChangeItemNotesDraft={setItemNotesDraft}
              onChangeManualEvaluationsDraft={setManualEvaluationsDraft}
              onSaveReview={handleSaveTeacherReview}
              onNavigatePrev={() => {
                if (prevQueueCell) {
                  openReviewDrawer(prevQueueCell.studentId, prevQueueCell.sectionId);
                }
              }}
              onNavigateNextPending={() => {
                if (nextPendingQueueCell) {
                  openReviewDrawer(
                    nextPendingQueueCell.studentId,
                    nextPendingQueueCell.sectionId
                  );
                }
              }}
              onRequestReset={() => setResetConfirmOpen(true)}
              onRequestQuickVocab={(draft) => setQuickVocabDraft(draft)}
              onRequestCollapseRail={(collapsed) => setMatrixRailCollapsed(collapsed)}
              onNotify={onNotify}
              onClose={() => setReviewCell(null)}
            />
          </TeacherGradingDesk>
        );
      })() : null}
    </>
  );
}
