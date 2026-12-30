import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Headphones,
  Key,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Save,
  Sparkles,
  Stethoscope,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { ReadingBookCover } from '../../reading/ReadingBookCover';
import { StoryScenePreview } from './StoryScenePreview';
import { dataService } from '../../../services/dataService';
import {
  assertNoBase64MediaUrl,
  resolveAudioUrl,
} from '../../../services/audioUrlService';
import { getInitialPlayableAudioUrl } from '../../../utils/audioPlaybackHelper';
import {
  READING_ACTIVITY_TYPE_LABELS,
  READING_CATEGORY_LABELS,
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingBookStatus,
  ReadingGradingMode,
  ReadingSectionCategory,
  ReadingSectionRecord,
  StorySceneLayers,
  isManualReadingGradingMode,
} from '../../../types/reading';
import {
  extractBookCoverCandidatesFromSections,
  normalizeCoverUrl,
  normalizeStorySceneLayers,
} from '../../../utils/readingCoverHelpers';
import type {
  StorySceneVariantSlot,
} from '../../../types/reading';
import { compressReadingIllustrationToWebp } from '../../../utils/readingMinerUImporter';
import {
  STORY_SCENE_WIDTHS,
  generateResponsiveWebpVariants,
} from '../../../utils/responsiveWebp';

const SCENE_URL_KEY_TO_VARIANT_SLOT: Record<
  'scene' | 'base_url' | 'midground_url' | 'clouds_url' | 'foreground_url' | 'light_url',
  StorySceneVariantSlot
> = {
  scene: 'scene',
  base_url: 'base',
  midground_url: 'midground',
  clouds_url: 'clouds',
  foreground_url: 'foreground',
  light_url: 'light',
};
import { formatAudioTimestamp } from '../../../utils/readingAudioSegmenter';
import { ReadingBulkAnswerKeyPanel } from './ReadingBulkAnswerKeyModal';

export type ReadingBookEditorTab = 'general' | 'sections' | 'answers' | 'bulk_key';

interface SectionRowDraft {
  title: string;
  category: ReadingSectionCategory;
  is_unlocked: boolean;
  audio_url: string;
}

interface ActivityRowDraft {
  grading_mode: ReadingGradingMode;
  allow_student_reference: boolean;
}

interface ReadingBookEditorModalProps {
  open: boolean;
  initialTab?: ReadingBookEditorTab;
  onClose: () => void;
  teacherId: string;
  book: ReadingBookRecord | null;
  sections: ReadingSectionRecord[];
  activities: ReadingActivityRecord[];
  healthIssueCount?: number;
  realSubmissionsCount?: number;
  onReloadWorkspace: () => Promise<void>;
  onSavedNewBook?: (book: ReadingBookRecord) => void;
  onOpenHealthModal: () => void;
  onOpenAudioManager: () => void;
  onOpenSmartImport: () => void;
  onRequestDeleteAllSections: (book: ReadingBookRecord) => void;
  onJumpToSectionEditor: (sectionId: string) => void;
  onEditActivity: (sectionId: string, activity: ReadingActivityRecord) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function summarizeStoredAnswerKey(act: ReadingActivityRecord): string {
  if (isManualReadingGradingMode(act.grading_mode)) {
    const refCount = act.possible_answers?.answers?.length ?? 0;
    if (refCount > 0) return `GV tự chấm • Kèm ${refCount} gợi ý Possible answers`;
    if (act.teacher_reference?.trim()) return 'GV tự chấm • Có ghi chú tham khảo';
    return 'GV tự chấm (tự luận)';
  }
  const key = act.answer_key;
  if (key === null || key === undefined) return 'Chưa cài đáp án';
  if (Array.isArray(key)) {
    return key.length > 0 ? `[${key.slice(0, 5).join(', ')}${key.length > 5 ? ', …' : ''}]` : 'Chưa cài đáp án';
  }
  if (typeof key === 'object') {
    const entries = Object.entries(key);
    if (entries.length === 0) return 'Chưa cài đáp án';
    const preview = entries
      .slice(0, 3)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(' · ');
    return entries.length > 3 ? `${preview} (+${entries.length - 3})` : preview;
  }
  return String(key);
}

export const ReadingBookEditorModal: React.FC<ReadingBookEditorModalProps> = ({
  open,
  initialTab = 'general',
  onClose,
  teacherId,
  book,
  sections,
  activities,
  healthIssueCount = 0,
  realSubmissionsCount = 0,
  onReloadWorkspace,
  onSavedNewBook,
  onOpenHealthModal,
  onOpenAudioManager,
  onOpenSmartImport,
  onRequestDeleteAllSections,
  onJumpToSectionEditor,
  onEditActivity,
  onNotify,
}) => {
  const isEditing = Boolean(book?.id);
  const [applyingBulkKeys, setApplyingBulkKeys] = useState(false);
  const [activeTab, setActiveTab] = useState<ReadingBookEditorTab>(initialTab);

  // Tab 1: General Book Info + Cover + StoryScene + Book-level Audio URL
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [level, setLevel] = useState('Graded Reader • A2 / B1');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const [storySceneUrl, setStorySceneUrl] = useState('');
  const [storySceneLayers, setStorySceneLayers] = useState<StorySceneLayers>({});
  const [bookAudioUrl, setBookAudioUrl] = useState('');
  const [status, setStatus] = useState<ReadingBookStatus>('draft');
  const [showAnswersAfterSubmit, setShowAnswersAfterSubmit] = useState(true);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingSceneSlot, setUploadingSceneSlot] = useState<string | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const sceneFileInputRef = useRef<HTMLInputElement | null>(null);
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Tab 2: Batch Sections & Audio editor
  const [sectionDrafts, setSectionDrafts] = useState<Record<string, SectionRowDraft>>({});
  const [reorderingSec, setReorderingSec] = useState(false);
  const [savingSections, setSavingSections] = useState(false);

