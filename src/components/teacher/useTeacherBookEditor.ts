import React from 'react';
import { dataService } from '../../services/dataService';
import { ReadingActivityRecord, ReadingAnswerKey, ReadingBookRecord, ReadingSectionCategory, ReadingSectionRecord, ReadingStudentActivityAnswer } from '../../types';
import type { ReadingBookEditorTab } from './reading/ReadingBookEditorModal';

interface Options {
  onReloadWorkspace: (tables?: readonly string[] | undefined) => Promise<void>;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
  setSavingKeyId: React.Dispatch<React.SetStateAction<string | null>>;
  keyDrafts: Record<string, ReadingStudentActivityAnswer>;
  setEditingBookTarget: React.Dispatch<React.SetStateAction<ReadingBookRecord | null>>;
  setBookModalTab: React.Dispatch<React.SetStateAction<ReadingBookEditorTab>>;
  setBookModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setEditingSectionTarget: React.Dispatch<React.SetStateAction<ReadingSectionRecord | null>>;
  setNewSecTitle: React.Dispatch<React.SetStateAction<string>>;
  setNewSecCat: React.Dispatch<React.SetStateAction<ReadingSectionCategory>>;
  setNewSecSort: React.Dispatch<React.SetStateAction<number>>;
  bookSections: ReadingSectionRecord[];
  setSectionModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  selectedBook: ReadingBookRecord | null;
  newSecTitle: string;
  editingSectionTarget: ReadingSectionRecord | null;
  newSecSort: number;
  newSecCat: ReadingSectionCategory;
  pendingSelectSecIdRef: React.RefObject<string | null>;
  setSelectedEditorSecId: React.Dispatch<React.SetStateAction<string>>;
}

export function useTeacherBookEditor({ onReloadWorkspace, onNotify, setSavingKeyId, keyDrafts, setEditingBookTarget, setBookModalTab,
  setBookModalOpen, setEditingSectionTarget, setNewSecTitle, setNewSecCat, setNewSecSort,
  bookSections, setSectionModalOpen, selectedBook, newSecTitle, editingSectionTarget, newSecSort,
  newSecCat, pendingSelectSecIdRef, setSelectedEditorSecId }: Options) {
  const handleToggleSectionLock = async (sec: ReadingSectionRecord) => {
    try {
      await dataService.upsertReadingSection({
        ...sec,
        is_unlocked: !sec.is_unlocked,
      });
      await onReloadWorkspace();
      onNotify(
        !sec.is_unlocked
          ? `Đã mở khóa mục "${sec.title}".`
          : `Đã khóa tạm thời mục "${sec.title}".`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khóa/mở chương.', 'error');
    }
  };

  const handleSaveAnswerKey = async (act: ReadingActivityRecord, clear = false) => {
    setSavingKeyId(act.id);
    try {
      const nextKey: ReadingAnswerKey = clear
        ? null
        : ((keyDrafts[act.id] ?? null) as ReadingAnswerKey);
      await dataService.updateReadingActivityAnswerKey(act.id, nextKey);
      await onReloadWorkspace();
      onNotify(
        clear
          ? `Đã xóa đáp án của "${act.title || act.instruction.slice(0, 28)}".`
          : `Đã lưu đáp án chuẩn & tự động chấm lại các bài nộp của mục này!`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu đáp án.', 'error');
    } finally {
      setSavingKeyId(null);
    }
  };

  const openCreateBookModal = () => {
    setEditingBookTarget(null);
    setBookModalTab('general');
    setBookModalOpen(true);
  };

  const openEditBookModal = (
    book: ReadingBookRecord,
    tab: ReadingBookEditorTab = 'general'
  ) => {
    setEditingBookTarget(book);
    setBookModalTab(tab);
    setBookModalOpen(true);
  };

  const openCreateSectionModal = () => {
    setEditingSectionTarget(null);
    setNewSecTitle('');
    setNewSecCat('chapter_check');
    setNewSecSort(bookSections.reduce((m, s) => Math.max(m, s.sort_order), 0) + 1);
    setSectionModalOpen(true);
  };

  const openEditSectionModal = (sec: ReadingSectionRecord) => {
    setEditingSectionTarget(sec);
    setNewSecTitle(sec.title);
    setNewSecCat(sec.category);
    setNewSecSort(sec.sort_order);
    setSectionModalOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBook || !newSecTitle.trim()) return;
    try {
      const nextSort =
        editingSectionTarget
          ? Math.max(1, Number(newSecSort) || 1)
          : bookSections.reduce((m, s) => Math.max(m, s.sort_order), 0) + 1;
      const saved = await dataService.upsertReadingSection({
        id: editingSectionTarget?.id,
        book_id: selectedBook.id,
        category: newSecCat,
        title: newSecTitle.trim(),
        sort_order: nextSort,
        is_unlocked: editingSectionTarget ? editingSectionTarget.is_unlocked : true,
        ...(editingSectionTarget
          ? {
              content_markdown: editingSectionTarget.content_markdown ?? null,
              word_count: editingSectionTarget.word_count ?? 0,
              audio_url: editingSectionTarget.audio_url ?? null,
              audio_start_sec: editingSectionTarget.audio_start_sec ?? null,
              audio_end_sec: editingSectionTarget.audio_end_sec ?? null,
            }
          : {}),
      });
      await onReloadWorkspace();
      pendingSelectSecIdRef.current = saved.id;
      setSelectedEditorSecId(saved.id);
      setSectionModalOpen(false);
      setEditingSectionTarget(null);
      setNewSecTitle('');
      onNotify(
        editingSectionTarget
          ? `Đã cập nhật chương "${saved.title}".`
          : `Đã thêm mục "${saved.title}".`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu chương/mục.', 'error');
    }
  };

  return { openCreateBookModal, openEditBookModal, openCreateSectionModal, openEditSectionModal,
    handleToggleSectionLock, handleSaveAnswerKey, handleSaveSection };
}
