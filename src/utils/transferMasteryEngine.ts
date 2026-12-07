import { ERROR_TAXONOMY, isKnownErrorTagId } from '../constants/errorTaxonomy';
import type {
  ErrorBankRecord,
  ErrorTagId,
  QuestionRecord,
  StudentTagAttemptRecord,
  StudentTagMasteryRecord,
  TagMasteryStatus,
} from '../types';

export const SPACING_LOCK_HOURS = 24;
export const SPACING_LOCK_MS = SPACING_LOCK_HOURS * 60 * 60 * 1000;

export interface SpacingLockState {
  locked: boolean;
  unlockAtIso: string | null;
  remainingMs: number;
  hoursLeft: number;
  minutesLeft: number;
  countdownLabel: string;
}

/**
 * Chuẩn hóa ngày theo múi giờ Việt Nam (YYYY-MM-DD) để khớp 100% với PostgreSQL
 * `timezone('Asia/Ho_Chi_Minh', now())::date`.
 */
export function getAttemptDateKey(isoTimestamp?: string | null): string {
  const date = isoTimestamp ? new Date(isoTimestamp) : new Date();
  const safeMs = Number.isFinite(date.getTime()) ? date.getTime() : Date.now();
  // Asia/Ho_Chi_Minh là UTC+7 cố định (không dùng DST)
  const vnDate = new Date(safeMs + 7 * 60 * 60 * 1000);
  const y = vnDate.getUTCFullYear();
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Kiểm tra trạng thái khóa giãn cách ≥ 24h cho câu yếu cũ trong SelfPracticeDrill.
 * Chỉ khóa các câu ở trạng thái `new`, `reviewing`, hoặc `relapsed` khi `unlock_review_at` còn trong tương lai.
 */
export function getSpacingLockState(
  item: Pick<ErrorBankRecord, 'created_at' | 'unlock_review_at' | 'status'>,
  nowMs: number = Date.now()
): SpacingLockState {
  const baseCreatedMs = item.created_at ? new Date(item.created_at).getTime() : NaN;
  const fallbackUnlockIso = Number.isFinite(baseCreatedMs)
    ? new Date(baseCreatedMs + SPACING_LOCK_MS).toISOString()
    : null;
  const unlockAtIso = item.unlock_review_at || fallbackUnlockIso;

  if (item.status === 'resolved' || item.status === 'mastered') {
    return {
      locked: false,
      unlockAtIso,
      remainingMs: 0,
      hoursLeft: 0,
      minutesLeft: 0,
      countdownLabel: 'Đã mở khóa',
    };
  }

  const unlockMs = unlockAtIso ? new Date(unlockAtIso).getTime() : NaN;
  if (!Number.isFinite(unlockMs) || unlockMs <= nowMs) {
    return {
      locked: false,
      unlockAtIso,
      remainingMs: 0,
      hoursLeft: 0,
      minutesLeft: 0,
      countdownLabel: 'Đã mở khóa',
    };
  }

  const remainingMs = Math.max(0, unlockMs - nowMs);
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hoursLeft = Math.floor(totalMinutes / 60);
  const minutesLeft = totalMinutes % 60;
  const countdownLabel =
    hoursLeft > 0 ? `Còn ${hoursLeft}g ${minutesLeft}p` : `Còn ${minutesLeft} phút`;

  return {
    locked: true,
    unlockAtIso,
    remainingMs,
    hoursLeft,
    minutesLeft,
    countdownLabel,
  };
}

export interface CbtEvaluationInput {
  part: number;
  is_correct: boolean;
  is_lucky_guess?: boolean;
  time_spent_seconds?: number;
  audio_replay_count?: number;
}

export interface CbtEvaluationResult {
  passed: boolean;
  reason?: string;
}

/**
 * Đánh giá ngưỡng CBT nghiêm ngặt cho 1 lượt làm bài trên câu MỚI (Transfer Mastery):
 * - Đúng thực (không khoanh đại)
 * - Part 1–4: audio_replay_count <= 1
 * - Part 5: <= 30s (khi có đo thời gian)
 * - Part 6: <= 35s (khi có đo thời gian)
 * - Part 7: <= 85s (khi có đo thời gian)
 */
export function evaluateCbtThreshold(input: CbtEvaluationInput): CbtEvaluationResult {
  if (!input.is_correct) {
    return { passed: false, reason: 'Trả lời sai câu hỏi mới' };
  }
  if (input.is_lucky_guess) {
    return { passed: false, reason: 'Đánh dấu Khoanh đại — chưa tính làm chủ thực' };
  }

  const part = Number(input.part) || 5;
  const replays = Math.max(0, Math.round(input.audio_replay_count ?? 0));
  const seconds = Math.max(0, Math.round(input.time_spent_seconds ?? 0));

  if (part <= 4 && replays > 1) {
    return { passed: false, reason: `Nghe lại ${replays} lượt (yêu cầu ≤ 1 lượt)` };
  }
  if (part === 5 && seconds > 30) {
    return { passed: false, reason: `Part 5 mất ${seconds}s (ngưỡng ≤ 30s)` };
  }
  if (part === 6 && seconds > 35) {
    return { passed: false, reason: `Part 6 mất ${seconds}s (ngưỡng ≤ 35s)` };
  }
  if (part === 7 && seconds > 85) {
    return { passed: false, reason: `Part 7 mất ${seconds}s (ngưỡng ≤ 85s)` };
  }

  return { passed: true };
}

/**
 * Xác định lượt làm bài có thuộc bối cảnh xen kẽ đa kỹ năng/đa Part (Interleaved) hay không,
 * để tránh "luyện một cục 10 câu cùng 1 kỹ năng trong 1 ngày" (Blocked Drill) ảo tưởng làm chủ.
 */
export function computeInterleavedMap(
  items: Array<{
    question_id: string;
    part?: number;
    primary_tag?: ErrorTagId | null;
    target_tags?: ErrorTagId[];
  }>
): Map<string, boolean> {
  const result = new Map<string, boolean>();
  if (items.length === 0) return result;

  const distinctParts = new Set(items.map((i) => Number(i.part)).filter((p) => p > 0));
  const allTags = new Set<string>();
  const tagFreq = new Map<string, number>();

  for (const item of items) {
    const tags =
      item.target_tags && item.target_tags.length > 0
        ? item.target_tags
        : item.primary_tag
          ? [item.primary_tag]
          : [];
    for (const t of tags) {
      allTags.add(t);
      tagFreq.set(t, (tagFreq.get(t) ?? 0) + 1);
    }
  }

  const maxTagCount = tagFreq.size > 0 ? Math.max(...Array.from(tagFreq.values())) : 0;
  const isDominatedBySingleTag = items.length >= 4 && maxTagCount / items.length > 0.75;

  const isInterleavedSession =
    items.length >= 2 &&
    (distinctParts.size >= 2 || allTags.size >= 3 || (allTags.size >= 2 && !isDominatedBySingleTag));

  for (const item of items) {
    result.set(item.question_id, isInterleavedSession);
  }
  return result;
}

interface CountedPassSummary {
  effectiveValidCount: number;
  interleavedPassCount: number;
  distinctDays: number;
}

function summarizeAntiCrammingPasses(passes: StudentTagAttemptRecord[]): CountedPassSummary {
  const interleavedByDay = new Map<string, number>();
  const nonInterleavedByDay = new Map<string, number>();
  const allValidDays = new Set<string>();

  for (const a of passes) {
    const dayKey = a.attempt_date || getAttemptDateKey(a.created_at);
    allValidDays.add(dayKey);
    if (a.is_interleaved) {
      interleavedByDay.set(dayKey, (interleavedByDay.get(dayKey) ?? 0) + 1);
    } else {
      // Blocked drill anti-cramming cap: tối đa 1 lượt non-interleaved hợp lệ mỗi ngày cho cùng 1 nhãn
      nonInterleavedByDay.set(dayKey, 1);
    }
  }

  let effectiveValidCount = 0;
  let interleavedPassCount = 0;
  for (const cnt of interleavedByDay.values()) {
    effectiveValidCount += cnt;
    interleavedPassCount += cnt;
  }
  for (const cnt of nonInterleavedByDay.values()) {
    effectiveValidCount += cnt;
  }

  return {
    effectiveValidCount,
    interleavedPassCount,
    distinctDays: allValidDays.size,
  };
}

/**
 * Tính toán trạng thái làm chủ chuyển giao (Transfer-Verified Mastery) 5 cấp độ cho 1 nhãn kỹ năng.
 * Khớp logic với hàm PostgreSQL `public.recompute_student_tag_mastery(uuid, text)`.
 */
export function evaluateTagMastery(
  studentId: string,
  tagId: ErrorTagId,
  allTagAttempts: StudentTagAttemptRecord[],
  errorItemsForTag: ErrorBankRecord[],
  existingMastery?: StudentTagMasteryRecord | null,
  nowIso: string = new Date().toISOString()
): StudentTagMasteryRecord {
  const unseenAttempts = allTagAttempts
    .filter((a) => a.student_id === studentId && a.tag_id === tagId && a.is_unseen)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const totalUnseen = unseenAttempts.length;
  const unseenCorrectCount = unseenAttempts.filter((a) => a.is_correct).length;
  const unseenWrongCount = unseenAttempts.filter((a) => !a.is_correct).length;

  const validUnseenPasses = unseenAttempts.filter(
    (a) => a.is_correct && !a.is_lucky_guess && a.cbt_passed
  );
  const validSummary = summarizeAntiCrammingPasses(validUnseenPasses);

  const last4 = unseenAttempts.slice(-4);
  const recentUnseenAccuracy =
    last4.length > 0
      ? Number(((last4.filter((a) => a.is_correct).length / last4.length) * 100).toFixed(2))
      : 0;
  const last3 = unseenAttempts.slice(-3);
  const hasWrongInLast3 = last3.some((a) => !a.is_correct);

  const prevStatus = existingMastery?.status;
  let masteredAt = existingMastery?.mastered_at ?? null;
  let relapsedAt = existingMastery?.relapsed_at ?? null;

  if (!masteredAt) {
    const firstMasteredErr = errorItemsForTag.find((e) => e.status === 'mastered' && e.mastered_at);
    if (firstMasteredErr?.mastered_at) {
      masteredAt = firstMasteredErr.mastered_at;
    }
  }

  const wasPreviouslyMastered =
    prevStatus === 'mastered' ||
    (prevStatus !== 'relapsed' && errorItemsForTag.some((e) => e.status === 'mastered'));
  const isCurrentlyRelapsed =
    prevStatus === 'relapsed' || errorItemsForTag.some((e) => e.status === 'relapsed');

  let finalStatus: TagMasteryStatus = 'weak';

  if (isCurrentlyRelapsed) {
    const cutoff = relapsedAt ?? existingMastery?.updated_at ?? '';
    const postRelapsePasses = validUnseenPasses.filter((a) => a.created_at > cutoff);
    const postRelapseSummary = summarizeAntiCrammingPasses(postRelapsePasses);
    const latestUnseen = unseenAttempts[unseenAttempts.length - 1];
    const lastWasWrong = latestUnseen ? !latestUnseen.is_correct : false;

    if (postRelapseSummary.effectiveValidCount >= 2 && postRelapseSummary.distinctDays >= 2 && !lastWasWrong) {
      finalStatus = 'mastered';
      masteredAt = nowIso;
    } else {
      finalStatus = 'relapsed';
    }
  } else if (wasPreviouslyMastered) {
    const cutoff = masteredAt ?? '';
    const postMasteredWrongs = unseenAttempts.filter(
      (a) => !a.is_correct && (!cutoff || a.created_at >= cutoff)
    );
    const wrongBySubmission = new Map<string, number>();
    for (const w of postMasteredWrongs) {
      if (!w.submission_id) continue;
      wrongBySubmission.set(w.submission_id, (wrongBySubmission.get(w.submission_id) ?? 0) + 1);
    }
    const maxWrongInSameSub =
      wrongBySubmission.size > 0 ? Math.max(...Array.from(wrongBySubmission.values())) : 0;

    const triggeredRelapse =
      maxWrongInSameSub >= 2 ||
      (totalUnseen >= 4 && recentUnseenAccuracy < 70 && postMasteredWrongs.length > 0);

    if (triggeredRelapse) {
      finalStatus = 'relapsed';
      relapsedAt = postMasteredWrongs[postMasteredWrongs.length - 1]?.created_at ?? nowIso;
    } else {
      finalStatus = 'mastered';
    }
  } else {
    const meetsMasteryGate =
      validSummary.distinctDays >= 2 &&
      !hasWrongInLast3 &&
      (validSummary.effectiveValidCount >= 3 ||
        (validSummary.effectiveValidCount >= 2 && validSummary.interleavedPassCount >= 1));

    if (meetsMasteryGate) {
      finalStatus = 'mastered';
      masteredAt = nowIso;
    } else if (totalUnseen > 0) {
      finalStatus = 'in_transfer';
    } else if (
      errorItemsForTag.length > 0 &&
      errorItemsForTag.every((e) => e.status === 'resolved')
    ) {
      finalStatus = 'resolved_only';
    } else {
      finalStatus = 'weak';
    }
  }

  const lastAttemptedAt =
    unseenAttempts.length > 0 ? unseenAttempts[unseenAttempts.length - 1].created_at : null;

  return {
    id: existingMastery?.id ?? `tm-${studentId}-${tagId}`,
    student_id: studentId,
    tag_id: tagId,
    status: finalStatus,
    unseen_correct_count: unseenCorrectCount,
    unseen_wrong_count: unseenWrongCount,
    unseen_distinct_days: validSummary.distinctDays,
    interleaved_pass_count: validSummary.interleavedPassCount,
    recent_unseen_accuracy: recentUnseenAccuracy,
    mastered_at: masteredAt,
    relapsed_at: relapsedAt,
    last_attempted_at: lastAttemptedAt,
    updated_at: nowIso,
  };
}

/**
 * Tính lại toàn bộ bảng `student_tag_mastery` cho 1 học sinh từ tập `errorBank`,
 * `studentTagAttempts`, và lịch sử `studentTagMastery`.
 */
export function recomputeAllStudentTagMastery(
  studentId: string,
  tagAttempts: StudentTagAttemptRecord[],
  errorBank: ErrorBankRecord[],
  existingMasteries: StudentTagMasteryRecord[] = [],
  nowIso: string = new Date().toISOString()
): {
  tagMasteries: StudentTagMasteryRecord[];
  updatedErrorBank: ErrorBankRecord[];
} {
  const studentErrors = errorBank.filter((e) => e.student_id === studentId);
  const studentAttempts = tagAttempts.filter((a) => a.student_id === studentId);
  const existingMap = new Map<ErrorTagId, StudentTagMasteryRecord>();
  for (const m of existingMasteries) {
    if (m.student_id === studentId) existingMap.set(m.tag_id, m);
  }

  const trackedTagIds = new Set<ErrorTagId>();
  for (const err of studentErrors) {
    if (err.primary_tag && isKnownErrorTagId(err.primary_tag)) {
      trackedTagIds.add(err.primary_tag);
    }
  }
  for (const att of studentAttempts) {
    if (att.tag_id) trackedTagIds.add(att.tag_id);
  }
  for (const m of existingMasteries) {
    if (m.student_id === studentId && m.tag_id) trackedTagIds.add(m.tag_id);
  }

  const computedList: StudentTagMasteryRecord[] = [];
  const statusByTag = new Map<ErrorTagId, TagMasteryStatus>();

  for (const tagId of trackedTagIds) {
    const errorsForTag = studentErrors.filter((e) => e.primary_tag === tagId);
    const mastery = evaluateTagMastery(
      studentId,
      tagId,
      studentAttempts,
      errorsForTag,
      existingMap.get(tagId) ?? null,
      nowIso
    );
    computedList.push(mastery);
    statusByTag.set(tagId, mastery.status);
  }

  // Đồng bộ status trên các dòng error_bank có primary_tag tương ứng:
  // - tag === 'mastered' & row === 'resolved' -> 'mastered'
  // - tag === 'relapsed' & row === 'mastered' -> 'relapsed'
  const updatedErrorBank = errorBank.map((err) => {
    if (err.student_id !== studentId || !err.primary_tag || !isKnownErrorTagId(err.primary_tag)) {
      return err;
    }
    const tagStatus = statusByTag.get(err.primary_tag);
    if (tagStatus === 'mastered' && err.status === 'resolved') {
      return {
        ...err,
        status: 'mastered' as const,
        mastered_at: err.mastered_at ?? nowIso,
      };
    }
    if (tagStatus === 'relapsed' && err.status === 'mastered') {
      return {
        ...err,
        status: 'relapsed' as const,
        unlock_review_at: nowIso,
      };
    }
    return err;
  });

  return {
    tagMasteries: computedList,
    updatedErrorBank,
  };
}

export interface ReasonVerificationOption {
  id: string;
  label: string;
  isCorrect: boolean;
}

export interface ReasonVerificationPrompt {
  promptTitle: string;
  helperText: string;
  options: ReasonVerificationOption[];
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Tạo câu hỏi xác nhận quy tắc / câu bằng chứng / bẫy vừa tránh trong 5 giây
 * cho bước Tầng 1 (`resolved`), đảm bảo học sinh không chỉ chọn đại đáp án A/B/C/D.
 */
export function buildReasonVerificationChoices(
  item: ErrorBankRecord,
  question?: QuestionRecord | null
): ReasonVerificationPrompt {
  const tagMeta =
    item.primary_tag && isKnownErrorTagId(item.primary_tag)
      ? ERROR_TAXONOMY[item.primary_tag]
      : null;
  const part = Number(item.part || question?.part || 5);
  const evidence = (question?.evidence_sentence ?? '').trim();
  const reasonSnippet = (item.auto_tag_reason ?? item.teacher_note ?? '').trim();

  let promptTitle = 'Chốt quy tắc / bẫy bạn vừa xử lý trong 5 giây:';
  let correctLabel = '';
  let distractors: string[] = [];

  if (part >= 7) {
    promptTitle = 'Xác nhận câu bằng chứng hoặc bẫy vừa tránh ở bài đọc:';
    correctLabel = evidence
      ? `Dựa vào câu bằng chứng: "${evidence.length > 90 ? `${evidence.slice(0, 87)}...` : evidence}"`
      : tagMeta
        ? `Xử lý đúng kỹ năng: ${tagMeta.shortLabel}`
        : 'Đối chiếu câu bằng chứng trực tiếp trong đoạn văn';
    distractors = [
      'Đoán dựa vào 1 từ khóa trùng khớp bề mặt mà không đọc cả câu',
      'Suy diễn thêm thông tin ngoài văn bản vì thấy nghe hợp lý',
    ];
  } else if (part <= 4) {
    promptTitle = 'Xác nhận bẫy Nghe bạn vừa né được:';
    correctLabel = reasonSnippet
      ? reasonSnippet.length > 95
        ? `${reasonSnippet.slice(0, 92)}...`
        : reasonSnippet
      : tagMeta
        ? `Tránh bẫy ${tagMeta.shortLabel} và nghe đúng paraphrase`
        : 'Nghe đúng ý paraphrase của người nói mục tiêu';
    distractors = [
      'Chọn phương án lặp lại y nguyên một từ trong băng vừa nghe',
      'Chọn phương án nghe thấy ở câu đầu mà bỏ qua từ chuyển hướng (but/however)',
    ];
  } else {
    promptTitle = 'Chốt quy tắc ngữ pháp / ngữ nghĩa cốt lõi vừa áp dụng:';
    correctLabel = reasonSnippet
      ? reasonSnippet.length > 95
        ? `${reasonSnippet.slice(0, 92)}...`
        : reasonSnippet
      : tagMeta
        ? `Áp dụng đúng cấu trúc: ${tagMeta.shortLabel}`
        : 'Phân tích đủ khung S–V–O và ngữ cảnh trước–sau chỗ trống';
    distractors = [
      'Nhìn mẹo 1 từ ngay sát chỗ trống rồi khoanh theo phản xạ',
      'Dịch thoáng theo nghĩa tiếng Việt mà bỏ qua cấu trúc ngữ pháp câu',
    ];
  }

  const rawOptions: ReasonVerificationOption[] = [
    { id: 'correct', label: correctLabel, isCorrect: true },
    { id: 'dist_1', label: distractors[0], isCorrect: false },
    { id: 'dist_2', label: distractors[1], isCorrect: false },
  ];

  // Xáo vị trí ổn định theo ID câu hỏi + consecutive count
  const seed = deterministicHash(`${item.id}:${item.consecutive_correct_count ?? 0}`);
  const idx = seed % 3;
  const rotated = [...rawOptions.slice(idx), ...rawOptions.slice(0, idx)];

  return {
    promptTitle,
    helperText: 'Hoàn thành bước này sẽ đánh dấu câu cũ ở mức Đã xử lý (Resolved · max 5%). Để lên Mastered (15%), bạn cần làm đúng các câu MỚI cùng kỹ năng này.',
    options: rotated,
  };
}
