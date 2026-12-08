import {
  getTagShortLabel,
  isKnownErrorTagId,
} from '../constants/errorTaxonomy';
import type {
  ErrorBankRecord,
  ErrorTagId,
  SubmissionAnswerRecord,
  SubmissionRecord,
} from '../types';
import {
  hasRecordedInterventionForError,
  type ErrorInterventionMap,
} from './errorInterventionStore';
import { getErrorTaughtState, type ErrorTaughtMap } from './errorTaughtStore';

export type LessonAgendaPresetId = 'short_15m' | 'standard_30m' | 'deep_45m';

export interface LessonAgendaPresetConfig {
  id: LessonAgendaPresetId;
  label: string;
  shortLabel: string;
  durationMinutes: number;
  maxQuestions: number;
  maxPerSkillTag: number;
}

export const LESSON_AGENDA_PRESETS: Record<
  LessonAgendaPresetId,
  LessonAgendaPresetConfig
> = {
  short_15m: {
    id: 'short_15m',
    label: 'Ca ngắn 15 phút (5 câu)',
    shortLabel: '15 phút · 5 câu',
    durationMinutes: 15,
    maxQuestions: 5,
    maxPerSkillTag: 2,
  },
  standard_30m: {
    id: 'standard_30m',
    label: 'Ca chuẩn 30 phút (10 câu)',
    shortLabel: '30 phút · 10 câu',
    durationMinutes: 30,
    maxQuestions: 10,
    maxPerSkillTag: 4,
  },
  deep_45m: {
    id: 'deep_45m',
    label: 'Ca sâu 45 phút (15 câu)',
    shortLabel: '45 phút · 15 câu',
    durationMinutes: 45,
    maxQuestions: 15,
    maxPerSkillTag: 5,
  },
};

export const PART_STALL_THRESHOLD_SECONDS: Record<number, number> = {
  1: 35,
  2: 35,
  3: 55,
  4: 55,
  5: 45,
  6: 55,
  7: 120,
};

export type AgendaDangerReasonKind =
  | 'relapsed'
  | 'changed_right_wrong'
  | 'abnormal_stall'
  | 'lucky_guess'
  | 'unintervened_repeat'
  | 'pending_review';

export interface AgendaDangerReason {
  kind: AgendaDangerReasonKind;
  label: string;
  points: number;
}

export interface AgendaQuestionItem {
  error: ErrorBankRecord;
  skillTag: ErrorTagId | null;
  skillTagLabel: string;
  diversificationKey: string;
  priorityScore: number;
  primaryReasonBadge: string;
  reasons: AgendaDangerReason[];
  timeSpentSeconds: number;
  replayCount: number;
  changedRightToWrong: boolean;
  isLuckyGuess: boolean;
  isTaught: boolean;
  hasIntervention: boolean;
}

export interface LessonAgendaResult {
  preset: LessonAgendaPresetConfig;
  items: AgendaQuestionItem[];
  totalCandidateCount: number;
  distinctSkillTagCount: number;
  skippedForDiversityCount: number;
}

export interface BuildLessonAgendaInput {
  studentId: string;
  errorBank: readonly ErrorBankRecord[];
  preset?: LessonAgendaPresetId;
  submissions?: readonly SubmissionRecord[];
  submissionAnswers?: readonly SubmissionAnswerRecord[];
  interventionsMap?: ErrorInterventionMap;
  taughtMap?: ErrorTaughtMap;
  maxPerSkillTagOverride?: number;
}

function resolvePrimarySkillTag(eb: ErrorBankRecord): ErrorTagId | null {
  const candidates = [
    eb.primary_tag,
    ...(eb.error_tags ?? []),
    ...(eb.auto_tags ?? []),
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const clean = String(raw).trim();
    if (!clean || clean.startsWith('beh_')) continue;
    if (isKnownErrorTagId(clean)) return clean;
  }
  return null;
}

function hasBehSignal(eb: ErrorBankRecord, tagId: string): boolean {
  const all = [...(eb.error_tags ?? []), ...(eb.auto_tags ?? [])];
  return all.some((t) => String(t).trim() === tagId);
}

/**
 * Xếp hạng toàn bộ câu yếu chưa `mastered` của 1 học sinh theo Điểm Nguy Hiểm Tổng Hợp (`priorityScore`),
 * đảm bảo đa dạng hóa nhãn kỹ năng (tránh nhồi 8 câu cùng 1 lỗi) và cắt gọn theo ca 15/30/45 phút.
 */
