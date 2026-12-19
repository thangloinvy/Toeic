export type VisitDevice = 'mobile' | 'tablet' | 'desktop';

export interface VisitSummaryRow {
  student_id: string;
  student_name: string;
  class_names: string[];
  class_ids: string[];
  last_visit_at: string | null;
  visit_days: number;
  visit_count: number;
  last_device: VisitDevice | null;
  top_tab: string | null;
  last_study_at: string | null;
  study_days: number;
  assignments_count?: number;
  vocab_reviews_count?: number;
  vocab_games_count?: number;
}

export type ActivityAssignmentKind =
  | 'exam'
  | 'reading'
  | 'worksheet'
  | 'video_worksheet'
  | 'writing'
  | 'structure_clinic'
  | 'speaking'
  | 'speed_reading'
  | 'listening_redo'
  | 'error_redo';

export interface StudentAssignmentActivity {
  id: string;
  kind: ActivityAssignmentKind;
  title: string;
  subtitle?: string | null;
  status: string;
  score_label?: string | null;
  duration_seconds?: number | null;
  wpm?: number | null;
  activity_at: string;
}

export interface StudentVocabWordActivity {
  card_id: string;
  word: string;
  part_of_speech: string | null;
  toeic_meaning: string;
  source_label?: string | null;
  review_count: number;
  correct_count: number;
  wrong_count: number;
  mastery_after: number;
  last_reviewed_at: string;
  directions: string[];
}

export interface StudentVocabGameActivity {
  id: string;
  game_type: string;
  score: number;
  accuracy: number | null;
  duration_seconds: number;
  played_at: string;
  missed_words: string[];
  song_title?: string | null;
}

export type StudentTimelineEventKind = 'visit' | 'assignment' | 'vocab_srs' | 'vocab_game';

export interface StudentTimelineEvent {
  id: string;
  kind: StudentTimelineEventKind;
  category: string;
  ts: string;
  title: string;
  detail?: string | null;
  status?: string | null;
  device?: VisitDevice | null;
  words?: string[];
}

export interface StudentActivityDetail {
  student: { id: string; name: string };
  days: number;
  generated_at: string;
  vocab: {
    review_count: number;
    correct_count: number;
    unique_words_count: number;
    game_count: number;
    words: StudentVocabWordActivity[];
    games: StudentVocabGameActivity[];
  };
  assignments: StudentAssignmentActivity[];
  timeline: StudentTimelineEvent[];
}

export interface VisitHeatmapCell {
  dow: number;
  hour: number;
  count: number;
}

export type VisitEngagement =
  | 'never_visited'
  | 'absent'
  | 'visit_only'
  | 'engaged'
  | 'ok';

export const VISIT_ENGAGEMENT_META: Record<
  VisitEngagement,
  { label: string; hint: string; tone: 'rose' | 'amber' | 'violet' | 'emerald' | 'slate' }
> = {
  never_visited: {
    label: 'Chưa vào lần nào',
    hint: 'Chưa có lượt truy cập nào được ghi nhận. Có thể chưa nhận link/PIN hoặc chưa mở web.',
    tone: 'rose',
  },
  absent: {
    label: 'Vắng',
    hint: 'Đã lâu không mở web.',
    tone: 'amber',
  },
  visit_only: {
    label: 'Vào nhưng ít học',
    hint: 'Có mở web nhưng số ngày có làm bài/ôn từ thấp hơn nhiều so với số ngày vào.',
    tone: 'violet',
  },
  engaged: {
    label: 'Đều đặn',
    hint: 'Vào web thường xuyên và hầu hết các ngày đều có học.',
    tone: 'emerald',
  },
  ok: {
    label: 'Bình thường',
    hint: 'Có vào web gần đây, nhịp học ở mức vừa.',
    tone: 'slate',
  },
};

const DAY_MS = 86_400_000;

export function daysSince(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  return Math.max(0, Math.floor((now - ts) / DAY_MS));
}

export function classifyVisitEngagement(
  row: Pick<VisitSummaryRow, 'last_visit_at' | 'visit_days' | 'study_days' | 'last_study_at'>,
  now = Date.now(),
  absentDays = 3
): VisitEngagement {
  const sinceVisit = daysSince(row.last_visit_at, now);
  if (sinceVisit === null) return 'never_visited';
  if (sinceVisit >= absentDays) return 'absent';

  const visitDays = Math.max(0, row.visit_days);
  const studyDays = Math.max(0, row.study_days);
  const lastVisitTs = Date.parse(row.last_visit_at as string);
  const lastStudyTs = row.last_study_at ? Date.parse(row.last_study_at) : NaN;
  const studyStale =
    !Number.isFinite(lastStudyTs) || lastVisitTs - lastStudyTs >= absentDays * DAY_MS;

  if (visitDays >= 3 && (studyDays * 2 < visitDays || studyStale)) return 'visit_only';
  if (visitDays >= 4 && studyDays >= visitDays * 0.6) return 'engaged';
  return 'ok';
}

export function formatLastSeen(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'Chưa vào lần nào';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Chưa rõ';
  const diffMin = Math.max(0, Math.floor((now - ts) / 60_000));
  if (diffMin < 5) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Hôm qua';
  return `${diffDay} ngày trước`;
}

export const VISIT_DOW_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
/** Thứ tự hiển thị: T2 → CN (dow Postgres: 0 = CN). */
export const VISIT_DOW_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export interface VisitHeatmapGrid {
  /** grid[rowIndex][hour], rowIndex theo VISIT_DOW_ORDER */
  grid: number[][];
  max: number;
  total: number;
  peak: { dow: number; hour: number; count: number } | null;
}

