import React, { useMemo } from 'react';
import { hasReleasedExamScore } from '../../utils/studentProgressPeriods';
import { extractRealReadingFeedbackQuote } from '../../services/modules/feedbackReceiptService';
import { ISSUE_MODULE_LABELS, PROGRESS_STATUS_META, QuestionIssueReportRecord, StudentFeedbackNotificationRecord, StudentHubAssignmentItem, StudentHubPayload, StudentReadingBookSummary, StudentSpeakingHubTaskItem, StudentStructureClinicItem, StudentWritingHubTaskItem, isReadingFeedbackModule } from '../../types';
import { cleanStudentTaskTitle } from '../../utils/studentCopyFormatter';
import { FcTimelineItem } from '../ui/patterns';
import { type StudentFeedbackDetailContext } from './StudentFeedbackDetailModal';
import { type StudentHubTabId } from './studentHubHelpers';

export type TimelineRow = FcTimelineItem<
  'all' | 'redo' | 'exam' | 'writing' | 'speaking'
> & {
  sortIso: string;
  isUnread?: boolean;
};

interface Options {
  feedbackNotifications: StudentFeedbackNotificationRecord[];
  readingBooks: StudentReadingBookSummary[];
  worksheetIds: Set<string>;
  handleOpenFeedbackNotification: (notif: StudentFeedbackNotificationRecord) => void;
  publishedAssignments: StudentHubAssignmentItem[];
  setActiveFeedbackDetail: React.Dispatch<React.SetStateAction<StudentFeedbackDetailContext | null>>;
  hubData: StudentHubPayload | null;
  studentId: string | null | undefined;
  onOpenExam: (code: string, options?: { studentId?: string | null | undefined; } | undefined) => void;
  writingTasks: StudentWritingHubTaskItem[];
  setWritingInitialSection: React.Dispatch<React.SetStateAction<"essays" | "clinic" | undefined>>;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  structureClinics: StudentStructureClinicItem[];
  setWritingInitialClinicId: React.Dispatch<React.SetStateAction<string | null>>;
  speakingTasks: StudentSpeakingHubTaskItem[];
  studentIssueReports: QuestionIssueReportRecord[];
  navigateIssueModule: (modType: string) => void;
}

