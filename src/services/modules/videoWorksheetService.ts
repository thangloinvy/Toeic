import { videoAnswerComplete, submittedVideoAnswer } from '../../utils/videoTrueFalse';
import { loadDemoStore } from '../domains/sharedRpcHelpers';
import type { WorkspaceSnapshot } from '../../types';
import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';
import type { Json, PublicRpcArgs, PublicRpcName } from '../../types/supabaseDatabase';
import {
  isWorksheetHiddenAnswerSet, normalizeVideoWorksheetUrl, validateVideoWorksheetInstructions, VIDEO_WORKSHEET_LIMITS,
  type StudentVideoWorksheetItem, type StudentVideoWorksheetSummary,
  type TeacherVideoWorksheetSubmission, type VideoWorksheet, type VideoWorksheetInput,
  type VideoWorksheetSubmission, type VideoWorksheetSummary, type VideoWorksheetRevisionDetail,
  type CurrentVideoWorksheetMarkdown,
  type VideoWorksheetAnswerKeyMap, type VideoWorksheetAnswerKeyRecord,
  type VideoWorksheetGradeMap, type VideoWorksheetSavedGradingResponse,
  type VideoWorksheetSubmissionGradeRecord, type TeacherVideoWorksheetGradingBundle,
  type StudentVideoWorksheetGrading, type StudentVideoWorksheetQuestionResult,
} from '../../types/videoWorksheet';

import { buildWorksheetAuthorLayout, validateWorksheetRevisionEdit } from '../../utils/videoWorksheetInlineAnswers';
import { matchVideoMcqAnswer } from '../../utils/videoWorksheetGrading';

