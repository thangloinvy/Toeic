import React from 'react';
import { AlertCircle, CheckCircle2, Headphones, Pencil, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { READING_ACTIVITY_TYPE_LABELS, ReadingActivityRecord, ReadingSectionRecord, ReadingStudentActivityAnswer } from '../../types';
import { ReadingActivityRenderer } from '../reading/ReadingActivityRenderer';
import { collectMatchingWordsForSection, detectMissingVocabularyExercisesFromSectionMarkdown } from '../../utils/readingBookHealthDoctor';
import { isCharacterOrIntroSection } from '../../utils/readingStoryParser';
import { detectMatchingUpgradeFromActivity } from '../../utils/matchingBoardHelper';
import { detectWordSearchUpgradeFromActivity } from '../../utils/readingWordSearchHelper';
import { extractAutoActivitiesFromExerciseMarkdown, extractReferencedChapterNumbers } from '../../utils/readingZipSmartOrganizer';

interface TeacherExerciseEditorProps {
  bookSections: ReadingSectionRecord[];
  openCreateSectionModal: () => void;
  setSmartImportInitMode: React.Dispatch<React.SetStateAction<"new_book" | "append_book">>;
  setSmartImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  selectedEditorSecId: string;
  activities: ReadingActivityRecord[];
  editorActivities: ReadingActivityRecord[];
  mergeIntoStoryTargetId: string;
  mergingSecIntoStory: boolean;
  handleMergeExerciseSectionIntoStory: (exerciseSec: ReadingSectionRecord, targetStorySec: ReadingSectionRecord) => Promise<void>;
  setMergeIntoStoryTargetId: React.Dispatch<React.SetStateAction<string>>;
  savingKeyId: string | null;
  setSavingKeyId: React.Dispatch<React.SetStateAction<string | null>>;
  onReloadWorkspace: (tables?: readonly string[] | undefined) => Promise<void>;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
  setEditingActivityTarget: React.Dispatch<React.SetStateAction<ReadingActivityRecord | null>>;
  setActivityEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setDeleteActivityTarget: React.Dispatch<React.SetStateAction<ReadingActivityRecord | null>>;
  keyDrafts: Record<string, ReadingStudentActivityAnswer>;
  setKeyDrafts: React.Dispatch<React.SetStateAction<Record<string, ReadingStudentActivityAnswer>>>;
  handleSaveAnswerKey: (act: ReadingActivityRecord, clear?: boolean) => Promise<void>;
}

export function TeacherExerciseEditor({ bookSections, openCreateSectionModal, setSmartImportInitMode, setSmartImportOpen,
  selectedEditorSecId, activities, editorActivities, mergeIntoStoryTargetId, mergingSecIntoStory,
  handleMergeExerciseSectionIntoStory, setMergeIntoStoryTargetId, savingKeyId, setSavingKeyId,
  onReloadWorkspace, onNotify, setEditingActivityTarget, setActivityEditorOpen,
  setDeleteActivityTarget, keyDrafts, setKeyDrafts, handleSaveAnswerKey }: TeacherExerciseEditorProps) {
  return (
    <>
      {bookSections.length === 0 ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-8 text-center space-y-3">
          <p className="text-xs sm:text-sm text-fc-muted">
            Sách này chưa có chương / mục nào. Hãy bấm <b>&ldquo;Thêm chương đầu tiên&rdquo;</b> hoặc nhập nhanh từ file MinerU (.zip / .md) &amp; Text.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={openCreateSectionModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm chương đầu tiên</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSmartImportInitMode('append_book');
                setSmartImportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold"
            >
              <Sparkles className="w-4 h-4" />
              <span>Nhập nhanh chương (MD / ZIP / Text)</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {(() => {
            const currentIdx = bookSections.findIndex(
              (s) => s.id === selectedEditorSecId
            );
            const currentEditorSec =
              currentIdx >= 0 ? bookSections[currentIdx] : undefined;
            if (!currentEditorSec) return null;

            const curWordCount = currentEditorSec.word_count ?? 0;
            const storyCandidates = bookSections.filter(
              (s) =>
                s.id !== currentEditorSec.id &&
                ((s.word_count ?? 0) >= 80 ||
                  Boolean(s.content_markdown?.trim())) &&
                !isCharacterOrIntroSection(s)
            );

            // Case A: Đang mở chương truyện chưa có bài tập, ngay phía dưới là mục bài tập tách rời
            const nextSec =
              currentIdx + 1 < bookSections.length
                ? bookSections[currentIdx + 1]
                : undefined;
            const nextSecActs = nextSec
              ? activities.filter((a) => a.section_id === nextSec.id)
              : [];
            const nextAutoExtractableCount =
              nextSec &&
              nextSecActs.length === 0 &&
              (nextSec.word_count ?? 0) < 250 &&
              !isCharacterOrIntroSection(nextSec)
                ? extractAutoActivitiesFromExerciseMarkdown(
                    nextSec.content_markdown ?? '',
                    nextSec.title
                  ).length
                : 0;
            const nextDisplayActsCount =
              nextSecActs.length > 0
                ? nextSecActs.length
                : nextAutoExtractableCount;
            const nextIsSplitExerciseSibling =
              Boolean(nextSec) &&
              curWordCount >= 80 &&
              editorActivities.length === 0 &&
              nextDisplayActsCount > 0 &&
              (nextSec!.word_count ?? 0) < 250 &&
              !isCharacterOrIntroSection(nextSec!);

            // Case B: Đang mở mục bài tập tách rời (chỉ có bài tập, ít/không có văn bản truyện)
            const curAutoExtractableCount =
              editorActivities.length === 0 &&
              curWordCount < 250 &&
              !isCharacterOrIntroSection(currentEditorSec)
                ? extractAutoActivitiesFromExerciseMarkdown(
                    currentEditorSec.content_markdown ?? '',
                    currentEditorSec.title
                  ).length
                : 0;
            const isExerciseOnlyBlock =
              (editorActivities.length > 0 ||
                curAutoExtractableCount > 0) &&
              curWordCount < 250 &&
              !isCharacterOrIntroSection(currentEditorSec) &&
              storyCandidates.length > 0;

            let suggestedTargetStory: ReadingSectionRecord | undefined;
            if (isExerciseOnlyBlock) {
              const refs = extractReferencedChapterNumbers(
                currentEditorSec.title
              );
              if (refs.length === 1) {
                suggestedTargetStory = storyCandidates.find((c) =>
                  extractReferencedChapterNumbers(c.title).includes(refs[0])
                );
              }
              if (!suggestedTargetStory) {
                for (let k = currentIdx - 1; k >= 0; k--) {
                  const prev = bookSections[k];
                  if (
                    (prev.word_count ?? 0) >= 80 &&
                    !isCharacterOrIntroSection(prev)
                  ) {
                    suggestedTargetStory = prev;
                    break;
                  }
                }
              }
            }

            const effectiveTargetId =
              mergeIntoStoryTargetId || suggestedTargetStory?.id || '';
            const targetStoryObj = storyCandidates.find(
              (c) => c.id === effectiveTargetId
            );

            const missingVocabDrafts =
              detectMissingVocabularyExercisesFromSectionMarkdown(
                currentEditorSec,
                editorActivities
              );
            const labels = missingVocabDrafts.map((d) =>
              d.activity_type === 'matching'
                ? 'Matching'
                : 'Word Search'
            );

            return (
              <>
                {nextIsSplitExerciseSibling && nextSec ? (
                  <div className="px-3.5 py-2.5 rounded-2xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[var(--fc-study-pending)]">
                      <Sparkles className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" />
                      <span>
                        Phát hiện mục <b>{nextSec.title}</b> ({nextDisplayActsCount} bài tập) đang nằm tách ngay bên dưới — gộp vào cột Phải của chương này để hiển thị chia đôi màn hình?
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={mergingSecIntoStory}
                      onClick={() =>
                        void handleMergeExerciseSectionIntoStory(
                          nextSec,
                          currentEditorSec
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending)] hover:opacity-90 text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {mergingSecIntoStory
                          ? 'Đang gộp...'
                          : `Gộp ${nextDisplayActsCount} bài tập vào chương này`}
                      </span>
                    </button>
                  </div>
                ) : null}

                {isExerciseOnlyBlock ? (
                  <div className="px-3.5 py-2.5 rounded-2xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[var(--fc-study-pending)]">
                      Mục này đang tách riêng phần bài tập (chưa có truyện bên trái). Gộp sang cột Phải của:
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={effectiveTargetId}
                        onChange={(e) =>
                          setMergeIntoStoryTargetId(e.target.value)
                        }
                        className="px-2.5 py-1 rounded-lg border border-[var(--fc-study-pending)]/30 bg-white text-xs font-semibold text-[var(--fc-ui-text)]"
                      >
                        <option value="">-- Chọn chương truyện --</option>
                        {storyCandidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!targetStoryObj || mergingSecIntoStory}
                        onClick={() => {
                          if (targetStoryObj) {
                            void handleMergeExerciseSectionIntoStory(
                              currentEditorSec,
                              targetStoryObj
                            );
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending)] hover:opacity-90 text-white text-[11px] font-bold disabled:opacity-40"
                      >
                        {mergingSecIntoStory
                          ? 'Đang gộp...'
                          : 'Gộp chia đôi màn hình'}
                      </button>
                    </div>
                  </div>
                ) : null}

                {missingVocabDrafts.length > 0 ? (
                  <div className="px-3.5 py-2.5 rounded-2xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/45 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[var(--fc-ui-text)]">
                      <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
                      <span>
                        Phát hiện bài tập <b>{labels.join(' + ')}</b> nằm trong văn bản của mục này chưa tách ra!
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={savingKeyId === `extract-${currentEditorSec.id}`}
                      onClick={async () => {
                        setSavingKeyId(`extract-${currentEditorSec.id}`);
                        try {
                          const baseOrder = editorActivities.length;
                          for (
                            let idx = 0;
                            idx < missingVocabDrafts.length;
                            idx++
                          ) {
                            const draft = missingVocabDrafts[idx];
                            await dataService.upsertReadingActivity({
                              section_id: currentEditorSec.id,
                              sort_order: baseOrder + idx + 1,
                              title: draft.title,
                              instruction: draft.instruction,
                              activity_type: draft.activity_type,
                              grading_mode: draft.grading_mode,
                              payload: draft.payload,
                              answer_key: draft.answer_key,
                            });
                          }
                          await onReloadWorkspace();
                          onNotify(
                            `Đã tách thành công ${missingVocabDrafts.length} bài tập (${labels.join(' + ')}) vào mục "${currentEditorSec.title}"!`,
                            'success'
                          );
                        } catch (err) {
                          onNotify(
                            err instanceof Error
                              ? err.message
                              : 'Không thể tách bài tập Vocabulary.',
                            'error'
                          );
                        } finally {
                          setSavingKeyId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Tách thành bài tập tương tác ngay</span>
                    </button>
                  </div>
                ) : null}
              </>
            );
          })()}

          {editorActivities.length === 0 ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-8 text-center space-y-3">
          <p className="text-xs sm:text-sm text-fc-muted">
            Mục này chưa có bài tập nào. Bấm nút bên dưới để tạo bài tập (Chọn nhiều đáp án, True/False, Điền từ, Tự luận…).
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingActivityTarget(null);
              setActivityEditorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo bài tập mới ngay</span>
          </button>
        </div>
      ) : (
        editorActivities.map((act) => {
          const isAuto = act.grading_mode === 'auto';
          const hasSavedKey =
            act.answer_key !== null && act.answer_key !== undefined;
          const matchingUpgrade = detectMatchingUpgradeFromActivity(act);
          const wsUpgrade = !matchingUpgrade
            ? detectWordSearchUpgradeFromActivity(
                act,
                collectMatchingWordsForSection(editorActivities)
              )
            : null;

          return (
            <div key={act.id} className="space-y-2">
              {matchingUpgrade ? (
                <div className="px-3 py-2 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-study-success-ink)]">
                    <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-success)] shrink-0" />
                    <span>
                      {matchingUpgrade.reason} — có thể chuyển ngay sang dạng Thẻ Nối cặp (Matching) như phần Vocab!
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={savingKeyId === act.id}
                    onClick={async () => {
                      setSavingKeyId(act.id);
                      try {
                        await dataService.upsertReadingActivity({
                          ...act,
                          activity_type: 'matching',
                          grading_mode: 'auto',
                          payload: matchingUpgrade.payload,
                        });
                        await onReloadWorkspace();
                        onNotify(
                          `Đã nâng cấp "${act.title || 'bài tập'}" sang dạng Nối cặp (Matching)!`,
                          'success'
                        );
                      } catch (err) {
                        onNotify(
                          err instanceof Error
                            ? err.message
                            : 'Không thể nâng cấp bài tập sang Matching.',
                          'error'
                        );
                      } finally {
                        setSavingKeyId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Nâng cấp sang Matching</span>
                  </button>
                </div>
              ) : null}

              {wsUpgrade ? (
                <div className="px-3 py-2 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-study-success-ink)]">
                    <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-success)] shrink-0" />
                    <span>
                      {wsUpgrade.reason} — chuyển ngay sang Ô chữ Word Search kéo chọn như phần Vocab!
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={savingKeyId === act.id}
                    onClick={async () => {
                      setSavingKeyId(act.id);
                      try {
                        await dataService.upsertReadingActivity({
                          ...act,
                          activity_type: 'text_highlight',
                          grading_mode: 'auto',
                          payload: wsUpgrade.payload,
                          answer_key: wsUpgrade.answerKey,
                        });
                        await onReloadWorkspace();
                        onNotify(
                          `Đã nâng cấp "${act.title || 'bài tập'}" sang Ô chữ Word Search!`,
                          'success'
                        );
                      } catch (err) {
                        onNotify(
                          err instanceof Error
                            ? err.message
                            : 'Không thể nâng cấp bài tập sang Word Search.',
                          'error'
                        );
                      } finally {
                        setSavingKeyId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Nâng cấp sang Word Search</span>
                  </button>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-fc-workspace border border-[var(--fc-ui-divider)] text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-fc-text">
                    #{act.sort_order} · {act.title || 'Bài tập'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-[var(--fc-ui-divider)] text-[11px] font-semibold text-[var(--fc-study-primary)]">
                    {READING_ACTIVITY_TYPE_LABELS[act.activity_type]}
                  </span>
                  {act.payload?.audio_url?.trim() ? (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[11px] font-bold text-[var(--fc-study-pending)]"
                      title={act.payload.audio_url.trim()}
                    >
                      <Headphones className="w-3 h-3 text-[var(--fc-study-pending)]" />
                      <span>Audio bài nghe</span>
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingActivityTarget(act);
                      setActivityEditorOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]/45 font-bold text-[var(--fc-study-primary)]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Sửa nội dung bài tập</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteActivityTarget(act)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-error)]/35 font-semibold text-[var(--fc-study-error)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa</span>
                  </button>
                </div>
              </div>

              <ReadingActivityRenderer
                activity={act}
                mode={isAuto ? 'key_editor' : 'review'}
                value={keyDrafts[act.id]}
                onChange={(next) =>
                  setKeyDrafts((prev) => ({ ...prev, [act.id]: next }))
                }
                showTeacherSamples
              />

              {isAuto ? (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-ui-text)]">
                    {hasSavedKey ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)]" />
                        <span>Đã cài đáp án tự động cho bài này</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-4 h-4 text-[var(--fc-study-pending)]" />
                        <span>
                          Hãy chọn đáp án đúng trực tiếp ở khung trên rồi bấm Lưu đáp án
                        </span>
                      </>
                    )}
                  </span>

                  <div className="flex items-center gap-2">
                    {hasSavedKey ? (
                      <button
                        type="button"
                        disabled={savingKeyId === act.id}
                        onClick={() => void handleSaveAnswerKey(act, true)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-fc-muted hover:text-[var(--fc-study-error)] font-semibold"
                      >
                        Xóa đáp án
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={savingKeyId === act.id}
                      onClick={() => void handleSaveAnswerKey(act, false)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white font-bold disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {savingKeyId === act.id ? 'Đang lưu...' : 'Lưu đáp án chuẩn'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })
      )}
          {editorActivities.length > 0 ? (
            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setEditingActivityTarget(null);
                  setActivityEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>
                  Thêm bài tập tiếp theo (#{editorActivities.length + 1})
                </span>
              </button>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
