import { loadDemoSnapshot } from '../demoStore';
import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';
import type { PublicRpcArgs, PublicRpcName } from '../../types/supabaseDatabase';
import {
  isWorksheetHiddenAnswerSet, normalizeVideoWorksheetUrl, validateVideoWorksheetInstructions, VIDEO_WORKSHEET_LIMITS,
  type StudentVideoWorksheetItem, type StudentVideoWorksheetSummary,
  type TeacherVideoWorksheetSubmission, type VideoWorksheet, type VideoWorksheetInput,
  type VideoWorksheetSubmission, type VideoWorksheetSummary, type VideoWorksheetRevisionDetail,
  type CurrentVideoWorksheetMarkdown,
} from '../../types/videoWorksheet';

import { buildWorksheetAuthorLayout, validateWorksheetRevisionEdit } from '../../utils/videoWorksheetInlineAnswers';

const DEMO_KEY = 'toeic_cbt_video_worksheet_demo_v1';
export const VIDEO_WORKSHEET_DEMO_STORAGE_KEY = DEMO_KEY;
type DemoRevision = { instructions: string; guidance: string; requestId: string; hiddenIndexes?: number[] };
type DemoState = {
  worksheets: VideoWorksheet[]; submissions: VideoWorksheetSubmission[];
  revisions?: Record<string, DemoRevision[]>; pins?: Record<string, number>;
};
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
class VideoWorksheetRpcNotReady extends Error {}
export class VideoWorksheetAccessDenied extends Error {}
export class VideoWorksheetSaveUnconfirmed extends Error {}
export class VideoWorksheetDisplayChanged extends Error {}
async function rpc<Fn extends PublicRpcName>(name: Fn, args: PublicRpcArgs<Fn>, signal?: AbortSignal) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Không có kết nối máy chủ.');
  const request = db.rpc(name, args);
  const result = await (signal ? request.abortSignal(signal) : request);
  if (result.error) {
    if (result.error.code === 'PGRST202') {
      throw new VideoWorksheetRpcNotReady('Tính năng bài video chưa sẵn sàng trên máy chủ.');
    }
    if (result.error.message.includes('UNAUTHORIZED_STUDENT_ACCESS')) {
      throw new VideoWorksheetAccessDenied('Phiên học sinh đã hết hạn. Vui lòng đăng nhập lại.');
    }
    if (result.error.code === '42501') throw new VideoWorksheetAccessDenied(result.error.message);
    if (result.error.code === '40001' && name === 'video_worksheet_student_submit_display_revision') {
      throw new VideoWorksheetDisplayChanged(result.error.message);
    }
    if (signal && (name === 'video_worksheet_teacher_save_revision' || name === 'video_worksheet_teacher_save_revision_with_visibility' ||
        name === 'video_worksheet_teacher_save') &&
        (result.status === 0 || result.status >= 500)) throw new VideoWorksheetSaveUnconfirmed();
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
function demoRevision(state: DemoState, assignment: VideoWorksheet, revision?: number): VideoWorksheetRevisionDetail {
  const rows = state.revisions?.[assignment.id] ?? [];
  const version = revision ?? rows.length + 1;
  const row = rows[version - 2];
  if (version > 1 && !row) throw new Error(MISSING_WORKSHEET);
  const initial = buildWorksheetAuthorLayout(assignment.instructions);
  let n = 0;
  const marked = initial.kind === 'inline' && initial.questions.every((q, index) => q === assignment.questions[index]) &&
    initial.questions.length === assignment.questions.length
    ? assignment.instructions.replaceAll('[[answer]]', () => '[[answer:' + (++n) + ']]') : null;
  return {
    assignment: { ...assignment, instructions: row?.instructions ?? assignment.instructions,
      revision: version, numbered_revision: Boolean(row && marked), teacher_guidance: row?.guidance ?? '', hidden_answer_indexes: row?.hiddenIndexes ?? [] },
    hidden_answer_indexes: row?.hiddenIndexes ?? [], revision: version, teacher_guidance: row?.guidance ?? '', editable_source: marked ? row?.instructions ?? marked : null,
  };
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

  async getTeacher(assignmentId: string, signal?: AbortSignal): Promise<VideoWorksheet> {
    if (isLiveSupabaseMode()) {
      return requireRecord<VideoWorksheet>(await rpc('video_worksheet_teacher_get', { p_assignment_id: assignmentId }, signal));
    }
    return requireRecord<VideoWorksheet>(readDemo().worksheets.find(row => row.id === assignmentId));
  },

  async getTeacherRevision(assignmentId: string, signal?: AbortSignal): Promise<VideoWorksheetRevisionDetail> {
    if (isLiveSupabaseMode()) {
      return requireRecord(await rpc('video_worksheet_teacher_get_revision', { p_assignment_id: assignmentId }, signal));
    }
    const state = readDemo();
    const assignment = requireRecord<VideoWorksheet>(state.worksheets.find(row => row.id === assignmentId && row.status === 'published'));
    return demoRevision(state, assignment);
  },

  async getTeacherSubmissionRevision(assignmentId: string, submissionId: string): Promise<VideoWorksheetRevisionDetail> {
    if (isLiveSupabaseMode()) {
      return requireRecord(await rpc('video_worksheet_teacher_submission_revision', {
        p_assignment_id: assignmentId, p_submission_id: submissionId,
      }));
    }
    const state = readDemo();
    const assignment = requireRecord<VideoWorksheet>(state.worksheets.find(row => row.id === assignmentId));
    const submission = requireRecord<VideoWorksheetSubmission>(state.submissions.find(row => row.assignment_id === assignmentId && row.id === submissionId));
    return demoRevision(state, assignment, submission.revision ?? 1);
  },

  async saveTeacherRevision(assignmentId: string, expected: number, requestId: string, instructions: string, guidance: string, signal?: AbortSignal, hiddenIndexes?: number[]): Promise<VideoWorksheetRevisionDetail> {
    if (guidance.length > 4_000 || guidance.includes('[[answer') || guidance.includes('![') ||
        (guidance.trim() && validateVideoWorksheetInstructions(guidance))) {
      throw new Error('Ghi chú tối đa 4.000 ký tự; không dùng HTML, ảnh hoặc dấu ô trả lời.');
    }
    const issue = validateVideoWorksheetInstructions(instructions);
    if (issue) throw new Error(issue);
    if (isLiveSupabaseMode()) {
      const args = { p_assignment_id: assignmentId, p_expected_revision: expected, p_request_id: requestId,
        p_instructions: instructions, p_teacher_guidance: guidance };
      return requireRecord(hiddenIndexes === undefined
        ? await rpc('video_worksheet_teacher_save_revision', args, signal)
        : await rpc('video_worksheet_teacher_save_revision_with_visibility', { ...args, p_hidden_answer_indexes: hiddenIndexes }, signal),
      'Máy chủ không xác nhận phiên bản.');
    }
    const state = readDemo();
    const assignment = requireRecord<VideoWorksheet>(state.worksheets.find(row => row.id === assignmentId && row.status === 'published'));
    if (!loadDemoSnapshot().classes?.some(c => c.id === assignment.class_id && !c.is_archived)) throw new Error(MISSING_WORKSHEET);
    state.revisions ??= {};
    const rows = state.revisions[assignmentId] ??= [];
    const existing = rows.findIndex(row => row.requestId === requestId);
    if (existing !== -1) {
      const row = rows[existing];
      if (existing + 1 !== expected || row.instructions !== instructions || row.guidance !== guidance ||
          (hiddenIndexes !== undefined && String(row.hiddenIndexes ?? []) !== String(hiddenIndexes))) {
        throw new Error('Mã lưu đã dùng với nội dung khác.');
      }
      return demoRevision(state, assignment, existing + 2);
    }
    if (expected !== rows.length + 1) throw new Error('Bài đã có phiên bản mới. Sao chép chỉnh sửa của bạn trước khi mở lại.');
    const current = demoRevision(state, assignment);
    if (instructions !== (current.editable_source ?? current.assignment.instructions)) {
      const baseline = demoRevision(state, assignment, 1).editable_source;
      const bindingIssue = baseline === null ? 'Không đổi được nguồn phiếu cũ này; chỉ sửa lời dặn.'
        : validateWorksheetRevisionEdit(baseline, instructions, assignment.questions.length);
      if (bindingIssue) throw new Error(bindingIssue);
    }
    const nextHidden = hiddenIndexes ?? current.hidden_answer_indexes ?? [];
    if (!isWorksheetHiddenAnswerSet(nextHidden, assignment.questions.length)) throw new Error('Giữ ít nhất một câu hiển thị.');
    rows.push({ instructions, guidance, requestId, hiddenIndexes: nextHidden });
    writeDemo(state);
    return demoRevision(state, assignment);
  },

  async saveTeacher(input: VideoWorksheetInput, signal?: AbortSignal): Promise<VideoWorksheet> {
    const clean = normalizeInput(input);
    if (isLiveSupabaseMode()) {
      return requireRecord<VideoWorksheet>(await rpc('video_worksheet_teacher_save', {
        p_class_id: clean.class_id, p_title: clean.title, p_instructions: clean.instructions,
        p_video_url: clean.video_url ?? '', p_questions: clean.questions, p_status: clean.status,
        p_id: clean.id, p_create_key: clean.create_key,
      }, signal), 'Máy chủ không xác nhận lưu bài video.');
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

  async getStudentCurrentMarkdown(
    studentId: string, assignmentId: string, seenRevision: number, signal?: AbortSignal,
  ): Promise<CurrentVideoWorksheetMarkdown | null> {
    if (isLiveSupabaseMode()) {
      try {
        return requireRecord<CurrentVideoWorksheetMarkdown>(await rpc('video_worksheet_student_current_markdown', {
          p_assignment_id: assignmentId, p_expected_student_id: studentId, p_seen_revision: seenRevision,
        }, signal));
      } catch (error) {
        // An app-first rollout can keep the exact pinned view, without falling
        // back on missing authorization or retrieving it via a mutating open.
        if (error instanceof VideoWorksheetRpcNotReady) return null;
        throw error;
      }
    }
    const state = readDemo();
    let assignment: VideoWorksheet;
    try {
      assignment = demoStudentItem(state, studentId, assignmentId).assignment;
    } catch {
      throw new VideoWorksheetAccessDenied(MISSING_WORKSHEET);
    }
    const revision = (state.revisions?.[assignmentId]?.length ?? 0) + 1;
    const latest = revision === seenRevision ? null : demoRevision(state, assignment, revision).assignment;
    return { assignment_id: assignment.id, class_id: assignment.class_id, revision,
      content: latest && {
        instructions: latest.instructions,
        numbered_revision: Boolean(latest.numbered_revision),
        teacher_guidance: latest.teacher_guidance ?? '',
        hidden_answer_indexes: latest.hidden_answer_indexes,
      },
    };
  },

  async getStudent(studentId: string, assignmentId: string, revision?: number): Promise<StudentVideoWorksheetItem> {
    if (isLiveSupabaseMode()) {
      try {
        return requireRecord<StudentVideoWorksheetItem>(await rpc('video_worksheet_student_open_revision', {
          p_assignment_id: assignmentId, p_expected_student_id: studentId, p_preferred_revision: revision,
        }));
      } catch (error) {
        // App-first rollout: only PostgREST's definitive missing-RPC result may
        // use the original v1 route. Never reinterpret a later revision.
        if (!(error instanceof VideoWorksheetRpcNotReady) || (revision !== undefined && revision !== 1)) throw error;
        const record = requireRecord<StudentVideoWorksheetItem>(await rpc('video_worksheet_student_get', {
          p_assignment_id: assignmentId, p_expected_student_id: studentId,
        }));
        if ((record.assignment.revision ?? 1) !== 1 || (record.submission?.revision ?? 1) !== 1) throw error;
        return record;
      }
    }
    const state = readDemo();
    const item = demoStudentItem(state, studentId, assignmentId);
    state.pins ??= {};
    const key = assignmentId + ':' + studentId;
    let pinned = item.submission ? item.submission.revision ?? 1 : state.pins[key];
    if (pinned === undefined) {
      if (revision !== undefined && revision !== 1) throw new Error(MISSING_WORKSHEET);
      pinned = revision === 1 ? 1 : (state.revisions?.[assignmentId]?.length ?? 0) + 1;
      state.pins[key] = pinned;
      writeDemo(state);
    }
    return { ...item, assignment: demoRevision(state, item.assignment, pinned).assignment };
  },

  async submitStudent(studentId: string, assignmentId: string, drafts: string[], revision: number, displayRevision?: number): Promise<VideoWorksheetSubmission> {
    const answers = drafts.map(value => value.trim());
    if (!answers.length || answers.length > VIDEO_WORKSHEET_LIMITS.questions ||
        answers.some(answer => (displayRevision === undefined && !answer) || answer.length > VIDEO_WORKSHEET_LIMITS.answer)) {
      throw new Error('Trả lời đủ các câu, mỗi câu tối đa 5.000 ký tự.');
    }
    if (isLiveSupabaseMode()) {
      const args = { p_assignment_id: assignmentId, p_expected_student_id: studentId, p_answers: answers };
      if (displayRevision !== undefined) {
        return requireRecord<VideoWorksheetSubmission>(await rpc('video_worksheet_student_submit_display_revision', {
          ...args, p_revision: revision, p_display_revision: displayRevision,
        }), 'Máy chủ không xác nhận bài nộp.');
      }
      try {
        return requireRecord<VideoWorksheetSubmission>(await rpc('video_worksheet_student_submit_revision', {
          ...args, p_revision: revision,
        }), 'Máy chủ không xác nhận bài nộp.');
      } catch (error) {
        if (!(error instanceof VideoWorksheetRpcNotReady) || revision !== 1) throw error;
        const receipt = requireRecord<VideoWorksheetSubmission>(await rpc('video_worksheet_student_submit', args),
          'Máy chủ không xác nhận bài nộp.');
        if ((receipt.revision ?? 1) !== 1) throw error;
        return receipt;
      }
    }
    const state = readDemo();
    const { assignment, submission } = demoStudentItem(state, studentId, assignmentId);
    if (answers.length !== assignment.questions.length) throw new Error('Trả lời đủ các câu hỏi.');
    if (submission) {
      if ((submission.revision ?? 1) === revision && matchQuestions(submission.answers, answers) &&
          (displayRevision === undefined || submission.display_revision == null || submission.display_revision === displayRevision)) return submission;
      throw new Error(ALREADY_SUBMITTED);
    }
    if (state.pins?.[assignmentId + ':' + studentId] !== revision) throw new Error('Phiên bản không khớp. Mở lại bài.');
    let hidden: number[] = [];
    if (displayRevision !== undefined) {
      const current = demoRevision(state, assignment);
      if (current.revision !== displayRevision) throw new VideoWorksheetDisplayChanged('Phiếu vừa thay đổi. Kiểm tra bản mới rồi nộp lại.');
      hidden = current.hidden_answer_indexes ?? [];
      if (answers.some((value, index) => hidden.includes(index) ? Boolean(value) : !value)) {
        throw new Error('Trả lời đủ các câu đang hiển thị và bỏ qua các câu đã ẩn.');
      }
    }
    const row: VideoWorksheetSubmission = {
      revision, display_revision: displayRevision ?? null, hidden_answer_indexes: hidden,
      id: crypto.randomUUID(), assignment_id: assignmentId, student_id: studentId, answers,
      submitted_at: new Date().toISOString(), feedback: null, reviewed_at: null,
    };
    state.submissions.push(row);
    writeDemo(state);
    return row;
  },
};