const DEMO_KEY = 'toeic_cbt_video_worksheet_demo_v1';
export const VIDEO_WORKSHEET_DEMO_STORAGE_KEY = DEMO_KEY;
type DemoRevision = { instructions: string; guidance: string; requestId: string; hiddenIndexes?: number[] };
type DemoState = {
  worksheets: VideoWorksheet[]; submissions: VideoWorksheetSubmission[];
  revisions?: Record<string, DemoRevision[]>; pins?: Record<string, number>;
  answerKeys?: Record<string, VideoWorksheetAnswerKeyMap>;
  submissionGrades?: Record<string, VideoWorksheetSubmissionGradeRecord>;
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
function fromDemoClass(workspace: WorkspaceSnapshot, studentId: string): Set<string> {
  if (!workspace.students.some(student => student.id === studentId)) return new Set();
  const activeClassIds = new Set(workspace.classes?.filter(c => !c.is_archived).map(c => c.id));
  return new Set(workspace.classMembers?.filter(
    member => member.student_id === studentId && activeClassIds.has(member.class_id)
  ).map(member => member.class_id));
}
function demoStudentItem(workspace: WorkspaceSnapshot, state: DemoState, studentId: string, assignmentId: string): StudentVideoWorksheetItem {
  const allowed = fromDemoClass(workspace, studentId);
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

function sanitizeAnswerKeysPayload(keys: VideoWorksheetAnswerKeyMap, questionCount?: number): VideoWorksheetAnswerKeyMap {
  const clean: VideoWorksheetAnswerKeyMap = {};
  for (const [key, entry] of Object.entries(keys)) {
    if (!/^(0|[1-9][0-9]*)$/.test(key)) throw new Error('Chỉ mục câu hỏi trong đáp án không hợp lệ.');
    const idx = Number(key);
    if (questionCount !== undefined && (idx < 0 || idx >= questionCount)) {
      throw new Error('Vị trí câu hỏi vượt quá số câu của bài.');
    }
    const kind = entry?.kind;
    if (kind !== 'mcq' && kind !== 'open') {
      throw new Error('Loại câu hỏi phải là trắc nghiệm hoặc tự luận.');
    }
    const ans = String(entry?.correct_answer ?? '').trim();
    if (ans.length > VIDEO_WORKSHEET_LIMITS.question) {
      throw new Error('Mỗi đáp án tối đa 2.000 ký tự.');
    }
    if (kind === 'mcq' && !ans) {
      throw new Error(`Câu ${idx + 1} (trắc nghiệm) cần có đáp án đúng.`);
    }
    if (kind === 'mcq' || ans) {
      const cleanEntry: VideoWorksheetAnswerKeyMap[string] = { kind, correct_answer: ans };
      if (entry.grading_tier) {
        if (!['exact', 'variant', 'semantic', 'creative'].includes(entry.grading_tier)) {
          throw new Error('Chế độ chấm không hợp lệ.');
        }
        cleanEntry.grading_tier = entry.grading_tier;
      }
      if (Array.isArray(entry.accepted_variants) && entry.accepted_variants.length > 0) {
        if (entry.accepted_variants.length > 20) {
          throw new Error('Mỗi câu tối đa 20 biến thể đáp án.');
        }
        const cleanedVariants = Array.from(
          new Set(
            entry.accepted_variants
              .map((v) => String(v ?? '').trim())
              .filter(Boolean)
          )
        );
        if (cleanedVariants.some((v) => v.length > 300)) {
          throw new Error('Mỗi biến thể đáp án tối đa 300 ký tự.');
        }
        if (cleanedVariants.length > 0) {
          cleanEntry.accepted_variants = cleanedVariants;
        }
      }
      clean[key] = cleanEntry;
    }
  }
  return clean;
}

function sanitizeGradesPayload(grades: VideoWorksheetGradeMap, questionCount?: number): VideoWorksheetGradeMap {
  const clean: VideoWorksheetGradeMap = {};
  for (const [key, item] of Object.entries(grades)) {
    if (!/^(0|[1-9][0-9]*)$/.test(key)) throw new Error('Chỉ mục câu chấm không hợp lệ.');
    const idx = Number(key);
    if (questionCount !== undefined && (idx < 0 || idx >= questionCount)) {
      throw new Error('Vị trí câu chấm vượt quá số câu của bài.');
    }
    if (!item || !['pending', 'correct', 'partial', 'incorrect'].includes(item.status)) {
      throw new Error('Trạng thái chấm không hợp lệ.');
    }
    if (item.source !== 'auto' && item.source !== 'teacher') {
      throw new Error('Nguồn chấm không hợp lệ.');
    }
    const note = item.note?.trim() ?? '';
    if (note.length > 1000) throw new Error('Ghi chú từng câu tối đa 1.000 ký tự.');
    const correctedAnswer = item.corrected_answer?.trim() ?? '';
    if (correctedAnswer.length > VIDEO_WORKSHEET_LIMITS.question) {
      throw new Error('Câu sửa trực tiếp tối đa 2.000 ký tự.');
    }
    const videoTimestamp =
      typeof item.video_timestamp === 'number' && Number.isFinite(item.video_timestamp)
        ? Math.floor(item.video_timestamp)
        : undefined;
    if (videoTimestamp !== undefined && (videoTimestamp < 0 || videoTimestamp > 86400)) {
      throw new Error('Mốc thời gian video phải nằm trong khoảng 0–86.400 giây.');
    }
    clean[key] = {
      status: item.status,
      source: item.source,
      ...(note ? { note } : {}),
      ...(correctedAnswer ? { corrected_answer: correctedAnswer } : {}),
      ...(videoTimestamp !== undefined ? { video_timestamp: videoTimestamp } : {}),
    };
  }
  return clean;
}

export type VideoMatrixRow = Pick<VideoWorksheet, 'id' | 'title' | 'class_id' | 'created_at'> & {
  progress: Record<string, boolean>;
};

export const videoWorksheetService = {
  async matrix(): Promise<VideoMatrixRow[]> {
    if (isLiveSupabaseMode()) {
      return requireList<VideoMatrixRow>(await rpc('teacher_video_matrix', {}));
    }
    const { worksheets, submissions } = readDemo();
    const index = new Map<string, VideoMatrixRow>();
    for (const { id, class_id, title, created_at, status } of worksheets) {
      if (status === 'published') index.set(id, { id, class_id, title, created_at, progress: {} });
    }
    for (const sub of submissions) {
      const row = index.get(sub.assignment_id);
      if (row) row.progress[sub.student_id] = Boolean(sub.reviewed_at || sub.feedback?.trim());
    }
    return [...index.values()];
  },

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
    const { loadDemoSnapshot } = await loadDemoStore();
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
    const { loadDemoSnapshot } = await loadDemoStore();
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
    const { loadDemoSnapshot } = await loadDemoStore();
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
    const { loadDemoSnapshot } = await loadDemoStore();
    const state = readDemo();
    const allowed = fromDemoClass(loadDemoSnapshot(), studentId);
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
    const { loadDemoSnapshot } = await loadDemoStore();
    const state = readDemo();
    let assignment: VideoWorksheet;
    try {
      assignment = demoStudentItem(loadDemoSnapshot(), state, studentId, assignmentId).assignment;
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
    const { loadDemoSnapshot } = await loadDemoStore();
    const state = readDemo();
    const item = demoStudentItem(loadDemoSnapshot(), state, studentId, assignmentId);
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
    const { loadDemoSnapshot } = await loadDemoStore();
    const state = readDemo();
    const { assignment, submission } = demoStudentItem(loadDemoSnapshot(), state, studentId, assignmentId);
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
    if (answers.some((answer, i) => !hidden.includes(i) &&
        (!videoAnswerComplete(assignment.questions[i], answer) ||
          submittedVideoAnswer(assignment.questions[i], answer) !== answer))) {
      throw new Error('Kiểm tra lựa chọn và viết lại các câu False trước khi nộp.');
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

  async getTeacherAnswerKeys(assignmentId: string, signal?: AbortSignal): Promise<VideoWorksheetAnswerKeyRecord> {
    if (isLiveSupabaseMode()) {
      try {
        return requireRecord<VideoWorksheetAnswerKeyRecord>(
          await rpc('video_worksheet_teacher_get_answer_keys', { p_assignment_id: assignmentId }, signal)
        );
      } catch (error) {
        if (error instanceof VideoWorksheetRpcNotReady) {
          return { assignment_id: assignmentId, keys: {}, updated_at: null };
        }
        throw error;
      }
    }
    const state = readDemo();
    requireRecord<VideoWorksheet>(state.worksheets.find(row => row.id === assignmentId));
    return {
      assignment_id: assignmentId,
      keys: state.answerKeys?.[assignmentId] ?? {},
      updated_at: null,
    };
  },

  async saveTeacherAnswerKeys(
    assignmentId: string,
    keys: VideoWorksheetAnswerKeyMap,
    signal?: AbortSignal
  ): Promise<VideoWorksheetAnswerKeyRecord> {
    const clean = sanitizeAnswerKeysPayload(keys);
    if (isLiveSupabaseMode()) {
      return requireRecord<VideoWorksheetAnswerKeyRecord>(
        await rpc('video_worksheet_teacher_save_answer_keys', {
          p_assignment_id: assignmentId,
          p_keys: clean as unknown as Json,
        }, signal),
        'Máy chủ không xác nhận lưu đáp án.'
      );
    }
    const state = readDemo();
    const assignment = requireRecord<VideoWorksheet>(state.worksheets.find(row => row.id === assignmentId));
    const validated = sanitizeAnswerKeysPayload(clean, assignment.questions.length);
    state.answerKeys ??= {};
    state.answerKeys[assignmentId] = validated;
    writeDemo(state);
    return {
      assignment_id: assignmentId,
      keys: validated,
      updated_at: new Date().toISOString(),
    };
  },

  async getTeacherSubmissionGrades(assignmentId: string): Promise<TeacherVideoWorksheetGradingBundle> {
    if (isLiveSupabaseMode()) {
      try {
        return requireRecord<TeacherVideoWorksheetGradingBundle>(
          await rpc('video_worksheet_teacher_get_submission_grades', { p_assignment_id: assignmentId })
        );
      } catch (error) {
        if (error instanceof VideoWorksheetRpcNotReady) {
          return { assignment_id: assignmentId, answer_keys: {}, submission_grades: {} };
        }
        throw error;
      }
    }
    const state = readDemo();
    const submissionIds = new Set(
      state.submissions.filter(s => s.assignment_id === assignmentId).map(s => s.id)
    );
    const submission_grades: Record<string, VideoWorksheetSubmissionGradeRecord> = {};
    for (const [subId, record] of Object.entries(state.submissionGrades ?? {})) {
      if (submissionIds.has(subId)) submission_grades[subId] = record;
    }
    return {
      assignment_id: assignmentId,
      answer_keys: state.answerKeys?.[assignmentId] ?? {},
      submission_grades,
    };
  },

  async saveTeacherSubmissionGrading(
    submissionId: string,
    grades: VideoWorksheetGradeMap,
    confirm: boolean,
    feedback?: string
  ): Promise<VideoWorksheetSavedGradingResponse> {
    const cleanGrades = sanitizeGradesPayload(grades);
    const trimmedFeedback = feedback?.trim();
    if (trimmedFeedback && trimmedFeedback.length > VIDEO_WORKSHEET_LIMITS.feedback) {
      throw new Error('Nhận xét tối đa 5.000 ký tự.');
    }
    if (isLiveSupabaseMode()) {
      return requireRecord<VideoWorksheetSavedGradingResponse>(
        await rpc('video_worksheet_teacher_save_grading', {
          p_submission_id: submissionId,
          p_grades: cleanGrades as unknown as Json,
          p_confirm: confirm,
          ...(trimmedFeedback ? { p_feedback: trimmedFeedback } : {}),
        }),
        'Máy chủ không xác nhận kết quả chấm.'
      );
    }
    const state = readDemo();
    const subIdx = state.submissions.findIndex(item => item.id === submissionId);
    if (subIdx < 0) throw new Error('Không tìm thấy bài nộp.');
    const submission = state.submissions[subIdx];
    const assignment = requireRecord<VideoWorksheet>(
      state.worksheets.find(item => item.id === submission.assignment_id)
    );
    const validated = sanitizeGradesPayload(cleanGrades, assignment.questions.length);
    const answerKeys = state.answerKeys?.[assignment.id] ?? {};
    const hiddenSet = new Set(submission.hidden_answer_indexes ?? []);

    for (const [k, entry] of Object.entries(validated)) {
      const idx = Number(k);
      if (hiddenSet.has(idx)) continue;
      const qKind = answerKeys[k]?.kind === 'mcq' ? 'mcq' : 'open';
      if (qKind !== 'mcq' && entry.status !== 'pending' && entry.source === 'auto') {
        throw new Error('Câu tự luận phải được giáo viên chấm và xác nhận, không được chấm tự động.');
      }
    }
    if (confirm) {
      for (let i = 0; i < assignment.questions.length; i++) {
        if (hiddenSet.has(i)) continue;
        const k = String(i);
        const qKind = answerKeys[k]?.kind === 'mcq' ? 'mcq' : 'open';
        if (qKind !== 'mcq') {
          const g = validated[k];
          if (!g || g.source !== 'teacher' || !['correct', 'partial', 'incorrect'].includes(g.status)) {
            throw new Error('Vui lòng chấm và xác nhận tất cả các câu tự luận trước khi hoàn tất.');
          }
        }
      }
    }

    const now = new Date().toISOString();
    const confirmed_at = confirm ? now : null;
    state.submissionGrades ??= {};
    state.submissionGrades[submissionId] = {
      grades: validated,
      confirmed_at,
      updated_at: now,
    };
    let nextFeedback = submission.feedback;
    let nextReviewedAt = submission.reviewed_at;
    if (trimmedFeedback) {
      nextFeedback = trimmedFeedback;
      nextReviewedAt = now;
    } else if (confirm && !nextReviewedAt) {
      nextReviewedAt = now;
    }
    state.submissions[subIdx] = {
      ...submission,
      feedback: nextFeedback,
      reviewed_at: nextReviewedAt,
    };
    writeDemo(state);
    return {
      submission_id: submissionId,
      grades: validated,
      confirmed_at,
      updated_at: now,
      feedback: nextFeedback,
      reviewed_at: nextReviewedAt,
    };
  },

  async getStudentSubmissionGrading(
    studentId: string,
    assignmentId: string
  ): Promise<StudentVideoWorksheetGrading | null> {
    if (isLiveSupabaseMode()) {
      try {
        const data = await rpc('video_worksheet_student_get_grading', {
          p_assignment_id: assignmentId,
          p_expected_student_id: studentId,
        });
        if (!data) return null;
        return requireRecord<StudentVideoWorksheetGrading>(data);
      } catch (error) {
        if (error instanceof VideoWorksheetRpcNotReady) return null;
        throw error;
      }
    }
    const { loadDemoSnapshot } = await loadDemoStore();
    const state = readDemo();
    const { assignment, submission } = demoStudentItem(loadDemoSnapshot(), state, studentId, assignmentId);
    if (!submission) return null;
    const keys = state.answerKeys?.[assignment.id] ?? {};
    const gradeRecord = state.submissionGrades?.[submission.id];
    const hiddenSet = new Set(submission.hidden_answer_indexes ?? []);
    const items: Record<string, StudentVideoWorksheetQuestionResult> = {};

    for (let i = 0; i < assignment.questions.length; i++) {
      if (hiddenSet.has(i)) continue;
      const k = String(i);
      const keyEntry = keys[k];
      const gradeEntry = gradeRecord?.grades[k];
      const ansKey = keyEntry?.correct_answer?.trim() || undefined;
      const note = gradeEntry?.note?.trim() || undefined;
      const corrected_answer = gradeEntry?.corrected_answer?.trim() || undefined;
      const video_timestamp =
        typeof gradeEntry?.video_timestamp === 'number' && Number.isFinite(gradeEntry.video_timestamp)
          ? Math.floor(gradeEntry.video_timestamp)
          : undefined;

      if (keyEntry?.kind === 'mcq' && ansKey) {
        const teacherOverride =
          gradeEntry && gradeEntry.source === 'teacher' && gradeEntry.status !== 'pending';
        const status = teacherOverride
          ? gradeEntry.status
          : matchVideoMcqAnswer(
                submission.answers[i],
                ansKey,
                assignment.questions[i],
                keyEntry.accepted_variants
              )
            ? 'correct'
            : 'incorrect';
        items[k] = {
          kind: 'mcq',
          status,
          source: teacherOverride ? 'teacher' : 'auto',
          correct_answer: ansKey,
          ...(note ? { note } : {}),
          ...(corrected_answer ? { corrected_answer } : {}),
          ...(video_timestamp !== undefined ? { video_timestamp } : {}),
        };
      } else {
        const teacherGraded =
          gradeEntry &&
          gradeEntry.source === 'teacher' &&
          ['correct', 'partial', 'incorrect'].includes(gradeEntry.status);
        items[k] = {
          kind: 'open',
          status: teacherGraded ? gradeEntry.status : 'pending',
          source: 'teacher',
          ...(note ? { note } : {}),
          ...(corrected_answer ? { corrected_answer } : {}),
          ...(video_timestamp !== undefined ? { video_timestamp } : {}),
          ...(gradeRecord?.confirmed_at && ansKey ? { reference_answer: ansKey } : {}),
        };
      }
    }

    return {
      submission_id: submission.id,
      confirmed_at: gradeRecord?.confirmed_at ?? null,
      items,
    };
  },
};
