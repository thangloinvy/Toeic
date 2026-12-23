import { parseEmbeddedWorksheetImage } from '../utils/videoWorksheetMarkdown';
import { normalizeVideoWorksheetReleaseMp4 } from '../utils/videoWorksheetReleaseUrl';

export const VIDEO_WORKSHEET_LIMITS = Object.freeze({
  title: 160, instructions: 700_000, inlineImages: 5, questions: 60,
  question: 2_000, answer: 5_000, feedback: 5_000, videoUrl: 2_048,
});

export type VideoWorksheetStatus = 'draft' | 'published';

export interface VideoWorksheet {
  id: string;
  revision?: number;
  numbered_revision?: boolean;
  teacher_guidance?: string;
  /** Zero-based storage indexes; absence means a pre-visibility server. */
  hidden_answer_indexes?: number[];
  class_id: string;
  title: string;
  instructions: string;
  video_url: string | null;
  questions: string[];
  status: VideoWorksheetStatus;
  created_at: string;
  updated_at: string;
}

export type VideoWorksheetSummary = Omit<VideoWorksheet, 'instructions' | 'questions'> & {
  question_count: number;
};

export type VideoWorksheetInput = Omit<VideoWorksheet, 'id' | 'created_at' | 'updated_at'> & {
  id?: string;
  /** One UUID per new form instance; identical retries do not publish twice. */
  create_key?: string;
};

export interface VideoWorksheetRevisionDetail {
  assignment: VideoWorksheet;
  revision: number;
  editable_source: string | null;
  teacher_guidance: string;
  hidden_answer_indexes?: number[];
}

export interface VideoWorksheetSubmission {
  revision?: number | null;
  display_revision?: number | null;
  hidden_answer_indexes?: number[];
  id: string;
  assignment_id: string;
  student_id: string;
  answers: string[];
  submitted_at: string;
  feedback: string | null;
  reviewed_at: string | null;
}

export interface TeacherVideoWorksheetSubmission extends VideoWorksheetSubmission {
  student_name: string;
}

/** Only the unpinned display. Receipt and draft metadata never come from this read. */
export interface CurrentVideoWorksheetMarkdown {
  assignment_id: string;
  class_id: string;
  revision: number;
  content: {
    instructions: string;
    numbered_revision: boolean;
    teacher_guidance: string;
    hidden_answer_indexes?: number[];
  } | null;
}

export interface StudentVideoWorksheetItem {
  assignment: VideoWorksheet;
  submission: VideoWorksheetSubmission | null;
}

export interface StudentVideoWorksheetSummary {
  assignment: VideoWorksheetSummary;
  submission: Omit<VideoWorksheetSubmission, 'answers' | 'feedback'> | null;
}

export type VideoWorksheetQuestionKind = 'mcq' | 'open';

export type VideoWorksheetGradingTier = 'exact' | 'variant' | 'semantic' | 'creative';

export interface VideoWorksheetAnswerKeyEntry {
  kind: VideoWorksheetQuestionKind;
  correct_answer: string;
  accepted_variants?: string[];
  grading_tier?: VideoWorksheetGradingTier;
}

export type VideoWorksheetAnswerKeyMap = Record<string, VideoWorksheetAnswerKeyEntry>;

export interface VideoWorksheetAnswerKeyRecord {
  assignment_id: string;
  keys: VideoWorksheetAnswerKeyMap;
  updated_at: string | null;
}

export type VideoWorksheetGradeStatus = 'pending' | 'correct' | 'partial' | 'incorrect';

export interface VideoWorksheetQuestionGrade {
  status: VideoWorksheetGradeStatus;
  source: 'auto' | 'teacher';
  note?: string;
  corrected_answer?: string;
  video_timestamp?: number;
}

export type VideoWorksheetGradeMap = Record<string, VideoWorksheetQuestionGrade>;

export interface VideoWorksheetSubmissionGradeRecord {
  grades: VideoWorksheetGradeMap;
  confirmed_at: string | null;
  updated_at: string;
}

