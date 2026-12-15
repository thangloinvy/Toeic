import { loadDemoSnapshot } from '../demoStore';
import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';
import type { PublicRpcArgs, PublicRpcName } from '../../types/supabaseDatabase';
import {
  normalizeVideoWorksheetUrl, validateVideoWorksheetInstructions, VIDEO_WORKSHEET_LIMITS,
  type StudentVideoWorksheetItem, type StudentVideoWorksheetSummary,
  type TeacherVideoWorksheetSubmission, type VideoWorksheet, type VideoWorksheetInput,
  type VideoWorksheetSubmission, type VideoWorksheetSummary,
} from '../../types/videoWorksheet';

const DEMO_KEY = 'toeic_cbt_video_worksheet_demo_v1';
type DemoState = { worksheets: VideoWorksheet[]; submissions: VideoWorksheetSubmission[] };
const MISSING_WORKSHEET = 'Bài video này không khả dụng.';
const ALREADY_SUBMITTED = 'Bạn đã nộp bài này; mở lại bài để xem câu trả lời đã lưu.';
const AMBIGUOUS_SAVE = 'Bài mới có thể đã được lưu. Mở lại danh sách để kiểm tra trước khi tạo thêm.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readDemo(): DemoState {
  const raw = window.localStorage.getItem(DEMO_KEY);
  return raw ? JSON.parse(raw) as DemoState : { worksheets: [], submissions: [] };
}
function writeDemo(state: DemoState): void {
  window.localStorage.setItem(DEMO_KEY, JSON.stringify(state));
}
async function rpc<Fn extends PublicRpcName>(name: Fn, args: PublicRpcArgs<Fn>) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Không có kết nối máy chủ.');
  const result = await db.rpc(name, args);
  if (result.error) {
    if (result.error.code === 'PGRST202') {
      throw new Error('Tính năng bài video chưa sẵn sàng trên máy chủ.');
    }
    if (result.error.message.includes('UNAUTHORIZED_STUDENT_ACCESS')) {
      throw new Error('Phiên học sinh đã hết hạn. Vui lòng đăng nhập lại.');
    }
    throw new Error(result.error.message);
  }
  return result.data;
}
function requireRecord<T>(value: unknown, fallback = MISSING_WORKSHEET): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(fallback);
  return value as T;
}
function requireList<T>(value: unknown): T[] {
  if (!Array.isArray(value)) throw new Error('Không nhận được danh sách bài video hợp lệ.');
  return value as T[];
}
function teacherSummary(item: VideoWorksheet): VideoWorksheetSummary {
  const { id, class_id, title, video_url, status, created_at, updated_at, questions } = item;
  return { id, class_id, title, video_url, status, created_at, updated_at, question_count: questions.length };
}
function studentSubmissionSummary(
  item: VideoWorksheetSubmission | null
): StudentVideoWorksheetSummary['submission'] {
  if (!item) return null;
  const { id, assignment_id, student_id, submitted_at, reviewed_at } = item;
  return { id, assignment_id, student_id, submitted_at, reviewed_at };
}
function normalizeInput(input: VideoWorksheetInput) {
  const title = input.title.trim();
  if (!title || title.length > VIDEO_WORKSHEET_LIMITS.title) throw new Error('Tên bài video tối đa 160 ký tự.');
  const issue = validateVideoWorksheetInstructions(input.instructions);
  if (issue) throw new Error(issue);
  const questions = input.questions.map(value => value.trim());
  if (!questions.length || questions.length > VIDEO_WORKSHEET_LIMITS.questions ||
      questions.some(q => !q || q.length > VIDEO_WORKSHEET_LIMITS.question)) {
    throw new Error('Cần từ 1 đến 60 câu hỏi, mỗi câu tối đa 2.000 ký tự.');
  }
  if (!input.class_id || (input.status !== 'published' && input.status !== 'draft')) {
    throw new Error('Chọn một lớp học đang hoạt động.');
  }
  if (!input.id && (!input.create_key || !UUID.test(input.create_key))) {
    throw new Error('Thiếu mã lưu bài mới; mở lại màn hình tạo bài.');
  }
  return { ...input, title, questions, video_url: normalizeVideoWorksheetUrl(input.video_url) };
}
function fromDemoClass(studentId: string): Set<string> {
  const workspace = loadDemoSnapshot();
  if (!workspace.students.some(student => student.id === studentId)) return new Set();
  const activeClassIds = new Set(workspace.classes?.filter(c => !c.is_archived).map(c => c.id));
  return new Set(workspace.classMembers?.filter(
    member => member.student_id === studentId && activeClassIds.has(member.class_id)
  ).map(member => member.class_id));
}
function demoStudentItem(state: DemoState, studentId: string, assignmentId: string): StudentVideoWorksheetItem {
  const allowed = fromDemoClass(studentId);
  const assignment = state.worksheets.find(item =>
    item.id === assignmentId && item.status === 'published' && allowed.has(item.class_id));
  if (!assignment) throw new Error(MISSING_WORKSHEET);
  return { assignment, submission: state.submissions.find(
    item => item.assignment_id === assignmentId && item.student_id === studentId
  ) ?? null };
}
const sortNew = <T extends { id: string }>(rows: T[], date: (record: T) => string): T[] =>
  [...rows].sort((a, b) => date(b).localeCompare(date(a)) || a.id.localeCompare(b.id));
