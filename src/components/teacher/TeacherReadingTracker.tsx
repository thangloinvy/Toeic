import type { ReadingGradingIndex } from './reading/readingGradingIndex';
import { isReadingSubmissionCompletedByStudent } from '../../utils/progressStatusHelpers';
import React from 'react';
import { BarChart3, Clock, Copy, Gauge, Settings2, Users } from 'lucide-react';
import { AssignmentTrack, ReadingBookRecord, ReadingSectionRecord, StudentFeedbackNotificationRecord, WorkspaceSnapshot, isReadingFeedbackModule } from '../../types';
import { FilteredEmptyBanner } from './layout/FilteredEmptyBanner';
import { FeedbackReceiptBadge } from './FeedbackReceiptBadge';
import { computeAverageReadingWpm, formatReadingDuration } from '../../utils/readingWpmHelper';
import { isSubmissionRedoPendingForStudent, isSubmissionRedoResubmitted } from '../../utils/readingFeedbackCodec';
import { getLocalReviewedAt } from '../../services/modules/inboxReviewService';
import { auditReadingSubmissionPendingParts } from '../../utils/pendingGradingAuditor';
import { shortSectionBadgeTitle } from './reading/ReadingSectionEditorModal';
import type { StudentRecord } from '../../types/index';

interface TeacherReadingTrackerProps {
  bookSections: ReadingSectionRecord[];
  chapterPreviewId: string | null;
  gradingQueue: { studentId: string; sectionId: string; needsReview: boolean; }[];
  selectedBook: ReadingBookRecord;
  setChapterPreviewId: React.Dispatch<React.SetStateAction<string | null>>;
  trackedStudents: StudentRecord[];
  openReviewDrawer: (studentId: string, sectionId: string, focusActivityId?: string | null | undefined) => void;
  worksheetId: string | null | undefined;
  setAssignPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  assignPickerOpen: boolean;
  selectedAssignedIds: string[];
  savingAssignedBookIds: Record<string, boolean>;
  matrixStatusFilter: "all" | "ungraded" | "partial" | "check";
  setMatrixStatusFilter: React.Dispatch<React.SetStateAction<"all" | "ungraded" | "partial" | "check">>;
  hiddenAssignedCount: number;
  onClearFilters: (() => void) | undefined;
  students: StudentRecord[];
  handleToggleAssignedStudent: (book: ReadingBookRecord, stuId: string) => Promise<void>;
  hasExplicitAssignment: boolean;
  totalAssignedCount: number;
  selectedClassId: string;
  selectedTrack: "all" | AssignmentTrack;
  workspace: WorkspaceSnapshot;
  gradingIndex: ReadingGradingIndex;
  legacySubmittedOnlyIds: Set<string>;
  setAnalyticsStudentTarget: React.Dispatch<React.SetStateAction<{ id: string; name: string; } | null>>;
  handleCopyZaloProgress: (stuId: string) => void;
  feedbackReceipts: StudentFeedbackNotificationRecord[];
}

