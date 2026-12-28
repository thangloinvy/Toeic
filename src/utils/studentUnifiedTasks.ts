import type {
  AssignmentTrack,
  AssignmentType,
  ClassroomProgressStatus,
  ErrorRedoTaskRecord,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StudentHubAssignmentItem,
  ListeningRedoWithSubmission,
  StudentReadingBookSummary,
  StudentSpeakingHubTaskItem,
  StudentStructureClinicItem,
  StudentWritingHubTaskItem,
} from '../types';
import {
  cleanStudentTaskTitle,
  parsePedagogicalTaskOrder,
} from './studentCopyFormatter';
import { computeAverageReadingWpm } from './readingWpmHelper';
import { normalizeCoverUrl, normalizeStorySceneLayers } from './readingCoverHelpers';
import type { StudentVideoWorksheetSummary } from '../types/videoWorksheet';

export type UnifiedStudentTaskKind =
  | 'error_redo'
  | 'listening_redo'
  | 'exam'
  | 'writing'
  | 'structure_clinic'
  | 'speaking'
  | 'speed_reading'
  | 'reading'
  | 'worksheet'
  | 'video_worksheet';

export interface UnifiedStudentTask {
  id: string;
  kind: UnifiedStudentTaskKind;
  title: string;
  subtitle: string;
  track: AssignmentTrack;
  status: ClassroomProgressStatus;
  dueAt: string | null;
  isOverdue: boolean;
  teacherNote: string | null;
  scoreLabel: string | null;
  actionLabel: string;
  examCode?: string;
  rawCode?: string;
  assignmentType?: AssignmentType;
  sourceTag?: string | null;
  targetId?: string;
  questionCount?: number;
  timeLimitMinutes?: number;
  estimatedMinutes?: number;
  readingProgress?: {
    bookId: string;
    completed: number;
    total: number;
    pct: number;
    nextSectionIndex: number | null;
    nextSectionTitle: string | null;
    reviewedCount: number;
    author?: string | null;
    coverUrl?: string | null;
    storySceneUrl?: string | null;
    storySceneLayers?: import('../types/reading').StorySceneLayers | null;
    level?: string | null;
    description?: string | null;
    avgWpm?: number;
  };
}

export interface UnifiedStudentTasksSummary {
  tasks: UnifiedStudentTask[];
  todoCount: number;
  notStartedCount: number;
  redoCount: number;
  submittedPendingCount: number;
  completedCount: number;
  totalCount: number;
  soonDueCount: number;
}

/**
 * Deduplicates clinic title so `target_structure` is never repeated twice.
 */
export function formatCleanClinicTitle(
  clinic: Pick<StudentStructureClinicItem, 'title' | 'target_structure'>
): string {
  const title = (clinic.title ?? '').trim();
  const structure = (clinic.target_structure ?? '').trim();
  if (!structure) return title || 'Phiếu Củng Cố Cấu Trúc';
  if (!title) return `Phòng khám Cấu trúc · ${structure}`;
  if (title.toLowerCase().includes(structure.toLowerCase())) {
    return title;
  }
  return `${title} · ${structure}`;
}

export function getHubAssignmentProgressStatus(
  item: StudentHubAssignmentItem
): ClassroomProgressStatus {
  if (item.progress_status) return item.progress_status;
  const sub = item.latest_submission;
  if (!sub) return 'not_started';
  if (sub.status === 'needs_redo') return 'needs_redo';
  if (sub.status === 'reviewed') return 'completed';
  return 'submitted_pending';
}