const matchQuestions = (a: string[], b: string[]) => a.length === b.length && a.every((item, i) => item === b[i]);

export const videoWorksheetService = {
  async listTeacher(): Promise<VideoWorksheetSummary[]> {
    if (isLiveSupabaseMode()) {
      return requireList<VideoWorksheetSummary>(await rpc('video_worksheet_teacher_list', {}));
    }
    return sortNew(readDemo().worksheets, row => row.updated_at).map(teacherSummary);
  },

  async getTeacher(assignmentId: string): Promise<VideoWorksheet> {
    if (isLiveSupabaseMode()) {
      return requireRecord<VideoWorksheet>(await rpc('video_worksheet_teacher_get', { p_assignment_id: assignmentId }));
    }
    return requireRecord<VideoWorksheet>(readDemo().worksheets.find(row => row.id === assignmentId));
  },

  async saveTeacher(input: VideoWorksheetInput): Promise<VideoWorksheet> {
    const clean = normalizeInput(input);
    if (isLiveSupabaseMode()) {
      return requireRecord<VideoWorksheet>(await rpc('video_worksheet_teacher_save', {
        p_class_id: clean.class_id, p_title: clean.title, p_instructions: clean.instructions,
        p_video_url: clean.video_url ?? '', p_questions: clean.questions, p_status: clean.status,
        p_id: clean.id, p_create_key: clean.create_key,
      }), 'Máy chủ không xác nhận lưu bài video.');
    }
    if (!loadDemoSnapshot().classes?.some(c => c.id === clean.class_id && !c.is_archived)) {
      throw new Error('Chọn một lớp học đang hoạt động.');
    }
    const state = readDemo();
    const index = state.worksheets.findIndex(row => row.id === (clean.id ?? clean.create_key));
    const existing = state.worksheets[index];
    if (clean.id && !existing) throw new Error(MISSING_WORKSHEET);
    const editsLockedFields = existing && (
      existing.class_id !== clean.class_id || existing.status !== clean.status ||
      existing.instructions !== clean.instructions || !matchQuestions(existing.questions, clean.questions)
    );
    if (!clean.id && existing) {
      if (editsLockedFields || existing.title !== clean.title || existing.video_url !== clean.video_url) {
        throw new Error(AMBIGUOUS_SAVE);
      }
      return existing;
    }
    if (existing?.status === 'published' && editsLockedFields) {
      throw new Error('Bài đã giao không thể đổi lớp, nội dung worksheet, trạng thái hoặc câu hỏi.');
    }
    const now = new Date().toISOString();
    const row: VideoWorksheet = {
      id: clean.id ?? clean.create_key!, class_id: clean.class_id, title: clean.title,
      instructions: clean.instructions, video_url: clean.video_url, questions: clean.questions,
      status: clean.status, created_at: existing?.created_at ?? now, updated_at: now,
    };
    if (index < 0) state.worksheets.push(row);
    else state.worksheets[index] = row;
    writeDemo(state);
    return row;
  },

  async listTeacherSubmissions(assignmentId: string): Promise<TeacherVideoWorksheetSubmission[]> {
    if (isLiveSupabaseMode()) {
      return requireList<TeacherVideoWorksheetSubmission>(await rpc(
        'video_worksheet_teacher_submissions', { p_assignment_id: assignmentId }
      ));
    }
    const students = new Map(loadDemoSnapshot().students.map(student => [student.id, student.name]));
    return sortNew(readDemo().submissions, row => row.submitted_at)
      .filter(item => item.assignment_id === assignmentId && students.has(item.student_id))
      .map(item => ({ ...item, student_name: students.get(item.student_id)! }));
  },

  async saveFeedback(submissionId: string, draft: string): Promise<VideoWorksheetSubmission> {
    const feedback = draft.trim();
    if (!feedback || feedback.length > VIDEO_WORKSHEET_LIMITS.feedback) {
      throw new Error('Nhập nhận xét không trống, tối đa 5.000 ký tự.');
    }
    if (isLiveSupabaseMode()) {
      return requireRecord<VideoWorksheetSubmission>(await rpc('video_worksheet_teacher_feedback', {
        p_submission_id: submissionId, p_feedback: feedback,
      }), 'Máy chủ không xác nhận nhận xét.');
    }
    const state = readDemo();
    const index = state.submissions.findIndex(item => item.id === submissionId);
    if (index < 0) throw new Error('Không tìm thấy bài nộp.');
    const row = { ...state.submissions[index], feedback, reviewed_at: new Date().toISOString() };
    state.submissions[index] = row;
    writeDemo(state);
    return row;
  },

  async listStudent(studentId: string): Promise<StudentVideoWorksheetSummary[]> {
    if (isLiveSupabaseMode()) {
      return requireList<StudentVideoWorksheetSummary>(await rpc('video_worksheet_student_list', { p_expected_student_id: studentId }));
    }
    const state = readDemo();
    const allowed = fromDemoClass(studentId);
    return sortNew(state.worksheets, row => row.created_at)
      .filter(row => row.status === 'published' && allowed.has(row.class_id))
      .map(assignment => ({
        assignment: teacherSummary(assignment),
        submission: studentSubmissionSummary(state.submissions.find(row =>
          row.assignment_id === assignment.id && row.student_id === studentId
        ) ?? null),
      }));
  },

  async getStudent(studentId: string, assignmentId: string): Promise<StudentVideoWorksheetItem> {
    if (isLiveSupabaseMode()) {
      return requireRecord<StudentVideoWorksheetItem>(await rpc('video_worksheet_student_get', {
        p_assignment_id: assignmentId, p_expected_student_id: studentId,
      }));
    }
    return demoStudentItem(readDemo(), studentId, assignmentId);
  },

  async submitStudent(studentId: string, assignmentId: string, drafts: string[]): Promise<VideoWorksheetSubmission> {
    const answers = drafts.map(value => value.trim());
    if (!answers.length || answers.length > VIDEO_WORKSHEET_LIMITS.questions ||
        answers.some(answer => !answer || answer.length > VIDEO_WORKSHEET_LIMITS.answer)) {
      throw new Error('Trả lời đủ các câu, mỗi câu tối đa 5.000 ký tự.');
    }
    if (isLiveSupabaseMode()) {
      return requireRecord<VideoWorksheetSubmission>(await rpc('video_worksheet_student_submit', {
        p_assignment_id: assignmentId, p_expected_student_id: studentId, p_answers: answers,
      }), 'Máy chủ không xác nhận bài nộp.');
    }
    const state = readDemo();
    const { assignment, submission } = demoStudentItem(state, studentId, assignmentId);
    if (answers.length !== assignment.questions.length) throw new Error('Trả lời đủ các câu hỏi.');
    if (submission) {
      if (matchQuestions(submission.answers, answers)) return submission;
      throw new Error(ALREADY_SUBMITTED);
    }
    const row: VideoWorksheetSubmission = {
      id: crypto.randomUUID(), assignment_id: assignmentId, student_id: studentId, answers,
      submitted_at: new Date().toISOString(), feedback: null, reviewed_at: null,
    };
    state.submissions.push(row);
    writeDemo(state);
    return row;
  },
};
