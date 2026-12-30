import type { ReadingBookRecord } from '../../types';
import React from 'react';
import { Headphones, Lock, Pencil, Trash2, Unlock } from 'lucide-react';
import { READING_CATEGORY_LABELS, ReadingActivityRecord, ReadingSectionRecord } from '../../types';
import { CopyStudentLinkButton } from './shared/CopyStudentLinkButton';
import { formatAudioTimestamp, resolveEffectiveSectionAudio } from '../../utils/readingAudioSegmenter';

interface TeacherChapterListProps {
  bookSections: ReadingSectionRecord[];
  activities: ReadingActivityRecord[];
  selectedBook: ReadingBookRecord;
  selectedEditorSecId: string;
  setSelectedEditorSecId: React.Dispatch<React.SetStateAction<string>>;
  worksheetId: string | null | undefined;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
  openEditSectionModal: (sec: ReadingSectionRecord) => void;
  setDeleteSectionTarget: React.Dispatch<React.SetStateAction<ReadingSectionRecord | null>>;
  handleToggleSectionLock: (sec: ReadingSectionRecord) => Promise<void>;
}

export function TeacherChapterList({ bookSections, activities, selectedBook, selectedEditorSecId, setSelectedEditorSecId, worksheetId,
  onNotify, openEditSectionModal, setDeleteSectionTarget, handleToggleSectionLock }: TeacherChapterListProps) {
  return (
    <>
      <div className="lg:col-span-4 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-3.5 space-y-2 max-h-[75vh] overflow-y-auto">
        <div className="px-2 pb-1 text-xs font-extrabold uppercase tracking-wider text-fc-muted">
          Mục lục ({bookSections.length} mục)
        </div>

        {bookSections.map((sec) => {
          const secActs = activities.filter((a) => a.section_id === sec.id);
          const missingKeysCount = secActs.filter(
            (a) =>
              a.grading_mode === 'auto' &&
              (a.answer_key === null || a.answer_key === undefined)
          ).length;
          const secEffectiveAudio = resolveEffectiveSectionAudio(
            sec,
            selectedBook.audio_url,
            bookSections
          );
          const secActAudioCount = secActs.filter((a) =>
            Boolean(a.payload?.audio_url?.trim())
          ).length;
          const active = sec.id === selectedEditorSecId;

          return (
            <div
              key={sec.id}
              onClick={() => setSelectedEditorSecId(sec.id)}
              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                active
                  ? 'bg-[var(--fc-study-selected)] border-fc-primary'
                  : 'bg-white border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--fc-ui-text)] truncate">
                  {sec.title}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] mt-0.5">
                  <span className="text-fc-muted">
                    {worksheetId ? 'Phần bài tập' : READING_CATEGORY_LABELS[sec.category]}
                  </span>
                  {missingKeysCount > 0 ? (
                    <span className="px-1.5 py-0.2 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold">
                      Chờ cài {missingKeysCount} đáp án
                    </span>
                  ) : (
                    <span className="text-[var(--fc-study-success-ink)] font-semibold">
                      ✓ Đủ cấu hình
                    </span>
                  )}
                  {secEffectiveAudio ? (
                    <span
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-fc-selected text-[var(--fc-study-primary)] font-bold"
                      title={
                        secEffectiveAudio.mode === 'section_standalone'
                          ? `Audio riêng: ${secEffectiveAudio.url}`
                          : secEffectiveAudio.mode === 'book_segment'
                            ? `Đoạn ${formatAudioTimestamp(secEffectiveAudio.startSec)}–${formatAudioTimestamp(secEffectiveAudio.endSec ?? 0)}`
                            : `Kế thừa MP3 cả cuốn: ${secEffectiveAudio.url}`
                      }
                    >
                      <Headphones className="w-2.5 h-2.5" />
                      {secEffectiveAudio.mode === 'book_segment'
                        ? `${formatAudioTimestamp(secEffectiveAudio.startSec)}–${formatAudioTimestamp(secEffectiveAudio.endSec ?? 0)}`
                        : secEffectiveAudio.mode === 'section_standalone'
                          ? 'MP3'
                          : 'Audio sách'}
                    </span>
                  ) : null}
                  {secActAudioCount > 0 ? (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold">
                      🎧 +{secActAudioCount} BT
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <CopyStudentLinkButton
                  target={
                    worksheetId
                      ? {
                          kind: 'text_worksheet',
                          worksheetId: selectedBook.id,
                          sectionId: sec.id,
                        }
                      : {
                          kind: 'reading_book',
                          bookId: selectedBook.id,
                          sectionId: sec.id,
                        }
                  }
                  title={selectedBook.title}
                  subtitle={sec.title}
                  isDraft={selectedBook.status !== 'published'}
                  variant="icon"
                  stopPropagation
                  testId={`copy-reading-section-link-${sec.id}`}
                  onNotify={onNotify}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditSectionModal(sec);
                  }}
                  title="Sửa tên & phân loại chương"
                  className="p-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-fc-muted hover:text-[var(--fc-study-primary)] hover:border-[var(--fc-study-primary)]/45"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteSectionTarget(sec);
                  }}
                  title="Xóa chương này"
                  className="p-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-fc-muted hover:text-[var(--fc-study-error)] hover:border-[var(--fc-study-error)]/35"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleToggleSectionLock(sec);
                  }}
                  title={
                    sec.is_unlocked
                      ? 'Đang mở cho học sinh (Bấm để khóa tạm thời)'
                      : 'Đang khóa (Bấm để mở khóa cho học sinh)'
                  }
                  className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                    sec.is_unlocked
                      ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-study-success-bg)]'
                      : 'bg-fc-workspace border-fc-control text-fc-muted hover:bg-fc-divider'
                  }`}
                >
                  {sec.is_unlocked ? (
                    <Unlock className="w-3.5 h-3.5" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
