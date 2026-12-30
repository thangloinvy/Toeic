import React from 'react';
import { dataService } from '../../services/dataService';
import { ReadingActivityRecord, ReadingSectionRecord, ReadingSubmissionRecord, WorkspaceSnapshot } from '../../types';
import { extractAutoActivitiesFromExerciseMarkdown } from '../../utils/readingZipSmartOrganizer';
import { assertNoBase64MediaUrl } from '../../services/audioUrlService';

interface Options {
  activeEditorSection: ReadingSectionRecord | null;
  secAudioDraft: string;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
  setSavingSecAudio: React.Dispatch<React.SetStateAction<boolean>>;
  pendingSelectSecIdRef: React.RefObject<string | null>;
  onReloadWorkspace: (tables?: readonly string[] | undefined) => Promise<void>;
  setSecAudioDraft: React.Dispatch<React.SetStateAction<string>>;
  moveAudioTargetSecId: string;
  bookSections: ReadingSectionRecord[];
  setMoveAudioTargetSecId: React.Dispatch<React.SetStateAction<string>>;
  workspace: WorkspaceSnapshot;
  submissions: ReadingSubmissionRecord[];
  activities: ReadingActivityRecord[];
  setMergingSecIntoStory: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedEditorSecId: React.Dispatch<React.SetStateAction<string>>;
  setMergeIntoStoryTargetId: React.Dispatch<React.SetStateAction<string>>;
}

export function useChapterAudio({ activeEditorSection, secAudioDraft, onNotify, setSavingSecAudio, pendingSelectSecIdRef,
  onReloadWorkspace, setSecAudioDraft, moveAudioTargetSecId, bookSections, setMoveAudioTargetSecId,
  workspace, submissions, activities, setMergingSecIntoStory, setSelectedEditorSecId,
  setMergeIntoStoryTargetId }: Options) {
  const handleSaveSectionAudioInline = async (overrideUrl?: string) => {
    if (!activeEditorSection) return;
    const cleanUrl = (overrideUrl !== undefined ? overrideUrl : secAudioDraft).trim();
    try {
      assertNoBase64MediaUrl(cleanUrl);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Link audio không hợp lệ.', 'error');
      return;
    }
    setSavingSecAudio(true);
    try {
      const saved = await dataService.upsertReadingSection({
        ...activeEditorSection,
        audio_url: cleanUrl || null,
        audio_start_sec: cleanUrl ? null : activeEditorSection.audio_start_sec ?? null,
        audio_end_sec: cleanUrl ? null : activeEditorSection.audio_end_sec ?? null,
      });
      pendingSelectSecIdRef.current = saved.id;
      await onReloadWorkspace();
      setSecAudioDraft(cleanUrl);
      onNotify(
        cleanUrl
          ? `Đã lưu MP3 cho "${activeEditorSection.title}".`
          : `Đã gỡ MP3 riêng khỏi "${activeEditorSection.title}".`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu Audio chương.', 'error');
    } finally {
      setSavingSecAudio(false);
    }
  };

  const handleMoveSectionAudioToTarget = async () => {
    if (!activeEditorSection || !moveAudioTargetSecId) return;
    const cleanUrl = secAudioDraft.trim() || (activeEditorSection.audio_url ?? '').trim();
    if (!cleanUrl) return;
    const targetSec = bookSections.find((s) => s.id === moveAudioTargetSecId);
    if (!targetSec) return;
    setSavingSecAudio(true);
    try {
      await dataService.upsertReadingSection({
        ...targetSec,
        audio_url: cleanUrl,
        audio_start_sec: null,
        audio_end_sec: null,
      });
      await dataService.upsertReadingSection({
        ...activeEditorSection,
        audio_url: null,
      });
      setMoveAudioTargetSecId('');
      setSecAudioDraft('');
      await onReloadWorkspace();
      onNotify(
        `Đã chuyển audio từ "${activeEditorSection.title}" sang "${targetSec.title}".`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể chuyển Audio.', 'error');
    } finally {
      setSavingSecAudio(false);
    }
  };

  const handleMergeExerciseSectionIntoStory = async (
    exerciseSec: ReadingSectionRecord,
    targetStorySec: ReadingSectionRecord
  ) => {
    if (!exerciseSec || !targetStorySec || exerciseSec.id === targetStorySec.id) return;

    const testStudentIds = new Set(
      workspace.students.filter((s) => Boolean(s.is_test_student)).map((s) => s.id)
    );
    const hasRealStudentSub = submissions.some(
      (sub) => sub.section_id === exerciseSec.id && !testStudentIds.has(sub.student_id)
    );
    if (hasRealStudentSub) {
      onNotify(
        `Không thể gộp tự động vì đã có học sinh thật làm bài ở "${exerciseSec.title}".`,
        'error'
      );
      return;
    }

    const exActs = activities
      .filter((a) => a.section_id === exerciseSec.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    const autoExtractedDrafts =
      exActs.length === 0
        ? extractAutoActivitiesFromExerciseMarkdown(
            exerciseSec.content_markdown ?? '',
            exerciseSec.title
          )
        : [];
    if (exActs.length === 0 && autoExtractedDrafts.length === 0) {
      onNotify(`Mục "${exerciseSec.title}" chưa có bài tập nào để gộp.`, 'info');
      return;
    }

    setMergingSecIntoStory(true);
    try {
      const existingTargetCount = activities.filter(
        (a) => a.section_id === targetStorySec.id
      ).length;

      let mergedCount = 0;
      if (exActs.length > 0) {
        for (let idx = 0; idx < exActs.length; idx++) {
          const act = exActs[idx];
          await dataService.upsertReadingActivity({
            ...act,
            section_id: targetStorySec.id,
            sort_order: existingTargetCount + idx + 1,
          });
        }
        mergedCount = exActs.length;
      } else {
        for (let idx = 0; idx < autoExtractedDrafts.length; idx++) {
          const draft = autoExtractedDrafts[idx];
          await dataService.upsertReadingActivity({
            section_id: targetStorySec.id,
            sort_order: existingTargetCount + idx + 1,
            title: draft.title,
            instruction: draft.instruction,
            activity_type: draft.activity_type,
            grading_mode: draft.grading_mode,
            payload: draft.payload,
            answer_key: draft.answer_key,
          });
        }
        mergedCount = autoExtractedDrafts.length;
      }

      if (exerciseSec.audio_url?.trim() && !targetStorySec.audio_url?.trim()) {
        await dataService.upsertReadingSection({
          ...targetStorySec,
          audio_url: exerciseSec.audio_url.trim(),
        });
      }

      await dataService.deleteReadingSection(exerciseSec.id);
      pendingSelectSecIdRef.current = targetStorySec.id;
      setSelectedEditorSecId(targetStorySec.id);
      setMergeIntoStoryTargetId('');
      await onReloadWorkspace();
      onNotify(
        `Đã gộp ${mergedCount} bài tập từ "${exerciseSec.title}" vào cột Phải của "${targetStorySec.title}" (hiển thị chia đôi màn hình)!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể gộp bài tập vào chương truyện.',
        'error'
      );
    } finally {
      setMergingSecIntoStory(false);
    }
  };

  return { handleSaveSectionAudioInline, handleMoveSectionAudioToTarget, handleMergeExerciseSectionIntoStory };
}