export function buildHeatmapGrid(cells: ReadonlyArray<VisitHeatmapCell>): VisitHeatmapGrid {
  const grid = VISIT_DOW_ORDER.map(() => Array.from({ length: 24 }, () => 0));
  let max = 0;
  let total = 0;
  let peak: VisitHeatmapGrid['peak'] = null;
  for (const cell of cells) {
    const row = VISIT_DOW_ORDER.indexOf(cell.dow as (typeof VISIT_DOW_ORDER)[number]);
    if (row < 0 || cell.hour < 0 || cell.hour > 23 || cell.count <= 0) continue;
    grid[row][cell.hour] += cell.count;
    total += cell.count;
    if (grid[row][cell.hour] > max) {
      max = grid[row][cell.hour];
      peak = { dow: cell.dow, hour: cell.hour, count: grid[row][cell.hour] };
    }
  }
  return { grid, max, total, peak };
}

export function formatPeakWindow(peak: VisitHeatmapGrid['peak']): string {
  if (!peak) return 'Chưa có dữ liệu';
  const end = (peak.hour + 1) % 24;
  return `${VISIT_DOW_LABELS[peak.dow]} ${String(peak.hour).padStart(2, '0')}:00–${String(end).padStart(2, '0')}:00`;
}

export interface VisitOverview {
  total: number;
  visitedToday: number;
  absent: number;
  neverVisited: number;
  visitOnly: number;
  engaged: number;
}

export function summarizeVisitOverview(
  rows: ReadonlyArray<VisitSummaryRow>,
  now = Date.now()
): VisitOverview {
  const out: VisitOverview = {
    total: rows.length,
    visitedToday: 0,
    absent: 0,
    neverVisited: 0,
    visitOnly: 0,
    engaged: 0,
  };
  for (const row of rows) {
    const kind = classifyVisitEngagement(row, now);
    if (kind === 'never_visited') out.neverVisited += 1;
    else if (kind === 'absent') out.absent += 1;
    else if (kind === 'visit_only') out.visitOnly += 1;
    else if (kind === 'engaged') out.engaged += 1;
    if (row.last_visit_at) {
      const ts = Date.parse(row.last_visit_at);
      if (Number.isFinite(ts) && now - ts < DAY_MS && isSameVnDay(ts, now)) out.visitedToday += 1;
    }
  }
  return out;
}

function vnDayKey(ts: number): string {
  return new Date(ts + 7 * 3_600_000).toISOString().slice(0, 10);
}

export function isSameVnDay(a: number, b: number): boolean {
  return vnDayKey(a) === vnDayKey(b);
}

export function detectVisitDevice(width: number): VisitDevice {
  if (width < 768) return 'mobile';
  if (width < 1100) return 'tablet';
  return 'desktop';
}

export const VISIT_DEVICE_LABELS: Record<VisitDevice, string> = {
  mobile: 'Điện thoại',
  tablet: 'Máy tính bảng',
  desktop: 'Máy tính',
};

export const VISIT_TAB_LABELS: Record<string, string> = {
  assignments: 'Bài tập',
  insights: 'Tiến độ',
  reading: 'Đọc mở rộng',
  srs: 'Từ vựng SRS',
  arcade: 'Game từ vựng',
  writing: 'Writing',
  speaking: 'Speaking',
  'speed-reading': 'Đọc nhanh',
  legacy_login: 'Đăng nhập (dữ liệu cũ)',
  legacy_activity: 'Làm bài (dữ liệu cũ)',
};

export function labelVisitTab(tab: string | null | undefined): string {
  if (!tab) return '—';
  return VISIT_TAB_LABELS[tab] ?? tab;
}

export const ACTIVITY_ASSIGNMENT_KIND_LABELS: Record<ActivityAssignmentKind, string> = {
  exam: 'Đề thi / Luyện đề',
  reading: 'Đọc mở rộng',
  worksheet: 'Phiếu bài tập',
  video_worksheet: 'Phiếu Video',
  writing: 'Writing IELTS',
  structure_clinic: 'Phòng khám Cấu trúc',
  speaking: 'Speaking',
  speed_reading: 'Đọc nhanh',
  listening_redo: 'Nghe 2 bước',
  error_redo: 'Làm lại câu yếu',
};

export const VOCAB_GAME_TYPE_LABELS: Record<string, string> = {
  word_search: 'Word Search',
  word_scramble: 'Xếp chữ (Word Scramble)',
  match: 'Ghép thẻ (Match)',
  gravity: 'Thiên thạch (Gravity)',
  audition: 'Audition 3D',
};

export function labelAssignmentKind(kind: string): string {
  return (ACTIVITY_ASSIGNMENT_KIND_LABELS as Record<string, string>)[kind] ?? kind;
}

export function labelVocabGameType(gameType: string): string {
  return VOCAB_GAME_TYPE_LABELS[gameType] ?? gameType;
}

export function formatStudyDuration(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return null;
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded} giây`;
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return secs > 0 ? `${mins}p ${secs}s` : `${mins} phút`;
}

export function formatTimestampVi(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function summarizeStudentWorkLabel(
  row: Pick<VisitSummaryRow, 'assignments_count' | 'vocab_reviews_count' | 'vocab_games_count'>
): string {
  const parts: string[] = [];
  if ((row.assignments_count ?? 0) > 0) parts.push(`${row.assignments_count} bài`);
  if ((row.vocab_reviews_count ?? 0) > 0) parts.push(`${row.vocab_reviews_count} lượt từ`);
  if ((row.vocab_games_count ?? 0) > 0) parts.push(`${row.vocab_games_count} game`);
  return parts.length > 0 ? parts.join(' · ') : 'Chưa có bài lưu';
}
