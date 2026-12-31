import type { ReadingBookRecord } from '../../types';
import React, { Suspense } from 'react';
import { ReadingActivityRecord, ReadingSectionRecord, ReadingSubmissionRecord, VocabCardRecord, WorkspaceSnapshot } from '../../types';
import { ReadingActivityRenderer } from '../reading/ReadingActivityRenderer';
import { Modal } from '../ui/Modal';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../vocab/QuickAddVocabModal';
import { isCharacterOrIntroSection } from '../../utils/readingStoryParser';
import { ReadingChapterStoryPanel } from '../reading/ReadingChapterStoryPanel';
import { resolveEffectiveSectionAudio } from '../../utils/readingAudioSegmenter';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import type { StudentRecord } from '../../types/index';

const ReadingBookPreview = lazyWithRetry(
  () => import('../reading/StudentReadingTab').then(m => ({ default: m.ReadingBookPreview })),
  'ReadingBookPreview',
);

const ReadingAudioManagerModal = lazyWithRetry(
  () =>
    import('./reading/ReadingAudioManagerModal').then((m) => ({
      default: m.ReadingAudioManagerModal,
    })),
  'ReadingAudioManagerModal',
);

const ReadingMediaOptimizerModal = lazyWithRetry(
  () =>
    import('./reading/ReadingMediaOptimizerModal').then((m) => ({
      default: m.ReadingMediaOptimizerModal,
    })),
  'ReadingMediaOptimizerModal',
);

const ReadingBookInsightsModal = lazyWithRetry(
  () =>
    import('../reading/ReadingBookInsightsModal').then((m) => ({
      default: m.ReadingBookInsightsModal,
    })),
  'ReadingBookInsightsModal',
);

const ReadingAiExtractActivitiesModal = lazyWithRetry(
  () =>
    import('./reading/ReadingAiExtractActivitiesModal').then((m) => ({
      default: m.ReadingAiExtractActivitiesModal,
    })),
  'ReadingAiExtractActivitiesModal',
);

const ReadingSafeRollbackModal = lazyWithRetry(
  () =>
    import('./reading/ReadingSafeRollbackModal').then((m) => ({
      default: m.ReadingSafeRollbackModal,
    })),
  'ReadingSafeRollbackModal',
);

const ReadingBookHealthModal = lazyWithRetry(
  () =>
    import('./reading/ReadingBookHealthModal').then((m) => ({
      default: m.ReadingBookHealthModal,
    })),
  'ReadingBookHealthModal'
);

const ReadingStorageCleanupModal = lazyWithRetry(
  () =>
    import('./reading/ReadingStorageCleanupModal').then((m) => ({
      default: m.ReadingStorageCleanupModal,
    })),
  'ReadingStorageCleanupModal'
);

const ReadingActivityEditorModal = lazyWithRetry(
  () =>
    import('./reading/ReadingActivityEditorModal').then((m) => ({
      default: m.ReadingActivityEditorModal,
    })),
  'ReadingActivityEditorModal',
);

interface TeacherReadingToolsProps {
  activityEditorOpen: boolean;
  selectedEditorSecId: string;
  bookSections: ReadingSectionRecord[];
  setActivityEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setEditingActivityTarget: React.Dispatch<React.SetStateAction<ReadingActivityRecord | null>>;
  editingActivityTarget: ReadingActivityRecord | null;
  editorActivities: ReadingActivityRecord[];
  onReloadWorkspace: (tables?: readonly string[] | undefined) => Promise<void>;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
  audioManagerOpen: boolean;
  selectedBook: ReadingBookRecord | null;
  setAudioManagerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  teacherId: string;
  bookActivities: ReadingActivityRecord[];
  mediaOptimizerOpen: boolean;
  setMediaOptimizerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  analyticsStudentTarget: { id: string; name: string; } | null;
  setAnalyticsStudentTarget: React.Dispatch<React.SetStateAction<{ id: string; name: string; } | null>>;
  submissions: ReadingSubmissionRecord[];
  aiExtractModalOpen: boolean;
  setAiExtractModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  rollbackModalOpen: boolean;
  setRollbackModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  workspace: WorkspaceSnapshot;
  setSelectedBookId: React.Dispatch<React.SetStateAction<string>>;
  storageCleanupOpen: boolean;
  setStorageCleanupOpen: React.Dispatch<React.SetStateAction<boolean>>;
  healthModalOpen: boolean;
  setHealthModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activities: ReadingActivityRecord[];
  studentPreviewOpen: boolean;
  activeEditorSection: ReadingSectionRecord | null;
  closeStudentPreview: () => void;
  worksheetId: string | null | undefined;
  previewPassage: string | undefined;
  quickVocabDraft: QuickAddVocabDraft | null;
  students: StudentRecord[];
  activeReviewStudent: StudentRecord | null;
  trackedStudents: StudentRecord[];
  setQuickVocabDraft: React.Dispatch<React.SetStateAction<QuickAddVocabDraft | null>>;
  onSaveVocabCard: (card: Omit<VocabCardRecord, "id" | "created_at"> & { id?: string | undefined; }) => Promise<void>;
}

