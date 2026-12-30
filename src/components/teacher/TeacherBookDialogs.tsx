import React, { Suspense } from 'react';
import { dataService } from '../../services/dataService';
import { ReadingActivityRecord, ReadingBookRecord, ReadingSectionCategory, ReadingSectionRecord, WorkspaceSnapshot } from '../../types';
import { WorksheetDeliveryDrawer } from './library/WorksheetDeliveryDrawer';
import { WorksheetFullPreviewModal } from './library/WorksheetFullPreviewModal';
import { ConfirmModal } from '../ui/ConfirmModal';
import type { ReadingBookEditorTab } from './reading/ReadingBookEditorModal';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { ReadingSectionEditorModal } from './reading/ReadingSectionEditorModal';
import type { ReadingBookHealthReport } from '../../utils/readingBookHealthDoctor';
import type { StudentRecord } from '../../types/index';
import type { ContentDistributionRecord } from '../../types/library';

const SmartBulkImportModal = lazyWithRetry(
  () =>
    import('../SmartBulkImportModal').then((m) => ({
      default: m.SmartBulkImportModal,
    })),
  'SmartBulkImportModal',
);

const ReadingBookEditorModal = lazyWithRetry(
  () =>
    import('./reading/ReadingBookEditorModal').then((m) => ({
      default: m.ReadingBookEditorModal,
    })),
  'ReadingBookEditorModal',
);

interface TeacherBookDialogsProps {
  bookModalOpen: boolean;
  bookModalTab: ReadingBookEditorTab;
  setBookModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setEditingBookTarget: React.Dispatch<React.SetStateAction<ReadingBookRecord | null>>;
  teacherId: string;
  editingBookTarget: ReadingBookRecord | null;
  sections: ReadingSectionRecord[];
  activities: ReadingActivityRecord[];
  selectedBookHealthReport: ReadingBookHealthReport | null;
  realSubmissionCountByBookId: Record<string, number>;
  onReloadWorkspace: (tables?: readonly string[] | undefined) => Promise<void>;
  setSelectedBookId: React.Dispatch<React.SetStateAction<string>>;
  setSubTab: React.Dispatch<React.SetStateAction<"tracker" | "editor">>;
  setHealthModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setAudioManagerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSmartImportInitMode: React.Dispatch<React.SetStateAction<"new_book" | "append_book">>;
  setSmartImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setDeleteAllSectionsBook: React.Dispatch<React.SetStateAction<ReadingBookRecord | null>>;
  setSelectedEditorSecId: React.Dispatch<React.SetStateAction<string>>;
  setEditingActivityTarget: React.Dispatch<React.SetStateAction<ReadingActivityRecord | null>>;
  setActivityEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
  sectionModalOpen: boolean;
  editingSectionTarget: ReadingSectionRecord | null;
  newSecCat: ReadingSectionCategory;
  newSecTitle: string;
  newSecSort: number;
  setNewSecCat: React.Dispatch<React.SetStateAction<ReadingSectionCategory>>;
  setNewSecTitle: React.Dispatch<React.SetStateAction<string>>;
  setNewSecSort: React.Dispatch<React.SetStateAction<number>>;
  setSectionModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setEditingSectionTarget: React.Dispatch<React.SetStateAction<ReadingSectionRecord | null>>;
  handleSaveSection: (e: React.FormEvent<Element>) => Promise<void>;
  resetConfirmOpen: boolean;
  activeReviewStudent: StudentRecord | null;
  activeReviewSection: ReadingSectionRecord | null;
  handleResetSubmission: () => Promise<void>;
  setResetConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  unpublishConfirmOpen: boolean;
  selectedBook: ReadingBookRecord | null;
  setUnpublishConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleToggleBookStatus: (book: ReadingBookRecord) => Promise<void>;
  worksheetId: string | null | undefined;
  worksheetDeliveryOpen: boolean;
  setWorksheetDeliveryOpen: React.Dispatch<React.SetStateAction<boolean>>;
  bookSections: ReadingSectionRecord[];
  workspace: WorkspaceSnapshot;
  worksheetWaves: ContentDistributionRecord[];
  worksheetPreviewOpen: boolean;
  setWorksheetPreviewOpen: React.Dispatch<React.SetStateAction<boolean>>;
  deleteBookTarget: ReadingBookRecord | null;
  setDeleteBookTarget: React.Dispatch<React.SetStateAction<ReadingBookRecord | null>>;
  onBackToAssignments: (() => void) | undefined;
  smartImportOpen: boolean;
  books: ReadingBookRecord[];
  smartImportInitMode: "new_book" | "append_book";
  pendingSelectSecIdRef: React.RefObject<string | null>;
  deleteSectionTarget: ReadingSectionRecord | null;
  selectedEditorSecId: string;
  setDeleteSectionTarget: React.Dispatch<React.SetStateAction<ReadingSectionRecord | null>>;
  deleteAllSectionsBook: ReadingBookRecord | null;
  deleteActivityTarget: ReadingActivityRecord | null;
  setDeleteActivityTarget: React.Dispatch<React.SetStateAction<ReadingActivityRecord | null>>;
}

