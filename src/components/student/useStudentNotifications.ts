import React, { useCallback } from 'react';
import { hasReleasedExamScore } from '../../utils/studentProgressPeriods';
import { ErrorRedoTaskRecord, ISSUE_MODULE_LABELS, QuestionIssueReportRecord, StudentFeedbackNotificationRecord, StudentHubAssignmentItem, StudentHubPayload, StudentReadingBookSummary, StudentSpeakingHubTaskItem, StudentWritingHubTaskItem, isReadingFeedbackModule } from '../../types';
import { cleanStudentTaskTitle } from '../../utils/studentCopyFormatter';
import { type StudentFeedbackDetailContext } from './StudentFeedbackDetailModal';
import { type StudentHubTabId } from './studentHubHelpers';

interface Options {
  setFeedbackNotifications: React.Dispatch<React.SetStateAction<StudentFeedbackNotificationRecord[]>>;
  setActiveFeedbackDetail: React.Dispatch<React.SetStateAction<StudentFeedbackDetailContext | null>>;
  setWritingInitialSection: React.Dispatch<React.SetStateAction<"essays" | "clinic" | undefined>>;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  setReadingFocusBookId: React.Dispatch<React.SetStateAction<string | null>>;
  setReadingFocusSectionId: React.Dispatch<React.SetStateAction<string | null>>;
  readingBooks: StudentReadingBookSummary[];
  setReadingFocusFeedbackToken: React.Dispatch<React.SetStateAction<number>>;
  writingTasks: StudentWritingHubTaskItem[];
  setWritingInitialClinicId: React.Dispatch<React.SetStateAction<string | null>>;
  setWritingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setWritingFocusToken: React.Dispatch<React.SetStateAction<number>>;
  speakingTasks: StudentSpeakingHubTaskItem[];
  setSpeakingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setSpeakingFocusToken: React.Dispatch<React.SetStateAction<number>>;
  errorRedos: ErrorRedoTaskRecord[];
  setActiveErrorRedo: React.Dispatch<React.SetStateAction<ErrorRedoTaskRecord | null>>;
  studentIssueReports: QuestionIssueReportRecord[];
  publishedAssignments: StudentHubAssignmentItem[];
  onOpenExam: (code: string, options?: { studentId?: string | null | undefined; } | undefined) => void;
  hubData: StudentHubPayload | null;
  studentId: string | null | undefined;
}