export function TeacherReadingTracker({ bookSections, chapterPreviewId, gradingQueue, selectedBook, setChapterPreviewId, trackedStudents,
  openReviewDrawer, worksheetId, setAssignPickerOpen, assignPickerOpen, selectedAssignedIds,
  savingAssignedBookIds, matrixStatusFilter, setMatrixStatusFilter, hiddenAssignedCount,
  onClearFilters, students, handleToggleAssignedStudent, hasExplicitAssignment, totalAssignedCount,
  selectedClassId, selectedTrack, workspace, gradingIndex, legacySubmittedOnlyIds,
  setAnalyticsStudentTarget, handleCopyZaloProgress, feedbackReceipts }: TeacherReadingTrackerProps) {
  return (
    <>
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-5 space-y-4 shadow-xs">
        {bookSections.length > 0 && (()=>{const chapter=bookSections.find(sec=>sec.id===chapterPreviewId)??bookSections[0];const chapterRows=gradingQueue.filter(q=>q.sectionId===chapter.id);const pending=chapterRows.filter(q=>q.needsReview);return <section className="fc-context-workbench" aria-label="Theo dõi từng chương" data-testid="reading-chapter-preview"><div className="fc-context-workbench__detail"><span className="fc-context-workbench__kicker">MỤC LỤC · {bookSections.length} MỤC</span><h3>{selectedBook.title}</h3><div className="grid gap-1">{bookSections.map(sec=><button key={sec.id} type="button" className="fc-context-workbench__select text-left" aria-pressed={sec.id===chapter.id} onClick={()=>setChapterPreviewId(sec.id)}>{sec.title} · {gradingQueue.filter(q=>q.sectionId===sec.id).length}/{trackedStudents.length} có bài nộp</button>)}</div></div><aside className="fc-context-workbench__detail"><span className="fc-context-workbench__kicker">{selectedBook.title}</span><h3>{chapter.title}</h3><div className="fc-context-workbench__dark"><p>{chapterRows.length}/{trackedStudents.length} học viên có bài nộp</p><small>{pending.length} bài đang cần xem</small></div><p>{Math.max(0,trackedStudents.length-chapterRows.length)} học viên chưa có bài nộp được ghi nhận. Chưa có bài nộp không đồng nghĩa chưa đọc.</p>{pending.map(row=><button type="button" key={row.studentId} className="fc-button min-h-11 px-3 text-left" onClick={()=>openReviewDrawer(row.studentId,chapter.id)}>Xem bài · {trackedStudents.find(stu=>stu.id===row.studentId)?.name ?? 'Học sinh'}</button>)}</aside></section>;})()}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-ui-muted)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-ui-text)] border border-[var(--fc-study-selected-border)] font-semibold">
              <Users className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
              <span>Đang theo dõi {trackedStudents.length} học sinh</span>
            </span>
            {!worksheetId ? (
              <button
                type="button"
                onClick={() => setAssignPickerOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
                  assignPickerOpen
                    ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                    : 'bg-white hover:bg-[var(--fc-ui-workspace)] text-fc-text border-[var(--fc-ui-divider)]'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Giao sách ({selectedAssignedIds.length})</span>
                {savingAssignedBookIds[selectedBook.id] ? (
                  <span className="text-[10px] opacity-80 font-normal">Đang lưu…</span>
                ) : null}
              </button>
            ) : null}
            <span>
              Nhấp vào từng ô mục để xem chi tiết, chấm câu tự luận hoặc gửi nhận xét.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-fc-workspace border border-fc-control" />
              Chưa làm
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[var(--fc-study-pending-bg)] border border-fc-pending" />
              Đang làm
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--fc-study-error)]" />
              Chấm đỏ: Chưa chấm / HS vừa sửa lại
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-fc-pending" />
              Chấm cam: Chấm dở
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[var(--fc-study-success-bg)] border border-fc-success" />
              GV đã chấm
            </span>
          </div>
        </div>

        {/* Matrix quick status filter */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc ma trận theo trạng thái">
          {(
            [
              { id: 'all' as const, label: 'Tất cả' },
              { id: 'ungraded' as const, label: 'Chờ chấm' },
              { id: 'partial' as const, label: 'Chấm dở' },
              { id: 'check' as const, label: 'Cần kiểm tra' },
            ] as const
          ).map((tab) => {
            const active = matrixStatusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMatrixStatusFilter(tab.id)}
                className={`min-h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                    : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {assignPickerOpen && !worksheetId ? (
          <div
            data-testid="reading-assign-picker"
            className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/80 p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-fc-text">
                  Chọn học sinh được giao &amp; theo dõi trong sách &ldquo;{selectedBook.title}&rdquo; ({selectedAssignedIds.length} HS):
                </span>
                {savingAssignedBookIds[selectedBook.id] ? (
                  <span className="text-[11px] font-semibold text-[var(--fc-study-primary)]">Đang lưu…</span>
                ) : null}
                {hiddenAssignedCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--fc-study-pending)] font-semibold">
                    <span>(+{hiddenAssignedCount} HS ở lớp/hệ khác)</span>
                    {onClearFilters ? (
                      <button
                        type="button"
                        onClick={onClearFilters}
                        className="underline hover:text-[var(--fc-study-pending)] font-bold"
                      >
                        Hiện tất cả
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setAssignPickerOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] hover:bg-fc-workspace font-semibold text-fc-text"
              >
                Đóng
              </button>
            </div>
            {students.length === 0 ? (
              <p className="text-xs text-fc-muted">Không có học sinh nào khớp bộ lọc lớp/lộ trình hiện tại.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {students.map((stu) => {
                  const checked = selectedAssignedIds.includes(stu.id);
                  return (
                    <label
                      key={stu.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-primary)]/45 text-[var(--fc-ui-text)]'
                          : 'bg-white border-[var(--fc-ui-divider)] text-fc-text hover:bg-fc-workspace'
                      }`}
                    >
                      <input
                        type="checkbox"
                        data-testid={`reading-assign-checkbox-${stu.id}`}
                        checked={checked}
                        onChange={() => void handleToggleAssignedStudent(selectedBook, stu.id)}
                        className="rounded border-fc-control text-[var(--fc-study-primary)]"
                      />
                      <span className="font-semibold">{stu.name}</span>
                      {stu.is_test_student ? (
                        <span className="px-1 py-0.2 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[10px] font-bold">
                          TEST
                        </span>
                      ) : null}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {trackedStudents.length === 0 ? (
          hasExplicitAssignment &&
          totalAssignedCount > 0 &&
          (selectedClassId !== 'all' || selectedTrack !== 'all') ? (
            <FilteredEmptyBanner
              selectedClassId={selectedClassId}
              selectedTrack={selectedTrack}
              classes={workspace.classes}
              entityLabel="học viên được giao sách này"
              onResetFilters={onClearFilters}
            />
          ) : !worksheetId ? (
            <div className="p-8 rounded-2xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60 text-center space-y-2.5">
              <p className="text-sm font-bold text-fc-text">
                Chưa có học sinh nào được giao cuốn sách này.
              </p>
              <p className="text-xs text-fc-muted">
                Chỉ những học sinh được giao sách mới xuất hiện trong danh sách theo dõi.
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => setAssignPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-extrabold"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Chọn học sinh để giao sách</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-fc-muted">
              Phiếu bài tập chưa có người nhận nào.
            </div>
          )
        ) : (
          <div className="space-y-4">
            {trackedStudents
              .filter((stu) => {
                if (matrixStatusFilter === 'all') return true;
                const stuSubs = gradingIndex.forStudent(stu.id);
                return stuSubs.some((sub) => {
                  const secActs = gradingIndex.forSection(sub.section_id);
                  const audit = auditReadingSubmissionPendingParts(
                    sub,
                    secActs,
                    getLocalReviewedAt('reading', sub.id)
                  );
                  if (matrixStatusFilter === 'ungraded') {
                    return audit.state === 'ungraded_open' || isSubmissionRedoResubmitted(sub);
                  }
                  if (matrixStatusFilter === 'partial') {
                    return audit.state === 'partially_graded';
                  }
                  return audit.state === 'unreviewed_section';
                });
              })
              .map((stu) => {
              const stuSubs = gradingIndex.forStudent(stu.id);
              const subBySec = new Map(stuSubs.map((s) => [s.section_id, s]));
              const completedCount = stuSubs.filter(
                (s) => isReadingSubmissionCompletedByStudent(s)
              ).length;
              const totalMinutes = Math.max(
                0,
                Math.round(
                  stuSubs.reduce((acc, s) => acc + (s.time_spent_seconds ?? 0), 0) / 60
                )
              );
              const latestSub = stuSubs.toSorted((a, b) =>
                b.updated_at.localeCompare(a.updated_at)
              )[0];
              const pct =
                bookSections.length > 0
                  ? Math.round((completedCount / bookSections.length) * 100)
                  : 0;
              const avgWpm = computeAverageReadingWpm(stuSubs);

              return (
                <div
                  key={stu.id}
                  className="p-4 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                          {stu.name}
                        </span>
                        {stu.is_test_student ? (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30 text-[10px] font-extrabold">
                            TEST
                          </span>
                        ) : null}
                        {legacySubmittedOnlyIds.has(stu.id) && !worksheetId ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30 text-[11px] font-bold">
                              Đã làm bài · Chưa gán đích danh
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleToggleAssignedStudent(selectedBook, stu.id)}
                              className="px-2 py-0.5 rounded-full bg-white hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-[11px] font-bold transition-colors"
                            >
                              Gán vào danh sách
                            </button>
                          </span>
                        ) : null}
                        <span className="px-2 py-0.5 rounded-full bg-fc-selected text-[var(--fc-study-primary)] text-[11px] font-bold tabular-nums">
                          {completedCount}/{bookSections.length} mục ({pct}%)
                        </span>
                        {avgWpm > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/35 text-[11px] font-extrabold tabular-nums">
                            <Gauge className="w-3 h-3" />
                            TB {avgWpm} WPM
                          </span>
                        ) : null}
                        {stuSubs.length > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setAnalyticsStudentTarget({
                                id: stu.id,
                                name: stu.name,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-[11px] font-bold transition-colors"
                            title="Xem biểu đồ tốc độ đọc WPM × Độ chính xác theo từng chương"
                          >
                            <BarChart3 className="w-3 h-3" />
                            <span>Biểu đồ WPM</span>
                          </button>
                        ) : null}
                      </div>
                      <div className="text-xs text-fc-muted flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Tổng thời gian: <b>{totalMinutes} phút</b>
                        </span>
                        {latestSub ? (
                          <span>
                            • Hoạt động gần nhất:{' '}
                            {new Date(latestSub.updated_at).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyZaloProgress(stu.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-selected)] hover:border-[var(--fc-study-selected-border)] text-xs font-semibold text-[var(--fc-study-primary)]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy tóm tắt tiến độ đọc gửi Zalo</span>
                    </button>
                  </div>

                  {/* Progress Bar */}
                  <div className="h-1.5 rounded-full bg-[var(--fc-ui-workspace)] overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-[var(--fc-study-primary)] transition-all"
                    />
                  </div>

                  {/* Section Matrix Cells */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {bookSections.map((sec) => {
                      const sub = subBySec.get(sec.id);
                      const secActs = gradingIndex.forSection(sec.id);
                      const audit = sub
                        ? auditReadingSubmissionPendingParts(
                            sub,
                            secActs,
                            getLocalReviewedAt('reading', sub.id)
                          )
                        : null;
                      const isRedoPending = isSubmissionRedoPendingForStudent(sub);
                      const isResubmitted = isSubmissionRedoResubmitted(sub);
                      const isPartial = audit?.state === 'partially_graded';
                      const isUngraded =
                        audit?.state === 'ungraded_open' ||
                        audit?.state === 'unreviewed_section';
                      const isFullyGraded = audit?.state === 'fully_graded';
                        const receipt = sub
                        ? feedbackReceipts.find(
                            (r) =>
                              isReadingFeedbackModule(r.module_type) &&
                              r.student_id === stu.id &&
                              r.source_id === sub.id
                          ) ?? null
                        : null;

                      let cellClass =
                        'bg-white border-[var(--fc-ui-divider)] text-fc-muted hover:border-fc-control';
                      if (isRedoPending) {
                        cellClass =
                          'bg-[var(--fc-study-pending-bg)] border-fc-pending text-[var(--fc-study-pending)] font-bold';
                      } else if (isPartial) {
                        cellClass =
                          'bg-fc-pending-bg border-fc-pending text-fc-pending font-bold';
                      } else if (isUngraded || isResubmitted) {
                        cellClass =
                          'bg-[var(--fc-study-error-bg)] border-fc-error text-[var(--fc-study-error)] font-bold';
                      } else if (isFullyGraded) {
                        cellClass =
                          'bg-[var(--fc-study-success-bg)] border-fc-success text-[var(--fc-study-success-ink)] font-bold';
                      } else if (sub?.status === 'in_progress') {
                        cellClass =
                          'bg-[var(--fc-study-workspace)] border-fc-control text-fc-text font-semibold';
                      }

                      const statusDesc = !sub
                        ? 'Chưa làm'
                        : isRedoPending
                          ? 'Đã chấm · Đang chờ HS sửa lại'
                          : isResubmitted
                            ? 'HS đã sửa lại · Chờ giáo viên duyệt'
                            : isPartial
                              ? `Chấm dở · Còn ${audit?.ungradedOpenCount} phần: ${audit?.ungradedPartTitles.join(', ')}`
                              : isUngraded
                                ? `Chưa chấm (${audit?.ungradedPartTitles.join(', ') || 'Chờ GV kiểm tra'})`
                                : isFullyGraded
                                  ? 'Đã chấm đủ'
                                  : 'Đang làm dở';

                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() =>
                            openReviewDrawer(
                              stu.id,
                              sec.id,
                              audit?.ungradedActivityIds[0] ?? null
                            )
                          }
                          title={`${sec.title} • ${statusDesc}${
                            sub?.reading_wpm && sub.reading_wpm > 0
                              ? ` • Tốc độ đọc: ${sub.reading_wpm} WPM (${formatReadingDuration(sub.reading_duration_seconds ?? 0)})`
                              : ''
                          }`}
                          className={`relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] transition-all ${cellClass}`}
                        >
                          <span>{shortSectionBadgeTitle(sec.title)}</span>
                          {sub && sub.auto_total > 0 && sub.status !== 'in_progress' ? (
                            <span className="opacity-80 tabular-nums">
                              TN {sub.auto_score}/{sub.auto_total}
                            </span>
                          ) : null}
                          {sub?.reading_wpm && sub.reading_wpm > 0 ? (
                            <span className="px-1 py-0.2 rounded bg-fc-selected text-[var(--fc-ui-text)] text-[9px] font-extrabold leading-tight tabular-nums">
                              ⚡{sub.reading_wpm}
                            </span>
                          ) : null}
                          {isPartial ? (
                            <span className="px-1 py-0.2 rounded bg-fc-pending text-white text-[9px] font-extrabold leading-tight">
                              · Còn {audit?.ungradedOpenCount} phần
                            </span>
                          ) : null}
                          {receipt ? (
                            <FeedbackReceiptBadge
                              receipt={receipt}
                              mode="compact"
                            />
                          ) : null}
                          {isUngraded || isResubmitted ? (
                            <span
                              title={statusDesc}
                              className="w-2.5 h-2.5 rounded-full ring-2 ring-white absolute -top-1 -right-1 bg-[var(--fc-study-error)]"
                            />
                          ) : isPartial ? (
                            <span
                              title={statusDesc}
                              className="w-2.5 h-2.5 rounded-full ring-2 ring-white absolute -top-1 -right-1 bg-fc-pending"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