export function TeacherBookDialogs({ bookModalOpen, bookModalTab, setBookModalOpen, setEditingBookTarget, teacherId, editingBookTarget,
  sections, activities, selectedBookHealthReport, realSubmissionCountByBookId, onReloadWorkspace,
  setSelectedBookId, setSubTab, setHealthModalOpen, setAudioManagerOpen, setSmartImportInitMode,
  setSmartImportOpen, setDeleteAllSectionsBook, setSelectedEditorSecId, setEditingActivityTarget,
  setActivityEditorOpen, onNotify, sectionModalOpen, editingSectionTarget, newSecCat, newSecTitle,
  newSecSort, setNewSecCat, setNewSecTitle, setNewSecSort, setSectionModalOpen,
  setEditingSectionTarget, handleSaveSection, resetConfirmOpen, activeReviewStudent,
  activeReviewSection, handleResetSubmission, setResetConfirmOpen, unpublishConfirmOpen,
  selectedBook, setUnpublishConfirmOpen, handleToggleBookStatus, worksheetId, worksheetDeliveryOpen,
  setWorksheetDeliveryOpen, bookSections, workspace, worksheetWaves, worksheetPreviewOpen,
  setWorksheetPreviewOpen, deleteBookTarget, setDeleteBookTarget, onBackToAssignments,
  smartImportOpen, books, smartImportInitMode, pendingSelectSecIdRef, deleteSectionTarget,
  selectedEditorSecId, setDeleteSectionTarget, deleteAllSectionsBook, deleteActivityTarget,
  setDeleteActivityTarget }: TeacherBookDialogsProps) {
  return (
    <>
      {/* Unified Create / Edit Book, Chapters, Audio, Grading & Bulk Answer Key Studio */}
      {bookModalOpen ? (
        <Suspense fallback={null}>
          <ReadingBookEditorModal
            open={bookModalOpen}
            initialTab={bookModalTab}
            onClose={() => {
              setBookModalOpen(false);
              setEditingBookTarget(null);
            }}
            teacherId={teacherId}
            book={editingBookTarget}
            sections={sections}
            activities={activities}
            healthIssueCount={selectedBookHealthReport?.actionableIssueCount ?? 0}
            realSubmissionsCount={
              editingBookTarget
                ? realSubmissionCountByBookId[editingBookTarget.id] ?? 0
                : 0
            }
            onReloadWorkspace={onReloadWorkspace}
            onSavedNewBook={(saved) => {
              setSelectedBookId(saved.id);
              if (!editingBookTarget) {
                setSubTab('editor');
              }
            }}
            onOpenHealthModal={() => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setHealthModalOpen(true);
            }}
            onOpenAudioManager={() => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setAudioManagerOpen(true);
            }}
            onOpenSmartImport={() => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setSmartImportInitMode('append_book');
              setSmartImportOpen(true);
            }}
            onRequestDeleteAllSections={(b) => setDeleteAllSectionsBook(b)}
            onJumpToSectionEditor={(secId) => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setSelectedEditorSecId(secId);
              setSubTab('editor');
            }}
            onEditActivity={(secId, act) => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setSelectedEditorSecId(secId);
              setEditingActivityTarget(act);
              setActivityEditorOpen(true);
            }}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      <ReadingSectionEditorModal
        open={sectionModalOpen}
        editingSectionTarget={editingSectionTarget}
        category={newSecCat}
        title={newSecTitle}
        sortOrder={newSecSort}
        onCategoryChange={setNewSecCat}
        onTitleChange={setNewSecTitle}
        onSortOrderChange={setNewSecSort}
        onClose={() => {
          setSectionModalOpen(false);
          setEditingSectionTarget(null);
        }}
        onSubmit={handleSaveSection}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        title="Reset dữ liệu mục này?"
        message={`Xóa toàn bộ bài làm của ${activeReviewStudent?.name ?? ''} tại mục "${activeReviewSection?.title ?? ''}" để học sinh làm lại từ đầu?`}
        confirmLabel="Xóa sạch bài làm mục này"
        onConfirm={() => void handleResetSubmission()}
        onCancel={() => setResetConfirmOpen(false)}
      />

      <ConfirmModal
        open={unpublishConfirmOpen}
        title="Thu hồi phiếu về bản nháp?"
        message={
          selectedBook
            ? `Học sinh sẽ tạm thời không thấy phiếu "${selectedBook.title}". Toàn bộ bài làm đã nộp vẫn được giữ nguyên.`
            : ''
        }
        confirmLabel="Thu hồi về nháp"
        onConfirm={async () => {
          setUnpublishConfirmOpen(false);
          if (selectedBook && selectedBook.status === 'published') {
            await handleToggleBookStatus(selectedBook);
          }
        }}
        onCancel={() => setUnpublishConfirmOpen(false)}
      />

      {worksheetId && selectedBook ? (
        <>
          <WorksheetDeliveryDrawer
            open={worksheetDeliveryOpen}
            onClose={() => setWorksheetDeliveryOpen(false)}
            book={selectedBook}
            sections={bookSections}
            activities={activities.filter(a => bookSections.some(s => s.id === a.section_id))}
            workspace={workspace}
            existingWaves={worksheetWaves}
            onPublishWave={async (input) => {
              const saved = await dataService.upsertContentDistribution(teacherId, input, {
                existingDistributions: workspace.contentDistributions ?? [],
                classMembers: workspace.classMembers ?? [],
                readingBook: selectedBook,
              });
              await onReloadWorkspace();
              return saved;
            }}
            onJumpToSection={(secId) => {
              setSubTab('editor');
              setSelectedEditorSecId(secId);
            }}
            onOpenTracker={() => setSubTab('tracker')}
            onNotify={onNotify}
          />
          <WorksheetFullPreviewModal
            open={worksheetPreviewOpen}
            onClose={() => setWorksheetPreviewOpen(false)}
            book={selectedBook}
            sections={bookSections}
            activities={activities.filter(a => bookSections.some(s => s.id === a.section_id))}
            onEditSection={(secId) => {
              setSubTab('editor');
              setSelectedEditorSecId(secId);
            }}
          />
        </>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteBookTarget)}
        title={deleteBookTarget?.worksheet_class_id ? 'Xóa phiếu bài tập này?' : 'Xóa đầu sách này?'}
        message={
          deleteBookTarget
            ? deleteBookTarget.worksheet_class_id
              ? `Xóa vĩnh viễn phiếu "${deleteBookTarget.title}" cùng toàn bộ phần, câu hỏi và bài nộp liên quan?`
              : `Xóa sách "${deleteBookTarget.title}" cùng toàn bộ chương và bài nộp liên quan?`
            : ''
        }
        confirmLabel={deleteBookTarget?.worksheet_class_id ? 'Xóa phiếu' : 'Xóa sách'}
        onConfirm={async () => {
          if (!deleteBookTarget) return;
          const target = deleteBookTarget;
          const isWorksheetTarget = Boolean(target.worksheet_class_id);
          try {
            await dataService.deleteReadingBook(target.id);
            setDeleteBookTarget(null);
            await onReloadWorkspace();
            onNotify(
              isWorksheetTarget
                ? `Đã xóa phiếu bài tập "${target.title}".`
                : 'Đã xóa đầu sách và dọn ảnh liên quan trên Storage.',
              'info'
            );
            if (isWorksheetTarget && worksheetId === target.id) {
              onBackToAssignments?.();
            }
          } catch (err) {
            onNotify(
              err instanceof Error
                ? err.message
                : isWorksheetTarget
                  ? 'Không thể xóa phiếu bài tập.'
                  : 'Không thể xóa đầu sách.',
              'error'
            );
          }
        }}
        onCancel={() => setDeleteBookTarget(null)}
      />

      {smartImportOpen ? (
        <Suspense fallback={null}>
          <SmartBulkImportModal
            open={smartImportOpen}
            onClose={() => setSmartImportOpen(false)}
            domain="reading"
            teacherId={teacherId}
            existingBooks={books}
            defaultTargetBookId={selectedBook?.id ?? null}
            defaultReadingTargetMode={smartImportInitMode}
            realSubmissionCountByBookId={realSubmissionCountByBookId}
            onNotify={onNotify}
            onImportedReading={async (res) => {
              pendingSelectSecIdRef.current = res.firstSectionId ?? null;
              await onReloadWorkspace();
              setSelectedBookId(res.book.id);
              if (res.firstSectionId) {
                setSelectedEditorSecId(res.firstSectionId);
              }
              setSubTab('editor');
              onNotify(
                res.mode === 'new_book'
                  ? `Đã tạo thành công sách "${res.book.title}" gồm ${res.sectionsAdded} mục và ${res.activitiesAdded} bài tập!`
                  : res.mergeMode === 'replace'
                  ? `Đã thay thế toàn bộ mục lục sách "${res.book.title}" bằng ${res.sectionsAdded} mục (${res.activitiesAdded} bài tập)!`
                  : `Đã thêm ${res.sectionsAdded} mục (${res.activitiesAdded} bài tập) vào sách "${res.book.title}"!`,
                'success'
              );
            }}
          />
        </Suspense>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteSectionTarget)}
        title="Xóa chương / mục này?"
        message={
          deleteSectionTarget
            ? `Xóa mục "${deleteSectionTarget.title}" cùng toàn bộ bài tập và bài nộp liên quan?`
            : ''
        }
        confirmLabel="Xóa mục"
        onConfirm={async () => {
          if (!deleteSectionTarget) return;
          const deletedId = deleteSectionTarget.id;
          try {
            await dataService.deleteReadingSection(deletedId);
            if (selectedEditorSecId === deletedId) {
              setSelectedEditorSecId('');
            }
            setDeleteSectionTarget(null);
            await onReloadWorkspace();
            onNotify('Đã xóa chương / mục.', 'info');
          } catch (err) {
            onNotify(
              err instanceof Error ? err.message : 'Không thể xóa chương / mục.',
              'error'
            );
          }
        }}
        onCancel={() => setDeleteSectionTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteAllSectionsBook)}
        title="Xóa toàn bộ chương của sách?"
        message={
          deleteAllSectionsBook
            ? `Xóa sạch toàn bộ chương, bài tập và bài nộp hiện có trong sách "${deleteAllSectionsBook.title}" để nạp lại từ đầu? Bản thân đầu sách và trạng thái Draft/Published vẫn được giữ nguyên.`
            : ''
        }
        confirmLabel="Xóa toàn bộ chương"
        onConfirm={async () => {
          if (!deleteAllSectionsBook) return;
          try {
            await dataService.deleteAllBookSections(deleteAllSectionsBook.id);
            setSelectedEditorSecId('');
            pendingSelectSecIdRef.current = null;
            setDeleteAllSectionsBook(null);
            await onReloadWorkspace();
            onNotify(
              'Đã xóa sạch mục lục cũ. Bạn có thể bấm "+ Thêm chương đầu tiên" hoặc "+ Nhập hàng loạt" ngay!',
              'info'
            );
          } catch (err) {
            onNotify(
              err instanceof Error ? err.message : 'Không thể xóa toàn bộ chương.',
              'error'
            );
          }
        }}
        onCancel={() => setDeleteAllSectionsBook(null)}
      />

      <ConfirmModal
        open={Boolean(deleteActivityTarget)}
        title="Xóa bài tập này?"
        message={
          deleteActivityTarget
            ? `Xóa bài tập "${deleteActivityTarget.title || deleteActivityTarget.instruction.slice(0, 40)}" khỏi mục này?`
            : ''
        }
        confirmLabel="Xóa bài tập"
        onConfirm={async () => {
          if (!deleteActivityTarget) return;
          await dataService.deleteReadingActivity(deleteActivityTarget.id);
          setDeleteActivityTarget(null);
          await onReloadWorkspace();
          onNotify('Đã xóa bài tập.', 'info');
        }}
        onCancel={() => setDeleteActivityTarget(null)}
      />
    </>
  );
}