export function useStudentNotifications({ setFeedbackNotifications, setActiveFeedbackDetail, setWritingInitialSection, setActiveTab,
  setReadingFocusBookId, setReadingFocusSectionId, readingBooks, setReadingFocusFeedbackToken,
  writingTasks, setWritingInitialClinicId, setWritingFocusTaskId, setWritingFocusToken,
  speakingTasks, setSpeakingFocusTaskId, setSpeakingFocusToken, errorRedos, setActiveErrorRedo,
  studentIssueReports, publishedAssignments, onOpenExam, hubData, studentId }: Options) {
  const handleFeedbackReceiptUpdated = useCallback(
    (updated: StudentFeedbackNotificationRecord) => {
      setFeedbackNotifications((prev) => {
        const exists = prev.some((p) => p.id === updated.id);
        return exists
          ? prev.map((p) => (p.id === updated.id ? updated : p))
          : [updated, ...prev];
      });
      setActiveFeedbackDetail((prev) =>
        prev && prev.notification.id === updated.id
          ? { ...prev, notification: updated }
          : prev
      );
    },
    []
  );

  const navigateIssueModule = useCallback((modType: string) => {
    if (modType === 'structure_clinic') {
      setWritingInitialSection('clinic');
      setActiveTab('writing');
    } else if (modType === 'writing') {
      setWritingInitialSection('essays');
      setActiveTab('writing');
    } else if (modType === 'speaking') {
      setActiveTab('speaking');
    } else if (modType === 'extensive_reading') {
      setReadingFocusBookId(null);
      setReadingFocusSectionId(null);
      setActiveTab('reading');
    } else if (modType === 'speed_reading') {
      setActiveTab('speed-reading');
    } else if (modType === 'vocab_srs') {
      setActiveTab('srs');
    } else if (modType === 'weakness_drill') {
      setActiveTab('insights');
    } else {
      setActiveTab('assignments');
    }
  }, []);

  const handleOpenFeedbackNotification = useCallback(
    (notif: StudentFeedbackNotificationRecord) => {
      if (isReadingFeedbackModule(notif.module_type)) {
        const fallbackBook =
          readingBooks.find(
            (b) =>
              b.book.id === notif.container_id ||
              Boolean(b.teacher_notes_by_submission_id?.[notif.source_id]) ||
              Boolean(
                notif.section_key &&
                  b.section_titles_by_id?.[notif.section_key]
              )
          ) ?? null;
        const resolvedBookId = notif.container_id || fallbackBook?.book.id || null;
        const resolvedSectionId =
          notif.section_key ||
          fallbackBook?.teacher_notes_by_submission_id?.[notif.source_id]?.section_id ||
          null;
        if (resolvedBookId) {
          setReadingFocusBookId(resolvedBookId);
        }
        setReadingFocusSectionId(resolvedSectionId);
        setReadingFocusFeedbackToken((t) => t + 1);
        setActiveTab('reading');
        return;
      }
      if (notif.module_type === 'writing') {
        const matchedWriting = writingTasks.find(
          (w) =>
            w.id === notif.container_id ||
            w.submission?.id === notif.source_id ||
            w.submission?.id === notif.section_key
        );
        setWritingInitialSection('essays');
        setWritingInitialClinicId(null);
        setWritingFocusTaskId(matchedWriting?.id ?? notif.container_id ?? null);
        setWritingFocusToken((t) => t + 1);
        setActiveTab('writing');
        return;
      }
      if (notif.module_type === 'structure_clinic') {
        setWritingInitialSection('clinic');
        setWritingInitialClinicId(notif.container_id ?? notif.source_id);
        setWritingFocusTaskId(null);
        setActiveTab('writing');
        return;
      }
      if (notif.module_type === 'speaking') {
        const matchedSpeaking = speakingTasks.find(
          (sp) =>
            sp.id === notif.container_id ||
            sp.submission?.id === notif.source_id ||
            sp.submission?.id === notif.section_key
        );
        setSpeakingFocusTaskId(matchedSpeaking?.id ?? notif.container_id ?? null);
        setSpeakingFocusToken((t) => t + 1);
        setActiveTab('speaking');
        return;
      }
      if (notif.module_type === 'error_redo') {
        const match =
          errorRedos.find(
            (r) => r.id === notif.source_id || r.id === notif.container_id
          ) ?? null;
        if (match) {
          setActiveErrorRedo(match);
          return;
        }
      }
      if (notif.module_type === 'issue_report') {
        const matchedIssue = studentIssueReports.find(
          (r) => r.id === notif.source_id
        );
        const fullReply =
          matchedIssue?.teacher_reply?.trim() ||
          notif.summary_preview?.trim() ||
          'Thầy/Cô đã kiểm tra và xử lý câu hỏi em báo lỗi.';
        setActiveFeedbackDetail({
          notification: notif,
          title: matchedIssue
            ? `Phản hồi báo lỗi · ${matchedIssue.container_title}`
            : notif.title,
          subtitle: matchedIssue
            ? `${ISSUE_MODULE_LABELS[matchedIssue.module_type]} · ${matchedIssue.item_label}`
            : 'Phản hồi báo lỗi đề',
          fullText: fullReply,
          badgeText:
            matchedIssue?.status === 'resolved' ? 'Thầy/Cô đã xử lý' : null,
          actionLabel: matchedIssue ? 'Mở khu vực bài tập liên quan' : null,
          onAction: matchedIssue
            ? () => navigateIssueModule(matchedIssue.module_type)
            : null,
        });
        return;
      }
      if (notif.module_type === 'exam') {
        const matchedAsg = publishedAssignments.find(
          (a) =>
            a.id === notif.container_id ||
            a.code === notif.section_key ||
            a.latest_submission?.id === notif.source_id
        );
        const rawRedo = (
          matchedAsg?.redo_note ||
          matchedAsg?.latest_submission?.redo_note ||
          ''
        ).trim();
        const rawPreview = (notif.summary_preview || '').trim();
        const fullText =
          rawRedo.length > rawPreview.length ? rawRedo : rawPreview || rawRedo;
        const sub = matchedAsg?.latest_submission;
        const scoreMeta = sub?.id === notif.source_id && hasReleasedExamScore(matchedAsg)
          ? `Đúng ${sub.score_correct}/${sub.score_total} câu`
          : undefined;

        setActiveFeedbackDetail({
          notification: notif,
          title: matchedAsg
            ? cleanStudentTaskTitle(matchedAsg.title, matchedAsg.code).title
            : notif.title,
          subtitle: scoreMeta || 'Nhận xét / Đánh giá từ Thầy/Cô',
          fullText,
          badgeText: notif.requires_redo ? 'Cần sửa lại' : null,
          actionLabel: matchedAsg ? 'Mở đề bài / Làm lại ngay' : null,
          onAction: matchedAsg
            ? () =>
                onOpenExam(matchedAsg.code, {
                  studentId: hubData?.student.id ?? studentId ?? null,
                })
            : null,
        });
        return;
      }

      setActiveFeedbackDetail({
        notification: notif,
        title: notif.title,
        fullText: notif.summary_preview || notif.title,
      });
    },
    [
      readingBooks,
      writingTasks,
      speakingTasks,
      errorRedos,
      studentIssueReports,
      publishedAssignments,
      navigateIssueModule,
      onOpenExam,
      hubData?.student.id,
      studentId,
    ]
  );

  return { handleOpenFeedbackNotification, navigateIssueModule, handleFeedbackReceiptUpdated };
}