export function buildLessonAgenda(
  input: BuildLessonAgendaInput
): LessonAgendaResult {
  const presetConfig =
    LESSON_AGENDA_PRESETS[input.preset ?? 'standard_30m'] ??
    LESSON_AGENDA_PRESETS.standard_30m;
  const interventionsMap = input.interventionsMap ?? {};
  const taughtMap = input.taughtMap ?? {};

  const candidates = input.errorBank.filter(
    (eb) => eb.student_id === input.studentId && eb.status !== 'mastered'
  );

  if (candidates.length === 0) {
    return {
      preset: presetConfig,
      items: [],
      totalCandidateCount: 0,
      distinctSkillTagCount: 0,
      skippedForDiversityCount: 0,
    };
  }

  // Map student's latest SubmissionAnswerRecord per question_id
  const subTimeById = new Map<string, string>();
  const studentSubs = (input.submissions ?? []).filter(
    (s) => s.student_id === input.studentId
  );
  for (const s of studentSubs) {
    subTimeById.set(s.id, s.submitted_at || s.started_at || '');
  }

  const latestAnswerByQuestionId = new Map<
    string,
    { answer: SubmissionAnswerRecord; submittedAt: string }
  >();
  for (const sa of input.submissionAnswers ?? []) {
    const subTs = subTimeById.get(sa.submission_id);
    if (subTs === undefined) continue;
    const prev = latestAnswerByQuestionId.get(sa.question_id);
    if (!prev || subTs.localeCompare(prev.submittedAt) >= 0) {
      latestAnswerByQuestionId.set(sa.question_id, {
        answer: sa,
        submittedAt: subTs,
      });
    }
  }

  // Pre-aggregate repeated count and recorded intervention status per skillTag
  const tagStats = new Map<
    string,
    { count: number; hasAnyIntervention: boolean }
  >();
  const resolvedMeta = candidates.map((eb) => {
    const skillTag = resolvePrimarySkillTag(eb);
    const statKey = skillTag ?? `unclassified_p${eb.part}`;
    const itemHasIntervention = hasRecordedInterventionForError(
      eb.student_id,
      eb.id,
      eb.question_id,
      interventionsMap
    );
    const cur = tagStats.get(statKey) ?? {
      count: 0,
      hasAnyIntervention: false,
    };
    cur.count += 1;
    if (itemHasIntervention) cur.hasAnyIntervention = true;
    tagStats.set(statKey, cur);
    return { eb, skillTag, statKey, itemHasIntervention };
  });

  const scoredItems: AgendaQuestionItem[] = resolvedMeta.map(
    ({ eb, skillTag, statKey, itemHasIntervention }) => {
      const reasons: AgendaDangerReason[] = [];
      let score = 0;

      const latestSa = eb.question_id
        ? latestAnswerByQuestionId.get(eb.question_id)?.answer
        : undefined;
      const isTaught = getErrorTaughtState(eb, taughtMap).taught;
      const wrongCount = Math.max(1, Number(eb.wrong_count ?? 1));
      const tagStat = tagStats.get(statKey) ?? {
        count: 1,
        hasAnyIntervention: itemHasIntervention,
      };

      // 1. Lỗi tái phát (relapsed) — Trọng số cao nhất
      if (eb.status === 'relapsed') {
        const pts = 1000 + Math.min(120, Math.max(0, wrongCount - 1) * 25);
        score += pts;
        reasons.push({
          kind: 'relapsed',
          label:
            wrongCount >= 2
              ? `Tái phát lỗi lần ${wrongCount}`
              : 'Tái phát lỗi sau khi đã sửa',
          points: pts,
        });
      }

      // 2. Phân vân đổi từ Đúng -> Sai hoặc khựng thời gian bất thường
      const initialOpt = String(latestSa?.initial_option ?? '')
        .trim()
        .toUpperCase();
      const finalOpt = String(
        latestSa?.selected_option ??
          eb.last_selected_option ??
          eb.selected_option ??
          ''
      )
        .trim()
        .toUpperCase();
      const correctOpt = String(eb.correct_option ?? '').trim().toUpperCase();

      const changedRightToWrong =
        (Boolean(initialOpt) &&
          Boolean(correctOpt) &&
          initialOpt === correctOpt &&
          finalOpt !== correctOpt) ||
        hasBehSignal(eb, 'beh_changed_right_wrong');

      const timeSpentSeconds = Math.max(
        0,
        Number(eb.last_time_spent_seconds ?? 0),
        Number(latestSa?.time_spent_seconds ?? 0)
      );
      const replayCount = Math.max(
        0,
        Number(latestSa?.audio_replay_count ?? 0)
      );
      const stallThreshold = PART_STALL_THRESHOLD_SECONDS[eb.part] ?? 60;
      const isTimeStalled =
        timeSpentSeconds >= stallThreshold ||
        hasBehSignal(eb, 'beh_slow_processing') ||
        (eb.part <= 4 &&
          (replayCount >= 3 || hasBehSignal(eb, 'beh_multi_replay')));

      if (changedRightToWrong) {
        const pts = 650 + (isTimeStalled ? 100 : 0);
        score += pts;
        reasons.push({
          kind: 'changed_right_wrong',
          label:
            timeSpentSeconds > 0
              ? `Đổi từ Đúng sang Sai - mất ${timeSpentSeconds}s`
              : 'Phân vân đổi từ Đúng sang Sai',
          points: pts,
        });
      } else if (isTimeStalled) {
        const pts =
          520 + Math.min(60, Math.max(0, timeSpentSeconds - stallThreshold));
        score += pts;
        reasons.push({
          kind: 'abnormal_stall',
          label:
            timeSpentSeconds >= stallThreshold
              ? `Khựng thời gian bất thường - mất ${timeSpentSeconds}s`
              : `Nghe lại ${Math.max(3, replayCount)} lần vẫn sai`,
          points: pts,
        });
      }

      // 3. Đúng ăn may (is_lucky_guess) chưa được kiểm chứng quy tắc
      const isLuckyGuess =
        Boolean(eb.last_is_lucky_guess) ||
        Boolean(latestSa?.is_lucky_guess) ||
        hasBehSignal(eb, 'beh_lucky_guess');
      if (
        isLuckyGuess &&
        !eb.last_review_verified_reason &&
        eb.status !== 'resolved'
      ) {
        const pts = 360;
        score += pts;
        reasons.push({
          kind: 'lucky_guess',
          label: 'Đúng ăn may — chưa kiểm chứng quy tắc',
          points: pts,
        });
      }

      // 4. Nhãn kỹ năng sai lặp lại nhiều lần nhưng chưa từng được GV can thiệp
      const skillTagLabel = skillTag
        ? getTagShortLabel(skillTag)
        : `Part ${eb.part}`;
      const effectiveRepeatCount = Math.max(tagStat.count, wrongCount);
      if (
        (tagStat.count >= 2 || wrongCount >= 2) &&
        !itemHasIntervention &&
        !tagStat.hasAnyIntervention
      ) {
        const pts = 220 + Math.min(80, tagStat.count * 20);
        score += pts;
        reasons.push({
          kind: 'unintervened_repeat',
          label: `Sai lặp lại ${effectiveRepeatCount} lần (${skillTagLabel}) · Chưa can thiệp`,
          points: pts,
        });
      }

      // 5. Tie-breakers nhẹ: chưa giảng trực tiếp, chưa can thiệp, trạng thái mới/đang ôn
      if (!isTaught) {
        score += 50;
      }
      if (!itemHasIntervention) {
        score += 30;
      }
      if (eb.status === 'new') score += 20;
      else if (eb.status === 'reviewing') score += 12;

      if (reasons.length === 0) {
        reasons.push({
          kind: 'pending_review',
          label: !isTaught
            ? `Chưa giảng 1:1 (${skillTagLabel})`
            : `Cần củng cố ${skillTagLabel}`,
          points: score,
        });
      }

      reasons.sort((a, b) => b.points - a.points);

      return {
        error: eb,
        skillTag,
        skillTagLabel,
        diversificationKey: statKey,
        priorityScore: score,
        primaryReasonBadge: reasons[0].label,
        reasons,
        timeSpentSeconds,
        replayCount,
        changedRightToWrong,
        isLuckyGuess,
        isTaught,
        hasIntervention: itemHasIntervention,
      };
    }
  );

  // Nhóm theo nhãn kỹ năng để đa dạng hóa (Stratified Round-Robin)
  const buckets = new Map<string, AgendaQuestionItem[]>();
  for (const item of scoredItems) {
    const arr = buckets.get(item.diversificationKey) ?? [];
    arr.push(item);
    buckets.set(item.diversificationKey, arr);
  }
  for (const arr of buckets.values()) {
    arr.sort(
      (a, b) =>
        b.priorityScore - a.priorityScore ||
        b.error.created_at.localeCompare(a.error.created_at)
    );
  }

  const maxPerTag = Math.max(
    1,
    input.maxPerSkillTagOverride ?? presetConfig.maxPerSkillTag
  );
  const selected: AgendaQuestionItem[] = [];

  for (let round = 0; round < maxPerTag; round += 1) {
    if (selected.length >= presetConfig.maxQuestions) break;
    const roundCandidates: AgendaQuestionItem[] = [];
    for (const arr of buckets.values()) {
      if (arr[round]) roundCandidates.push(arr[round]);
    }
    roundCandidates.sort(
      (a, b) =>
        b.priorityScore - a.priorityScore ||
        b.error.created_at.localeCompare(a.error.created_at)
    );
    for (const item of roundCandidates) {
      if (selected.length >= presetConfig.maxQuestions) break;
      selected.push(item);
    }
  }

  // Sắp xếp lại danh sách cuối theo thứ tự Nguy hiểm giảm dần để mở đầu buổi dạy trúng trọng tâm nhất
  selected.sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      b.error.created_at.localeCompare(a.error.created_at)
  );

  const distinctTags = new Set(
    selected.map((s) => s.diversificationKey)
  ).size;

  return {
    preset: presetConfig,
    items: selected,
    totalCandidateCount: candidates.length,
    distinctSkillTagCount: distinctTags,
    skippedForDiversityCount: Math.max(0, candidates.length - selected.length),
  };
}