export function useStudentFeedbackTimeline({ feedbackNotifications, readingBooks, worksheetIds, handleOpenFeedbackNotification,
  publishedAssignments, setActiveFeedbackDetail, hubData, studentId, onOpenExam, writingTasks,
  setWritingInitialSection, setActiveTab, structureClinics, setWritingInitialClinicId, speakingTasks,
  studentIssueReports, navigateIssueModule }: Options) {
  const { writtenFeedbackItems, collapsedAutoGradedItems, unreadWrittenCount } =
    useMemo(() => {
      const written: TimelineRow[] = [];
      const autoCollapsed: TimelineRow[] = [];

      // 0. 2-way Teacher Feedback Notifications (Reading / Extensive Reading, Writing, Clinic, Speaking, Exam, Issue)
      for (const n of feedbackNotifications) {
        const isUnread = !n.seen_at;
        const cats: Array<'all' | 'redo' | 'exam' | 'writing' | 'speaking'> =
          n.module_type === 'writing' || n.module_type === 'structure_clinic'
            ? n.requires_redo
              ? ['writing', 'redo']
              : ['writing']
            : n.module_type === 'speaking'
              ? n.requires_redo
                ? ['speaking', 'redo']
                : ['speaking']
              : n.module_type === 'exam' || n.module_type === 'error_redo'
                ? n.requires_redo
                  ? ['exam', 'redo']
                  : ['exam']
                : n.requires_redo
                  ? ['all', 'redo']
                  : ['all'];

        let cleanTitle = n.title;
        let moduleSubtitle = 'Phản hồi từ Thầy/Cô';
        let noteText: string | null = n.summary_preview || null;

        if (isReadingFeedbackModule(n.module_type)) {
          const resolved = extractRealReadingFeedbackQuote(n, [], readingBooks);
          cleanTitle = resolved.displayTitle;
          moduleSubtitle = n.container_id && worksheetIds.has(n.container_id) ? 'Phiếu bài tập' : 'Đọc mở rộng';
          noteText = resolved.quote;
        } else if (n.module_type === 'writing') {
          moduleSubtitle = 'IELTS Writing';
        } else if (n.module_type === 'structure_clinic') {
          moduleSubtitle = 'Phòng khám Cấu trúc';
        } else if (n.module_type === 'speaking') {
          moduleSubtitle = 'Speaking';
        } else if (n.module_type === 'error_redo') {
          moduleSubtitle = 'Làm lại câu yếu';
        } else if (n.module_type === 'issue_report') {
          moduleSubtitle = 'Phản hồi báo lỗi';
        } else {
          cleanTitle = cleanStudentTaskTitle(n.title).title;
          moduleSubtitle = 'Bài tập / Đề thi';
        }

        written.push({
          id: `tl-notif-${n.id}`,
          categories: cats,
          title: cleanTitle,
          subtitle: moduleSubtitle,
          timestamp: new Date(n.sent_at).toLocaleDateString('vi-VN'),
          badge: isUnread
            ? 'Mới chưa xem'
            : n.student_reaction === 'understood'
              ? 'Đã hiểu'
              : n.student_reaction === 'has_question'
                ? 'Đã hỏi thêm'
                : 'Đã xem',
          badgeClass: isUnread
            ? 'bg-fc-primary border-fc-primary text-white'
            : n.student_reaction === 'understood'
              ? 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink'
              : 'bg-white border-fc-divider text-fc-muted',
          isNew: isUnread,
          isUnread,
          note: noteText,
          actionLabel: 'Mở xem lời phê',
          onAction: () => handleOpenFeedbackNotification(n),
          sortIso: n.sent_at ?? n.created_at ?? '',
        });
      }

      const notifExamSubIds = new Set(
        feedbackNotifications
          .filter((n) => n.module_type === 'exam')
          .map((n) => n.source_id)
      );

      for (const a of publishedAssignments) {
        const sub = a.latest_submission;
        if (!sub || notifExamSubIds.has(sub.id)) continue;
        const isRedo = sub.status === 'needs_redo';
        const cleaned = cleanStudentTaskTitle(a.title, a.code);
        const teacherWritten = (sub.redo_note || '').trim();
        const summary = hasReleasedExamScore(a)
          ? `Đúng ${sub.score_correct}/${sub.score_total} câu`
          : 'Bài tập / Đề thi';

        const row: TimelineRow = {
          id: `tl-exam-${a.id}`,
          categories: isRedo ? ['exam', 'redo'] : ['exam'],
          title: cleaned.title,
          subtitle: summary,
          timestamp: new Date(sub.submitted_at).toLocaleDateString('vi-VN'),
          badge: isRedo ? 'Cần sửa lại' : sub.status === 'reviewed' ? 'GV đã duyệt' : 'Đã nộp',
          badgeClass: isRedo
            ? 'bg-fc-error-bg border-fc-error/30 text-fc-error'
            : 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink',
          isNew: isRedo,
          note: teacherWritten || null,
          actionLabel: teacherWritten
            ? 'Mở xem lời phê'
            : isRedo
              ? 'Làm lại ngay'
              : 'Xem lại',
          onAction: () => {
            if (teacherWritten) {
              setActiveFeedbackDetail({
                notification: {
                  id: `synthetic-exam-${sub.id}`,
                  student_id: hubData?.student.id ?? studentId ?? '',
                  module_type: 'exam',
                  source_id: sub.id,
                  container_id: a.id,
                  section_key: a.code,
                  title: cleaned.title,
                  summary_preview: teacherWritten,
                  requires_redo: isRedo,
                  sent_at: sub.submitted_at,
                  seen_at: null,
                  acknowledged_at: null,
                  student_reaction: null,
                  student_followup_note: null,
                  teacher_seen_followup_at: null,
                  created_at: sub.submitted_at,
                  updated_at: sub.submitted_at,
                },
                title: cleaned.title,
                subtitle: summary,
                fullText: teacherWritten,
                badgeText: isRedo ? 'Cần sửa lại' : null,
                actionLabel: isRedo ? 'Làm lại ngay' : 'Mở bài tập',
                onAction: () =>
                  onOpenExam(a.code, {
                    studentId: hubData?.student.id ?? studentId ?? null,
                  }),
              });
              return;
            }
            onOpenExam(a.code, {
              studentId: hubData?.student.id ?? studentId ?? null,
            });
          },
          sortIso: sub.submitted_at ?? '',
        };

        if (isRedo || Boolean(teacherWritten)) {
          written.push(row);
        } else {
          autoCollapsed.push(row);
        }
      }

      for (const w of writingTasks) {
        const sub = w.submission;
        if (!sub) continue;
        if (feedbackNotifications.some((n) => n.module_type === 'writing' && n.source_id === sub.id)) {
          continue;
        }
        const isRedo = sub.workflow_status === 'needs_redo';
        const hasWritten = Boolean(sub.teacher_overall_feedback?.trim());
        if (!isRedo && !hasWritten) continue;
        const band = sub.criteria_scores?.overall_band;
        written.push({
          id: `tl-writing-${w.id}`,
          categories: isRedo ? ['writing', 'redo'] : ['writing'],
          title: w.title,
          subtitle:
            typeof band === 'number'
              ? `IELTS Writing · Band ${band.toFixed(1)}`
              : 'IELTS Writing',
          timestamp: new Date(sub.updated_at).toLocaleDateString('vi-VN'),
          badge: isRedo ? 'Viết lại Bản 2' : PROGRESS_STATUS_META[sub.workflow_status].shortLabel,
          badgeClass: PROGRESS_STATUS_META[sub.workflow_status].badgeClass,
          isNew: isRedo,
          note: sub.teacher_overall_feedback || null,
          actionLabel: 'Mở Writing',
          onAction: () => {
            setWritingInitialSection('essays');
            setActiveTab('writing');
          },
          sortIso: sub.updated_at ?? '',
        });
      }

      for (const sc of structureClinics) {
        const sub = sc.submission;
        if (!sub) continue;
        if (
          feedbackNotifications.some(
            (n) =>
              n.module_type === 'structure_clinic' &&
              (n.source_id === sc.id || n.section_key === sub.id)
          )
        ) {
          continue;
        }
        const isRedo = sub.workflow_status === 'needs_redo';
        const hasWritten = Boolean(sub.teacher_feedback?.trim());
        if (!isRedo && !hasWritten) continue;
        written.push({
          id: `tl-clinic-${sc.id}`,
          categories: isRedo ? ['writing', 'redo'] : ['writing'],
          title: sc.title,
          subtitle: `Phòng khám Cấu trúc · ${sc.target_structure}`,
          timestamp: new Date(sub.updated_at).toLocaleDateString('vi-VN'),
          badge: PROGRESS_STATUS_META[sub.workflow_status].shortLabel,
          badgeClass: PROGRESS_STATUS_META[sub.workflow_status].badgeClass,
          isNew: isRedo,
          note: sub.teacher_feedback || null,
          actionLabel: 'Mở Clinic',
          onAction: () => {
            setWritingInitialSection('clinic');
            setWritingInitialClinicId(sc.id);
            setActiveTab('writing');
          },
          sortIso: sub.updated_at ?? '',
        });
      }

      for (const sp of speakingTasks) {
        const sub = sp.submission;
        if (!sub) continue;
        if (feedbackNotifications.some((n) => n.module_type === 'speaking' && n.source_id === sub.id)) {
          continue;
        }
        const isRedo = sub.workflow_status === 'needs_redo';
        const hasWritten =
          Boolean(sub.teacher_overall_feedback?.trim()) ||
          (sub.timestamp_notes?.length ?? 0) > 0;
        if (!isRedo && !hasWritten) continue;
        written.push({
          id: `tl-speaking-${sp.id}`,
          categories: isRedo ? ['speaking', 'redo'] : ['speaking'],
          title: sp.title,
          subtitle: `Speaking & Shadowing (${sub.timestamp_notes?.length ?? 0} mốc góp ý)`,
          timestamp: new Date(sub.updated_at).toLocaleDateString('vi-VN'),
          badge: PROGRESS_STATUS_META[sub.workflow_status].shortLabel,
          badgeClass: PROGRESS_STATUS_META[sub.workflow_status].badgeClass,
          isNew: isRedo,
          note: sub.teacher_overall_feedback || null,
          actionLabel: 'Nghe góp ý',
          onAction: () => setActiveTab('speaking'),
          sortIso: sub.updated_at ?? '',
        });
      }

      for (const r of studentIssueReports) {
        const hasTeacherAction = r.status !== 'open' || Boolean(r.teacher_reply?.trim());
        if (!hasTeacherAction) continue;
        if (feedbackNotifications.some((n) => n.module_type === 'issue_report' && n.source_id === r.id)) {
          continue;
        }
        const categories: ('all' | 'redo' | 'exam' | 'writing' | 'speaking')[] =
          r.module_type === 'writing' || r.module_type === 'structure_clinic'
            ? ['writing']
            : r.module_type === 'speaking'
              ? ['speaking']
              : r.module_type === 'exam' || r.module_type === 'weakness_drill'
                ? ['exam']
                : ['all'];
        const sortIso = r.resolved_at ?? r.created_at ?? '';
        written.push({
          id: `tl-issue-${r.id}`,
          categories,
          title: `Phản hồi báo lỗi · ${r.container_title}`,
          subtitle: `${ISSUE_MODULE_LABELS[r.module_type]} · ${r.item_label}`,
          timestamp: new Date(sortIso).toLocaleDateString('vi-VN'),
          badge:
            r.status === 'resolved'
              ? 'Thầy/Cô đã xử lý'
              : r.status === 'dismissed'
                ? 'Đã xem'
                : 'Có phản hồi',
          badgeClass:
            r.status === 'resolved'
              ? 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink'
              : 'bg-fc-selected border-fc-selected-border text-fc-pressed',
          isNew: false,
          note: r.teacher_reply || 'Thầy/Cô đã kiểm tra và xử lý câu hỏi em báo lỗi.',
          actionLabel: 'Mở xem lời phê',
          onAction: () => {
            const replyFull =
              r.teacher_reply ||
              'Thầy/Cô đã kiểm tra và xử lý câu hỏi em báo lỗi.';
            setActiveFeedbackDetail({
              notification: {
                id: `synthetic-issue-${r.id}`,
                student_id: hubData?.student.id ?? studentId ?? '',
                module_type: 'issue_report',
                source_id: r.id,
                container_id: r.container_id ?? null,
                section_key: r.module_type,
                title: `Phản hồi báo lỗi · ${r.container_title}`,
                summary_preview: replyFull,
                requires_redo: false,
                sent_at: sortIso,
                seen_at: null,
                acknowledged_at: null,
                student_reaction: null,
                student_followup_note: null,
                teacher_seen_followup_at: null,
                created_at: r.created_at,
                updated_at: sortIso,
              },
              title: `Phản hồi báo lỗi · ${r.container_title}`,
              subtitle: `${ISSUE_MODULE_LABELS[r.module_type]} · ${r.item_label}`,
              fullText: replyFull,
              badgeText: r.status === 'resolved' ? 'Thầy/Cô đã xử lý' : null,
              actionLabel: 'Mở khu vực bài tập liên quan',
              onAction: () => navigateIssueModule(r.module_type),
            });
          },
          sortIso,
        });
      }

      // Unread notifications MUST always rank at the very top
      written.sort((a, b) => {
        const ua = a.isUnread ? 0 : 1;
        const ub = b.isUnread ? 0 : 1;
        if (ua !== ub) return ua - ub;
        return String(b.sortIso ?? '').localeCompare(String(a.sortIso ?? ''));
      });

      autoCollapsed.sort((a, b) =>
        String(b.sortIso ?? '').localeCompare(String(a.sortIso ?? ''))
      );

      return {
        writtenFeedbackItems: written.slice(0, 15),
        collapsedAutoGradedItems: autoCollapsed.slice(0, 10),
        unreadWrittenCount: written.filter((x) => x.isUnread).length,
      };
    }, [
      publishedAssignments,
      writingTasks,
      structureClinics,
      speakingTasks,
      studentIssueReports,
      readingBooks,
      worksheetIds,
      feedbackNotifications,
      handleOpenFeedbackNotification,
      navigateIssueModule,
      hubData?.student.id,
      studentId,
      onOpenExam,
    ]);

  return { writtenFeedbackItems, unreadWrittenCount, collapsedAutoGradedItems };
}