  // Tab 3: Batch Activities Grading Mode & Reference visibility
  const [activityDrafts, setActivityDrafts] = useState<Record<string, ActivityRowDraft>>({});
  const [savingActivities, setSavingActivities] = useState(false);

  const bookSections = useMemo(
    () =>
      book
        ? sections
            .filter((s) => s.book_id === book.id)
            .sort((a, b) => a.sort_order - b.sort_order)
        : [],
    [book, sections]
  );

  const bookActivities = useMemo(() => {
    const secIds = new Set(bookSections.map((s) => s.id));
    return activities
      .filter((a) => secIds.has(a.section_id))
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [activities, bookSections]);

  useEffect(() => {
    if (!open) return;
    setActiveTab(book ? initialTab : 'general');
    setTitle(book?.title ?? '');
    setAuthor(book?.author ?? '');
    setLevel(book?.level ?? 'Graded Reader • A2 / B1');
    setDescription(book?.description ?? '');
    setCoverUrl(book?.cover_url ?? '');
    setFailedCoverUrl(null);
    setStorySceneUrl(book?.story_scene_url ?? '');
    setStorySceneLayers(book?.story_scene_layers ?? {});
    setBookAudioUrl(book?.audio_url ?? '');
    setStatus(book?.status ?? 'draft');
    setShowAnswersAfterSubmit(book?.show_answers_after_submit ?? true);
    setSavingGeneral(false);
    setSavingSections(false);
    setSavingActivities(false);
  }, [open, book, initialTab]);

  useEffect(() => {
    if (!open || !book) return;
    const nextSec: Record<string, SectionRowDraft> = {};
    for (const s of bookSections) {
      nextSec[s.id] = {
        title: s.title,
        category: s.category,
        is_unlocked: s.is_unlocked,
        audio_url: s.audio_url ?? '',
      };
    }
    setSectionDrafts(nextSec);

    const nextAct: Record<string, ActivityRowDraft> = {};
    for (const a of bookActivities) {
      nextAct[a.id] = {
        grading_mode: a.grading_mode,
        allow_student_reference: Boolean(a.allow_student_reference),
      };
    }
    setActivityDrafts(nextAct);
  }, [open, book, bookSections, bookActivities]);

  const coverCandidates = useMemo(
    () => (book ? extractBookCoverCandidatesFromSections(bookSections) : []),
    [book, bookSections]
  );

  const handleUploadCover = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).', 'error');
      return;
    }
    setUploadingCover(true);
    try {
      const compressed = await compressReadingIllustrationToWebp(file, {
        maxWidth: 480,
        quality: 0.8,
      });
      const safeName = `cover_${Date.now()}.webp`;
      const uploadedUrl = await dataService.uploadReadingMediaImage(
        book?.id || 'book-cover',
        safeName,
        compressed.blob,
        compressed.dataUrl,
        { strict: true }
      );
      setCoverUrl(uploadedUrl);
      setFailedCoverUrl(null);
      onNotify(
        'Đã tải và tối ưu ảnh bìa sách (.webp)! Bấm Lưu thay đổi để hoàn tất.',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể tải ảnh bìa lên.',
        'error'
      );
    } finally {
      setUploadingCover(false);
    }
  };

  const handleUploadStorySceneAsset = async (
    file: File,
    slot: 'scene' | 'base_url' | 'midground_url' | 'clouds_url' | 'foreground_url' | 'light_url'
  ) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Vui lòng chọn tệp hình ảnh (PNG nền trong suốt, WebP...).', 'error');
      return;
    }
    setUploadingSceneSlot(slot);
    try {
      const ts = Date.now();
      const variants = await generateResponsiveWebpVariants(file, {
        widths: STORY_SCENE_WIDTHS,
        quality: 0.8,
        preserveAlpha: true,
      });
      const uploadedVariants = await Promise.all(
        variants.map(async (v) => {
          const safeName = `scene_${slot}_${v.width}w_${ts}.webp`;
          const url = await dataService.uploadReadingMediaImage(
            book?.id || 'book-scene',
            safeName,
            v.blob,
            v.dataUrl,
            { strict: true }
          );
          return { width: v.width, url };
        })
      );
      const uploadedUrl = uploadedVariants[uploadedVariants.length - 1]!.url;
      const persistVariants = uploadedVariants.length >= 2 ? uploadedVariants : undefined;
      const variantSlot = SCENE_URL_KEY_TO_VARIANT_SLOT[slot];
      if (slot === 'scene') {
        setStorySceneUrl(uploadedUrl);
        setStorySceneLayers((prev) => {
          const nextVariants = { ...(prev.variants ?? {}) };
          if (persistVariants) nextVariants.scene = persistVariants;
          else delete nextVariants.scene;
          return {
            ...prev,
            variants: Object.keys(nextVariants).length > 0 ? nextVariants : undefined,
          };
        });
      } else {
        setStorySceneLayers((prev) => {
          const nextVariants = { ...(prev.variants ?? {}) };
          if (persistVariants) nextVariants[variantSlot] = persistVariants;
          else delete nextVariants[variantSlot];
          return {
            ...prev,
            [slot]: uploadedUrl,
            variants: Object.keys(nextVariants).length > 0 ? nextVariants : undefined,
          };
        });
      }
      onNotify(
        uploadedVariants.length >= 2
          ? `Đã tạo ${uploadedVariants.length} bản WebP (${uploadedVariants.map((v) => `${v.width}w`).join(', ')}) giữ nền trong suốt! Bấm Lưu thay đổi để hoàn tất.`
          : 'Đã tối ưu & tải ảnh StoryScene (.webp giữ nền trong suốt)! Bấm Lưu thay đổi để hoàn tất.',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể tải ảnh StoryScene lên.',
        'error'
      );
    } finally {
      setUploadingSceneSlot(null);
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const cleanAudio = bookAudioUrl.trim();
    try {
      assertNoBase64MediaUrl(cleanAudio);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Link audio không hợp lệ.', 'error');
      return;
    }

    setSavingGeneral(true);
    try {
      const saved = await dataService.upsertReadingBook(teacherId, {
        id: book?.id,
        title: title.trim(),
        author: author.trim() || null,
        level: level.trim() || null,
        description: description.trim() || null,
        cover_url: coverUrl.trim() || null,
        story_scene_url: storySceneUrl.trim() || null,
        story_scene_layers: normalizeStorySceneLayers(storySceneLayers),
        audio_url: cleanAudio || null,
        status: book ? status : 'draft',
        show_answers_after_submit: showAnswersAfterSubmit,
        assigned_student_ids: book?.assigned_student_ids ?? [],
      });
      await onReloadWorkspace();
      onSavedNewBook?.(saved);
      onNotify(
        book
          ? `Đã lưu thông tin sách "${saved.title}".`
          : `Đã tạo đầu sách mới "${saved.title}".`,
        'success'
      );
      if (!book) {
        onClose();
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu thông tin sách.',
        'error'
      );
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleMoveChapter = async (index: number, dir: -1 | 1) => {
    if (!book) return;
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= bookSections.length) return;
    const swapped = [...bookSections];
    const [moved] = swapped.splice(index, 1);
    swapped.splice(nextIdx, 0, moved);
    setReorderingSec(true);
    try {
      await dataService.reorderReadingSections(
        book.id,
        swapped.map((s) => s.id)
      );
      await onReloadWorkspace();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể đổi thứ tự chương.',
        'error'
      );
    } finally {
      setReorderingSec(false);
    }
  };

  const handleSaveSectionsBatch = async () => {
    if (!book) return;
    for (const sec of bookSections) {
      const d = sectionDrafts[sec.id];
      if (!d) continue;
      if (!d.title.trim()) {
        onNotify('Tên chương/mục không được để trống.', 'error');
        return;
      }
      try {
        assertNoBase64MediaUrl(d.audio_url.trim());
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Link audio không hợp lệ.', 'error');
        return;
      }
    }

    setSavingSections(true);
    try {
      let updatedCount = 0;
      for (const sec of bookSections) {
        const d = sectionDrafts[sec.id];
        if (!d) continue;
        const cleanAudio = d.audio_url.trim();
        const prevAudio = (sec.audio_url ?? '').trim();
        const changed =
          d.title.trim() !== sec.title.trim() ||
          d.category !== sec.category ||
          d.is_unlocked !== sec.is_unlocked ||
          cleanAudio !== prevAudio;
        if (!changed) continue;
        await dataService.upsertReadingSection({
          ...sec,
          title: d.title.trim(),
          category: d.category,
          is_unlocked: d.is_unlocked,
          audio_url: cleanAudio || null,
          audio_start_sec: cleanAudio ? null : sec.audio_start_sec ?? null,
          audio_end_sec: cleanAudio ? null : sec.audio_end_sec ?? null,
        });
        updatedCount += 1;
      }
      await onReloadWorkspace();
      onNotify(
        updatedCount > 0
          ? `Đã cập nhật ${updatedCount} chương / cấu hình Audio.`
          : 'Không có thay đổi nào ở danh sách chương.',
        updatedCount > 0 ? 'success' : 'info'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu thay đổi chương.',
        'error'
      );
    } finally {
      setSavingSections(false);
    }
  };

  const handleSaveActivitiesBatch = async () => {
    setSavingActivities(true);
    try {
      let updatedCount = 0;
      for (const act of bookActivities) {
        const d = activityDrafts[act.id];
        if (!d) continue;
        const changed =
          d.grading_mode !== act.grading_mode ||
          d.allow_student_reference !== Boolean(act.allow_student_reference);
        if (!changed) continue;
        await dataService.upsertReadingActivity({
          ...act,
          grading_mode: d.grading_mode,
          allow_student_reference: d.allow_student_reference,
        });
        updatedCount += 1;
      }
      await onReloadWorkspace();
      onNotify(
        updatedCount > 0
          ? `Đã lưu cài đặt chấm & gợi ý cho ${updatedCount} bài tập!`
          : 'Chưa có thay đổi nào ở danh sách bài tập.',
        updatedCount > 0 ? 'success' : 'info'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể cập nhật cài đặt bài tập.',
        'error'
      );
    } finally {
      setSavingActivities(false);
    }
  };

  const dirtySectionsCount = useMemo(
    () =>
      bookSections.filter((sec) => {
        const d = sectionDrafts[sec.id];
        if (!d) return false;
        return (
          d.title.trim() !== sec.title.trim() ||
          d.category !== sec.category ||
          d.is_unlocked !== sec.is_unlocked ||
          d.audio_url.trim() !== (sec.audio_url ?? '').trim()
        );
      }).length,
    [bookSections, sectionDrafts]
  );

  const dirtyActivitiesCount = useMemo(
    () =>
      bookActivities.filter((act) => {
        const d = activityDrafts[act.id];
        if (!d) return false;
        return (
          d.grading_mode !== act.grading_mode ||
          d.allow_student_reference !== Boolean(act.allow_student_reference)
        );
      }).length,
    [bookActivities, activityDrafts]
  );

  const missingKeysCount = useMemo(
    () =>
      bookActivities.filter(
        (a) =>
          !isManualReadingGradingMode(a.grading_mode) &&
          (a.answer_key === null || a.answer_key === undefined)
      ).length,
    [bookActivities]
  );

  const sectionsWithAudioCount = useMemo(
    () =>
      bookSections.filter(
        (s) =>
          Boolean(s.audio_url?.trim()) ||
          (typeof s.audio_end_sec === 'number' &&
            s.audio_end_sec > (s.audio_start_sec ?? 0))
      ).length,
    [bookSections]
  );

  return (
    <Modal
      open={open}
      onClose={() => { if (!applyingBulkKeys) onClose(); }}
      title={
        isEditing
          ? `Sửa sách, Audio & Đáp án — ${book?.title ?? ''}`
          : 'Thêm đầu sách Đọc mở rộng mới'
      }
      maxWidthClass={isEditing ? 'max-w-5xl' : 'max-w-2xl'}
    >
      <div className="space-y-4">
        {isEditing ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--fc-ui-divider)] pb-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={applyingBulkKeys}
                onClick={() => setActiveTab('general')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  activeTab === 'general'
                    ? 'bg-[var(--fc-study-primary)] text-white shadow-2xs'
                    : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>1. Thông tin &amp; Bìa</span>
              </button>

              <button
                type="button"
                disabled={applyingBulkKeys}
                onClick={() => setActiveTab('sections')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  activeTab === 'sections'
                    ? 'bg-[var(--fc-study-primary)] text-white shadow-2xs'
                    : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>2. Chương &amp; Audio ({bookSections.length})</span>
                {sectionsWithAudioCount > 0 ? (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                      activeTab === 'sections'
                        ? 'bg-white/25 text-white'
                        : 'bg-fc-selected text-[var(--fc-study-primary)]'
                    }`}
                  >
                    🎧 {sectionsWithAudioCount}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                disabled={applyingBulkKeys}
                onClick={() => setActiveTab('answers')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  activeTab === 'answers'
                    ? 'bg-[var(--fc-study-primary)] text-white shadow-2xs'
                    : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>3. Chế độ chấm &amp; Đáp án ({bookActivities.length})</span>
                {missingKeysCount > 0 ? (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                      activeTab === 'answers'
                        ? 'bg-fc-pending text-[var(--fc-study-pending)]'
                        : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                    }`}
                  >
                    {missingKeysCount} chưa cài
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('bulk_key')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  activeTab === 'bulk_key'
                    ? 'bg-[var(--fc-study-success)] text-white shadow-2xs'
                    : 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/25 hover:bg-[var(--fc-study-success-bg)]'
                }`}
              >
                <Key className="w-3.5 h-3.5" />
                <span>4. Dán Answer Key hàng loạt</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* TAB 1: GENERAL BOOK METADATA, COVER & BOOK-WIDE AUDIO */}
        {activeTab === 'general' ? (
          <form onSubmit={handleSaveGeneral} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-fc-text mb-1">
                  Tên cuốn sách *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Robin Hood"
                  className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-fc-text mb-1">
                  Tác giả
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="VD: John Escott"
                  className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-fc-text mb-1">
                  Cấp độ (Level)
                </label>
                <input
                  type="text"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  placeholder="Graded Reader • A2 / B1"
                  className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Mô tả ngắn
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tóm tắt nội dung cuốn sách..."
                className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
              />
            </div>

            {/* Cover editor */}
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1.5">
                Ảnh bìa sách (URL, tải ảnh lên hoặc chọn từ chương)
              </label>
              <div className="flex items-start gap-3.5 p-3 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60">
                  <ReadingBookCover
                  title={title.trim() || 'Bìa sách'}
                  author={author.trim() || null}
                  coverUrl={coverUrl}
                  level={level}
                  size="preview"
                  onImageLoad={() => setFailedCoverUrl(null)}
                  onImageError={(url) => setFailedCoverUrl(url)}
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={coverUrl}
                      onChange={(e) => {
                        setCoverUrl(e.target.value);
                        setFailedCoverUrl(null);
                      }}
                      placeholder="https://... (để trống để dùng bìa chữ mặc định)"
                      className="w-full px-3 py-2 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white"
                    />
                    {coverUrl.trim() ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCoverUrl('');
                          setFailedCoverUrl(null);
                        }}
                        title="Xóa ảnh bìa"
                        className="p-2 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-fc-muted hover:text-[var(--fc-study-error)] hover:border-[var(--fc-study-error)]/25 transition-colors shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : null}
                  </div>
                  {(() => {
                    const rawCover = coverUrl.trim();
                    if (!rawCover) return null;
                    const normalized = normalizeCoverUrl(rawCover);
                    if (!normalized) {
                      return (
                        <p role="alert" className="text-[11px] font-medium text-[var(--fc-study-error)]">
                          Liên kết ảnh không hợp lệ (cần bắt đầu bằng https:// hoặc /).
                        </p>
                      );
                    }
                    if (normalized.startsWith('http://')) {
                      return (
                        <p role="alert" className="text-[11px] font-medium text-[var(--fc-study-error)]">
                          Liên kết HTTP thường sẽ bị trình duyệt chặn (CSP) trên bản production — hãy dùng HTTPS hoặc tải ảnh lên.
                        </p>
                      );
                    }
                    if (failedCoverUrl === normalized) {
                      return (
                        <p role="alert" className="text-[11px] font-medium text-[var(--fc-study-error)]">
                          Không tải được ảnh bìa từ liên kết này (có thể lỗi 404, sai tag Release, hết hạn hoặc bị chặn). Hãy kiểm tra lại URL hoặc tải ảnh lên từ máy.
                        </p>
                      );
                    }
                    return null;
                  })()}

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={coverFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void handleUploadCover(file);
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => coverFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-xs font-bold text-[var(--fc-study-primary)] transition-colors disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingCover
                          ? 'Đang nén & tải lên...'
                          : 'Tải ảnh bìa từ máy (WebP)'}
                      </span>
                    </button>
                    <span className="text-[11px] text-fc-muted">
                      Tỉ lệ khuyên dùng 2:3 • tự tối ưu 1200px
                    </span>
                  </div>

                  {coverCandidates.length > 0 ? (
                    <div className="pt-1.5 space-y-1.5">
                      <div className="text-[11px] font-bold text-fc-muted">
                        Chọn nhanh ảnh có sẵn trong sách ({coverCandidates.length}):
                      </div>
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {coverCandidates.map((cand) => {
                          const isSelected = coverUrl.trim() === cand.url;
                          return (
                            <button
                              key={cand.url}
                              type="button"
                              onClick={() => {
                                setCoverUrl(cand.url);
                                setFailedCoverUrl(null);
                              }}
                              title={`Dùng ảnh từ "${cand.sectionTitle}"`}
                              className={`relative w-10 aspect-[2/3] rounded-md overflow-hidden border-2 shrink-0 transition-all ${
                                isSelected
                                  ? 'border-[var(--fc-study-primary)] ring-2 ring-fc-selected-border scale-105'
                                  : 'border-[var(--fc-ui-divider)] hover:border-fc-primary'
                              }`}
                            >
                              <img
                                src={cand.url}
                                alt={cand.sectionTitle}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <section aria-label="StoryScene" className="space-y-3 border-y border-[var(--fc-ui-divider)] py-4">
              <h3 className="text-sm font-bold text-fc-text">StoryScene · Trang chủ học sinh</h3>
              <StoryScenePreview
                key={JSON.stringify([title, coverUrl, storySceneUrl, { ...storySceneLayers, mode: undefined }])}
                bookTitle={title.trim() || 'Tên sách'}
                author={author.trim() || null}
                level={level.trim() || null}
                storySceneUrl={storySceneUrl}
                storySceneLayers={normalizeStorySceneLayers(storySceneLayers)}
                coverUrl={coverUrl}
                onMode={mode => setStorySceneLayers(prev => ({ ...prev, mode }))}
              />
              <details className="space-y-2 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 py-2">
                <summary className="cursor-pointer text-xs font-bold text-fc-text">Ảnh đơn · 16:9</summary>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={storySceneUrl}
                    onChange={(e) => {
                      const nextUrl = e.target.value;
                      setStorySceneUrl(nextUrl);
                      setStorySceneLayers((prev) => {
                        if (!prev.variants?.scene) return prev;
                        const nextVariants = { ...prev.variants };
                        delete nextVariants.scene;
                        return {
                          ...prev,
                          variants: Object.keys(nextVariants).length > 0 ? nextVariants : undefined,
                        };
                      });
                    }}
                    aria-label="Liên kết ảnh đơn" placeholder="https://… (PNG hoặc WebP)"
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white"
                  />
                  {storySceneUrl.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStorySceneUrl('');
                        setStorySceneLayers((prev) => {
                          if (!prev.variants?.scene) return prev;
                          const nextVariants = { ...prev.variants };
                          delete nextVariants.scene;
                          return {
                            ...prev,
                            variants: Object.keys(nextVariants).length > 0 ? nextVariants : undefined,
                          };
                        });
                      }}
                      title="Xóa ảnh StoryScene"
                      className="p-2 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-fc-muted hover:text-[var(--fc-study-error)] hover:border-[var(--fc-study-error)]/25 transition-colors shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={sceneFileInputRef}
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handleUploadStorySceneAsset(file, 'scene');
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingSceneSlot === 'scene'}
                    onClick={() => sceneFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-xs font-bold text-[var(--fc-study-primary)] transition-colors disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingSceneSlot === 'scene'
                        ? 'Đang nén & tải lên...'
                        : 'Tải StoryScene 16:9 (giữ nền trong suốt)'}
                    </span>
                  </button>
                  <span className="text-[11px] text-fc-muted">
                    Ưu tiên PNG/WebP nền trong suốt hoặc #071D26 • 1600×900
                  </span>
                </div>

              </details>
              <details className="rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 py-2">
                <summary className="cursor-pointer text-xs font-bold text-fc-text select-none">
                  Bộ ảnh nhiều lớp · Tối đa 5 ảnh
                </summary>
                <p className="mt-1.5 text-[11px] text-fc-muted">
                  Dùng PNG hoặc WebP nền trong suốt cùng kích thước 1600 × 900. Bắt đầu với lớp 3, sau đó thêm từng lớp từ xa đến gần.
                </p>
                {!(storySceneLayers.base_url ?? '').trim() &&
                Boolean(
                  (storySceneLayers.light_url ?? '').trim() ||
                    (storySceneLayers.clouds_url ?? '').trim() ||
                    (storySceneLayers.midground_url ?? '').trim() ||
                    (storySceneLayers.foreground_url ?? '').trim()
                ) ? (
                  <div className="mt-2 flex items-start gap-1.5 rounded-md border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)] px-2.5 py-1.5 text-[11px] text-[var(--fc-study-pending)]">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Cần điền thêm Lớp 3 (Sách mở &amp; nền cảnh chính) để bật hiển thị ghép lớp.
                    </span>
                  </div>
                ) : null}
                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        key: 'light_url',
                        label: 'Lớp 1 (xa nhất) · Nguồn sáng vàng / mặt trăng (thở ≤8%/6s)',
                        fullWidth: false,
                      },
                      {
                        key: 'clouds_url',
                        label: 'Lớp 2 · Mây / sương hậu cảnh (trôi ±8px/20s)',
                        fullWidth: false,
                      },
                      {
                        key: 'base_url',
                        label: 'Lớp 3 (bắt buộc) · Sách mở & nền cảnh chính (đứng yên)',
                        fullWidth: true,
                      },
                      {
                        key: 'midground_url',
                        label: 'Lớp 4 · Trung cảnh / công trình / chủ thể nổi (đứng yên)',
                        fullWidth: false,
                      },
                      {
                        key: 'foreground_url',
                        label: 'Lớp 5 (gần nhất) · Sóng / tán lá tiền cảnh (nhún ±2px/8s)',
                        fullWidth: false,
                      },
                    ] as const
                  ).map(({ key, label, fullWidth }) => {
                    const val = storySceneLayers[key] ?? '';
                    return (
                      <div
                        key={key}
                        className={`space-y-1 ${fullWidth ? 'sm:col-span-2' : ''}`}
                      >
                        <label className="block text-[11px] font-semibold text-fc-muted">
                          {label}
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            aria-label={label}
                            value={val}
                            onChange={(e) =>
                              setStorySceneLayers((prev) => {
                                const variantSlot = SCENE_URL_KEY_TO_VARIANT_SLOT[key];
                                const nextVariants = prev.variants ? { ...prev.variants } : undefined;
                                if (nextVariants) delete nextVariants[variantSlot];
                                return {
                                  ...prev,
                                  [key]: e.target.value,
                                  ...(prev.variants && {
                                    variants:
                                      nextVariants && Object.keys(nextVariants).length > 0
                                        ? nextVariants
                                        : undefined,
                                  }),
                                };
                              })
                            }
                            placeholder="URL PNG/WebP trong suốt"
                            className="min-w-0 flex-1 px-2 py-1.5 text-[11px] border border-[var(--fc-ui-divider)] rounded-md"
                          />
                          <label className="inline-flex cursor-pointer items-center justify-center rounded-md border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2 py-1.5 text-[11px] font-semibold text-fc-text hover:bg-[var(--fc-study-selected)] hover:text-[var(--fc-study-primary)] shrink-0">
                            {uploadingSceneSlot === key ? '…' : 'Tải'}
                            <input
                              type="file"
                              accept="image/png,image/webp"
                              className="hidden"
                              disabled={uploadingSceneSlot === key}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) void handleUploadStorySceneAsset(file, key);
                              }}
                            />
                          </label>
                          {val.trim() ? (
                            <button
                              type="button"
                              onClick={() =>
                                setStorySceneLayers((prev) => {
                                  const variantSlot = SCENE_URL_KEY_TO_VARIANT_SLOT[key];
                                  const nextVariants = prev.variants ? { ...prev.variants } : undefined;
                                  if (nextVariants) delete nextVariants[variantSlot];
                                  return {
                                    ...prev,
                                    [key]: '',
                                    ...(prev.variants && {
                                      variants:
                                        nextVariants && Object.keys(nextVariants).length > 0
                                          ? nextVariants
                                          : undefined,
                                    }),
                                  };
                                })
                              }
                              aria-label={`Xóa ${label}`}
                              className="p-1.5 rounded-md border border-[var(--fc-ui-divider)] text-fc-muted hover:text-[var(--fc-study-error)] shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </details>
            </section>

            {isEditing ? (
              <>
                {/* Preserved Book-Wide Audio URL */}
                <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-ui-text)]">
                      <Volume2 className="w-4 h-4 text-[var(--fc-study-primary)]" />
                      <span>Link MP3 cả cuốn sách (nếu dùng 1 file dài)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAudioManager();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold"
                    >
                      <Headphones className="w-3.5 h-3.5" />
                      <span>Mở Phòng Audio MP3 (Nghe 10s AI &amp; Cắt mốc)</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="url"
                      value={bookAudioUrl}
                      onChange={(e) => setBookAudioUrl(e.target.value)}
                      placeholder="https://... (để trống nếu gắn MP3 riêng cho từng chương ở Tab 2)"
                      className="flex-1 px-3 py-1.5 text-xs border border-[var(--fc-study-selected-border)] rounded-lg bg-white"
                    />
                    {bookAudioUrl.trim() ? (
                      <button
                        type="button"
                        onClick={() => setBookAudioUrl('')}
                        title="Xóa link MP3 cả cuốn"
                        className="p-1.5 rounded-lg border border-[var(--fc-study-error)]/25 bg-white text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>
                  {bookAudioUrl.trim() ? (
                    <audio
                      controls
                      preload="metadata"
                      src={getInitialPlayableAudioUrl(resolveAudioUrl(bookAudioUrl.trim()) ?? bookAudioUrl.trim())}
                      className="w-full h-8"
                    />
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-fc-text mb-1">
                      Trạng thái sách
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ReadingBookStatus)}
                      className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white"
                    >
                      <option value="draft">Bản nháp (Draft)</option>
                      <option value="published">Đã xuất bản (Published)</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2 sm:pt-5 text-xs font-semibold text-fc-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showAnswersAfterSubmit}
                      onChange={(e) => setShowAnswersAfterSubmit(e.target.checked)}
                      className="rounded border-fc-control text-[var(--fc-study-primary)]"
                    />
                    <span>Hiện đáp án sau khi HS nộp bài</span>
                  </label>
                </div>
              </>
            ) : null}

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-fc-muted border border-[var(--fc-ui-divider)] rounded-lg"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={savingGeneral || !!uploadingSceneSlot}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] rounded-lg disabled:opacity-50"
              >
                {savingGeneral ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{isEditing ? 'Lưu thông tin sách' : 'Tạo sách mới'}</span>
              </button>
            </div>
          </form>
        ) : null}

        {/* TAB 2: INLINE BULK EDIT FOR CHAPTERS, CATEGORY, LOCK/UNLOCK & AUDIO */}
        {isEditing && activeTab === 'sections' && book ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3 py-2.5">
              <div className="text-xs font-bold text-fc-text">
                Chỉnh sửa trực tiếp tên chương, phân loại, khóa/mở và link MP3 của từng phần:
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAudioManager();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold"
                >
                  <Headphones className="w-3 h-3" />
                  <span>Gắn Audio 10s AI / Cắt mốc</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenHealthModal();
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                    healthIssueCount > 0
                      ? 'bg-[var(--fc-study-success)] border-fc-success-ink text-white'
                      : 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
                  }`}
                >
                  <Stethoscope className="w-3 h-3" />
                  <span>
                    Chuẩn hóa{healthIssueCount > 0 ? ` (${healthIssueCount})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSmartImport();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] text-[11px] font-bold"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Nhập / Thay chương</span>
                </button>
                {bookSections.length > 0 ? (
                  <button
                    type="button"
                    disabled={realSubmissionsCount > 0}
                    onClick={() => onRequestDeleteAllSections(book)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                      realSubmissionsCount > 0
                        ? 'bg-fc-workspace border-[var(--fc-ui-divider)] text-fc-muted cursor-not-allowed'
                        : 'bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)]'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>
                      {realSubmissionsCount > 0
                        ? `Khóa xóa (${realSubmissionsCount} bài HS)`
                        : 'Xóa hết'}
                    </span>
                  </button>
                ) : null}
              </div>
            </div>

            {bookSections.length === 0 ? (
              <div className="p-6 text-center text-xs text-fc-muted rounded-xl border border-[var(--fc-ui-divider)]">
                Sách này chưa có chương nào. Hãy bấm &ldquo;Nhập / Thay chương&rdquo; ở trên để tạo mục lục.
              </div>
            ) : (
              <div className="max-h-[52vh] overflow-y-auto space-y-2 pr-1">
                {bookSections.map((sec, idx) => {
                  const d = sectionDrafts[sec.id] ?? {
                    title: sec.title,
                    category: sec.category,
                    is_unlocked: sec.is_unlocked,
                    audio_url: sec.audio_url ?? '',
                  };
                  const secActs = bookActivities.filter((a) => a.section_id === sec.id);
                  const actAudioCount = secActs.filter((a) =>
                    Boolean(a.payload?.audio_url?.trim())
                  ).length;
                  const hasSegment =
                    typeof sec.audio_end_sec === 'number' &&
                    sec.audio_end_sec > (sec.audio_start_sec ?? 0);

                  return (
                    <div
                      key={sec.id}
                      className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-2.5 space-y-2"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                        <div className="md:col-span-5 flex items-center gap-1.5">
                          <span className="text-[11px] font-extrabold text-fc-muted w-5 shrink-0 tabular-nums">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            value={d.title}
                            onChange={(e) =>
                              setSectionDrafts((prev) => ({
                                ...prev,
                                [sec.id]: { ...d, title: e.target.value },
                              }))
                            }
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-bold text-[var(--fc-ui-text)] border border-[var(--fc-ui-divider)] rounded-lg"
                          />
                        </div>

                        <div className="md:col-span-4">
                          <select
                            value={d.category}
                            onChange={(e) =>
                              setSectionDrafts((prev) => ({
                                ...prev,
                                [sec.id]: {
                                  ...d,
                                  category: e.target.value as ReadingSectionCategory,
                                },
                              }))
                            }
                            className="w-full px-2 py-1.5 text-[11px] font-semibold text-fc-text border border-[var(--fc-ui-divider)] rounded-lg bg-[var(--fc-study-workspace)]"
                          >
                            {Object.entries(READING_CATEGORY_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="md:col-span-3 flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={reorderingSec || idx === 0}
                            onClick={() => void handleMoveChapter(idx, -1)}
                            title="Đưa lên trên"
                            className="p-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-fc-muted hover:bg-fc-workspace disabled:opacity-40"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={reorderingSec || idx === bookSections.length - 1}
                            onClick={() => void handleMoveChapter(idx, 1)}
                            title="Đưa xuống dưới"
                            className="p-1.5 rounded-lg border border-[var(--fc-ui-divider)] text-fc-muted hover:bg-fc-workspace disabled:opacity-40"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSectionDrafts((prev) => ({
                                ...prev,
                                [sec.id]: { ...d, is_unlocked: !d.is_unlocked },
                              }))
                            }
                            title={d.is_unlocked ? 'Đang mở' : 'Đang khóa'}
                            className={`p-1.5 rounded-lg border ${
                              d.is_unlocked
                                ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
                                : 'bg-fc-workspace border-fc-control text-fc-muted'
                            }`}
                          >
                            {d.is_unlocked ? (
                              <Unlock className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onJumpToSectionEditor(sec.id);
                            }}
                            className="px-2 py-1 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-[11px] font-bold text-[var(--fc-study-primary)]"
                            title="Mở trang soạn thảo chi tiết của mục này"
                          >
                            Soạn ({secActs.length})
                          </button>
                        </div>
                      </div>

                      {/* Audio row for this section */}
                      <div className="flex flex-wrap items-center gap-2 pl-6 text-[11px]">
                        <Headphones className="w-3.5 h-3.5 text-[var(--fc-study-primary)] shrink-0" />
                        <input
                          type="url"
                          value={d.audio_url}
                          onChange={(e) =>
                            setSectionDrafts((prev) => ({
                              ...prev,
                              [sec.id]: { ...d, audio_url: e.target.value },
                            }))
                          }
                          placeholder={
                            hasSegment && book.audio_url
                              ? `Đang phát đoạn ${formatAudioTimestamp(sec.audio_start_sec ?? 0)}–${formatAudioTimestamp(sec.audio_end_sec ?? 0)} từ MP3 cả cuốn (hoặc dán link riêng...)`
                              : 'Link MP3 riêng cho chương/mục này (https://...)'
                          }
                          className="flex-1 min-w-[200px] px-2.5 py-1 text-[11px] border border-[var(--fc-ui-divider)] rounded-lg bg-[var(--fc-study-workspace)] focus:bg-white"
                        />
                        {d.audio_url.trim() ? (
                          <button
                            type="button"
                            onClick={() =>
                              setSectionDrafts((prev) => ({
                                ...prev,
                                [sec.id]: { ...d, audio_url: '' },
                              }))
                            }
                            className="px-2 py-1 rounded border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] font-bold hover:bg-[var(--fc-study-error-bg)]"
                          >
                            Gỡ link
                          </button>
                        ) : null}
                        {actAudioCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold">
                            +{actAudioCount} bài nghe có audio
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
              <span className="text-xs text-fc-muted">
                {dirtySectionsCount > 0
                  ? `Có ${dirtySectionsCount} mục đang chỉnh sửa chưa lưu.`
                  : 'Mọi mục đã đồng bộ với Database.'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-fc-muted border border-[var(--fc-ui-divider)] rounded-lg"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={savingSections || dirtySectionsCount === 0}
                  onClick={() => void handleSaveSectionsBatch()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] rounded-lg disabled:opacity-50"
                >
                  {savingSections ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Lưu toàn bộ Chương &amp; Audio</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* TAB 3: BULK REVIEW/EDIT GRADING MODE, ALLOW REF & ANSWER SUMMARY */}
        {isEditing && activeTab === 'answers' && book ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3 py-2.5">
              <span className="text-xs text-fc-text font-semibold">
                Kiểm tra nhanh toàn bộ đáp án, đổi chế độ <b>Tự động / GV tự chấm</b>, hoặc mở Tab 4 để dán bộ Answer Key hàng loạt.
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('bulk_key')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold"
              >
                <Key className="w-3.5 h-3.5" />
                <span>Chuyển sang Dán Answer Key hàng loạt</span>
              </button>
            </div>

            {bookActivities.length === 0 ? (
              <div className="p-6 text-center text-xs text-fc-muted rounded-xl border border-[var(--fc-ui-divider)] space-y-2">
                <p>Sách chưa có bài tập nào.</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('bulk_key')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-success)] text-white text-xs font-bold"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Dùng Dán Answer Key (Mode B) để tự tạo khung bài tập</span>
                </button>
              </div>
            ) : (
              <div className="max-h-[52vh] overflow-y-auto space-y-3 pr-1">
                {bookSections.map((sec) => {
                  const secActs = bookActivities.filter((a) => a.section_id === sec.id);
                  if (secActs.length === 0) return null;
                  return (
                    <div
                      key={sec.id}
                      className="rounded-xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden"
                    >
                      <div className="px-3 py-2 bg-fc-workspace border-b border-[var(--fc-ui-divider)] flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                          {sec.title} ({secActs.length} bài tập)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onJumpToSectionEditor(sec.id);
                          }}
                          className="text-[11px] font-bold text-[var(--fc-study-primary)] hover:underline"
                        >
                          Mở soạn thảo mục này →
                        </button>
                      </div>
                      <div className="divide-y divide-fc-divider">
                        {secActs.map((act) => {
                          const d = activityDrafts[act.id] ?? {
                            grading_mode: act.grading_mode,
                            allow_student_reference: Boolean(act.allow_student_reference),
                          };
                          const isManual = isManualReadingGradingMode(d.grading_mode);
                          const hasMissing =
                            !isManual &&
                            (act.answer_key === null || act.answer_key === undefined);
                          return (
                            <div
                              key={act.id}
                              className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-[var(--fc-ui-text)]">
                                    #{act.sort_order} · {act.title || act.instruction.slice(0, 42)}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-fc-workspace text-[10px] font-semibold text-fc-muted">
                                    {READING_ACTIVITY_TYPE_LABELS[act.activity_type]}
                                  </span>
                                  {act.payload?.audio_url?.trim() ? (
                                    <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[10px] font-bold text-[var(--fc-study-pending)]">
                                      🎧 Audio
                                    </span>
                                  ) : null}
                                </div>
                                <div
                                  className={`text-[11px] flex items-center gap-1 ${
                                    hasMissing ? 'text-[var(--fc-study-pending)] font-semibold' : 'text-fc-muted'
                                  }`}
                                >
                                  {hasMissing ? (
                                    <AlertCircle className="w-3.5 h-3.5 text-[var(--fc-study-pending)] shrink-0" />
                                  ) : (
                                    <Key className="w-3 h-3 text-fc-primary shrink-0" />
                                  )}
                                  <span className="truncate">{summarizeStoredAnswerKey(act)}</span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <select
                                  value={d.grading_mode}
                                  onChange={(e) =>
                                    setActivityDrafts((prev) => ({
                                      ...prev,
                                      [act.id]: {
                                        ...d,
                                        grading_mode: e.target.value as ReadingGradingMode,
                                      },
                                    }))
                                  }
                                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold ${
                                    isManual
                                      ? 'bg-[var(--fc-study-pending-bg)] border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)]'
                                      : 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
                                  }`}
                                >
                                  <option value="auto">Tự động chấm (Auto)</option>
                                  <option value="manual">GV tự chấm (Manual)</option>
                                  <option value="opinion_only">Ghi nhận ý kiến</option>
                                </select>

                                <label className="inline-flex items-center gap-1 text-[11px] text-fc-muted cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={d.allow_student_reference}
                                    onChange={(e) =>
                                      setActivityDrafts((prev) => ({
                                        ...prev,
                                        [act.id]: {
                                          ...d,
                                          allow_student_reference: e.target.checked,
                                        },
                                      }))
                                    }
                                    className="rounded border-fc-control text-[var(--fc-study-primary)]"
                                  />
                                  <span>Hiện gợi ý</span>
                                </label>

                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onEditActivity(sec.id, act);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-ui-divider)] text-[11px] font-bold text-[var(--fc-study-primary)]"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Sửa chi tiết</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
              <span className="text-xs text-fc-muted">
                {dirtyActivitiesCount > 0
                  ? `Có ${dirtyActivitiesCount} bài tập đã đổi chế độ chấm / gợi ý chưa lưu.`
                  : 'Mọi cấu hình bài tập đã đồng bộ.'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-fc-muted border border-[var(--fc-ui-divider)] rounded-lg"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={savingActivities || dirtyActivitiesCount === 0}
                  onClick={() => void handleSaveActivitiesBatch()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] rounded-lg disabled:opacity-50"
                >
                  {savingActivities ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Lưu cài đặt bài tập</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* TAB 4: UNIFIED BULK ANSWER KEY IMPORTER */}
        {isEditing && activeTab === 'bulk_key' && book ? (
          <ReadingBulkAnswerKeyPanel
            active={open && activeTab === 'bulk_key'}
            onApplyingChange={setApplyingBulkKeys}
            onClose={onClose}
            book={book}
            sections={sections}
            activities={activities}
            onNotify={onNotify}
            onApplied={async () => {
              await onReloadWorkspace();
            }}
          />
        ) : null}
      </div>
    </Modal>
  );
};