export function TeacherReadingTools({ activityEditorOpen, selectedEditorSecId, bookSections, setActivityEditorOpen,
  setEditingActivityTarget, editingActivityTarget, editorActivities, onReloadWorkspace, onNotify,
  audioManagerOpen, selectedBook, setAudioManagerOpen, teacherId, bookActivities, mediaOptimizerOpen,
  setMediaOptimizerOpen, analyticsStudentTarget, setAnalyticsStudentTarget, submissions,
  aiExtractModalOpen, setAiExtractModalOpen, rollbackModalOpen, setRollbackModalOpen, workspace,
  setSelectedBookId, storageCleanupOpen, setStorageCleanupOpen, healthModalOpen, setHealthModalOpen,
  activities, studentPreviewOpen, activeEditorSection, closeStudentPreview, worksheetId,
  previewPassage, quickVocabDraft, students, activeReviewStudent, trackedStudents,
  setQuickVocabDraft, onSaveVocabCard }: TeacherReadingToolsProps) {
  return (
    <>
      {activityEditorOpen && selectedEditorSecId ? (() => {
        const activeEditorSec = bookSections.find((s) => s.id === selectedEditorSecId);
        if (!activeEditorSec) return null;
        return (
          <Suspense fallback={null}>
            <ReadingActivityEditorModal
              open={activityEditorOpen}
              onClose={() => {
                setActivityEditorOpen(false);
                setEditingActivityTarget(null);
              }}
              section={activeEditorSec}
              bookSections={worksheetId ? undefined : bookSections}
              bookActivities={bookActivities}
              fixedSections={new Set(submissions.map(s => s.section_id))}
              activity={editingActivityTarget}
              defaultSortOrder={
                editorActivities.reduce((mx, a) => Math.max(mx, a.sort_order), 0) + 1
              }
              onSaved={async () => {
                await onReloadWorkspace();
              }}
              onNotify={onNotify}
            />
          </Suspense>
        );
      })() : null}

      {audioManagerOpen && selectedBook ? (
        <Suspense fallback={null}>
          <ReadingAudioManagerModal
            open={audioManagerOpen}
            onClose={() => setAudioManagerOpen(false)}
            teacherId={teacherId}
            book={selectedBook}
            sections={bookSections}
            activities={bookActivities}
            onNotify={(kind, msg) => onNotify(msg, kind)}
            onSaved={async () => {
              await onReloadWorkspace();
            }}
          />
        </Suspense>
      ) : null}

      {mediaOptimizerOpen && selectedBook ? (
        <Suspense fallback={null}>
          <ReadingMediaOptimizerModal
            open={mediaOptimizerOpen}
            onClose={() => setMediaOptimizerOpen(false)}
            book={selectedBook}
            sections={bookSections}
            onNotify={(kind, msg) => onNotify(msg, kind)}
            onOptimized={async () => {
              await onReloadWorkspace();
            }}
          />
        </Suspense>
      ) : null}

      {analyticsStudentTarget && selectedBook ? (
        <Suspense fallback={null}>
          <ReadingBookInsightsModal
            open={Boolean(analyticsStudentTarget)}
            onClose={() => setAnalyticsStudentTarget(null)}
            initialTab="analytics"
            readOnlyAnalyticsOnly
            bookTitle={selectedBook.title}
            sections={bookSections}
            submissions={submissions.filter(
              (s) =>
                s.book_id === selectedBook.id &&
                s.student_id === analyticsStudentTarget.id
            )}
            studentName={analyticsStudentTarget.name}
          />
        </Suspense>
      ) : null}

      {aiExtractModalOpen && selectedBook && selectedEditorSecId ? (() => {
        const targetSec = bookSections.find((s) => s.id === selectedEditorSecId);
        if (!targetSec) return null;
        return (
          <Suspense fallback={null}>
            <ReadingAiExtractActivitiesModal
              open={aiExtractModalOpen}
              onClose={() => setAiExtractModalOpen(false)}
              book={selectedBook}
              section={targetSec}
              existingActivitiesCount={editorActivities.length}
              onNotify={onNotify}
              onSaved={async () => {
                await onReloadWorkspace();
              }}
            />
          </Suspense>
        );
      })() : null}

      {rollbackModalOpen && selectedBook ? (
        <Suspense fallback={null}>
          <ReadingSafeRollbackModal
            open={rollbackModalOpen}
            onClose={() => setRollbackModalOpen(false)}
            teacherId={teacherId}
            book={selectedBook}
            sections={bookSections}
            submissions={submissions.filter((s) => s.book_id === selectedBook.id)}
            students={workspace.students}
            onNotify={onNotify}
            onCompleted={async (nextBookId) => {
              await onReloadWorkspace();
              if (nextBookId) setSelectedBookId(nextBookId);
            }}
          />
        </Suspense>
      ) : null}

      {storageCleanupOpen ? (
        <Suspense fallback={null}>
          <ReadingStorageCleanupModal
            open={storageCleanupOpen}
            onClose={() => setStorageCleanupOpen(false)}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {healthModalOpen && selectedBook ? (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-fc-rail/40 backdrop-blur-2xs">
              <div className="bg-white rounded-xl px-5 py-3.5 text-xs font-bold text-fc-text shadow-lg">
                Đang mở công cụ Quét &amp; Chuẩn hóa sách...
              </div>
            </div>
          }
        >
          <ReadingBookHealthModal
            open={healthModalOpen}
            onClose={() => setHealthModalOpen(false)}
            teacherId={teacherId}
            book={selectedBook}
            sections={bookSections}
            activities={activities}
            submissions={submissions}
            students={workspace.students}
            onNotify={onNotify}
            onApplied={async () => {
              await onReloadWorkspace();
            }}
          />
        </Suspense>
      ) : null}

      <Modal
        open={studentPreviewOpen && Boolean(activeEditorSection)}
        onClose={closeStudentPreview}
        title={`${worksheetId ? "Xem lời giải" : "Xem thử như Học sinh"} — ${activeEditorSection?.title ?? ''}`}
        subtitle={worksheetId ? selectedBook?.title : 'Thao tác thử không lưu vào tiến độ của học sinh.'}
        maxWidthClass={worksheetId ? 'max-w-6xl' : 'max-w-[96rem]'}
        bodyClassName={worksheetId ? 'p-4 sm:p-5 overflow-y-auto' : 'edition-preview'}
      >
        {activeEditorSection && selectedBook && (worksheetId ? (() => {
          // Worksheet solutions belong to the teacher editor, outside extensive reading.
          const story = Boolean(previewPassage || activeEditorSection.content_markdown?.trim() ||
            resolveEffectiveSectionAudio(activeEditorSection, selectedBook.audio_url, bookSections));
          const split = story && editorActivities.length > 0;
          return (
            <div className={split ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start' : 'space-y-4'}>
              {story && (
                <div className={split ? 'lg:col-span-7 min-w-0' : 'min-w-0'}>
                  <ReadingChapterStoryPanel
                    plainPassage={previewPassage}
                    layoutMode={split ? 'split' : 'full'}
                    section={activeEditorSection}
                    bookAudioUrl={selectedBook.audio_url}
                    allBookSections={bookSections}
                    characterSections={bookSections.filter(
                      s => isCharacterOrIntroSection(s) && Boolean(s.content_markdown?.trim())
                    )}
                    isSubmittedView={false}
                  />
                </div>
              )}
              {editorActivities.length > 0 && (
                <div className="lg:col-span-5 space-y-4 min-w-0">
                  {editorActivities.map(act => (
                    <div key={act.id} className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-xs">
                      <ReadingActivityRenderer activity={act} value={undefined} mode="preview" showAnswerPreview
                        passageInWorksheetPane={Boolean(previewPassage)}
                        sectionPassage={previewPassage ?? activeEditorSection.content_markdown ?? ''} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })() : (
          <Suspense fallback={<p role="status" className="p-4">Đang mở trang đọc…</p>}>
            <ReadingBookPreview key={activeEditorSection.id} book={selectedBook} section={activeEditorSection}
              sections={bookSections} activities={bookActivities} onClose={closeStudentPreview} onNotify={onNotify} />
          </Suspense>
        ))}
      </Modal>

      <QuickAddVocabModal
        open={Boolean(quickVocabDraft)}
        draft={quickVocabDraft}
        students={students}
        defaultStudentId={activeReviewStudent?.id ?? trackedStudents[0]?.id ?? students[0]?.id}
        existingVocabCards={workspace.vocabCards}
        vocabLibrary={workspace.vocabLibrary}
        onClose={() => setQuickVocabDraft(null)}
        onSave={onSaveVocabCard}
      />
    </>
  );
}