export interface VideoWorksheetSavedGradingResponse extends VideoWorksheetSubmissionGradeRecord {
  submission_id: string;
  feedback?: string | null;
  reviewed_at?: string | null;
}

export interface TeacherVideoWorksheetGradingBundle {
  assignment_id: string;
  answer_keys: VideoWorksheetAnswerKeyMap;
  submission_grades: Record<string, VideoWorksheetSubmissionGradeRecord>;
}

export interface StudentVideoWorksheetQuestionResult {
  kind: VideoWorksheetQuestionKind;
  status: VideoWorksheetGradeStatus;
  source: 'auto' | 'teacher';
  correct_answer?: string;
  reference_answer?: string;
  note?: string;
  corrected_answer?: string;
  video_timestamp?: number;
}

export interface StudentVideoWorksheetGrading {
  submission_id: string;
  confirmed_at: string | null;
  items: Record<string, StudentVideoWorksheetQuestionResult>;
}

/** Reject malformed server/caller data; never guess which answer may be skipped. */
export function isWorksheetHiddenAnswerSet(value: unknown, total: number): value is number[] {
  return Array.isArray(value) && value.length < total && value.every((index, i) =>
    Number.isSafeInteger(index) && index >= 0 && index < total && (i === 0 || index > value[i - 1]));
}

const VIDEO_HOSTS = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be',
  'vimeo.com', 'www.vimeo.com', 'player.vimeo.com', 'drive.google.com',
]);

/** Empty is permitted. A nonempty invalid link is never silently dropped. */
export function normalizeVideoWorksheetUrl(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const invalid = 'Dùng liên kết HTTPS từ YouTube, Vimeo, Google Drive hoặc file .mp4 trực tiếp trong GitHub Release của kho media.';
  if (value.length > VIDEO_WORKSHEET_LIMITS.videoUrl || /[\s\\\u0000-\u001f\u007f]/u.test(value)) {
    throw new Error(invalid);
  }
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error(invalid); }
  if (parsed.hostname === 'github.com') {
    const mp4 = normalizeVideoWorksheetReleaseMp4(value);
    if (!mp4 || mp4.length > VIDEO_WORKSHEET_LIMITS.videoUrl) throw new Error(invalid);
    return mp4;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port ||
      !VIDEO_HOSTS.has(parsed.hostname) || (parsed.pathname === '/' && !parsed.search && !parsed.hash)) {
    throw new Error(invalid);
  }
  if (parsed.href.length > VIDEO_WORKSHEET_LIMITS.videoUrl) throw new Error(invalid);
  return parsed.href;
}

/** Returns a user-readable issue, or null. Validation never normalizes worksheet text. */
export function validateVideoWorksheetInstructions(source: string): string | null {
  if (!source.trim()) return 'Nhập nội dung worksheet.';
  if (source.length > VIDEO_WORKSHEET_LIMITS.instructions) {
    return 'Nội dung tối đa 700.000 ký tự, kể cả ảnh nhúng.';
  }
  if (/<(?:[a-z][a-z0-9-]*(?:\s|\/?>)|\/[a-z][a-z0-9-]*\s*>|!--|!doctype)/i.test(source)) {
    return 'Dùng Markdown hoặc văn bản thuần, không dùng HTML.';
  }
  const images = source.match(/!\[/g)?.length ?? 0;
  if (images > VIDEO_WORKSHEET_LIMITS.inlineImages) return 'Chỉ hỗ trợ tối đa 5 ảnh nhúng.';
  let valid = 0;
  const imagePattern = /!\[[^\]\r\n]{0,240}\]\((data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2})\)/g;
  for (const match of source.matchAll(imagePattern)) {
    if (!parseEmbeddedWorksheetImage(match[1])) return 'Ảnh nhúng WebP, PNG hoặc JPEG không hợp lệ.';
    valid++;
  }
  if (valid !== images) return 'Chèn ảnh WebP, PNG hoặc JPEG bằng dữ liệu nhúng, không dùng ảnh từ xa.';
  return null;
}
