import type { ReadingBookRecord } from '../../types';
import { getInitialPlayableAudioUrl } from '../../utils/audioPlaybackHelper';
import React from 'react';
import { Eye, FileText, Headphones, Image as ImageIcon, Pencil, Plus, Save, Sparkles, Trash2, Upload, Volume2 } from 'lucide-react';
import { ReadingActivityRecord, ReadingSectionRecord } from '../../types';
import { countMarkdownWords } from '../../utils/readingMinerUImporter';
import { extractSectionMarkdownImages, listSectionMarkdownInsertAnchors } from '../../utils/readingSectionImageEditor';
import { isCharacterOrIntroSection } from '../../utils/readingStoryParser';
import { resolveAudioUrl } from '../../services/audioUrlService';
import { formatAudioTimestamp, resolveEffectiveSectionAudio } from '../../utils/readingAudioSegmenter';

interface TeacherChapterEditorProps {
  selectedEditorSecId: string;
  activeEditorSection: ReadingSectionRecord | null;
  bookSections: ReadingSectionRecord[];
  editorActivities: ReadingActivityRecord[];
  setStudentPreviewOpen: React.Dispatch<React.SetStateAction<boolean>>;
  worksheetId: string | null | undefined;
  setAiExtractModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setEditingActivityTarget: React.Dispatch<React.SetStateAction<ReadingActivityRecord | null>>;
  setActivityEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  selectedBook: ReadingBookRecord;
  secAudioDraft: string;
  setAudioManagerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSecAudioDraft: React.Dispatch<React.SetStateAction<string>>;
  savingSecAudio: boolean;
  handleSaveSectionAudioInline: (overrideUrl?: string | undefined) => Promise<void>;
  moveAudioTargetSecId: string;
  setMoveAudioTargetSecId: React.Dispatch<React.SetStateAction<string>>;
  handleMoveSectionAudioToTarget: () => Promise<void>;
  chapterImgFileInputRef: React.RefObject<HTMLInputElement | null>;
  replacingImgIdxRef: React.RefObject<number | null>;
  handleUploadChapterImageFile: (file: File, targetIndex: number | null, overridePosKey?: string | undefined) => Promise<void>;
  newChapImgFileInputRef: React.RefObject<HTMLInputElement | null>;
  mdInlineImgInputRef: React.RefObject<HTMLInputElement | null>;
  imgDraftMap: Record<number, { url: string; alt: string; }>;
  imgActionBusyKey: string | null;
  setImgDraftMap: React.Dispatch<React.SetStateAction<Record<number, { url: string; alt: string; }>>>;
  handleSaveImageMeta: (targetIndex: number) => Promise<void>;
  handleRemoveChapterImage: (targetIndex: number) => Promise<void>;
  newChapImgUrl: string;
  setNewChapImgUrl: React.Dispatch<React.SetStateAction<string>>;
  newChapImgAlt: string;
  setNewChapImgAlt: React.Dispatch<React.SetStateAction<string>>;
  newChapImgPos: string;
  setNewChapImgPos: React.Dispatch<React.SetStateAction<string>>;
  editingStoryMdOpen: boolean;
  storyMdDraft: string;
  handleInsertImageByUrl: (overridePosKey?: string | undefined) => Promise<void>;
  setEditingStoryMdOpen: React.Dispatch<React.SetStateAction<boolean>>;
  storyMdTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  storyMdCursorRef: React.RefObject<{ start: number; end: number; }>;
  setStoryMdDraft: React.Dispatch<React.SetStateAction<string>>;
  savingStoryMd: boolean;
  handleSaveChapterMarkdownDraft: () => Promise<void>;
}

