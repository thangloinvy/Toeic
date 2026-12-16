import {
  ANTI_PREMATURE_MAX_PERCENT,
  DEFAULT_ROADMAP_CONFIG,
  MILESTONE_IDS,
  buildMilestoneDefinitions,
} from '../constants/milestoneConfig';
import type {
  MilestoneGateCriterion,
  MilestoneId,
  MilestoneRedFlag,
  ProgressCalculationResult,
  ProgressPartMetric,
  StudentActionStep,
  StudentProgressSummary,
  StudentScoreCheckpointRecord,
  StudentTagMasteryRecord,
  ToeicPart,
  WorkspaceSnapshot,
} from '../types';
import { recomputeAllStudentTagMastery } from './transferMasteryEngine';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function safeNumber(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeGravityAccuracy(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  // Bảo vệ trường hợp lưu tỷ lệ 0..1 thay vì 0..100
  if (num > 0 && num <= 1) return round1(num * 100);
  return round1(clamp(num, 0, 100));
}

export function normalizeStudentProgressSummary(raw: StudentProgressSummary): StudentProgressSummary {
  const p = raw.student_profile;
  const baselineListening = Math.max(5, safeNumber(p.baseline_listening, DEFAULT_ROADMAP_CONFIG.baseline_listening));
  const baselineReading = Math.max(5, safeNumber(p.baseline_reading, DEFAULT_ROADMAP_CONFIG.baseline_reading));
  const targetScore = Math.max(200, safeNumber(p.target_score, DEFAULT_ROADMAP_CONFIG.target_score));
  const bufferTargetScore =
    p.buffer_target_score !== undefined && p.buffer_target_score !== null && Number.isFinite(Number(p.buffer_target_score))
      ? Math.max(targetScore, Number(p.buffer_target_score))
      : targetScore + 50;

  const currentListening =
    Number.isFinite(Number(p.current_listening)) && Number(p.current_listening) > 0
      ? Number(p.current_listening)
      : baselineListening;
  const currentReading =
    Number.isFinite(Number(p.current_reading)) && Number(p.current_reading) > 0
      ? Number(p.current_reading)
      : baselineReading;

  const checkpoints: StudentScoreCheckpointRecord[] = (Array.isArray(raw.checkpoints) ? raw.checkpoints : [])
    .map((cp) => {
      const listening = Math.max(5, Math.min(495, Math.round(safeNumber(cp.listening_score, baselineListening))));
      const reading = Math.max(5, Math.min(495, Math.round(safeNumber(cp.reading_score, baselineReading))));
      return {
        ...cp,
        listening_score: listening,
        reading_score: reading,
        total_score:
          Number.isFinite(Number(cp.total_score)) && Number(cp.total_score) > 0
            ? Number(cp.total_score)
            : listening + reading,
        lucky_guess_rate:
          cp.lucky_guess_rate === null || cp.lucky_guess_rate === undefined
            ? null
            : safeNumber(cp.lucky_guess_rate, 0),
        is_official_full_test: Boolean(cp.is_official_full_test || cp.checkpoint_type === 'full_test'),
      };
    })
    .sort((a, b) => (b.recorded_at || '').localeCompare(a.recorded_at || ''));

  const cbt = raw.cbt_metrics;
  const err = raw.error_bank_summary;
  const voc = raw.vocab_habit_summary;
  const rdg = raw.reading_habit_summary;

  return {
    student_profile: {
      id: p.id || '',
      name: p.name || 'Học sinh',
      baseline_listening: baselineListening,
      baseline_reading: baselineReading,
      current_listening: currentListening,
      current_reading: currentReading,
      target_score: targetScore,
      buffer_target_score: bufferTargetScore,
      target_listening: Math.max(
        5,
        safeNumber(p.target_listening, DEFAULT_ROADMAP_CONFIG.target_listening)
      ),
      target_reading: Math.max(5, safeNumber(p.target_reading, DEFAULT_ROADMAP_CONFIG.target_reading)),
      completed_sessions: Math.max(0, Math.round(safeNumber(p.completed_sessions, 0))),
      total_sessions: Math.max(1, Math.round(safeNumber(p.total_sessions, DEFAULT_ROADMAP_CONFIG.total_sessions))),
      vocab_goal_count: Math.max(50, Math.round(safeNumber(p.vocab_goal_count, DEFAULT_ROADMAP_CONFIG.vocab_goal_count))),
    },
    checkpoints,
    cbt_metrics: {
      parts: cbt?.parts ?? {},
      part5_avg_seconds:
        cbt?.part5_avg_seconds === null || cbt?.part5_avg_seconds === undefined
          ? null
          : safeNumber(cbt.part5_avg_seconds, 0),
      part5_question_count: Math.max(0, Math.round(safeNumber(cbt?.part5_question_count, 0))),
      part7_avg_seconds:
        cbt?.part7_avg_seconds === null || cbt?.part7_avg_seconds === undefined
          ? null
          : safeNumber(cbt.part7_avg_seconds, 0),
      total_answered_questions: Math.max(0, Math.round(safeNumber(cbt?.total_answered_questions, 0))),
      total_submissions: Math.max(0, Math.round(safeNumber(cbt?.total_submissions, 0))),
      global_lucky_guess_rate: clamp(safeNumber(cbt?.global_lucky_guess_rate, 0), 0, 100),
      recent_lucky_guess_rate: clamp(safeNumber(cbt?.recent_lucky_guess_rate, 0), 0, 100),
      last_submission_at: cbt?.last_submission_at ?? null,
      submissions_last_14_days: Math.max(0, Math.round(safeNumber(cbt?.submissions_last_14_days, 0))),
    },
    error_bank_summary: {
      total_errors: Math.max(0, Math.round(safeNumber(err?.total_errors, 0))),
      mastered_count: Math.max(0, Math.round(safeNumber(err?.mastered_count, 0))),
      resolved_count:
        err?.resolved_count !== undefined
          ? Math.max(0, Math.round(safeNumber(err.resolved_count, 0)))
          : undefined,
      relapsed_count:
        err?.relapsed_count !== undefined
          ? Math.max(0, Math.round(safeNumber(err.relapsed_count, 0)))
          : undefined,
      active_count: Math.max(0, Math.round(safeNumber(err?.active_count, 0))),
      verified_count: Math.max(0, Math.round(safeNumber(err?.verified_count, 0))),
      repeat_error_count: Math.max(0, Math.round(safeNumber(err?.repeat_error_count, 0))),
      total_tracked_tags:
        err?.total_tracked_tags !== undefined
          ? Math.max(0, Math.round(safeNumber(err.total_tracked_tags, 0)))
          : undefined,
      transfer_mastered_tags_count:
        err?.transfer_mastered_tags_count !== undefined
          ? Math.max(0, Math.round(safeNumber(err.transfer_mastered_tags_count, 0)))
          : undefined,
      relapsed_tags_count:
        err?.relapsed_tags_count !== undefined
          ? Math.max(0, Math.round(safeNumber(err.relapsed_tags_count, 0)))
          : undefined,
      tag_mastery_list: Array.isArray(err?.tag_mastery_list)
        ? (err.tag_mastery_list as StudentTagMasteryRecord[])
        : undefined,
    },
    vocab_habit_summary: {
      approved_total: Math.max(0, Math.round(safeNumber(voc?.approved_total, 0))),
      mastered_vocab_count: Math.max(0, Math.round(safeNumber(voc?.mastered_vocab_count, 0))),
      overdue_srs_count: Math.max(0, Math.round(safeNumber(voc?.overdue_srs_count, 0))),
      gravity_recent_accuracy: normalizeGravityAccuracy(voc?.gravity_recent_accuracy),
      gravity_games_count: Math.max(0, Math.round(safeNumber(voc?.gravity_games_count, 0))),
    },
    reading_habit_summary: {
      total_assigned_sections: Math.max(0, Math.round(safeNumber(rdg?.total_assigned_sections, 0))),
      completed_sections_count: Math.max(0, Math.round(safeNumber(rdg?.completed_sections_count, 0))),
    },
  };
}

function getPartMetric(summary: StudentProgressSummary, part: ToeicPart): ProgressPartMetric | null {
  const m = summary.cbt_metrics.parts[String(part)];
  if (!m || !Number.isFinite(m.answered) || m.answered <= 0) return null;
  return m;
}

function combinePartRealAccuracy(
  summary: StudentProgressSummary,
  partNumbers: ToeicPart[]
): { answered: number; realAccuracy: number | null } {
  let totalAnswered = 0;
  let totalRealCredits = 0;
  for (const p of partNumbers) {
    const metric = getPartMetric(summary, p);
    if (!metric) continue;
    totalAnswered += metric.answered;
    totalRealCredits += Number.isFinite(metric.real_correct_credits)
      ? metric.real_correct_credits
      : (metric.real_accuracy / 100) * metric.answered;
  }
  if (totalAnswered <= 0) return { answered: 0, realAccuracy: null };
  return {
    answered: totalAnswered,
    realAccuracy: round1(clamp((totalRealCredits / totalAnswered) * 100, 0, 100)),
  };
}

function countQualifyingConsecutiveFullTests(
  checkpoints: StudentScoreCheckpointRecord[],
  bufferThreshold: number
): number {
  const fullTests = checkpoints.filter(
    (cp) => cp.checkpoint_type === 'full_test' || cp.is_official_full_test
  );
  if (fullTests.length === 0) return 0;

  let consecutive = 0;
  for (let i = 0; i < fullTests.length; i += 1) {
    const ft = fullTests[i];
    const isLuckyRateValid = ft.lucky_guess_rate === null || ft.lucky_guess_rate === undefined || ft.lucky_guess_rate <= 25;
    if (!isLuckyRateValid || ft.total_score < bufferThreshold) {
      break;
    }
    if (i > 0 && Math.abs(ft.total_score - fullTests[i - 1].total_score) > 20) {
      break;
    }
    consecutive += 1;
  }
  return consecutive;
}

/**
 * Hàm tính toán trung tâm (Single Source of Truth) cho Tiến trình 0% -> 100%,
 * 4 trụ cột trọng số, 3 cờ đỏ giữ mốc, và luật chặn trần 100%.
 */
export function calculateStudentProgress(rawSummary: StudentProgressSummary): ProgressCalculationResult {
  const summary = normalizeStudentProgressSummary(rawSummary);
  const profile = summary.student_profile;
  const milestones = buildMilestoneDefinitions(profile);

  const baselineTotal = profile.baseline_listening + profile.baseline_reading;
  const buffer = profile.buffer_target_score;
  const scoreSpan = Math.max(1, buffer - baselineTotal);

  // --------------------------------------------------------------------------
  // TRỤ CỘT 1: Điểm quy đổi thực tế (max = 40%)
  // --------------------------------------------------------------------------
  const validCheckpoints = summary.checkpoints.filter((cp) => {
    const luckyOk =
      cp.lucky_guess_rate === null ||
      cp.lucky_guess_rate === undefined ||
      cp.lucky_guess_rate <= 25;
    return luckyOk && cp.total_score > 0;
  });

  const latestValidCheckpoint = validCheckpoints[0] ?? null;
  const effectiveScore = latestValidCheckpoint
    ? latestValidCheckpoint.total_score
    : profile.current_listening + profile.current_reading;
  const effectiveSourceLabel = latestValidCheckpoint
    ? `${latestValidCheckpoint.title} (${latestValidCheckpoint.listening_score} / ${latestValidCheckpoint.reading_score})`
    : `Điểm hồ sơ hiện tại (${profile.current_listening} / ${profile.current_reading})`;

  const scorePillarVal = round2(clamp(((effectiveScore - baselineTotal) / scoreSpan) * 40, 0, 40));

  // --------------------------------------------------------------------------
  // TRỤ CỘT 2: Tốc độ & Kỹ năng nền CBT (max = 25%)
  // --------------------------------------------------------------------------
  const p5Avg = summary.cbt_metrics.part5_avg_seconds;
  const p5Count = summary.cbt_metrics.part5_question_count;
  const part5SpeedScore =
    p5Count > 0 && p5Avg !== null && Number.isFinite(p5Avg)
      ? round2(clamp(((43 - p5Avg) / (43 - 25)) * 8, 0, 8))
      : 0;

  const p5Stat = combinePartRealAccuracy(summary, [5]);
  const p7Stat = combinePartRealAccuracy(summary, [7]);
  let readingNormalized = 0;
  if (p5Stat.answered > 0 && p7Stat.answered > 0 && p5Stat.realAccuracy !== null && p7Stat.realAccuracy !== null) {
    const p5Norm = clamp((p5Stat.realAccuracy - 60) / (77 - 60), 0, 1);
    const p7Norm = clamp((p7Stat.realAccuracy - 25) / (50 - 25), 0, 1);
    readingNormalized =
      (p5Norm * p5Stat.answered + p7Norm * p7Stat.answered) / (p5Stat.answered + p7Stat.answered);
  } else if (p5Stat.answered > 0 && p5Stat.realAccuracy !== null) {
    readingNormalized = clamp((p5Stat.realAccuracy - 60) / (77 - 60), 0, 1);
  } else if (p7Stat.answered > 0 && p7Stat.realAccuracy !== null) {
    readingNormalized = clamp((p7Stat.realAccuracy - 25) / (50 - 25), 0, 1);
  }
  const readingAccuracyScore = round2(clamp(readingNormalized * 7, 0, 7));

  const listeningStat = combinePartRealAccuracy(summary, [2, 3, 4]);
  const listeningAccuracyScore =
    listeningStat.answered > 0 && listeningStat.realAccuracy !== null
      ? round2(clamp(((listeningStat.realAccuracy - 55) / (78 - 55)) * 6, 0, 6))
      : 0;

  const luckyGuessDisciplineScore =
    summary.cbt_metrics.total_answered_questions >= 10
      ? round2(clamp(((30 - summary.cbt_metrics.global_lucky_guess_rate) / (30 - 8)) * 4, 0, 4))
      : 0;

  const cbtSkillsPillarVal = round2(
    clamp(
      part5SpeedScore + readingAccuracyScore + listeningAccuracyScore + luckyGuessDisciplineScore,
      0,
      25
    )
  );

  // --------------------------------------------------------------------------
  // TRỤ CỘT 3: Error Bank 3 tầng Transfer-Verified Mastery (max = 20%)
  //   - 3A (Tối đa 5%): Đã xử lý câu cũ (resolved + legacy mastered)
  //   - 3B (Tối đa 15%): Làm chủ chuyển giao câu MỚI (transfer_mastered_tags)
  // --------------------------------------------------------------------------
  const ebs = summary.error_bank_summary;
  const totalErrors = ebs.total_errors;
  const errorDenominator = Math.max(totalErrors, 15);
  const resolvedCountRaw = ebs.resolved_count ?? 0;
  const masteredCountRaw = ebs.mastered_count ?? 0;
  const relapsedCountRaw = ebs.relapsed_count ?? 0;
  const hasThreeTierData =
    ebs.resolved_count !== undefined ||
    ebs.total_tracked_tags !== undefined ||
    ebs.transfer_mastered_tags_count !== undefined;

  const resolvedEffective = hasThreeTierData
    ? Math.min(totalErrors, resolvedCountRaw + masteredCountRaw)
    : masteredCountRaw;

  const resolvedSubScore = round2(clamp((resolvedEffective / errorDenominator) * 5, 0, 5));

  const totalTrackedTags = ebs.total_tracked_tags ?? 0;
  const transferMasteredTagsCount = ebs.transfer_mastered_tags_count ?? 0;
  const relapsedTagsCount = ebs.relapsed_tags_count ?? 0;
  const transferDenominator = Math.max(totalTrackedTags, 6);

  let transferMasteredSubScore = 0;
  if (!hasThreeTierData || (totalTrackedTags === 0 && masteredCountRaw > 0)) {
    // Tương thích ngược 100% với dữ liệu học sinh đã mastered trước nâng cấp 3 tầng
    transferMasteredSubScore = round2(clamp((masteredCountRaw / errorDenominator) * 15, 0, 15));
  } else if (totalTrackedTags > 0) {
    transferMasteredSubScore = round2(
      clamp((transferMasteredTagsCount / transferDenominator) * 15, 0, 15)
    );
  }

  const errorBankPillarVal = round2(clamp(resolvedSubScore + transferMasteredSubScore, 0, 20));
  const rawMasteredRatio = hasThreeTierData
    ? `${resolvedEffective}/${totalErrors} câu cũ · ${transferMasteredTagsCount}/${totalTrackedTags} kỹ năng mới`
    : `${masteredCountRaw}/${totalErrors} câu đã khắc phục`;
  const rawTransferRatio = `${transferMasteredTagsCount}/${totalTrackedTags} kỹ năng đạt Transfer Mastery`;

  // --------------------------------------------------------------------------
  // TRỤ CỘT 4: Thói quen Tự học SRS + Gravity + Reading (max = 15%)
  // --------------------------------------------------------------------------
  const hasAssignedReading = summary.reading_habit_summary.total_assigned_sections > 0;
  const srsMax = hasAssignedReading ? 5 : 10;
  const readingMax = hasAssignedReading ? 5 : 0;
  const vocabGoalDenominator = Math.max(profile.vocab_goal_count, 50);

  const srsScore = round2(
    clamp((summary.vocab_habit_summary.mastered_vocab_count / vocabGoalDenominator) * srsMax, 0, srsMax)
  );
  const gravityAcc = summary.vocab_habit_summary.gravity_recent_accuracy;
  const gravityScore =
    summary.vocab_habit_summary.gravity_games_count > 0 && gravityAcc !== null
      ? round2(clamp(((gravityAcc - 40) / (80 - 40)) * 5, 0, 5))
      : 0;
  const readingScore = hasAssignedReading
    ? round2(
        clamp(
          (summary.reading_habit_summary.completed_sections_count /
            summary.reading_habit_summary.total_assigned_sections) *
            5,
          0,
          5
        )
      )
    : 0;

  const habitsPillarVal = round2(clamp(srsScore + gravityScore + readingScore, 0, 15));

  const rawTotalPercent = round1(
    clamp(scorePillarVal + cbtSkillsPillarVal + errorBankPillarVal + habitsPillarVal, 0, 100)
  );

  // --------------------------------------------------------------------------
  // 3 CỜ ĐỎ GIỮ MỐC (RED-FLAG GATEKEEPERS)
  // --------------------------------------------------------------------------
  const redFlags: MilestoneRedFlag[] = [];

  if (summary.cbt_metrics.total_submissions > 0 && summary.cbt_metrics.recent_lucky_guess_rate > 20) {
    const rate = round1(summary.cbt_metrics.recent_lucky_guess_rate);
    redFlags.push({
      id: 'flag_high_lucky_guess',
      severity: 'blocking',
      title: 'Cờ đỏ 1 · Điểm ảo do Khoanh đại',
      teacherMessage: `Tỷ lệ khoanh đại đang là ${rate}% (>20%) — cần làm lại chính xác câu cờ vàng trước khi lên mốc.`,
      studentMessage: `Tỷ lệ khoanh đại gần đây là ${rate}% (>20%). Em hãy làm lại chắc chắn các câu đánh dấu cờ vàng nhé.`,
      actionLabel: 'Xử lý câu cờ vàng',
      actionTarget: 'error-bank',
    });
  }

  if (p5Count > 0 && p5Avg !== null && p5Avg > 32) {
    const p5Rounded = round1(p5Avg);
    const isBlockingSlowP5 = profile.completed_sessions >= 12 || rawTotalPercent >= 45;
    redFlags.push({
      id: 'flag_slow_part5',
      severity: isBlockingSlowP5 ? 'blocking' : 'warning',
      title: 'Cờ đỏ 2 · Nghẽn tốc độ Part 5',
      teacherMessage: `Tốc độ Part 5 đang là ${p5Rounded}s/câu (>32s) — nguy cơ vỡ giờ Part 7 khi vào Full Test.`,
      studentMessage: `Tốc độ Part 5 đang ở mức ${p5Rounded}s/câu (mục tiêu ≤ 32s để kịp giờ làm Part 7).`,
      actionLabel: 'Luyện tốc độ Part 5',
      actionTarget: 'error-bank',
    });
  }

  const overdueSrs = summary.vocab_habit_summary.overdue_srs_count;
  const noRecentSubmissions =
    profile.completed_sessions >= 2 && summary.cbt_metrics.submissions_last_14_days === 0;
  if (overdueSrs > 15 || noRecentSubmissions) {
    const severity: 'warning' | 'blocking' = overdueSrs > 25 ? 'blocking' : 'warning';
    const detailParts: string[] = [];
    if (overdueSrs > 15) detailParts.push(`Còn ${overdueSrs} thẻ SRS quá hạn`);
    if (noRecentSubmissions) detailParts.push('Chưa có bài nộp mới trong 14 ngày');
    redFlags.push({
      id: 'flag_habit_drift',
      severity,
      title: 'Cờ đỏ 3 · Đứt nhịp tự học',
      teacherMessage: `${detailParts.join(' / ')}.`,
      studentMessage:
        overdueSrs > 15
          ? `Em có ${overdueSrs} thẻ từ vựng cần ôn lại hôm nay để giữ nhịp nhớ lâu.`
          : 'Đã hơn 14 ngày em chưa nộp bài luyện mới — làm 1 bài ngắn 15 phút nhé!',
      actionLabel: overdueSrs > 15 ? 'Ôn SRS ngay' : 'Mở bài luyện',
      actionTarget: 'vocab',
    });
  }

  if (relapsedTagsCount > 0 || relapsedCountRaw > 0) {
    const relapsedN = Math.max(relapsedTagsCount, relapsedCountRaw);
    redFlags.push({
      id: 'flag_relapsed_skills',
      severity: 'warning',
      title: 'Cảnh báo tái phát kỹ năng đã nắm',
      teacherMessage: `Có ${relapsedN} kỹ năng/câu từng Mastered vừa sai lại trên câu mới (Relapsed) — cần vá ưu tiên #1.`,
      studentMessage: `Có ${relapsedN} kỹ năng em từng nắm vững vừa bị hụt lại trên câu mới. Hãy ưu tiên luyện vá ngay nhé!`,
      actionLabel: 'Vá kỹ năng tái phát',
      actionTarget: 'error-bank',
    });
  }

  const hasBlockingFlags = redFlags.some((f) => f.severity === 'blocking');

  // --------------------------------------------------------------------------
  // CHẶN TRẦN 100% (ANTI-PREMATURE 100%) & XÁC ĐỊNH CỘT MỐC HIỆN TẠI
  // --------------------------------------------------------------------------
  const bufferThreshold = Math.max(200, buffer - 5);
  const qualifyingConsecutiveFullTests = countQualifyingConsecutiveFullTests(
    summary.checkpoints,
    bufferThreshold
  );
  const meetsGraduationRule = qualifyingConsecutiveFullTests >= 2 && !hasBlockingFlags;

  let totalPercent = rawTotalPercent;
  let antiPrematureCapActive = false;
  let antiPrematureCapMessage: string | null = null;

  if (!meetsGraduationRule && rawTotalPercent > ANTI_PREMATURE_MAX_PERCENT) {
    totalPercent = ANTI_PREMATURE_MAX_PERCENT;
    antiPrematureCapActive = true;
    antiPrematureCapMessage =
      qualifyingConsecutiveFullTests === 1
        ? `Cần thêm 1 bài Full Test ≥ ${bufferThreshold}đ liên tiếp (lệch ≤ 20đ, không cờ đỏ) để đạt 100%`
        : `Hoàn thành 2 bài Full Test liên tiếp đạt ≥ ${bufferThreshold}đ để mở khóa 100%!`;
  } else if (meetsGraduationRule && rawTotalPercent >= 95) {
    totalPercent = 100;
  }

  const getBaseMilestoneIndex = (pct: number): number => {
    if (pct >= 100 && meetsGraduationRule) return 5;
    if (pct >= 90) return 4;
    if (pct >= 70) return 3;
    if (pct >= 45) return 2;
    if (pct >= 20) return 1;
    return 0;
  };

  const baseIdx = getBaseMilestoneIndex(totalPercent);
  let effectiveIdx = baseIdx;
  let isMilestoneHeld = false;
  let holdReason: string | null = null;

  if (hasBlockingFlags) {
    isMilestoneHeld = true;
    const blockingTitles = redFlags
      .filter((f) => f.severity === 'blocking')
      .map((f) => f.title)
      .join(', ');
    holdReason = `Đang giữ mốc do còn cờ đỏ chặn: ${blockingTitles}`;

    const slowP5Blocking = redFlags.some(
      (f) => f.id === 'flag_slow_part5' && f.severity === 'blocking'
    );
    if (slowP5Blocking && effectiveIdx >= 2) {
      effectiveIdx = 1;
    }
    const otherBlocking = redFlags.some(
      (f) => f.id !== 'flag_slow_part5' && f.severity === 'blocking'
    );
    if (otherBlocking && effectiveIdx > 0 && effectiveIdx === baseIdx) {
      effectiveIdx = effectiveIdx - 1;
    }
  }

  const currentMilestone = milestones[effectiveIdx];
  const nextMilestone = effectiveIdx < milestones.length - 1 ? milestones[effectiveIdx + 1] : null;

  // --------------------------------------------------------------------------
  // BẢNG TIÊU CHÍ QUA CỔNG (GATE CRITERIA) CHO TỪNG MỐC M0..M5
  // --------------------------------------------------------------------------
  const p3Stat = combinePartRealAccuracy(summary, [3]);
  const p4Stat = combinePartRealAccuracy(summary, [4]);
  const errorMasteredPct =
    summary.error_bank_summary.total_errors > 0
      ? round1((summary.error_bank_summary.mastered_count / summary.error_bank_summary.total_errors) * 100)
      : 0;
  const srsM2Target = Math.min(
    profile.vocab_goal_count,
    Math.max(25, Math.round(profile.vocab_goal_count * 0.4))
  );
  const fullTestGeTargetCount = summary.checkpoints.filter(
    (cp) => (cp.checkpoint_type === 'full_test' || cp.is_official_full_test) && cp.total_score >= profile.target_score
  ).length;
  const m4FullTestPassed = summary.checkpoints.some(
    (cp) =>
      (cp.checkpoint_type === 'full_test' || cp.is_official_full_test) &&
      cp.total_score >= milestones[4].targetScoreMin
  );

  const gateChecklistsByMilestone: Record<MilestoneId, MilestoneGateCriterion[]> = {
    M0: [
      {
        id: 'm0_baseline',
        label: 'Thiết lập điểm xuất phát & mục tiêu lộ trình',
        studentLabel: 'Chốt điểm xuất phát & mục tiêu cá nhân',
        passed: baselineTotal > 0,
        currentText: `${baselineTotal}đ (${profile.baseline_listening}/${profile.baseline_reading})`,
        targetText: `Mục tiêu ${profile.target_score}đ · Vùng đệm ${buffer}đ`,
      },
      {
        id: 'm0_diag',
        label: 'Chốt bài chẩn đoán CBT & khởi tạo Kho Câu yếu',
        studentLabel: 'Làm bài kiểm tra đầu vào để tìm lỗi sai nền',
        passed: summary.cbt_metrics.total_submissions > 0 || summary.error_bank_summary.total_errors > 0,
        currentText: `${summary.cbt_metrics.total_submissions} bài nộp · ${summary.error_bank_summary.total_errors} câu yếu`,
        targetText: '≥ 1 bài chẩn đoán',
        actionTarget: 'insights',
      },
    ],
    M1: [
      {
        id: 'm1_score',
        label: `Chạm ngưỡng điểm Mốc 1 (≥ ${milestones[1].targetScoreMin}đ)`,
        studentLabel: `Kéo điểm kiểm tra lên ≥ ${milestones[1].targetScoreMin}đ`,
        passed: effectiveScore >= milestones[1].targetScoreMin,
        currentText: `${effectiveScore}đ`,
        targetText: `≥ ${milestones[1].targetScoreMin}đ`,
      },
      {
        id: 'm1_p5_speed',
        label: 'Kéo tốc độ Part 5 xuống ≤ 33s/câu',
        studentLabel: 'Tăng tốc làm Part 5 xuống ≤ 33s/câu',
        passed: p5Count > 0 && p5Avg !== null && p5Avg <= 33,
        currentText: p5Avg !== null && p5Count > 0 ? `${round1(p5Avg)}s/câu` : 'Chưa có dữ liệu',
        targetText: '≤ 33s/câu',
        actionTarget: 'insights',
      },
      {
        id: 'm1_gravity',
        label: 'Độ chính xác Game Gravity đạt ≥ 75%',
        studentLabel: 'Kéo điểm Game Gravity lên ≥ 75%',
        passed: summary.vocab_habit_summary.gravity_games_count > 0 && (gravityAcc ?? 0) >= 75,
        currentText:
          gravityAcc !== null ? `${gravityAcc}% (${summary.vocab_habit_summary.gravity_games_count} ván)` : 'Chưa chơi',
        targetText: '≥ 75%',
        actionTarget: 'arcade',
      },
      {
        id: 'm1_error_bank',
        label: 'Khắc phục (mastered) ít nhất 5 câu trong Error Bank',
        studentLabel: 'Chinh phục ít nhất 5 câu yếu trong Error Bank',
        passed: summary.error_bank_summary.mastered_count >= 5,
        currentText: `${summary.error_bank_summary.mastered_count} câu mastered`,
        targetText: '≥ 5 câu mastered',
        actionTarget: 'insights',
      },
      {
        id: 'm1_srs_overdue',
        label: 'Không để tồn đọng > 15 thẻ SRS quá hạn',
        studentLabel: 'Giữ thẻ từ vựng SRS quá hạn ≤ 15 thẻ',
        passed: overdueSrs <= 15,
        currentText: `${overdueSrs} thẻ quá hạn`,
        targetText: '≤ 15 thẻ quá hạn',
        actionTarget: 'srs',
      },
    ],
    M2: [
      {
        id: 'm2_score',
        label: `Chạm ngưỡng điểm Mốc 2 (≥ ${milestones[2].targetScoreMin}đ)`,
        studentLabel: `Đạt điểm kiểm tra ≥ ${milestones[2].targetScoreMin}đ`,
        passed: effectiveScore >= milestones[2].targetScoreMin,
        currentText: `${effectiveScore}đ`,
        targetText: `≥ ${milestones[2].targetScoreMin}đ`,
      },
      {
        id: 'm2_p5',
        label: 'Part 5 ≤ 28s/câu và độ chính xác thực ≥ 70%',
        studentLabel: 'Part 5 nhanh ≤ 28s/câu & đúng thực ≥ 70%',
        passed:
          p5Count > 0 &&
          p5Avg !== null &&
          p5Avg <= 28 &&
          p5Stat.realAccuracy !== null &&
          p5Stat.realAccuracy >= 70,
        currentText:
          p5Count > 0 && p5Avg !== null
            ? `${round1(p5Avg)}s · ${p5Stat.realAccuracy ?? 0}%`
            : 'Chưa có dữ liệu',
        targetText: '≤ 28s · ≥ 70%',
        actionTarget: 'insights',
      },
      {
        id: 'm2_p3_p7',
        label: 'Part 3 ≥ 68% thực và Part 7 ≥ 65% thực',
        studentLabel: 'Part 3 đạt ≥ 68% & Part 7 đạt ≥ 65%',
        passed:
          p3Stat.realAccuracy !== null &&
          p3Stat.realAccuracy >= 68 &&
          p7Stat.realAccuracy !== null &&
          p7Stat.realAccuracy >= 65,
        currentText: `P3: ${p3Stat.realAccuracy ?? 0}% · P7: ${p7Stat.realAccuracy ?? 0}%`,
        targetText: 'P3 ≥ 68% · P7 ≥ 65%',
        actionTarget: 'insights',
      },
      {
        id: 'm2_srs',
        label: `Đạt ≥ ${srsM2Target} thẻ SRS ở mức ≥ 2`,
        studentLabel: `Thuộc vững ≥ ${srsM2Target} thẻ từ vựng SRS (mức ≥ 2)`,
        passed: summary.vocab_habit_summary.mastered_vocab_count >= srsM2Target,
        currentText: `${summary.vocab_habit_summary.mastered_vocab_count} thẻ`,
        targetText: `≥ ${srsM2Target} thẻ`,
        actionTarget: 'srs',
      },
    ],
    M3: [
      {
        id: 'm3_fulltest',
        label: `Chạm ${profile.target_score}+ ở bài Full Test 200 câu lần 1`,
        studentLabel: `Đạt ${profile.target_score}+ ở bài Full Test 200 câu`,
        passed: fullTestGeTargetCount >= 1 || effectiveScore >= profile.target_score,
        currentText: `${effectiveScore}đ`,
        targetText: `≥ ${profile.target_score}đ (Full Test)`,
      },
      {
        id: 'm3_p4',
        label: 'Độ chính xác thực Part 4 đạt ≥ 68%',
        studentLabel: 'Part 4 Listening đạt ≥ 68%',
        passed: p4Stat.realAccuracy !== null && p4Stat.realAccuracy >= 68,
        currentText: p4Stat.realAccuracy !== null ? `${p4Stat.realAccuracy}%` : 'Chưa có dữ liệu',
        targetText: '≥ 68%',
        actionTarget: 'insights',
      },
      {
        id: 'm3_reading',
        label: 'Hoàn thành 100% sách Đọc mở rộng được giao',
        studentLabel: 'Hoàn thành 100% các chương sách Đọc mở rộng',
        passed: hasAssignedReading
          ? summary.reading_habit_summary.completed_sections_count >=
            summary.reading_habit_summary.total_assigned_sections
          : true,
        currentText: hasAssignedReading
          ? `${summary.reading_habit_summary.completed_sections_count}/${summary.reading_habit_summary.total_assigned_sections} mục`
          : 'Chưa giao sách (miễn kiểm tra)',
        targetText: hasAssignedReading
          ? `${summary.reading_habit_summary.total_assigned_sections}/${summary.reading_habit_summary.total_assigned_sections} mục`
          : '100%',
        actionTarget: 'reading',
      },
    ],
    M4: [
      {
        id: 'm4_fulltest2',
        label: `Đạt ≥ ${milestones[4].targetScoreMin}đ ở Full Test 200 câu`,
        studentLabel: `Chạm vùng đệm ≥ ${milestones[4].targetScoreMin}đ ở Full Test`,
        passed: m4FullTestPassed || effectiveScore >= milestones[4].targetScoreMin,
        currentText: `${effectiveScore}đ`,
        targetText: `≥ ${milestones[4].targetScoreMin}đ`,
      },
      {
        id: 'm4_p5_25',
        label: 'Tốc độ Part 5 đạt chuẩn ≤ 25s/câu',
        studentLabel: 'Part 5 nhanh mượt ≤ 25s/câu',
        passed: p5Count > 0 && p5Avg !== null && p5Avg <= 25,
        currentText: p5Avg !== null && p5Count > 0 ? `${round1(p5Avg)}s/câu` : 'Chưa có dữ liệu',
        targetText: '≤ 25s/câu',
        actionTarget: 'insights',
      },
      {
        id: 'm4_err80',
        label: 'Dọn sạch ≥ 80% Error Bank (mastered)',
        studentLabel: 'Khắc phục ≥ 80% câu yếu trong Kho lỗi',
        passed: summary.error_bank_summary.total_errors > 0 && errorMasteredPct >= 80,
        currentText: `${errorMasteredPct}% (${rawMasteredRatio})`,
        targetText: '≥ 80%',
        actionTarget: 'insights',
      },
    ],
    M5: [
      {
        id: 'm5_2ft',
        label: `Đạt ≥ ${bufferThreshold}đ trong 2 Full Test liên tiếp (lệch ≤ 20đ)`,
        studentLabel: `Đạt ≥ ${bufferThreshold}đ trong 2 bài Full Test liên tiếp`,
        passed: qualifyingConsecutiveFullTests >= 2,
        currentText: `${qualifyingConsecutiveFullTests}/2 bài đạt chuẩn`,
        targetText: `2/2 bài Full Test ≥ ${bufferThreshold}đ`,
      },
      {
        id: 'm5_lucky',
        label: 'Tỷ lệ khoanh đại toàn cục ≤ 8%',
        studentLabel: 'Giữ tỷ lệ khoanh đại ≤ 8%',
        passed:
          summary.cbt_metrics.total_answered_questions >= 10 &&
          summary.cbt_metrics.global_lucky_guess_rate <= 8,
        currentText: `${round1(summary.cbt_metrics.global_lucky_guess_rate)}%`,
        targetText: '≤ 8%',
        actionTarget: 'insights',
      },
      {
        id: 'm5_no_flags',
        label: 'Không còn Cờ đỏ chặn (blocking) đang kích hoạt',
        studentLabel: 'Gỡ sạch mọi cảnh báo cờ đỏ giữ mốc',
        passed: !hasBlockingFlags,
        currentText: hasBlockingFlags ? 'Còn cờ đỏ chặn' : 'Sạch cờ đỏ',
        targetText: '0 cờ đỏ chặn',
      },
    ],
  };

  const nextGateChecklist = nextMilestone ? gateChecklistsByMilestone[nextMilestone.id] : gateChecklistsByMilestone.M5;

  return {
    summary,
    totalPercent,
    rawTotalPercent,
    pillars: {
      scorePillar: {
        score: scorePillarVal,
        max: 40,
        effectiveScore,
        baselineTotal,
        targetScore: profile.target_score,
        bufferTargetScore: buffer,
        effectiveSourceLabel,
      },
      cbtSkillsPillar: {
        score: cbtSkillsPillarVal,
        max: 25,
        part5SpeedScore,
        part5SpeedMax: 8,
        readingAccuracyScore,
        readingAccuracyMax: 7,
        listeningAccuracyScore,
        listeningAccuracyMax: 6,
        luckyGuessDisciplineScore,
        luckyGuessDisciplineMax: 4,
        part5AvgSeconds: p5Avg !== null && p5Count > 0 ? round1(p5Avg) : null,
        part5RealAccuracy: p5Stat.realAccuracy,
        part7RealAccuracy: p7Stat.realAccuracy,
        listeningRealAccuracy: listeningStat.realAccuracy,
        globalLuckyGuessRate: round1(summary.cbt_metrics.global_lucky_guess_rate),
      },
      errorBankPillar: {
        score: errorBankPillarVal,
        max: 20,
        resolvedSubScore,
        resolvedMax: 5,
        transferMasteredSubScore,
        transferMax: 15,
        resolvedCount: resolvedEffective,
        masteredCount: masteredCountRaw,
        relapsedCount: relapsedCountRaw,
        totalErrors,
        denominator: errorDenominator,
        transferMasteredTagsCount,
        totalTrackedTags,
        transferDenominator,
        relapsedTagsCount,
        rawMasteredRatio,
        rawTransferRatio,
      },
      habitsPillar: {
        score: habitsPillarVal,
        max: 15,
        srsScore,
        srsMax,
        gravityScore,
        gravityMax: 5,
        readingScore,
        readingMax,
        masteredVocabCount: summary.vocab_habit_summary.mastered_vocab_count,
        vocabGoalCount: profile.vocab_goal_count,
        overdueSrsCount: overdueSrs,
        gravityRecentAccuracy: gravityAcc,
        readingCompletedSections: summary.reading_habit_summary.completed_sections_count,
        readingTotalSections: summary.reading_habit_summary.total_assigned_sections,
        readingMergedIntoSrs: !hasAssignedReading,
      },
    },
    milestones,
    currentMilestone,
    nextMilestone,
    gateChecklistsByMilestone,
    nextGateChecklist,
    redFlags,
    isMilestoneHeld,
    holdReason,
    antiPrematureCapActive,
    antiPrematureCapMessage,
    qualifyingConsecutiveFullTests,
  };
}

/**
 * Gợi ý tối đa 3 việc nhỏ tích cực cho Học sinh để mở khóa Mốc tiếp theo.
 */
export function pickStudentNextActions(result: ProgressCalculationResult): StudentActionStep[] {
  const steps: StudentActionStep[] = [];
  const seenIds = new Set<string>();

  const pushUnique = (step: StudentActionStep) => {
    if (seenIds.has(step.id) || steps.length >= 3) return;
    seenIds.add(step.id);
    steps.push(step);
  };

  // 1. Ưu tiên xử lý thẻ SRS quá hạn hoặc cờ đỏ khẩn cấp một cách nhẹ nhàng
  const overdueSrs = result.summary.vocab_habit_summary.overdue_srs_count;
  if (overdueSrs > 0) {
    pushUnique({
      id: 'action_srs_overdue',
      title: `Ôn ${overdueSrs} thẻ từ vựng quá hạn`,
      detail: 'Chỉ cần 5 phút lật thẻ SRS để giữ từ vựng không bị rơi.',
      ctaLabel: 'Ôn SRS ngay',
      actionTarget: 'srs',
    });
  }

  for (const flag of result.redFlags) {
    if (flag.id === 'flag_relapsed_skills') {
      pushUnique({
        id: 'action_relapsed_skills',
        title: 'Vá ngay kỹ năng bị tái phát (Relapsed)',
        detail: flag.studentMessage,
        ctaLabel: 'Vá kỹ năng ngay',
        actionTarget: 'insights',
      });
    } else if (flag.id === 'flag_high_lucky_guess') {
      pushUnique({
        id: 'action_lucky_guess',
        title: 'Luyện lại các câu đánh dấu cờ vàng',
        detail: `Giảm tỷ lệ khoanh đại từ ${round1(result.summary.cbt_metrics.recent_lucky_guess_rate)}% xuống dưới 20%.`,
        ctaLabel: 'Tự luyện câu yếu',
        actionTarget: 'insights',
      });
    } else if (flag.id === 'flag_slow_part5' && result.pillars.cbtSkillsPillar.part5AvgSeconds !== null) {
      pushUnique({
        id: 'action_slow_part5',
        title: `Tăng tốc Part 5 từ ${result.pillars.cbtSkillsPillar.part5AvgSeconds}s xuống ≤ 32s/câu`,
        detail: 'Ôn lại các câu Part 5 đã sai để nhận diện cấu trúc trong 15–25 giây.',
        ctaLabel: 'Tự luyện câu yếu',
        actionTarget: 'insights',
      });
    }
  }

  // 2. Lấy tiếp các tiêu chí chưa đạt trong nextGateChecklist (chống trùng lặp Part 5)
  const hasPart5Action = seenIds.has('action_slow_part5');
  const hasLuckyAction = seenIds.has('action_lucky_guess');
  for (const item of result.nextGateChecklist) {
    if (item.passed || !item.actionTarget) continue;
    const lblLower = item.studentLabel.toLowerCase();
    if (hasPart5Action && (lblLower.includes('part 5') || item.id.includes('p5'))) {
      continue;
    }
    if (hasLuckyAction && (lblLower.includes('khoanh đại') || item.id.includes('lucky'))) {
      continue;
    }
    const target: StudentActionStep['actionTarget'] =
      item.actionTarget === 'srs' ||
      item.actionTarget === 'arcade' ||
      item.actionTarget === 'reading' ||
      item.actionTarget === 'insights'
        ? item.actionTarget
        : item.actionTarget === 'vocab'
        ? 'srs'
        : 'insights';

    const ctaMap: Record<StudentActionStep['actionTarget'], string> = {
      srs: 'Ôn SRS ngay',
      arcade: 'Chơi Gravity',
      insights: 'Tự luyện câu yếu',
      reading: 'Đọc sách ngay',
    };

    pushUnique({
      id: `gate_${item.id}`,
      title: item.studentLabel,
      detail: `Hiện tại: ${item.currentText} · Mục tiêu: ${item.targetText}`,
      ctaLabel: ctaMap[target],
      actionTarget: target,
    });
  }

  // 3. Fallback nhẹ nếu học sinh đã gần hoàn tất hết checklist nhưng còn từ vựng/sách
  if (steps.length === 0 && result.summary.vocab_habit_summary.approved_total > 0) {
    pushUnique({
      id: 'action_keep_momentum',
      title: 'Duy trì nhịp học từ vựng & Game phản xạ',
      detail: 'Làm 1 lượt SRS hoặc 1 ván Gravity hôm nay để giữ vững phong độ.',
      ctaLabel: 'Chơi Gravity',
      actionTarget: 'arcade',
    });
  }

  return steps.slice(0, 3);
}

/**
 * Tạo đoạn tổng hợp dữ liệu StudentProgressSummary trực tiếp từ WorkspaceSnapshot (phía Giáo viên & DemoStore).
 * Đảm bảo logic đồng nhất 100% với RPC `get_student_progress_summary` trên PostgreSQL.
 */
export function buildStudentProgressSummaryFromWorkspace(
  workspace: WorkspaceSnapshot,
  studentId: string
): StudentProgressSummary | null {
  const student = workspace.students.find((s) => s.id === studentId);
  if (!student) return null;

  // Checkpoints chính thức từ bảng student_score_checkpoints; fallback mượt từ workspace.checkpoints cũ nếu chưa có
  const officialCheckpoints = (workspace.studentScoreCheckpoints ?? []).filter(
    (cp) => cp.student_id === studentId
  );
  const bridgedLegacyCheckpoints: StudentScoreCheckpointRecord[] =
    officialCheckpoints.length > 0
      ? officialCheckpoints
      : (workspace.checkpoints ?? [])
          .filter((cp) => cp.student_id === studentId)
          .map((cp) => {
            const lowerLabel = (cp.label || '').toLowerCase();
            const isFull = lowerLabel.includes('full');
            const isHalf = lowerLabel.includes('half');
            const isBaseline = lowerLabel.includes('baseline') || lowerLabel.includes('đầu vào');
            return {
              id: cp.id,
              student_id: cp.student_id,
              checkpoint_type: isFull ? 'full_test' : isHalf ? 'half_test' : isBaseline ? 'baseline' : 'mini_test',
              session_number: null,
              title: cp.label,
              listening_score: cp.listening,
              reading_score: cp.reading,
              total_score: cp.listening + cp.reading,
              lucky_guess_rate: null,
              is_official_full_test: isFull,
              note: cp.note ?? null,
              recorded_at: cp.recorded_at,
            };
          });

  const studentSubs = [...workspace.submissions]
    .filter((sub) => sub.student_id === studentId)
    .sort((a, b) => (b.submitted_at || '').localeCompare(a.submitted_at || ''));

  const questionById = new Map(workspace.questions.map((q) => [q.id, q]));
  const studentSubIds = new Set(studentSubs.map((s) => s.id));
  const studentAnswers = workspace.submissionAnswers.filter((ans) =>
    studentSubIds.has(ans.submission_id)
  );

  const partBuckets = new Map<
    ToeicPart,
    {
      answered: number;
      rawCorrect: number;
      realCredits: number;
      luckyCount: number;
      timeSum: number;
      timeCount: number;
    }
  >();

  let p5SecondsSum = 0;
  let p5SecondsCount = 0;
  let p5QuestionCount = 0;
  let p7SecondsSum = 0;
  let p7SecondsCount = 0;
  let globalLuckyCount = 0;

  for (const ans of studentAnswers) {
    const q = questionById.get(ans.question_id);
    if (!q || q.part < 1 || q.part > 7) continue;

    const bucket = partBuckets.get(q.part) ?? {
      answered: 0,
      rawCorrect: 0,
      realCredits: 0,
      luckyCount: 0,
      timeSum: 0,
      timeCount: 0,
    };

    bucket.answered += 1;
    if (ans.is_correct) {
      bucket.rawCorrect += 1;
      bucket.realCredits += ans.is_lucky_guess ? 0.5 : 1;
    }
    if (ans.is_lucky_guess) {
      bucket.luckyCount += 1;
      globalLuckyCount += 1;
    }
    if (typeof ans.time_spent_seconds === 'number' && Number.isFinite(ans.time_spent_seconds) && ans.time_spent_seconds >= 0) {
      bucket.timeSum += ans.time_spent_seconds;
      bucket.timeCount += 1;
      if (q.part === 5) {
        p5SecondsSum += ans.time_spent_seconds;
        p5SecondsCount += 1;
      } else if (q.part === 7) {
        p7SecondsSum += ans.time_spent_seconds;
        p7SecondsCount += 1;
      }
    }
    if (q.part === 5) p5QuestionCount += 1;
    partBuckets.set(q.part, bucket);
  }

  const partsObj: Partial<Record<string, ProgressPartMetric>> = {};
  for (const [part, b] of partBuckets.entries()) {
    partsObj[String(part)] = {
      part,
      answered: b.answered,
      raw_correct: b.rawCorrect,
      real_correct_credits: round2(b.realCredits),
      lucky_guess_count: b.luckyCount,
      raw_accuracy: b.answered > 0 ? round2((b.rawCorrect / b.answered) * 100) : 0,
      real_accuracy: b.answered > 0 ? round2((b.realCredits / b.answered) * 100) : 0,
      avg_seconds: b.timeCount > 0 ? round2(b.timeSum / b.timeCount) : null,
    };
  }

  const recent3SubIds = new Set(studentSubs.slice(0, 3).map((s) => s.id));
  const recent3Answers = studentAnswers.filter((a) => recent3SubIds.has(a.submission_id));
  const recentLuckyCount = recent3Answers.filter((a) => a.is_lucky_guess).length;
  const recentLuckyRate =
    recent3Answers.length > 0 ? round2((recentLuckyCount / recent3Answers.length) * 100) : 0;

  const nowMs = Date.now();
  const fourteenDaysAgoMs = nowMs - 14 * 24 * 60 * 60 * 1000;
  const submissionsLast14Days = studentSubs.filter((s) => {
    const t = Date.parse(s.submitted_at);
    return Number.isFinite(t) && t >= fourteenDaysAgoMs;
  }).length;

  const recomputed = recomputeAllStudentTagMastery(
    studentId,
    workspace.studentTagAttempts ?? [],
    workspace.errorBank,
    workspace.studentTagMastery ?? []
  );
  const studentErrors = recomputed.updatedErrorBank.filter((e) => e.student_id === studentId);
  const resolvedErrors = studentErrors.filter((e) => e.status === 'resolved').length;
  const relapsedErrors = studentErrors.filter((e) => e.status === 'relapsed').length;
  const masteredErrors = studentErrors.filter((e) => e.status === 'mastered').length;
  const activeErrors = studentErrors.filter(
    (e) => e.status === 'new' || e.status === 'reviewing' || e.status === 'relapsed'
  ).length;
  const verifiedErrors = studentErrors.filter((e) => Boolean(e.tag_verified)).length;
  const repeatErrors = studentErrors.filter((e) => (e.wrong_count ?? 1) >= 2).length;
  const totalTrackedTags = recomputed.tagMasteries.length;
  const transferMasteredTagsCount = recomputed.tagMasteries.filter(
    (m) => m.status === 'mastered'
  ).length;
  const relapsedTagsCount = recomputed.tagMasteries.filter(
    (m) => m.status === 'relapsed'
  ).length;

  const studentVocab = workspace.vocabCards.filter(
    (c) => c.student_id === studentId && (c.status ?? 'approved') === 'approved'
  );
  const masteredVocab = studentVocab.filter((c) => c.mastery_level >= 2).length;
  const overdueSrs = studentVocab.filter((c) => {
    const t = Date.parse(c.next_review_at);
    return Number.isFinite(t) && t <= nowMs;
  }).length;

  const gravityGames = (workspace.vocabGameSessions ?? [])
    .filter((g) => g.student_id === studentId && g.game_type === 'gravity')
    .sort((a, b) => (b.played_at || '').localeCompare(a.played_at || ''));
  const gravityWithAcc = gravityGames.filter(
    (g) => g.accuracy !== null && g.accuracy !== undefined && Number.isFinite(Number(g.accuracy))
  );
  const latest3Gravity = gravityWithAcc.slice(0, 3);
  const gravityRecentAccuracy =
    latest3Gravity.length > 0
      ? round2(
          latest3Gravity.reduce((acc, g) => acc + (normalizeGravityAccuracy(g.accuracy) ?? 0), 0) /
            latest3Gravity.length
        )
      : null;

  const assignedBooks = (workspace.readingBooks ?? []).filter((b) => {
    if (b.status !== 'published') return false;
    const assignedIds = b.assigned_student_ids ?? [];
    return assignedIds.length === 0 || assignedIds.includes(studentId);
  });
  const assignedBookIds = new Set(assignedBooks.map((b) => b.id));
  const assignedSections = (workspace.readingSections ?? []).filter((sec) =>
    assignedBookIds.has(sec.book_id)
  );
  const assignedSectionIds = new Set(assignedSections.map((sec) => sec.id));
  const completedReadingSectionIds = new Set(
    (workspace.readingSubmissions ?? [])
      .filter(
        (rs) =>
          rs.student_id === studentId &&
          assignedSectionIds.has(rs.section_id) &&
          (rs.status === 'submitted' || rs.status === 'reviewed')
      )
      .map((rs) => rs.section_id)
  );

  return normalizeStudentProgressSummary({
    student_profile: {
      id: student.id,
      name: student.name,
      baseline_listening: student.baseline_listening ?? DEFAULT_ROADMAP_CONFIG.baseline_listening,
      baseline_reading: student.baseline_reading ?? DEFAULT_ROADMAP_CONFIG.baseline_reading,
      current_listening: student.current_listening,
      current_reading: student.current_reading,
      target_score: student.target_score || DEFAULT_ROADMAP_CONFIG.target_score,
      buffer_target_score:
        student.buffer_target_score ?? (student.target_score || DEFAULT_ROADMAP_CONFIG.target_score) + 50,
      target_listening: student.target_listening ?? DEFAULT_ROADMAP_CONFIG.target_listening,
      target_reading: student.target_reading ?? DEFAULT_ROADMAP_CONFIG.target_reading,
      completed_sessions: student.completed_sessions ?? 0,
      total_sessions: student.total_sessions ?? DEFAULT_ROADMAP_CONFIG.total_sessions,
      vocab_goal_count: student.vocab_goal_count ?? DEFAULT_ROADMAP_CONFIG.vocab_goal_count,
    },
    checkpoints: bridgedLegacyCheckpoints,
    cbt_metrics: {
      parts: partsObj,
      part5_avg_seconds: p5SecondsCount > 0 ? round2(p5SecondsSum / p5SecondsCount) : null,
      part5_question_count: p5QuestionCount,
      part7_avg_seconds: p7SecondsCount > 0 ? round2(p7SecondsSum / p7SecondsCount) : null,
      total_answered_questions: studentAnswers.length,
      total_submissions: studentSubs.length,
      global_lucky_guess_rate:
        studentAnswers.length > 0 ? round2((globalLuckyCount / studentAnswers.length) * 100) : 0,
      recent_lucky_guess_rate: recentLuckyRate,
      last_submission_at: studentSubs[0]?.submitted_at ?? null,
      submissions_last_14_days: submissionsLast14Days,
    },
    error_bank_summary: {
      total_errors: studentErrors.length,
      mastered_count: masteredErrors,
      resolved_count: resolvedErrors,
      relapsed_count: relapsedErrors,
      active_count: activeErrors,
      verified_count: verifiedErrors,
      repeat_error_count: repeatErrors,
      total_tracked_tags: totalTrackedTags,
      transfer_mastered_tags_count: transferMasteredTagsCount,
      relapsed_tags_count: relapsedTagsCount,
      tag_mastery_list: recomputed.tagMasteries,
    },
    vocab_habit_summary: {
      approved_total: studentVocab.length,
      mastered_vocab_count: masteredVocab,
      overdue_srs_count: overdueSrs,
      gravity_recent_accuracy: gravityRecentAccuracy,
      gravity_games_count: gravityGames.length,
    },
    reading_habit_summary: {
      total_assigned_sections: assignedSections.length,
      completed_sections_count: completedReadingSectionIds.size,
    },
  });
}

/**
 * Tạo tin nhắn gọn gửi phụ huynh/học sinh qua Zalo.
 */
export function buildMilestoneZaloSummary(result: ProgressCalculationResult): string {
  const { summary, totalPercent, pillars, currentMilestone, nextMilestone, redFlags } = result;
  const p = summary.student_profile;
  const nextStep = pickStudentNextActions(result)[0];

  const lines: string[] = [
    `[CẬP NHẬT LỘ TRÌNH TOEIC · ${p.name.toUpperCase()}]`,
    `• Tiến độ tổng: ${totalPercent.toFixed(1)}% (${currentMilestone.title})`,
    `• Số buổi đã học: Buổi ${p.completed_sessions}/${p.total_sessions}`,
    `• Điểm quy đổi: ${pillars.scorePillar.effectiveScore}đ / Mục tiêu ${p.target_score}đ (Vùng đệm ${p.buffer_target_score}đ)`,
    `• Chi tiết 4 trụ cột:`,
    `  1) Điểm quy đổi: ${pillars.scorePillar.score.toFixed(1)}/40%`,
    `  2) Tốc độ & Kỹ năng CBT: ${pillars.cbtSkillsPillar.score.toFixed(1)}/25%`,
    `  3) Dọn Kho Câu yếu (3 tầng): ${pillars.errorBankPillar.score.toFixed(1)}/20% (Cũ: ${pillars.errorBankPillar.resolvedSubScore.toFixed(1)}/5% · Chuyển giao mới: ${pillars.errorBankPillar.transferMasteredSubScore.toFixed(1)}/15% · ${pillars.errorBankPillar.rawMasteredRatio})`,
    `  4) Thói quen tự học: ${pillars.habitsPillar.score.toFixed(1)}/15% (${pillars.habitsPillar.masteredVocabCount}/${pillars.habitsPillar.vocabGoalCount} từ SRS)`,
  ];

  if (redFlags.length > 0) {
    lines.push(`• Lưu ý cần gỡ: ${redFlags.map((f) => f.teacherMessage).join(' | ')}`);
  }

  if (nextMilestone) {
    lines.push(`• Đích tuần tới (${nextMilestone.shortName}): ${nextStep ? nextStep.title : nextMilestone.studentFriendlySummary}`);
  } else {
    lines.push('• Trạng thái: Đã hoàn thành toàn bộ lộ trình 100%!');
  }

  return lines.join('\n');
}

/**
 * Tạo block Markdown "Tiến độ Lộ trình (0% → 100%)" nhúng đầu Báo cáo Soạn Giáo án AI.
 */
export function buildMilestoneMarkdownSection(result: ProgressCalculationResult): string {
  const { summary, totalPercent, pillars, currentMilestone, nextMilestone, redFlags, isMilestoneHeld, antiPrematureCapActive, antiPrematureCapMessage } =
    result;
  const p = summary.student_profile;

  const lines: string[] = [
    `## Tiến độ Lộ trình (0% → 100%)`,
    `- **Tiến độ tổng:** **${totalPercent.toFixed(1)}%** ${isMilestoneHeld ? '(Đang giữ mốc · Cần gỡ cờ đỏ)' : ''}`,
    `- **Cột mốc hiện tại:** ${currentMilestone.title} (${currentMilestone.thresholdPercent}%) → **Kế tiếp:** ${
      nextMilestone ? `${nextMilestone.title} (${nextMilestone.thresholdPercent}%)` : 'Đã hoàn tất Mốc 5 (100%)'
    }`,
    `- **Tiến trình buổi học:** Buổi ${p.completed_sessions}/${p.total_sessions} | **Điểm quy đổi:** ${pillars.scorePillar.effectiveScore}đ / Mục tiêu ${p.target_score}đ (Vùng đệm ${p.buffer_target_score}đ)`,
    `- **Chi tiết 4 trụ cột:**`,
    `  - Điểm quy đổi: **${pillars.scorePillar.score.toFixed(1)} / 40%** (${pillars.scorePillar.effectiveSourceLabel})`,
    `  - Tốc độ & Kỹ năng CBT: **${pillars.cbtSkillsPillar.score.toFixed(1)} / 25%** (Part 5 TB: ${
      pillars.cbtSkillsPillar.part5AvgSeconds !== null ? `${pillars.cbtSkillsPillar.part5AvgSeconds}s` : 'N/A'
    }, Khoanh đại: ${pillars.cbtSkillsPillar.globalLuckyGuessRate}%)`,
    `  - Dọn Error Bank (3 tầng): **${pillars.errorBankPillar.score.toFixed(1)} / 20%** (Sửa câu cũ: ${pillars.errorBankPillar.resolvedSubScore.toFixed(1)}/5% · Làm chủ câu mới: ${pillars.errorBankPillar.transferMasteredSubScore.toFixed(1)}/15% · ${pillars.errorBankPillar.rawMasteredRatio})`,
    `  - Thói quen tự học: **${pillars.habitsPillar.score.toFixed(1)} / 15%** (SRS mức ≥2: ${
      pillars.habitsPillar.masteredVocabCount
    }/${pillars.habitsPillar.vocabGoalCount}, Gravity TB: ${
      pillars.habitsPillar.gravityRecentAccuracy !== null ? `${pillars.habitsPillar.gravityRecentAccuracy}%` : 'Chưa chơi'
    }, Đọc mở rộng: ${pillars.habitsPillar.readingCompletedSections}/${pillars.habitsPillar.readingTotalSections})`,
  ];

  if (antiPrematureCapActive && antiPrematureCapMessage) {
    lines.push(`- **Chốt chặn tốt nghiệp 100%:** ${antiPrematureCapMessage}`);
  }

  if (redFlags.length > 0) {
    lines.push(`- **Cờ đỏ đang kích hoạt (${redFlags.length}):**`);
    for (const flag of redFlags) {
      lines.push(`  - [${flag.severity === 'blocking' ? 'CHẶN MỐC' : 'CẢNH BÁO'}] ${flag.title}: ${flag.teacherMessage}`);
    }
  } else {
    lines.push(`- **Cờ đỏ đang kích hoạt:** Không có.`);
  }

  return lines.join('\n');
}

export interface MultiTrackProgressInput {
  track: 'toeic' | 'ielts' | 'thptqg';
  summary: StudentProgressSummary;
  ielts?: {
    baselineBand: number;
    currentBand: number;
    targetBand: number;
    listeningBand?: number | null;
    readingBand?: number | null;
    writingBand?: number | null;
    speakingBand?: number | null;
    writingCompletedCount?: number;
    speakingCompletedCount?: number;
  };
  thptqg?: {
    baselineScore: number;
    currentScore: number;
    targetScore: number;
    clinicCompletedCount?: number;
    recentExamAccuracyPct?: number | null;
  };
}

export interface MultiTrackProgressResult {
  track: 'toeic' | 'ielts' | 'thptqg';
  totalPercent: number;
  scorePillarPercent: number;
  skillsPillarPercent: number;
  remediationPillarPercent: number;
  habitsPillarPercent: number;
  headline: string;
  redFlags: MilestoneRedFlag[];
  toeicDetail?: ProgressCalculationResult;
}

/**
 * Multi-track progress engine:
 * - `'toeic'` delegates 100% to `calculateStudentProgress` (zero drift from existing TOEIC tests).
 * - `'ielts'` evaluates 4-skill Band progression (L/R/W/S) + writing/speaking output + SRS/Reading habits.
 * - `'thptqg'` evaluates 0–10 scale progression + grammar/clinic accuracy + Transfer Mastery + habits.
 */
export function calculateMultiTrackProgress(
  input: MultiTrackProgressInput
): MultiTrackProgressResult {
  if (input.track === 'toeic') {
    const toeic = calculateStudentProgress(input.summary);
    return {
      track: 'toeic',
      totalPercent: toeic.totalPercent,
      scorePillarPercent: toeic.pillars.scorePillar.score,
      skillsPillarPercent: toeic.pillars.cbtSkillsPillar.score,
      remediationPillarPercent: toeic.pillars.errorBankPillar.score,
      habitsPillarPercent: toeic.pillars.habitsPillar.score,
      headline: `TOEIC ${toeic.pillars.scorePillar.effectiveScore}/${toeic.summary.student_profile.target_score}`,
      redFlags: toeic.redFlags,
      toeicDetail: toeic,
    };
  }

  const base = calculateStudentProgress(input.summary);
  const redFlags: MilestoneRedFlag[] = base.redFlags.filter(
    (flag) => flag.id !== 'flag_slow_part5'
  );

  if (input.track === 'ielts') {
    const cfg = input.ielts ?? { baselineBand: 4.5, currentBand: 5.0, targetBand: 6.5 };
    const span = Math.max(0.5, cfg.targetBand - cfg.baselineBand);
    const scorePillarPercent = round2(clamp(((cfg.currentBand - cfg.baselineBand) / span) * 40, 0, 40));

    const skillBands = [cfg.listeningBand, cfg.readingBand, cfg.writingBand, cfg.speakingBand].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
    );
    const avgSkillRatio =
      skillBands.length > 0
        ? clamp(skillBands.reduce((s, v) => s + v, 0) / skillBands.length / Math.max(1, cfg.targetBand), 0, 1)
        : clamp(cfg.currentBand / Math.max(1, cfg.targetBand), 0, 1);
    const outputBonus = clamp(
      (((cfg.writingCompletedCount ?? 0) + (cfg.speakingCompletedCount ?? 0)) / 8) * 5,
      0,
      5
    );
    const skillsPillarPercent = round2(clamp(avgSkillRatio * 20 + outputBonus, 0, 25));
    const remediationPillarPercent = base.pillars.errorBankPillar.score;
    const habitsPillarPercent = base.pillars.habitsPillar.score;

    if (
      skillBands.length >= 2 &&
      Math.max(...skillBands) - Math.min(...skillBands) >= 1.5
    ) {
      redFlags.push({
        id: 'flag_ielts_skill_imbalance',
        severity: 'warning',
        title: 'Lệch kỹ năng IELTS ≥ 1.5 Band',
        teacherMessage: 'Chênh lệch giữa kỹ năng cao nhất và thấp nhất đang ≥ 1.5 Band — cần ưu tiên kéo kỹ năng yếu.',
        studentMessage: 'Các kỹ năng IELTS đang chênh nhau hơi nhiều — mình ưu tiên bù kỹ năng yếu nhất tuần này nhé.',
        actionLabel: 'Xem phân tích kỹ năng',
        actionTarget: 'insights',
      });
    }

    return {
      track: 'ielts',
      totalPercent: round1(
        clamp(scorePillarPercent + skillsPillarPercent + remediationPillarPercent + habitsPillarPercent, 0, 100)
      ),
      scorePillarPercent,
      skillsPillarPercent,
      remediationPillarPercent,
      habitsPillarPercent,
      headline: `IELTS Band ${cfg.currentBand.toFixed(1)} / ${cfg.targetBand.toFixed(1)}`,
      redFlags,
    };
  }

  // THPTQG (0.00 - 10.00 scale)
  const cfg = input.thptqg ?? { baselineScore: 5.5, currentScore: 6.5, targetScore: 8.5 };
  const span = Math.max(0.5, cfg.targetScore - cfg.baselineScore);
  const scorePillarPercent = round2(clamp(((cfg.currentScore - cfg.baselineScore) / span) * 40, 0, 40));
  const examAccNorm =
    typeof cfg.recentExamAccuracyPct === 'number'
      ? clamp(cfg.recentExamAccuracyPct / 100, 0, 1)
      : clamp(cfg.currentScore / 10, 0, 1);
  const clinicBonus = clamp(((cfg.clinicCompletedCount ?? 0) / 6) * 7, 0, 7);
  const skillsPillarPercent = round2(clamp(examAccNorm * 18 + clinicBonus, 0, 25));
  const remediationPillarPercent = base.pillars.errorBankPillar.score;
  const habitsPillarPercent = base.pillars.habitsPillar.score;

  return {
    track: 'thptqg',
    totalPercent: round1(
      clamp(scorePillarPercent + skillsPillarPercent + remediationPillarPercent + habitsPillarPercent, 0, 100)
    ),
    scorePillarPercent,
    skillsPillarPercent,
    remediationPillarPercent,
    habitsPillarPercent,
    headline: `THPTQG ${cfg.currentScore.toFixed(2)} / ${cfg.targetScore.toFixed(2)}`,
    redFlags,
  };
}

export { MILESTONE_IDS };
