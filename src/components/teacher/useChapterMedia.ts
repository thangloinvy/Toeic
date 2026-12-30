import React from 'react';
import { dataService } from '../../services/dataService';
import { ReadingSectionRecord } from '../../types';
import { compressReadingIllustrationToWebp, countMarkdownWords } from '../../utils/readingMinerUImporter';
import { insertSectionMarkdownImage, removeSectionMarkdownImage, replaceSectionMarkdownImage, type InsertSectionImagePosition } from '../../utils/readingSectionImageEditor';
import { isCharacterOrIntroSection } from '../../utils/readingStoryParser';

interface Options {
  pendingSelectSecIdRef: React.RefObject<string | null>;
  onReloadWorkspace: (tables?: readonly string[] | undefined) => Promise<void>;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
  activeEditorSection: ReadingSectionRecord | null;
  setSavingStoryMd: React.Dispatch<React.SetStateAction<boolean>>;
  storyMdDraft: string;
  setEditingStoryMdOpen: React.Dispatch<React.SetStateAction<boolean>>;
  newChapImgPos: string;
  storyMdCursorRef: React.RefObject<{ start: number; end: number; }>;
  setImgActionBusyKey: React.Dispatch<React.SetStateAction<string | null>>;
  editingStoryMdOpen: boolean;
  imgDraftMap: Record<number, { url: string; alt: string; }>;
  setStoryMdDraft: React.Dispatch<React.SetStateAction<string>>;
  newChapImgAlt: string;
  setNewChapImgUrl: React.Dispatch<React.SetStateAction<string>>;
  setNewChapImgAlt: React.Dispatch<React.SetStateAction<string>>;
  replacingImgIdxRef: React.RefObject<number | null>;
  newChapImgUrl: string;
}

