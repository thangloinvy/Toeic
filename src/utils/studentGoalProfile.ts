import {
  ALL_STUDENT_TRACKS,
  type ClassRecord,
  type StudentClassSummary,
  type StudentRecord,
  type StudentTrackId,
  type TrackTargets,
} from '../types';

export interface StudentGoalInput {
  active_tracks?: readonly StudentTrackId[] | null;
  track_targets?: TrackTargets | null;
  baseline_scores?: Partial<Record<StudentTrackId, number | null>> | null;
  current_scores?: Partial<Record<StudentTrackId, number | null>> | null;
  target_score?: number | null;
  current_listening?: number | null;
  current_reading?: number | null;
  baseline_listening?: number | null;
  baseline_reading?: number | null;
}

export type StudentGoalClassHint =
  | Pick<ClassRecord, 'primary_track' | 'supported_tracks' | 'default_target_label'>
  | Pick<StudentClassSummary, 'primary_track'>;

export interface StudentTrackGoalItem {
  track: StudentTrackId;
  label: string;
  shortBadge: string;
  compactBadge: string;
  currentLabel: string | null;
  targetLabel: string;
  baselineNumeric: number | null;
  currentNumeric: number | null;
  targetNumeric: number | null;
  ieltsSkills?: {
    listening?: number | null;
    reading?: number | null;
    writing?: number | null;
    speaking?: number | null;
  };
}

export interface ProgressPeriodCopy {
  title: string;
  emptyMessage: string;
  disclaimer: string;
}

const VALID_TRACK_SET = new Set<string>(ALL_STUDENT_TRACKS);

