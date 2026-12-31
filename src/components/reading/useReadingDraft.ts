import type { ReadingAccess } from './useReadingBookPreview';
import React from 'react';
import { dataService } from '../../services/dataService';
import { ReadingSectionRecord, ReadingStudentActivityAnswer, StudentReadingBookDetailPayload } from '../../types';
import { updateLinkedAnswers } from './sentenceConnectorModel';
import type { SentenceLink } from './sentenceConnectorModel';

interface Options {
  writeReadingDraftBackup: (bookId: string, sectionId: string, answers: Record<string, ReadingStudentActivityAnswer>) => boolean;
  retryDraftId: (sectionId: string) => string;
  setDraftSaveStateBySec: React.Dispatch<React.SetStateAction<Record<string, "idle" | "error" | "saving" | "saved">>>;
  acknowledgeDraft: (section: string, answers: Record<string, ReadingStudentActivityAnswer>) => void;
  currentSectionAnswers: Record<string, ReadingStudentActivityAnswer>;
  links: Map<string, SentenceLink>;
  activeSectionId: string | null;
  activeBookId: string | null;
  submitting: boolean;
  setDraftAnswersBySec: React.Dispatch<React.SetStateAction<Record<string, Record<string, ReadingStudentActivityAnswer>>>>;
  retrying: boolean;
  pendingDraftRef: React.RefObject<{ bookId: string; sectionId: string; answers: Record<string, ReadingStudentActivityAnswer>; } | null>;
  autoSaveTimerRef: React.RefObject<number | null>;
  activeSection: ReadingSectionRecord | undefined;
  saveSeqRef: React.RefObject<Record<string, number>>;
  sectionElapsedRef: React.RefObject<Record<string, number>>;
  resolveTimedReadingPayload: (secId: string, secObj?: ReadingSectionRecord | undefined) => { readingDurationSeconds: number; readingWpm: number; } | { readingDurationSeconds?: undefined; readingWpm?: undefined; };
  setBookDetail: React.Dispatch<React.SetStateAction<StudentReadingBookDetailPayload | null>>;
  onNotify: ((msg: string, type?: "error" | "success" | "info" | undefined) => void) | undefined;
  setSavingDraft: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useReadingDraft({ writeReadingDraftBackup, retryDraftId, setDraftSaveStateBySec, acknowledgeDraft,
  currentSectionAnswers, links, activeSectionId, activeBookId, submitting, setDraftAnswersBySec,
  preview, retrying, pendingDraftRef, autoSaveTimerRef, activeSection, saveSeqRef, pin,
  sectionElapsedRef, resolveTimedReadingPayload, setBookDetail, onNotify, setSavingDraft }: Options & ReadingAccess) {
  const saveLocalRetry = (book: string, section: string, answers: Record<string, ReadingStudentActivityAnswer>) => {
    const saved = writeReadingDraftBackup(book, retryDraftId(section), answers);
    setDraftSaveStateBySec(prev => ({ ...prev, [section]: saved ? 'saved' : 'error' }));
    if (saved) acknowledgeDraft(section, answers);
    return saved;
  };

  const handleActivityAnswerChange = (
    activityId: string,
    nextVal: ReadingStudentActivityAnswer
  ) => saveSectionAnswers(updateLinkedAnswers(currentSectionAnswers, activityId, nextVal, links.get(activityId)));

  const saveSectionAnswers = (nextSecAnswers: Record<string, ReadingStudentActivityAnswer>, immediate = false) => {
    if (!activeSectionId || !activeBookId || submitting) return;
    setDraftAnswersBySec((prev) => ({
      ...prev,
      [activeSectionId]: nextSecAnswers,
    }));

    if (preview) return;
    if (retrying) {
      saveLocalRetry(activeBookId, activeSectionId, nextSecAnswers);
      return;
    }
    // Persist locally immediately so reload/tab close never loses work.
    writeReadingDraftBackup(activeBookId, activeSectionId, nextSecAnswers);
    pendingDraftRef.current = {
      bookId: activeBookId,
      sectionId: activeSectionId,
      answers: nextSecAnswers,
    };
    setDraftSaveStateBySec((prev) => ({ ...prev, [activeSectionId]: 'saving' }));

    // Auto-save nháp ngầm sau 900ms
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    const seq = beginSave(activeSectionId);
    if (immediate) {
      void persistDraft(activeBookId, activeSectionId, nextSecAnswers, seq, false);
      return;
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      void persistDraft(activeBookId, activeSectionId, nextSecAnswers, seq, false);
    }, 900);
  };

  function beginSave(section: string) {
    const next = (saveSeqRef.current[section] ?? 0) + 1;
    saveSeqRef.current[section] = next;
    return next;
  }

  // Both paths commit the same snapshot. Ignore late responses after another edit or submission.
  async function persistDraft(
    book: string, section: string, answers: Record<string, ReadingStudentActivityAnswer>,
    seq: number, manual: boolean,
  ) {
    if (preview || saveSeqRef.current[section] !== seq) return;
    try {
      const saved = await dataService.saveStudentReadingSection({
        pin, bookId: book, sectionId: section, answers, status: 'in_progress',
        timeSpentSeconds: sectionElapsedRef.current[section] ?? 0,
        ...resolveTimedReadingPayload(section, activeSection),
      });
      if (saveSeqRef.current[section] !== seq) return;
      setBookDetail(prev => {
        if (!prev || prev.book.id !== book) return prev;
        const exists = prev.submissions.some(s => s.section_id === saved.section_id);
        return {
          ...prev,
          submissions: exists
            ? prev.submissions.map(s => s.section_id === saved.section_id ? saved : s)
            : [...prev.submissions, saved],
        };
      });
      const pending = pendingDraftRef.current;
      if (pending?.bookId === book && pending.sectionId === section) pendingDraftRef.current = null;
      acknowledgeDraft(section, answers);
      setDraftSaveStateBySec(prev => ({ ...prev, [section]: 'saved' }));
      if (manual) onNotify?.('Đã lưu nháp mục hiện tại!');
    } catch (err) {
      if (saveSeqRef.current[section] !== seq) return;
      setDraftSaveStateBySec(prev => ({ ...prev, [section]: 'error' }));
      if (manual) onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu nháp. Đáp án vẫn được giữ trên máy.',
        'error'
      );
    } finally {
      if (manual) setSavingDraft(false);
    }
  }

  const handleSaveDraftManual = async () => {
    if (preview || !activeBookId || !activeSectionId || submitting) return;
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    if (retrying) {
      const ok = saveLocalRetry(activeBookId, activeSectionId, currentSectionAnswers);
      onNotify?.(ok ? 'Đã lưu bản làm lại trên thiết bị này.' : 'Chưa lưu được bản làm lại trên thiết bị.', ok ? 'success' : 'error');
      return;
    }
    writeReadingDraftBackup(activeBookId, activeSectionId, currentSectionAnswers);
    setSavingDraft(true);
    setDraftSaveStateBySec(prev => ({ ...prev, [activeSectionId]: 'saving' }));
    await persistDraft(activeBookId, activeSectionId, currentSectionAnswers, beginSave(activeSectionId), true);
  };

  return { handleSaveDraftManual, handleActivityAnswerChange, saveSectionAnswers };
}