export function useChapterMedia({ pendingSelectSecIdRef, onReloadWorkspace, onNotify, activeEditorSection, setSavingStoryMd,
  storyMdDraft, setEditingStoryMdOpen, newChapImgPos, storyMdCursorRef, setImgActionBusyKey,
  editingStoryMdOpen, imgDraftMap, setStoryMdDraft, newChapImgAlt, setNewChapImgUrl,
  setNewChapImgAlt, replacingImgIdxRef, newChapImgUrl }: Options) {
  const persistSectionMarkdown = async (
    sec: ReadingSectionRecord,
    nextMarkdown: string,
    successMsg: string
  ) => {
    const saved = await dataService.upsertReadingSection({
      id: sec.id,
      book_id: sec.book_id,
      category: sec.category,
      title: sec.title,
      sort_order: sec.sort_order,
      is_unlocked: sec.is_unlocked,
      content_markdown: nextMarkdown,
      word_count: countMarkdownWords(nextMarkdown),
      audio_url: sec.audio_url ?? null,
      audio_start_sec: sec.audio_start_sec ?? null,
      audio_end_sec: sec.audio_end_sec ?? null,
    });
    pendingSelectSecIdRef.current = saved.id;
    await onReloadWorkspace();
    onNotify(successMsg, 'success');
  };

  const handleSaveChapterMarkdownDraft = async () => {
    if (!activeEditorSection) return;
    setSavingStoryMd(true);
    try {
      await persistSectionMarkdown(
        activeEditorSection,
        storyMdDraft,
        `Đã lưu nội dung Markdown (${countMarkdownWords(storyMdDraft)} từ) cho "${activeEditorSection.title}".`
      );
      setEditingStoryMdOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu nội dung chương.', 'error');
    } finally {
      setSavingStoryMd(false);
    }
  };

  const resolveSelectedInsertPosition = (
    overrideKey?: string
  ): InsertSectionImagePosition => {
    const key = overrideKey ?? newChapImgPos;
    if (key === 'top') return 'top';
    if (key === 'cursor') {
      return { cursorOffset: storyMdCursorRef.current.start };
    }
    const afterMatch = key.match(/^after-(\d+)$/);
    if (afterMatch) {
      return { afterBlockIndex: Number(afterMatch[1]) };
    }
    return 'bottom';
  };

  const handleUploadChapterImageFile = async (
    file: File,
    targetIndex: number | null,
    overridePosKey?: string
  ) => {
    if (!activeEditorSection) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).', 'error');
      return;
    }
    const busyKey = targetIndex !== null ? `replace-${targetIndex}` : 'insert-new';
    setImgActionBusyKey(busyKey);
    try {
      const maxWidth = isCharacterOrIntroSection(activeEditorSection) ? 1200 : 900;
      const compressed = await compressReadingIllustrationToWebp(file, {
        maxWidth,
        quality: 0.78,
      });
      const safeName = `chap_${activeEditorSection.id.slice(0, 8)}_${Date.now()}.webp`;
      const uploadedUrl = await dataService.uploadReadingMediaImage(
        activeEditorSection.book_id,
        safeName,
        compressed.blob,
        compressed.dataUrl
      );
      const currentMd = editingStoryMdOpen
        ? storyMdDraft
        : activeEditorSection.content_markdown ?? '';
      if (targetIndex !== null) {
        const draftAlt = imgDraftMap[targetIndex]?.alt;
        const nextMd = replaceSectionMarkdownImage(currentMd, targetIndex, uploadedUrl, draftAlt);
        setStoryMdDraft(nextMd);
        await persistSectionMarkdown(
          activeEditorSection,
          nextMd,
          `Đã thay ảnh #${targetIndex + 1} (.webp ${compressed.width}px) và dọn ảnh cũ trên Storage!`
        );
      } else {
        const altToUse = newChapImgAlt.trim() || activeEditorSection.title;
        const pos = resolveSelectedInsertPosition(overridePosKey);
        const nextMd = insertSectionMarkdownImage(currentMd, uploadedUrl, altToUse, pos);
        setNewChapImgUrl('');
        setNewChapImgAlt('');
        setStoryMdDraft(nextMd);
        await persistSectionMarkdown(
          activeEditorSection,
          nextMd,
          `Đã chèn ảnh mới (.webp ${compressed.width}px) vào vị trí đã chọn!`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tải ảnh chương lên.', 'error');
    } finally {
      setImgActionBusyKey(null);
      replacingImgIdxRef.current = null;
    }
  };

  const handleSaveImageMeta = async (targetIndex: number) => {
    if (!activeEditorSection) return;
    const draft = imgDraftMap[targetIndex];
    if (!draft || !draft.url.trim()) {
      onNotify('URL ảnh không được để trống.', 'error');
      return;
    }
    setImgActionBusyKey(`save-${targetIndex}`);
    try {
      const nextMd = replaceSectionMarkdownImage(
        activeEditorSection.content_markdown ?? '',
        targetIndex,
        draft.url.trim(),
        draft.alt
      );
      await persistSectionMarkdown(
        activeEditorSection,
        nextMd,
        `Đã cập nhật ảnh #${targetIndex + 1}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể cập nhật ảnh.', 'error');
    } finally {
      setImgActionBusyKey(null);
    }
  };

  const handleRemoveChapterImage = async (targetIndex: number) => {
    if (!activeEditorSection) return;
    setImgActionBusyKey(`remove-${targetIndex}`);
    try {
      const nextMd = removeSectionMarkdownImage(
        activeEditorSection.content_markdown ?? '',
        targetIndex
      );
      await persistSectionMarkdown(
        activeEditorSection,
        nextMd,
        `Đã xóa ảnh #${targetIndex + 1} khỏi chương và dọn file trên Storage.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể xóa ảnh.', 'error');
    } finally {
      setImgActionBusyKey(null);
    }
  };

  const handleInsertImageByUrl = async (overridePosKey?: string) => {
    if (!activeEditorSection) return;
    if (!newChapImgUrl.trim()) {
      onNotify('Vui lòng dán URL ảnh trước khi chèn.', 'error');
      return;
    }
    setImgActionBusyKey('insert-new');
    try {
      const baseMd = editingStoryMdOpen
        ? storyMdDraft
        : activeEditorSection.content_markdown ?? '';
      const nextMd = insertSectionMarkdownImage(
        baseMd,
        newChapImgUrl.trim(),
        newChapImgAlt.trim() || activeEditorSection.title,
        resolveSelectedInsertPosition(overridePosKey)
      );
      setNewChapImgUrl('');
      setNewChapImgAlt('');
      setStoryMdDraft(nextMd);
      await persistSectionMarkdown(
        activeEditorSection,
        nextMd,
        'Đã chèn ảnh mới vào đúng vị trí trong chương!'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể chèn ảnh.', 'error');
    } finally {
      setImgActionBusyKey(null);
    }
  };

  return { handleUploadChapterImageFile, handleSaveImageMeta, handleRemoveChapterImage,
    handleInsertImageByUrl, handleSaveChapterMarkdownDraft };
}