function isStudentTrackId(val: unknown): val is StudentTrackId {
  return typeof val === 'string' && VALID_TRACK_SET.has(val);
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function formatDecimalOne(n: number): string {
  return Number.isInteger(n) ? `${n}.0` : n.toFixed(1).replace(/\.0$/, '.0');
}

function findCommunicationClassTarget(
  classes?: readonly StudentGoalClassHint[]
): string | null {
  if (!classes || classes.length === 0) return null;
  for (const cls of classes) {
    const label =
      'default_target_label' in cls && typeof cls.default_target_label === 'string'
        ? cls.default_target_label.trim()
        : '';
    if (!label) continue;
    const isComm =
      cls.primary_track === 'communication' ||
      ('supported_tracks' in cls &&
        Array.isArray(cls.supported_tracks) &&
        cls.supported_tracks.includes('communication'));
    if (isComm) return label;
  }
  return null;
}

/**
 * Resolves the canonical list of active tracks for a learner.
 * Priority:
 * 1. Explicit valid `student.active_tracks`
 * 2. Enrolled class tracks (`primary_track` + `supported_tracks`)
 * 3. Non-empty keys in `student.track_targets`
 * 4. Fallback `['toeic']` only if nothing above exists.
 */
export function resolveStudentActiveTracks(
  student: StudentGoalInput | null | undefined,
  classes?: readonly StudentGoalClassHint[]
): StudentTrackId[] {
  if (student?.active_tracks && Array.isArray(student.active_tracks)) {
    const valid = Array.from(new Set(student.active_tracks.filter(isStudentTrackId)));
    if (valid.length > 0) return valid;
  }

  if (classes && classes.length > 0) {
    const derived = new Set<StudentTrackId>();
    for (const cls of classes) {
      if (isStudentTrackId(cls.primary_track)) {
        derived.add(cls.primary_track);
      }
      if ('supported_tracks' in cls && Array.isArray(cls.supported_tracks)) {
        for (const tr of cls.supported_tracks) {
          if (isStudentTrackId(tr)) derived.add(tr);
        }
      }
    }
    if (derived.size > 0) {
      return ALL_STUDENT_TRACKS.filter((t) => derived.has(t));
    }
  }

  const tt = student?.track_targets as TrackTargets | undefined;
  if (tt && typeof tt === 'object') {
    const fromTargets = ALL_STUDENT_TRACKS.filter((t) => {
      const entry = tt[t];
      return Boolean(entry && typeof entry === 'object' && Object.keys(entry).length > 0);
    });
    if (fromTargets.length > 0) return fromTargets;
  }

  return ['toeic'];
}

export function buildStudentTrackGoals(
  student: StudentGoalInput | null | undefined,
  classes?: readonly StudentGoalClassHint[]
): StudentTrackGoalItem[] {
  const tracks = resolveStudentActiveTracks(student, classes);
  const tt = (student?.track_targets ?? {}) as TrackTargets;
  const bs = (student?.baseline_scores ?? {}) as Partial<Record<StudentTrackId, number | null>>;
  const cs = (student?.current_scores ?? {}) as Partial<Record<StudentTrackId, number | null>>;

  return tracks.map((track): StudentTrackGoalItem => {
    if (track === 'toeic') {
      const targetNum =
        toFiniteNumber(tt.toeic?.target) ??
        toFiniteNumber(student?.target_score) ??
        600;
      const cleanTarget = targetNum > 0 ? Math.round(targetNum) : 600;

      const curFromLr =
        (toFiniteNumber(tt.toeic?.current_l) ?? toFiniteNumber(student?.current_listening) ?? 0) +
        (toFiniteNumber(tt.toeic?.current_r) ?? toFiniteNumber(student?.current_reading) ?? 0);
      const curNum = toFiniteNumber(cs.toeic) ?? (curFromLr > 0 ? curFromLr : null);

      const baseFromLr =
        'baseline_listening' in (student ?? {})
          ? (toFiniteNumber((student as StudentRecord).baseline_listening) ?? 0) +
            (toFiniteNumber((student as StudentRecord).baseline_reading) ?? 0)
          : 0;
      const baseNum = toFiniteNumber(bs.toeic) ?? (baseFromLr > 0 ? baseFromLr : null);

      return {
        track: 'toeic',
        label: 'TOEIC',
        shortBadge: `TOEIC ${cleanTarget}+`,
        compactBadge: `TOEIC ${cleanTarget}+`,
        currentLabel: curNum !== null && curNum > 0 ? `${Math.round(curNum)}đ` : null,
        targetLabel: `${cleanTarget}+`,
        baselineNumeric: baseNum,
        currentNumeric: curNum,
        targetNumeric: cleanTarget,
      };
    }

    if (track === 'ielts') {
      const rawTarget = toFiniteNumber(tt.ielts?.target_overall);
      const cleanTarget = rawTarget !== null && rawTarget > 0 ? rawTarget : 6.5;
      const curNum = toFiniteNumber(cs.ielts) ?? toFiniteNumber(tt.ielts?.current_overall);
      const baseNum = toFiniteNumber(bs.ielts);
      const targetStr = formatDecimalOne(cleanTarget);

      return {
        track: 'ielts',
        label: 'IELTS',
        shortBadge: `IELTS ${targetStr}`,
        compactBadge: `IELTS ${targetStr}`,
        currentLabel: curNum !== null && curNum > 0 ? `Band ${formatDecimalOne(curNum)}` : null,
        targetLabel: `Band ${targetStr}`,
        baselineNumeric: baseNum,
        currentNumeric: curNum,
        targetNumeric: cleanTarget,
        ieltsSkills: {
          listening: toFiniteNumber(tt.ielts?.listening),
          reading: toFiniteNumber(tt.ielts?.reading),
          writing: toFiniteNumber(tt.ielts?.writing),
          speaking: toFiniteNumber(tt.ielts?.speaking),
        },
      };
    }

    if (track === 'thptqg') {
      const rawTarget = toFiniteNumber(tt.thptqg?.target_score);
      const cleanTarget = rawTarget !== null && rawTarget > 0 ? rawTarget : 8.5;
      const curNum = toFiniteNumber(cs.thptqg) ?? toFiniteNumber(tt.thptqg?.current_score);
      const baseNum = toFiniteNumber(bs.thptqg);
      const targetStr = formatDecimalOne(cleanTarget);

      return {
        track: 'thptqg',
        label: 'THPT QG',
        shortBadge: `THPT QG ${targetStr}/10`,
        compactBadge: `THPT ${targetStr}/10`,
        currentLabel: curNum !== null && curNum > 0 ? `${formatDecimalOne(curNum)}/10` : null,
        targetLabel: `${targetStr}/10`,
        baselineNumeric: baseNum,
        currentNumeric: curNum,
        targetNumeric: cleanTarget,
      };
    }

    const commTarget =
      (typeof tt.communication?.target_goal === 'string' && tt.communication.target_goal.trim()) ||
      findCommunicationClassTarget(classes) ||
      'Giao tiếp & Phản xạ tự tin';
    const commCur =
      typeof tt.communication?.current_level === 'string' && tt.communication.current_level.trim()
        ? tt.communication.current_level.trim()
        : null;

    return {
      track: 'communication',
      label: 'Giao tiếp',
      shortBadge: `Giao tiếp: ${commTarget}`,
      compactBadge: 'Giao tiếp',
      currentLabel: commCur,
      targetLabel: commTarget,
      baselineNumeric: null,
      currentNumeric: null,
      targetNumeric: null,
    };
  });
}

export function formatStudentGoalsHeadline(
  student: StudentGoalInput | null | undefined,
  classes?: readonly StudentGoalClassHint[]
): string {
  const goals = buildStudentTrackGoals(student, classes);
  return goals.map((g) => g.shortBadge).join(' · ') || 'TOEIC 600+';
}

export function getProgressPeriodCopy(
  activeTracks?: readonly StudentTrackId[]
): ProgressPeriodCopy {
  const tracks =
    activeTracks && activeTracks.length > 0
      ? Array.from(new Set(activeTracks.filter(isStudentTrackId)))
      : (['toeic'] as StudentTrackId[]);

  if (tracks.length === 1) {
    if (tracks[0] === 'toeic') {
      return {
        title: 'Tiến độ luyện TOEIC',
        emptyMessage:
          'Chưa có bài TOEIC nào được công bố và duyệt trong 30 ngày qua đủ điều kiện so sánh.',
        disclaimer:
          'Tính lần nộp mới nhất của mỗi bài đã công bố và duyệt. So sánh tỷ lệ câu đúng theo cùng loại và số câu, không phải điểm TOEIC quy đổi.',
      };
    }
    if (tracks[0] === 'ielts') {
      return {
        title: 'Tiến độ luyện IELTS',
        emptyMessage:
          'Chưa có bài IELTS nào được công bố và duyệt trong 30 ngày qua đủ điều kiện so sánh.',
        disclaimer:
          'Tính lần nộp mới nhất của mỗi bài đã công bố và duyệt. So sánh tỷ lệ câu đúng theo cùng loại và số câu, không phải Band IELTS quy đổi.',
      };
    }
    if (tracks[0] === 'thptqg') {
      return {
        title: 'Tiến độ luyện THPT QG',
        emptyMessage:
          'Chưa có bài THPT QG nào được công bố và duyệt trong 30 ngày qua đủ điều kiện so sánh.',
        disclaimer:
          'Tính lần nộp mới nhất của mỗi bài đã công bố và duyệt. So sánh tỷ lệ câu đúng theo cùng loại và số câu, không phải điểm thi THPT QG quy đổi.',
      };
    }
  }

  return {
    title: 'Tiến độ luyện tập',
    emptyMessage:
      'Chưa có bài kiểm tra nào được công bố và duyệt trong 30 ngày qua đủ điều kiện so sánh.',
    disclaimer:
      'Tính lần nộp mới nhất của mỗi bài đã công bố và duyệt. So sánh tỷ lệ câu đúng theo cùng loại và số câu.',
  };
}