export function TeacherChapterEditor({ selectedEditorSecId, activeEditorSection, bookSections, editorActivities, setStudentPreviewOpen,
  worksheetId, setAiExtractModalOpen, setEditingActivityTarget, setActivityEditorOpen, selectedBook,
  secAudioDraft, setAudioManagerOpen, setSecAudioDraft, savingSecAudio, handleSaveSectionAudioInline,
  moveAudioTargetSecId, setMoveAudioTargetSecId, handleMoveSectionAudioToTarget,
  chapterImgFileInputRef, replacingImgIdxRef, handleUploadChapterImageFile, newChapImgFileInputRef,
  mdInlineImgInputRef, imgDraftMap, imgActionBusyKey, setImgDraftMap, handleSaveImageMeta,
  handleRemoveChapterImage, newChapImgUrl, setNewChapImgUrl, newChapImgAlt, setNewChapImgAlt,
  newChapImgPos, setNewChapImgPos, editingStoryMdOpen, storyMdDraft, handleInsertImageByUrl,
  setEditingStoryMdOpen, storyMdTextareaRef, storyMdCursorRef, setStoryMdDraft, savingStoryMd,
  handleSaveChapterMarkdownDraft }: TeacherChapterEditorProps) {
  return (
    <>
      {selectedEditorSecId ? (
        (() => {
          const activeSec = activeEditorSection ?? bookSections.find((s) => s.id === selectedEditorSecId);
          const secWordCount = activeSec?.word_count ?? 0;
          const currentMd = activeSec?.content_markdown ?? '';
          const hasStoryMarkdown = Boolean(currentMd.trim());
          const sectionImages = extractSectionMarkdownImages(currentMd);
          return (
            <>
              <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-fc-text">
                  <span>{activeSec?.title || 'Chương đang chọn'}</span>
                  <span className="text-fc-muted font-normal">
                    ({editorActivities.length} bài tập)
                  </span>
                  {secWordCount > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[11px] font-semibold text-[var(--fc-study-primary)]">
                      <FileText className="w-3 h-3" />
                      {secWordCount.toLocaleString('vi-VN')} từ truyện
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeSec ? (
                    <button
                      type="button"
                      onClick={() => setStudentPreviewOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fc-workspace hover:bg-fc-divider border border-fc-control text-fc-text text-xs font-bold"
                      title={worksheetId ? "Xem đáp án và lời giải của mục này" : "Xem thử giao diện chương này"}
                    >
                      <Eye className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                      <span>{worksheetId ? "Xem lời giải" : "Xem như Học sinh"}</span>
                    </button>
                  ) : null}
                  {hasStoryMarkdown && activeSec?.content_markdown ? (
                    <button
                      type="button"
                      onClick={() => setAiExtractModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] text-xs font-bold"
                      title="Dùng AI quét Markdown của chương để tách câu hỏi & gợi ý đáp án"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-pending)]" />
                      <span>AI bóc tách bài tập</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingActivityTarget(null);
                      setActivityEditorOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm bài tập mới vào mục này</span>
                  </button>
                </div>
              </div>

              {activeSec ? (() => {
                const effAudio = resolveEffectiveSectionAudio(
                  activeSec,
                  selectedBook.audio_url,
                  bookSections
                );
                const resolvedPreviewUrl = effAudio
                  ? resolveAudioUrl(effAudio.url)
                  : null;
                const exerciseAudio = editorActivities.filter(act => Boolean(act.payload?.audio_url?.trim()));
                const hasDirectUrl = Boolean((activeSec.audio_url ?? '').trim());
                const audioChanged =
                  secAudioDraft.trim() !== (activeSec.audio_url ?? '').trim();

                return (
                  <div className="bg-[var(--fc-study-selected)]/50 border border-[var(--fc-study-selected-border)] rounded-2xl px-4 py-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--fc-ui-text)]">
                          <Headphones className="w-4 h-4 text-[var(--fc-study-primary)]" />
                          <span>Audio của mục này</span>
                        </span>
                        {effAudio ? (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)]">
                            {effAudio.mode === 'section_standalone'
                              ? 'MP3 riêng của mục'
                              : effAudio.mode === 'book_segment'
                                ? `Đoạn ${formatAudioTimestamp(effAudio.startSec)}–${formatAudioTimestamp(effAudio.endSec ?? 0)} (MP3 cả cuốn)`
                                : 'Kế thừa MP3 cả cuốn'}
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-fc-muted">
                            {exerciseAudio.length ? `Audio riêng trong ${exerciseAudio.length} bài tập` : "Chưa gắn audio cho mục này"}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setAudioManagerOpen(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)]"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Mở Phòng Audio MP3</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="url"
                        value={secAudioDraft}
                        onChange={(e) => setSecAudioDraft(e.target.value)}
                        placeholder="Dán URL MP3 riêng cho mục này (https://...)..."
                        className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-[var(--fc-study-selected-border)] bg-white text-xs text-[var(--fc-ui-text)]"
                      />
                      <button
                        type="button"
                        disabled={savingSecAudio || !audioChanged}
                        onClick={() => void handleSaveSectionAudioInline()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                      >
                        <Save className="w-3 h-3" />
                        <span>{savingSecAudio ? 'Đang lưu...' : 'Lưu Audio'}</span>
                      </button>
                      {hasDirectUrl || secAudioDraft.trim() ? (
                        <button
                          type="button"
                          disabled={savingSecAudio}
                          onClick={() => {
                            setSecAudioDraft('');
                            if (hasDirectUrl) {
                              void handleSaveSectionAudioInline('');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[11px] font-bold text-[var(--fc-study-error)] disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Gỡ</span>
                        </button>
                      ) : null}
                    </div>

                    {hasDirectUrl && bookSections.length > 1 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] text-fc-muted font-semibold">
                          Gắn nhầm mục? Chuyển audio này sang:
                        </span>
                        <select
                          value={moveAudioTargetSecId}
                          onChange={(e) => setMoveAudioTargetSecId(e.target.value)}
                          className="px-2 py-1 rounded-lg border border-fc-control bg-white text-[11px] text-fc-text"
                        >
                          <option value="">-- Chọn chương/mục đích --</option>
                          {bookSections
                            .filter((s) => s.id !== activeSec.id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.title}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          disabled={!moveAudioTargetSecId || savingSecAudio}
                          onClick={() => void handleMoveSectionAudioToTarget()}
                          className="px-2.5 py-1 rounded-lg bg-[var(--fc-study-pending-bg)] hover:bg-fc-pending-bg border border-[var(--fc-study-pending)]/30 text-[11px] font-bold text-[var(--fc-study-pending)] disabled:opacity-40"
                        >
                          Chuyển ngay
                        </button>
                      </div>
                    ) : null}

                    {exerciseAudio.length > 0 && (
                      <details className="rounded-lg border border-[var(--fc-ui-divider)] bg-white p-2">
                        <summary className="cursor-pointer font-semibold text-fc-text">Audio đã gắn cho bài tập ({exerciseAudio.length})</summary>
                        <div className="mt-2 space-y-2">
                          {exerciseAudio.map((act, i) => (
                            <div key={act.id} className="space-y-1">
                              <p className="font-semibold text-fc-text">{act.title || `Bài nghe ${i+1}`} · {act.payload.audio_label || 'MP3 riêng'}</p>
                              <audio controls preload="none" src={getInitialPlayableAudioUrl(resolveAudioUrl(act.payload.audio_url) ?? '') || undefined} className="w-full" aria-label={`Audio bài tập ${act.title || i+1}`} />
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                    {resolvedPreviewUrl ? (
                      <audio
                        key={`${activeSec.id}:${resolvedPreviewUrl}`}
                        controls
                        preload="metadata"
                        src={getInitialPlayableAudioUrl(resolvedPreviewUrl)}
                        className="w-full h-8"
                      />
                    ) : null}
                  </div>
                );
              })() : null}

              {activeSec ? (
                <details className="bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-2xl px-4 py-2.5 text-xs">
                  <summary className="cursor-pointer font-bold text-fc-text select-none flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                      Quản lý ảnh &amp; Nội dung chương ({sectionImages.length} ảnh •{' '}
                      {secWordCount} từ)
                    </span>
                    <span className="text-[11px] font-normal text-fc-muted">
                      Bấm để mở/thu gọn
                    </span>
                  </summary>

                  <input
                    ref={chapterImgFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f && replacingImgIdxRef.current !== null) {
                        void handleUploadChapterImageFile(f, replacingImgIdxRef.current);
                      }
                    }}
                  />
                  <input
                    ref={newChapImgFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) {
                        void handleUploadChapterImageFile(f, null);
                      }
                    }}
                  />
                  <input
                    ref={mdInlineImgInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) {
                        void handleUploadChapterImageFile(f, null, 'cursor');
                      }
                    }}
                  />

                  <div className="mt-3 pt-3 border-t border-[var(--fc-ui-divider)] space-y-3">
                    {/* Embedded chapter images */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wide text-fc-muted">
                          Ảnh minh họa trong chương ({sectionImages.length})
                        </span>
                        {isCharacterOrIntroSection(activeSec) ? (
                          <span className="text-[10px] font-semibold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] px-2 py-0.5 rounded-full">
                            Mục Giới thiệu: tự động tối ưu 1200px sắc nét
                          </span>
                        ) : null}
                      </div>

                      {sectionImages.length === 0 ? (
                        <p className="text-[11px] text-fc-muted italic">
                          Chương này chưa có ảnh minh họa nào trong Markdown.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {sectionImages.map((img) => {
                            const draft = imgDraftMap[img.index] ?? {
                              url: img.url,
                              alt: img.alt,
                            };
                            const isBusy =
                              imgActionBusyKey === `replace-${img.index}` ||
                              imgActionBusyKey === `save-${img.index}` ||
                              imgActionBusyKey === `remove-${img.index}`;
                            return (
                              <div
                                key={`${img.index}-${img.url}`}
                                className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-2.5 flex gap-2.5 items-start"
                              >
                                <img
                                  src={img.url}
                                  alt={img.alt || `Ảnh ${img.index + 1}`}
                                  className="w-20 h-20 object-cover rounded-lg border border-[var(--fc-ui-divider)] bg-fc-workspace shrink-0"
                                />
                                <div className="flex-1 min-w-0 space-y-1.5">
                                  <div className="text-[11px] font-bold text-fc-text">
                                    Ảnh #{img.index + 1}
                                  </div>
                                  <input
                                    type="text"
                                    value={draft.url}
                                    onChange={(e) =>
                                      setImgDraftMap((prev) => ({
                                        ...prev,
                                        [img.index]: {
                                          ...draft,
                                          url: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder="URL ảnh..."
                                    className="w-full px-2 py-1 text-[11px] border border-[var(--fc-ui-divider)] rounded-md"
                                  />
                                  <input
                                    type="text"
                                    value={draft.alt}
                                    onChange={(e) =>
                                      setImgDraftMap((prev) => ({
                                        ...prev,
                                        [img.index]: {
                                          ...draft,
                                          alt: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder="Mô tả ảnh (alt text)..."
                                    className="w-full px-2 py-1 text-[11px] border border-[var(--fc-ui-divider)] rounded-md"
                                  />
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    <button
                                      type="button"
                                      disabled={Boolean(imgActionBusyKey)}
                                      onClick={() => void handleSaveImageMeta(img.index)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] text-[11px] font-bold disabled:opacity-50"
                                    >
                                      <Save className="w-3 h-3" />
                                      <span>Lưu URL/Alt</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={Boolean(imgActionBusyKey)}
                                      onClick={() => {
                                        replacingImgIdxRef.current = img.index;
                                        chapterImgFileInputRef.current?.click();
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--fc-study-success-bg)] hover:bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] text-[11px] font-bold disabled:opacity-50"
                                    >
                                      <Upload className="w-3 h-3" />
                                      <span>
                                        {isBusy ? 'Đang xử lý...' : 'Đổi ảnh từ máy'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={Boolean(imgActionBusyKey)}
                                      onClick={() =>
                                        void handleRemoveChapterImage(img.index)
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] text-[11px] font-bold disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Xóa</span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Insert new image */}
                    <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-2.5 space-y-2">
                      <div className="text-[11px] font-bold text-fc-text">
                        ➕ Chèn ảnh mới vào chương
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          value={newChapImgUrl}
                          onChange={(e) => setNewChapImgUrl(e.target.value)}
                          placeholder="Dán URL ảnh hoặc chọn tải từ máy..."
                          className="flex-1 min-w-[180px] px-2.5 py-1.5 text-[11px] border border-[var(--fc-ui-divider)] rounded-lg"
                        />
                        <input
                          type="text"
                          value={newChapImgAlt}
                          onChange={(e) => setNewChapImgAlt(e.target.value)}
                          placeholder="Chú thích ảnh (tùy chọn)"
                          className="w-40 px-2.5 py-1.5 text-[11px] border border-[var(--fc-ui-divider)] rounded-lg"
                        />
                        <select
                          value={newChapImgPos}
                          onChange={(e) => setNewChapImgPos(e.target.value)}
                          className="max-w-[260px] px-2 py-1.5 text-[11px] font-semibold border border-[var(--fc-ui-divider)] rounded-lg bg-[var(--fc-study-workspace)]"
                          title="Chọn vị trí chèn ảnh (đầu, giữa các đoạn văn, hoặc cuối chương)"
                        >
                          <option value="bottom">Chèn cuối chương</option>
                          <option value="top">Chèn đầu chương</option>
                          {editingStoryMdOpen ? (
                            <option value="cursor">
                              📍 Chèn tại vị trí con trỏ Markdown
                            </option>
                          ) : null}
                          {listSectionMarkdownInsertAnchors(
                            editingStoryMdOpen ? storyMdDraft : currentMd
                          ).map((anchor) => (
                            <option
                              key={anchor.blockIndex}
                              value={`after-${anchor.blockIndex}`}
                            >
                              ↳ Sau đoạn {anchor.blockIndex + 1}: &ldquo;
                              {anchor.preview}&rdquo;
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={Boolean(imgActionBusyKey) || !newChapImgUrl.trim()}
                          onClick={() => void handleInsertImageByUrl()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Chèn URL</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(imgActionBusyKey)}
                          onClick={() => newChapImgFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-[11px] font-bold disabled:opacity-50"
                        >
                          <Upload className="w-3 h-3" />
                          <span>
                            {imgActionBusyKey === 'insert-new'
                              ? 'Đang tải...'
                              : 'Tải ảnh từ máy'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Inline Markdown Editor */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-fc-text">
                          Văn bản Markdown của chương
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingStoryMdOpen((prev) => !prev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-fc-workspace border border-fc-control text-fc-text text-[11px] font-bold"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>
                            {editingStoryMdOpen
                              ? 'Đóng trình sửa'
                              : 'Sửa văn bản Markdown'}
                          </span>
                        </button>
                      </div>

                      {editingStoryMdOpen ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] rounded-xl px-3 py-1.5">
                            <span className="text-[11px] font-semibold text-[var(--fc-ui-text)]">
                              Đặt con trỏ vào giữa 2 đoạn văn (hoặc Ctrl+V / Cmd+V ảnh trực tiếp) để chèn ảnh xen giữa chữ:
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={Boolean(imgActionBusyKey)}
                                onClick={() => mdInlineImgInputRef.current?.click()}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-[11px] font-bold disabled:opacity-50"
                              >
                                <Upload className="w-3 h-3" />
                                <span>
                                  {imgActionBusyKey === 'insert-new'
                                    ? 'Đang chèn ảnh...'
                                    : 'Chèn ảnh từ máy tại con trỏ'}
                                </span>
                              </button>
                              {newChapImgUrl.trim() ? (
                                <button
                                  type="button"
                                  disabled={Boolean(imgActionBusyKey)}
                                  onClick={() =>
                                    void handleInsertImageByUrl('cursor')
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Chèn URL trên tại con trỏ</span>
                                </button>
                              ) : null}
                            </div>
                          </div>
                          <textarea
                            ref={storyMdTextareaRef}
                            rows={12}
                            value={storyMdDraft}
                            onChange={(e) => {
                              storyMdCursorRef.current = {
                                start: e.target.selectionStart ?? e.target.value.length,
                                end: e.target.selectionEnd ?? e.target.value.length,
                              };
                              setStoryMdDraft(e.target.value);
                            }}
                            onSelect={(e) => {
                              storyMdCursorRef.current = {
                                start: e.currentTarget.selectionStart ?? 0,
                                end: e.currentTarget.selectionEnd ?? 0,
                              };
                            }}
                            onKeyUp={(e) => {
                              storyMdCursorRef.current = {
                                start: e.currentTarget.selectionStart ?? 0,
                                end: e.currentTarget.selectionEnd ?? 0,
                              };
                            }}
                            onClick={(e) => {
                              storyMdCursorRef.current = {
                                start: e.currentTarget.selectionStart ?? 0,
                                end: e.currentTarget.selectionEnd ?? 0,
                              };
                            }}
                            onPaste={(e) => {
                              const items = e.clipboardData?.files;
                              const imgFile = items
                                ? Array.from(items).find((f) =>
                                    f.type.startsWith('image/')
                                  )
                                : undefined;
                              if (imgFile) {
                                e.preventDefault();
                                storyMdCursorRef.current = {
                                  start: e.currentTarget.selectionStart ?? 0,
                                  end: e.currentTarget.selectionEnd ?? 0,
                                };
                                void handleUploadChapterImageFile(
                                  imgFile,
                                  null,
                                  'cursor'
                                );
                              }
                            }}
                            placeholder="Nhập hoặc dán nội dung Markdown của chương..."
                            className="w-full min-h-[240px] resize-y font-mono text-[12px] leading-relaxed p-3 rounded-xl border border-[var(--fc-study-primary)]/45 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-fc-muted">
                              Ước tính sau sửa:{' '}
                              <b>{countMarkdownWords(storyMdDraft)} từ</b>
                              {' · '}Nhấn Enter 1 lần để xuống dòng ngay, Enter 2 lần để tách đoạn.
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setStoryMdDraft(currentMd);
                                  setEditingStoryMdOpen(false);
                                }}
                                className="px-3 py-1.5 rounded-lg border border-fc-control bg-white text-[11px] font-bold text-fc-text"
                              >
                                Hủy
                              </button>
                              <button
                                type="button"
                                disabled={savingStoryMd}
                                onClick={() => void handleSaveChapterMarkdownDraft()}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>
                                  {savingStoryMd ? 'Đang lưu...' : 'Lưu Markdown'}
                                </span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : hasStoryMarkdown ? (
                        <div className="max-h-48 overflow-y-auto whitespace-pre-wrap text-[12px] leading-relaxed text-fc-text bg-white border border-[var(--fc-ui-divider)] rounded-xl p-2.5">
                          {currentMd}
                        </div>
                      ) : (
                        <p className="text-[11px] text-fc-muted italic">
                          Chưa có nội dung văn bản cho mục này.
                        </p>
                      )}
                    </div>
                  </div>
                </details>
              ) : null}
            </>
          );
        })()
      ) : null}
    </>
  );
}
