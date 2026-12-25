import React from 'react';
import { Bell, CheckCircle2, Eye, EyeOff, RotateCcw, Send } from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { WordDiffComparison } from '../../reading/WordDiffComparison';
import { ReadingCitationLinks } from '../../reading/ReadingCitationLinks';
import type { StudentFeedbackPreviewModel } from '../../../utils/studentFeedbackPreview';

interface StudentFeedbackPreviewModalProps {
  open: boolean;
  preview: StudentFeedbackPreviewModel;
  citationSource?: { sectionId: string; bookTitle: string; sectionTitle: string; contentMarkdown: string };
  canPublish: boolean;
  missingPartTitles?: string[];
  saving?: boolean;
  onClose: () => void;
  onJumpToMissing?: () => void;
  onPublish: () => void;
}

const VERDICT_LABEL: Record<string, string> = {
  pass: 'Đạt',
  partial: 'Đạt 1 phần',
  needs_revision: 'Cần sửa',
};

export const StudentFeedbackPreviewModal: React.FC<StudentFeedbackPreviewModalProps> = ({
  open,
  preview,
  citationSource,
  canPublish,
  missingPartTitles = [],
  saving = false,
  onClose,
  onJumpToMissing,
  onPublish,
}) => {
  const hasMissing = missingPartTitles.length > 0;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Xem trước dưới góc nhìn học sinh"
      subtitle={`Những gì ${preview.studentName} sẽ nhìn thấy sau khi giáo viên bấm Trả bài`}
      maxWidthClass="max-w-3xl"
      bodyClassName="p-4 sm:p-6 space-y-5"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[var(--fc-ui-muted)]">
            {hasMissing
              ? `Còn ${missingPartTitles.length} phần chưa chấm — nên quay lại hoàn tất trước khi trả bài.`
              : 'Thông báo chỉ gửi khi bấm Trả bài.'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {hasMissing && onJumpToMissing ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-4 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                >
                  Đóng xem trước
                </button>
                <button
                  type="button"
                  onClick={onJumpToMissing}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-4 text-xs font-bold text-white hover:bg-[var(--fc-study-hover)]"
                >
                  <span>Quay lại phần còn thiếu</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-4 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                >
                  Quay lại chỉnh sửa
                </button>
                <button
                  type="button"
                  disabled={!canPublish || saving}
                  onClick={onPublish}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-4 text-xs font-bold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{saving ? 'Đang trả bài…' : `Trả bài cho ${preview.studentName}`}</span>
                </button>
              </>
            )}
          </div>
        </div>
      }
    >
      <div data-testid="student-feedback-preview-modal" className="space-y-5">
        {hasMissing ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--fc-study-pending)]/40 bg-[var(--fc-study-pending-bg)] px-4 py-3 text-xs text-[var(--fc-study-pending)] space-y-1"
          >
            <p className="font-bold">
              Chưa hoàn tất: còn {missingPartTitles.length} phần chưa chấm ({missingPartTitles.join(', ')}).
            </p>
            <p>
              Hãy quay lại hoàn tất phần còn thiếu để tránh gửi phản hồi chưa đầy đủ cho học sinh.
            </p>
          </div>
        ) : null}
        {/* 1. Điểm học sinh sẽ nhận */}
        <section className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
            <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)]" aria-hidden="true" />
            <span>1. Điểm học sinh sẽ nhận</span>
          </h4>
          {preview.scores.hasAnyScore ? (
            <div className="flex flex-wrap gap-2">
              {preview.scores.autoTotal > 0 ? (
                <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-3.5 py-2 text-xs">
                  <span className="text-[var(--fc-ui-muted)]">Trắc nghiệm: </span>
                  <strong className="tabular-nums text-[var(--fc-study-success-ink)]">
                    {preview.scores.autoScore}/{preview.scores.autoTotal}
                  </strong>
                </div>
              ) : null}
              {preview.scores.manualItems.map((item) => (
                <div
                  key={item.activityId}
                  className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 py-2 text-xs flex flex-wrap items-center gap-2"
                >
                  <span className="font-semibold text-[var(--fc-ui-text)]">{item.label}</span>
                  {item.score !== null ? (
                    <strong className="tabular-nums text-[var(--fc-study-primary)]">
                      {item.score}/{item.maxScore}
                    </strong>
                  ) : null}
                  {item.verdict ? (
                    <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-primary)]">
                      {VERDICT_LABEL[item.verdict] ?? item.verdict}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs italic text-[var(--fc-ui-muted)]">
              Chưa có điểm số hiển thị cho bài này.
            </p>
          )}
        </section>

        {/* 2. Nhận xét được công bố */}
        <section className="space-y-2.5">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
            <Eye className="w-4 h-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
            <span>2. Nhận xét được công bố</span>
          </h4>
          {preview.overallFeedback ? (
            <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/45 p-3.5 text-sm leading-relaxed text-[var(--fc-study-text)] whitespace-pre-wrap">
              {preview.overallFeedback}
            </div>
          ) : (
            <p className="text-xs italic text-[var(--fc-ui-muted)]">Chưa có nhận xét tổng kết.</p>
          )}

          {preview.publishedQuestions.length > 0 ? (
            <div className="divide-y divide-[var(--fc-ui-divider)] rounded-xl border border-[var(--fc-ui-divider)] bg-white">
              {preview.publishedQuestions.map((q) => (
                <div key={`${q.activityId}__${q.itemKey}`} className="p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--fc-ui-text)]">
                      {q.activityLabel} · {q.questionLabel}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {q.chips.map((chip) => (
                        <span
                          key={chip}
                          className="rounded-full border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fc-ui-text)]"
                        >
                          {chip}
                        </span>
                      ))}
                      {q.redoRequired ? (
                        <span className="rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-pending)]">
                          Bắt buộc sửa lại
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {q.correctedText ? (
                    <WordDiffComparison
                      variant="student-inline"
                      originalText={q.originalText}
                      correctedText={q.correctedText}
                    />
                  ) : null}
                  {q.comment ? (
                    <p className="text-sm leading-relaxed text-[var(--fc-ui-text)] whitespace-pre-wrap">
                      {q.comment}
                    </p>
                  ) : null}
                  {q.citations?.length ? <ReadingCitationLinks citations={q.citations} source={citationSource} /> : null}
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* 3. Câu bắt buộc sửa lại */}
        <section className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
            <RotateCcw className="w-4 h-4 text-[var(--fc-study-pending)]" aria-hidden="true" />
            <span>3. Câu bắt buộc sửa lại ({preview.redoQuestions.length})</span>
          </h4>
          {preview.redoQuestions.length > 0 ? (
            <ul className="space-y-1.5">
              {preview.redoQuestions.map((r, idx) => (
                <li
                  key={`${r.activityLabel}-${r.questionLabel}-${idx}`}
                  className="rounded-xl border border-[var(--fc-study-pending)]/35 bg-[var(--fc-study-pending-bg)] px-3.5 py-2 text-xs text-[var(--fc-study-pending)]"
                >
                  <strong className="font-bold">
                    {r.activityLabel} · {r.questionLabel}:
                  </strong>{' '}
                  {r.reason}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs italic text-[var(--fc-ui-muted)]">
              Không có câu nào yêu cầu học sinh viết lại.
            </p>
          )}
        </section>

        {/* 4. Phần đáp án được phép xem */}
        <section className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
            <EyeOff className="w-4 h-4 text-[var(--fc-ui-muted)]" aria-hidden="true" />
            <span>4. Phần đáp án học sinh được phép xem</span>
          </h4>
          {preview.visibleAnswerKeys.length > 0 ? (
            <ul className="space-y-1 text-xs text-[var(--fc-ui-text)]">
              {preview.visibleAnswerKeys.map((item) => (
                <li key={item.activityId} className="rounded-lg bg-[var(--fc-ui-workspace)] px-3 py-2">
                  <strong>{item.activityLabel}:</strong> {item.summary}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs italic text-[var(--fc-ui-muted)]">
              Bài này không có đáp án mẫu công bố kèm theo.
            </p>
          )}
          {preview.hasHiddenTeacherReference ? (
            <p className="text-[11px] font-medium text-[var(--fc-ui-muted)]">
              Ghi chú tham khảo nội bộ của giáo viên được ẩn hoàn toàn khỏi màn hình học sinh.
            </p>
          ) : null}
        </section>

        {/* 5. Nội dung thông báo */}
        <section className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
            <Bell className="w-4 h-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
            <span>5. Nội dung thông báo</span>
          </h4>
          <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3.5 shadow-2xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--fc-study-text)]">
                {preview.notificationPreview.title}
              </span>
              {hasMissing ? (
                <span className="rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--fc-study-pending)]">
                  Chưa hoàn tất (còn {missingPartTitles.length} phần)
                </span>
              ) : preview.notificationPreview.requiresRedo ? (
                <span className="rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--fc-study-pending)]">
                  Cần sửa lại
                </span>
              ) : (
                <span className="rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--fc-study-success-ink)]">
                  Đã chấm
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-[var(--fc-ui-muted)]">
              {preview.notificationPreview.summaryPreview}
            </p>
            <p className="pt-1 text-[11px] font-medium text-[var(--fc-study-pending)]">
              {preview.notificationPreview.note}
            </p>
          </div>
        </section>
      </div>
    </Modal>
  );
};