export function buildUnifiedStudentTasks(params: {
  assignments: readonly StudentHubAssignmentItem[];
  writingTasks: readonly StudentWritingHubTaskItem[];
  structureClinics: readonly StudentStructureClinicItem[];
  speakingTasks: readonly StudentSpeakingHubTaskItem[];
  speedTasks: readonly SpeedReadingTaskRecord[];
  speedAttempts: readonly SpeedReadingAttemptRecord[];
  readingBooks: readonly StudentReadingBookSummary[];
  listeningRedos?: readonly ListeningRedoWithSubmission[];
  errorRedos?: readonly ErrorRedoTaskRecord[];
  videoWorksheets?: readonly StudentVideoWorksheetSummary[];
  nowMs?: number;
}): UnifiedStudentTasksSummary {
  const nowMs = params.nowMs ?? Date.now();
  const tasks: UnifiedStudentTask[] = [];

  const isDateOverdue = (dueAt: string | null | undefined, status: ClassroomProgressStatus) => {
    if (!dueAt) return false;
    if (status !== 'not_started' && status !== 'needs_redo') return false;
    const dueMs = new Date(dueAt).getTime();
    return !Number.isNaN(dueMs) && nowMs > dueMs;
  };

  // 0. Priority: Listening 2-Step Redo Tasks (placed at top of needs_redo / todo)
  for (const lr of params.listeningRedos ?? []) {
    const t = lr.task;
    const sub = lr.submission;
    const total = sub?.total_count || t.items?.length || 0;
    const done = sub?.completed_count ?? 0;
    const isCompleted = t.workflow_status === 'completed';
    const status: ClassroomProgressStatus = isCompleted ? 'completed' : 'needs_redo';

    tasks.push({
      id: `listening-redo-${t.id}`,
      kind: 'listening_redo',
      title: t.title,
      subtitle: `Làm lại Listening (2 Bước) · Hoàn thành ${done}/${total} câu`,
      track: (t.track ?? 'toeic') as AssignmentTrack,
      status,
      dueAt: t.due_at ?? null,
      isOverdue: isDateOverdue(t.due_at, status),
      teacherNote:
        !isCompleted
          ? t.teacher_note ||
            'Bước 1: Nghe băng gốc chép đúng câu chốt → Bước 2: Nghe & chọn lại đáp án chuẩn.'
          : null,
      scoreLabel: isCompleted ? `Đã xong ${done}/${total} câu` : `${done}/${total} câu`,
      actionLabel: isCompleted
        ? 'Xem lại bài Nghe 2 bước'
        : done > 0
          ? 'Tiếp tục làm lại Listening'
          : 'Bắt đầu Nghe 2 bước',
      targetId: t.id,
      questionCount: total,
    });
  }

  // 0b. Priority: Targeted Error Redo Tasks (Part 1–7, isolated context + shuffled options)
  for (const er of params.errorRedos ?? []) {
    const total = er.items?.length ?? 0;
    const isCompleted = er.workflow_status === 'completed';
    const status: ClassroomProgressStatus = isCompleted ? 'completed' : 'needs_redo';
    const correct = er.score_correct ?? 0;

    tasks.push({
      id: `error-redo-${er.id}`,
      kind: 'error_redo',
      title: er.title,
      subtitle: isCompleted
        ? `Làm lại câu yếu chọn lọc · Đúng ${correct}/${er.score_total || total} câu`
        : `Làm lại chọn lọc · ${total} câu yếu${er.shuffle_options ? ' · Xáo trộn A–D' : ''}`,
      track: (er.track ?? 'toeic') as AssignmentTrack,
      status,
      dueAt: er.due_at ?? null,
      isOverdue: isDateOverdue(er.due_at, status),
      teacherNote: !isCompleted
        ? er.teacher_note ||
          'Chỉ hiển thị các câu thầy/cô giao làm lại cùng đoạn văn/ngữ cảnh gốc.'
        : null,
      scoreLabel: isCompleted
        ? `${correct}/${er.score_total || total} câu`
        : `${total} câu`,
      actionLabel: isCompleted ? 'Xem lại giải thích chi tiết' : 'Làm lại ngay',
      targetId: er.id,
      questionCount: total,
    });
  }

  // 1. Standard Exams
  for (const a of params.assignments) {
    if ((a.status ?? 'published') !== 'published') continue;
    const status = getHubAssignmentProgressStatus(a);
    const sub = a.latest_submission;
    const cleaned = cleanStudentTaskTitle(a.title, a.code);
    const estMins = Math.max(2, Number(a.time_limit_minutes || 10));
    tasks.push({
      id: `exam-${a.id}`,
      kind: 'exam',
      title: cleaned.title,
      subtitle: `${a.question_count} câu · Khoảng ${estMins} phút${
        cleaned.sourceTag ? ` · ${cleaned.sourceTag}` : ''
      }`,
      track: (a.track ?? 'toeic') as AssignmentTrack,
      status,
      dueAt: a.due_at ?? null,
      isOverdue: isDateOverdue(a.due_at, status),
      teacherNote:
        status === 'needs_redo' ? a.redo_note || sub?.redo_note || null : null,
      scoreLabel: sub && a.show_result_immediately ? `${sub.score_correct}/${sub.score_total} câu` : null,
      actionLabel:
        status === 'needs_redo'
          ? 'Làm lại theo góp ý GV'
          : status === 'not_started'
            ? 'Làm bài ngay'
            : 'Làm lại / Xem bài',
      examCode: a.code,
      rawCode: a.code,
      assignmentType: a.type,
      sourceTag: cleaned.sourceTag,
      targetId: a.id,
      questionCount: a.question_count,
      timeLimitMinutes: a.time_limit_minutes,
      estimatedMinutes: estMins,
    });
  }

  // 2. Writing Tasks
  for (const wt of params.writingTasks) {
    if (wt.status !== 'published') continue;
    const sub = wt.submission;
    const status: ClassroomProgressStatus = sub?.workflow_status ?? 'not_started';
    const band = sub?.criteria_scores?.overall_band;
    tasks.push({
      id: `writing-${wt.id}`,
      kind: 'writing',
      title: wt.title,
      subtitle: `IELTS Writing · Tối thiểu ${wt.min_words} từ${
        wt.time_limit_minutes ? ` · ${wt.time_limit_minutes} phút` : ''
      }`,
      track: (wt.track ?? 'ielts') as AssignmentTrack,
      status,
      dueAt: wt.due_at ?? null,
      isOverdue: isDateOverdue(wt.due_at, status),
      teacherNote:
        status === 'needs_redo'
          ? sub?.teacher_overall_feedback ||
            `Giáo viên đánh dấu ${sub?.annotations?.length ?? 0} lỗi cần sửa Bản 2.`
          : null,
      scoreLabel: typeof band === 'number' ? `Band ${band.toFixed(1)}` : null,
      actionLabel:
        status === 'needs_redo'
          ? 'Xem lỗi & Viết lại Bản 2'
          : status === 'not_started'
            ? 'Bắt đầu viết bài'
            : 'Xem bài Writing',
      targetId: wt.id,
    });
  }

  // 3. Structure Clinics (4-Stage)
  for (const sc of params.structureClinics) {
    if (sc.status !== 'published') continue;
    const sub = sc.submission;
    const status: ClassroomProgressStatus = sub?.workflow_status ?? 'not_started';
    const rawTarget = (sc.target_structure ?? '').trim();
    const rawTitle = (sc.title ?? '').trim();
    let clinicPrefix = 'Phòng khám Cấu trúc';
    if (rawTitle) {
      const splitIdx = rawTitle.search(/[·:]/);
      const head = (splitIdx > 0 ? rawTitle.slice(0, splitIdx) : rawTitle).trim();
      if (head && (!rawTarget || !head.toLowerCase().includes(rawTarget.toLowerCase()))) {
        clinicPrefix = head;
      }
    }
    const cleanMainTitle = rawTarget || formatCleanClinicTitle(sc);
    tasks.push({
      id: `clinic-${sc.id}`,
      kind: 'structure_clinic',
      title: cleanMainTitle,
      subtitle: `${clinicPrefix} · ${sc.cefr_or_band} · 4 chặng tương tác`,
      track: (sc.track === 'general' ? 'ielts' : sc.track ?? 'ielts') as AssignmentTrack,
      status,
      dueAt: sc.due_at ?? null,
      isOverdue: isDateOverdue(sc.due_at, status),
      teacherNote:
        status === 'needs_redo'
          ? sub?.teacher_feedback ||
            sc.teacher_personal_note ||
            'Giáo viên yêu cầu chỉnh sửa lại câu đặt Chặng 4.'
          : sc.teacher_personal_note ?? null,
      scoreLabel: sub
        ? `Chặng 2-3: ${sub.guided_score_correct}/${sub.guided_score_total} · ${sub.student_sentences?.length ?? 0} câu tự viết`
        : null,
      actionLabel:
        status === 'needs_redo'
          ? 'Sửa lại câu Chặng 4'
          : status === 'not_started'
            ? 'Mở Phòng khám Cấu trúc'
            : 'Xem lại 4 chặng',
      targetId: sc.id,
    });
  }

  // 4. Speaking & Shadowing
  for (const sp of params.speakingTasks) {
    if (sp.status !== 'published') continue;
    const sub = sp.submission;
    const status: ClassroomProgressStatus = sub?.workflow_status ?? 'not_started';
    const band = sub?.rubric_scores?.overall_band;
    tasks.push({
      id: `speaking-${sp.id}`,
      kind: 'speaking',
      title: sp.title,
      subtitle: `Speaking & Shadowing`,
      track: (sp.track === 'general' ? 'communication' : sp.track ?? 'ielts') as AssignmentTrack,
      status,
      dueAt: sp.due_at ?? null,
      isOverdue: isDateOverdue(sp.due_at, status),
      teacherNote:
        status === 'needs_redo'
          ? sub?.teacher_overall_feedback ||
            `Nghe lại ${sub?.timestamp_notes?.length ?? 0} mốc giây góp ý và thu âm lại.`
          : null,
      scoreLabel: typeof band === 'number' ? `Band ${band.toFixed(1)}` : null,
      actionLabel:
        status === 'needs_redo'
          ? 'Nghe nhận xét & Thu âm lại'
          : status === 'not_started'
            ? 'Mở phòng Luyện nói'
            : 'Xem bài thu âm',
      targetId: sp.id,
    });
  }

  // 5. Speed Reading
  const completedSrIds = new Set(params.speedAttempts.map((a) => a.task_id));
  for (const sr of params.speedTasks) {
    if (sr.status !== 'published') continue;
    const isDone = completedSrIds.has(sr.id);
    const status: ClassroomProgressStatus = isDone ? 'completed' : 'not_started';
    const latestAtt = params.speedAttempts
      .filter((a) => a.task_id === sr.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    tasks.push({
      id: `sr-${sr.id}`,
      kind: 'speed_reading',
      title: sr.title,
      subtitle: `Đọc nhanh · ${sr.word_count} từ · Mục tiêu ${
        sr.pacer_config?.target_wpm ?? 220
      } WPM`,
      track: (sr.track ?? 'ielts') as AssignmentTrack,
      status,
      dueAt: sr.due_at ?? null,
      isOverdue: isDateOverdue(sr.due_at, status),
      teacherNote: null,
      scoreLabel: latestAtt
        ? `${latestAtt.wpm_score ?? '—'} WPM · ${latestAtt.comprehension_pct}% hiểu`
        : null,
      actionLabel: isDone ? 'Luyện lại tốc độ' : 'Bắt đầu Đọc nhanh',
      targetId: sr.id,
    });
  }

  // 6. Extensive Reading Books
  for (const rb of params.readingBooks) {
    if (rb.total_sections <= 0) continue;
    const worksheet = Boolean(rb.book.worksheet_class_id || rb.book.content_kind === 'worksheet');
    // Older RPCs counted the redo flag even after a rewrite was submitted.
    const hasRedo = (rb.redo_sections ?? 0) > 0 &&
      (!rb.section_progress.length || rb.section_progress.some(section => section.status === 'reviewed'));
    const isDone = !hasRedo && rb.completed_sections >= rb.total_sections;
    const pendingTeacherReview = worksheet && isDone && rb.section_progress.some(
      section => section.status === 'submitted' && section.grading_status !== 'auto_graded' && section.grading_status !== 'teacher_graded'
    );
    const pct =
      rb.total_sections > 0
        ? Math.min(100, Math.round((rb.completed_sections / rb.total_sections) * 100))
        : 0;
    const status: ClassroomProgressStatus = hasRedo
      ? 'needs_redo'
      : pendingTeacherReview
        ? 'submitted_pending'
        : isDone ? 'completed' : 'not_started';

    const subtitle =
      hasRedo && (rb.redo_section_titles?.length ?? 0) > 0
        ? `Cần sửa lại: ${rb.redo_section_titles?.join(', ')}`
        : rb.completed_sections > 0 && !isDone
          ? rb.next_section_title
            ? `Tiếp theo: Mục ${rb.next_section_index ?? rb.completed_sections + 1} · ${rb.next_section_title}`
            : `Đã hoàn thành ${rb.completed_sections}/${rb.total_sections} mục`
          : rb.next_section_title
            ? `Bắt đầu: Mục 1 · ${rb.next_section_title}`
            : `Sách gồm ${rb.total_sections} mục đọc hiểu`;

    tasks.push({
      id: `${worksheet ? 'worksheet' : 'reading'}-${rb.book.id}`,
      kind: worksheet ? 'worksheet' : 'reading',
      title: rb.book.title,
      subtitle: pendingTeacherReview ? 'Đã nộp phiếu · Chờ giáo viên chấm'
        : worksheet && !hasRedo ? `Phiếu bài tập · ${rb.total_sections} phần` : subtitle,
      track: worksheet ? 'communication' : 'ielts',
      status,
      dueAt: rb.due_at ?? null,
      isOverdue: isDateOverdue(rb.due_at, status),
      teacherNote: hasRedo
        ? rb.latest_teacher_note ||
          `Thầy/cô đã chấm và yêu cầu em viết lại câu cần chỉnh trong ${(rb.redo_section_titles ?? []).join(', ') || 'bài đọc'}.`
        : null,
      scoreLabel: hasRedo
        ? `${rb.redo_sections} mục cần sửa`
        : isDone && rb.reviewed_sections > 0
          ? `GV đã nhận xét ${rb.reviewed_sections} mục`
          : null,
      actionLabel: worksheet
        ? hasRedo ? 'Sửa lại phiếu' : isDone ? 'Xem lại phiếu' : rb.completed_sections || rb.in_progress_sections ? 'Làm tiếp phiếu' : 'Mở phiếu bài tập'
        : hasRedo
        ? 'Xem sửa lỗi & Viết lại'
        : isDone
          ? 'Xem lại sách đã đọc'
          : rb.completed_sections > 0
            ? rb.next_section_index
              ? `Đọc tiếp Mục ${rb.next_section_index}`
              : 'Đọc tiếp'
            : 'Mở sách bắt đầu học',
      targetId: rb.book.id,
      estimatedMinutes: 15,
      readingProgress: {
        bookId: rb.book.id,
        completed: rb.completed_sections,
        total: rb.total_sections,
        pct,
        nextSectionIndex: rb.next_section_index ?? null,
        nextSectionTitle: rb.next_section_title ?? null,
        reviewedCount: rb.reviewed_sections,
        author: rb.book.author?.trim() || null,
        coverUrl: normalizeCoverUrl(rb.book.cover_url),
        storySceneUrl: normalizeCoverUrl(rb.book.story_scene_url),
        storySceneLayers: normalizeStorySceneLayers(rb.book.story_scene_layers),
        level: rb.book.level?.trim() || null,
        description: rb.book.description?.trim() || null,
        avgWpm: worksheet ? undefined : computeAverageReadingWpm(rb.section_progress ?? []),
      },
    });
  }

  for (const { assignment, submission } of params.videoWorksheets ?? []) {
    if (assignment.status !== 'published') continue;
    tasks.push({
      id: `video-worksheet-${assignment.id}`,
      kind: 'video_worksheet',
      title: assignment.title,
      subtitle: `${assignment.question_count} mục trả lời · Giáo viên nhận xét`,
      track: 'toeic',
      status: submission?.reviewed_at ? 'completed' : submission ? 'submitted_pending' : 'not_started',
      dueAt: null,
      isOverdue: false,
      teacherNote: null,
      scoreLabel: null,
      actionLabel: submission ? 'Xem lại bài video' : 'Mở phiếu video',
      targetId: assignment.id,
      questionCount: assignment.question_count,
    });
  }

  // Sort cleanly:
  // 1) Status rank (needs_redo -> not_started -> submitted_pending -> completed)
  // 2) Within todo items: Targeted Redo / Listening Redo first; Urgent deadlines (<48h or overdue) next;
  //    then Pedagogical session order (Session asc -> Practice/Drill BEFORE Exit/MiniTest -> Seq asc)
  const statusRank: Record<ClassroomProgressStatus, number> = {
    needs_redo: 0,
    not_started: 1,
    submitted_pending: 2,
    completed: 3,
  };
  const soonCutoff = nowMs + 48 * 3600 * 1000;
  const isUrgentTask = (t: UnifiedStudentTask): boolean => {
    if (t.isOverdue) return true;
    if (!t.dueAt) return false;
    const ms = new Date(t.dueAt).getTime();
    return !Number.isNaN(ms) && ms <= soonCutoff;
  };

  tasks.sort((a, b) => {
    const rDiff = statusRank[a.status] - statusRank[b.status];
    if (rDiff !== 0) return rDiff;

    const aIsRedoType = a.kind === 'listening_redo' || a.kind === 'error_redo' ? 0 : 1;
    const bIsRedoType = b.kind === 'listening_redo' || b.kind === 'error_redo' ? 0 : 1;
    if (aIsRedoType !== bIsRedoType) return aIsRedoType - bIsRedoType;

    const aUrgent = isUrgentTask(a) ? 0 : 1;
    const bUrgent = isUrgentTask(b) ? 0 : 1;
    if (aUrgent !== bUrgent) return aUrgent - bUrgent;

    const oa = parsePedagogicalTaskOrder(a.title, a.rawCode ?? a.examCode, a.assignmentType);
    const ob = parsePedagogicalTaskOrder(b.title, b.rawCode ?? b.examCode, b.assignmentType);

    if (oa.sessionNum !== ob.sessionNum) {
      return oa.sessionNum - ob.sessionNum;
    }

    // Practice/Drills MUST precede Exit/MiniTests in the same session!
    if (oa.isExitTest !== ob.isExitTest) {
      return oa.isExitTest ? 1 : -1;
    }

    if (oa.seqNum !== ob.seqNum) {
      return oa.seqNum - ob.seqNum;
    }

    if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
    if (a.dueAt) return -1;
    if (b.dueAt) return 1;
    return 0;
  });

  const redoCount = tasks.filter((t) => t.status === 'needs_redo').length;
  const notStartedCount = tasks.filter((t) => t.status === 'not_started').length;
  const submittedPendingCount = tasks.filter(
    (t) => t.status === 'submitted_pending'
  ).length;
  const completedCount = tasks.filter(
    (t) => t.status === 'completed' || t.status === 'submitted_pending'
  ).length;
  const todoCount = redoCount + notStartedCount;
  const soonLimit = nowMs + 48 * 3600 * 1000;
  const soonDueCount = tasks.filter((t) => {
    if (!t.dueAt) return false;
    if (t.status !== 'not_started' && t.status !== 'needs_redo') return false;
    const ms = new Date(t.dueAt).getTime();
    return !Number.isNaN(ms) && ms <= soonLimit;
  }).length;

  return {
    tasks,
    todoCount,
    notStartedCount,
    redoCount,
    submittedPendingCount,
    completedCount,
    totalCount: tasks.length,
    soonDueCount,
  };
}
