import type { MilestoneDefinition, MilestoneId, StudentProgressSummary } from '../types';

export const DEFAULT_ROADMAP_CONFIG = {
  baseline_listening: 300,
  baseline_reading: 160,
  target_score: 600,
  buffer_target_score: 650,
  target_listening: 395,
  target_reading: 255,
  completed_sessions: 0,
  total_sessions: 30,
  vocab_goal_count: 200,
} as const;

export const MILESTONE_IDS: MilestoneId[] = ['M0', 'M1', 'M2', 'M3', 'M4', 'M5'];

export const MILESTONE_THRESHOLDS: Record<MilestoneId, number> = {
  M0: 0,
  M1: 20,
  M2: 45,
  M3: 70,
  M4: 90,
  M5: 100,
};

export const ANTI_PREMATURE_MAX_PERCENT = 94;

function roundToNearest5(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(10, Math.round(value / 5) * 5);
}

/**
 * Xây dựng 6 cột mốc (M0 -> M5) dựa trên hồ sơ mục tiêu riêng của từng học sinh.
 * Khi thông số khớp hồ sơ chuẩn (460 / 600 / 650 / 30 buổi), giữ chính xác mốc điểm theo đặc tả.
 */
export function buildMilestoneDefinitions(
  profile: StudentProgressSummary['student_profile']
): MilestoneDefinition[] {
  const baselineL = Number.isFinite(profile.baseline_listening)
    ? profile.baseline_listening
    : DEFAULT_ROADMAP_CONFIG.baseline_listening;
  const baselineR = Number.isFinite(profile.baseline_reading)
    ? profile.baseline_reading
    : DEFAULT_ROADMAP_CONFIG.baseline_reading;
  const baselineTotal = baselineL + baselineR;

  const target = Number.isFinite(profile.target_score) && profile.target_score > 0
    ? profile.target_score
    : DEFAULT_ROADMAP_CONFIG.target_score;
  const buffer = Number.isFinite(profile.buffer_target_score) && profile.buffer_target_score > 0
    ? profile.buffer_target_score
    : target + 50;
  const totalSessions = Math.max(1, Math.round(profile.total_sessions || DEFAULT_ROADMAP_CONFIG.total_sessions));
  const vocabGoal = Math.max(50, Math.round(profile.vocab_goal_count || DEFAULT_ROADMAP_CONFIG.vocab_goal_count));

  const targetL = Number.isFinite(profile.target_listening) && profile.target_listening > 0
    ? profile.target_listening
    : Math.min(495, Math.max(baselineL + 30, Math.round(buffer * 0.61)));
  const targetR = Number.isFinite(profile.target_reading) && profile.target_reading > 0
    ? profile.target_reading
    : Math.min(495, Math.max(baselineR + 20, buffer - targetL));

  const isStandardProfile =
    baselineTotal === 460 && target === 600 && buffer === 650 && totalSessions === 30;

  const s1 = Math.max(1, Math.round(totalSessions * 0.2));
  const s2 = Math.max(s1 + 1, Math.round(totalSessions * 0.4));
  const s3 = Math.max(s2 + 1, Math.round(totalSessions * 0.7));
  const s4 = Math.max(s3 + 1, Math.round(totalSessions * 0.9));

  const lerpScore = (ratio: number) => roundToNearest5(baselineTotal + (buffer - baselineTotal) * ratio);
  const lerpL = (ratio: number) => roundToNearest5(baselineL + (targetL - baselineL) * ratio);
  const lerpR = (ratio: number) => roundToNearest5(baselineR + (targetR - baselineR) * ratio);

  const m1Min = isStandardProfile ? 505 : Math.max(baselineTotal, lerpScore(0.24));
  const m1Max = isStandardProfile ? 515 : m1Min + 10;
  const m2Min = isStandardProfile ? 550 : Math.max(m1Max, lerpScore(0.47));
  const m2Max = isStandardProfile ? 565 : m2Min + 15;
  const m3Min = isStandardProfile ? 600 : target;
  const m3Max = isStandardProfile ? 615 : m3Min + 15;
  const m4Min = isStandardProfile ? 635 : Math.max(m3Max, buffer - 15);
  const m4Max = isStandardProfile ? 645 : buffer - 5;
  const m5Min = buffer;
  const m5Max = buffer + 10;

  const m1L = isStandardProfile ? 320 : lerpL(0.21);
  const m1R = isStandardProfile ? 190 : lerpR(0.31);
  const m2L = isStandardProfile ? 345 : lerpL(0.47);
  const m2R = isStandardProfile ? 210 : lerpR(0.52);
  const m3L = isStandardProfile ? 375 : lerpL(0.79);
  const m3R = isStandardProfile ? 235 : lerpR(0.79);
  const m4L = isStandardProfile ? 390 : lerpL(0.95);
  const m4R = isStandardProfile ? 250 : lerpR(0.95);
  const m5L = isStandardProfile ? 395 : targetL;
  const m5R = isStandardProfile ? 260 : targetR;

  const srsM2Target = Math.min(vocabGoal, Math.max(25, Math.round(vocabGoal * 0.4)));

  return [
    {
      id: 'M0',
      shortName: 'Mốc 0 · Xuất phát',
      title: 'Mốc 0 · Xuất phát',
      thresholdPercent: MILESTONE_THRESHOLDS.M0,
      suggestedSessionLabel: 'Buổi 1',
      suggestedSessionNumber: 1,
      scoreRangeLabel: `${baselineTotal}đ (${baselineL} / ${baselineR})`,
      targetScoreMin: baselineTotal,
      targetScoreMax: baselineTotal,
      targetListening: baselineL,
      targetReading: baselineR,
      breakthroughSummary: 'Chẩn đoán hành vi CBT & chốt kho lỗi nền',
      studentFriendlySummary: 'Khởi động lộ trình & ghi nhận điểm xuất phát',
    },
    {
      id: 'M1',
      shortName: 'Mốc 1 · Vá thói quen',
      title: 'Mốc 1 · Vá thói quen sai',
      thresholdPercent: MILESTONE_THRESHOLDS.M1,
      suggestedSessionLabel: `Hết Tuần 2 (Buổi ${s1})`,
      suggestedSessionNumber: s1,
      scoreRangeLabel: `${m1Min}–${m1Max}đ (${m1L} / ${m1R})`,
      targetScoreMin: m1Min,
      targetScoreMax: m1Max,
      targetListening: m1L,
      targetReading: m1R,
      breakthroughSummary:
        'Cắt lỗi chọn đuôi -ed, bỏ khoanh vội (A) Part 7, hết chọn Yes/No câu "or" Part 2, Gravity ≥ 75%',
      studentFriendlySummary: 'Vá lỗi phản xạ nhanh & tăng độ chính xác Game từ vựng ≥ 75%',
    },
    {
      id: 'M2',
      shortName: 'Mốc 2 · Tăng tốc',
      title: 'Mốc 2 · Tăng tốc & Nền tảng',
      thresholdPercent: MILESTONE_THRESHOLDS.M2,
      suggestedSessionLabel: `Hết Tuần 4 (Buổi ${s2})`,
      suggestedSessionNumber: s2,
      scoreRangeLabel: `${m2Min}–${m2Max}đ (${m2L} / ${m2R})`,
      targetScoreMin: m2Min,
      targetScoreMax: m2Max,
      targetListening: m2L,
      targetReading: m2R,
      breakthroughSummary: `Part 5 ≤ 28s/câu (≥70% thực), Part 3 ≥ 68%, Đoạn đơn Part 7 ≥ 65%, ≥${srsM2Target} thẻ SRS mức ≥2`,
      studentFriendlySummary: `Tăng tốc Part 5 ≤ 28s/câu & vững ${srsM2Target}+ thẻ từ vựng SRS`,
    },
    {
      id: 'M3',
      shortName: `Mốc 3 · Đạt ${m3Min}+`,
      title: 'Mốc 3 · Chạm ngưỡng mục tiêu',
      thresholdPercent: MILESTONE_THRESHOLDS.M3,
      suggestedSessionLabel: `Hết Tuần 7 (Buổi ${s3})`,
      suggestedSessionNumber: s3,
      scoreRangeLabel: `${m3Min}–${m3Max}đ (${m3L} / ${m3R})`,
      targetScoreMin: m3Min,
      targetScoreMax: m3Max,
      targetListening: m3L,
      targetReading: m3R,
      breakthroughSummary: `Chạm ${m3Min}+ ở Full Test 200 câu lần 1; Part 4 ≥ 68%; hoàn thành 100% sách đọc mở rộng`,
      studentFriendlySummary: `Chạm ngưỡng ${m3Min}+ trong Full Test & hoàn thành 100% sách đọc`,
    },
    {
      id: 'M4',
      shortName: 'Mốc 4 · Vùng đệm',
      title: 'Mốc 4 · Xây vùng đệm an toàn',
      thresholdPercent: MILESTONE_THRESHOLDS.M4,
      suggestedSessionLabel: `Hết Tuần 9 (Buổi ${s4})`,
      suggestedSessionNumber: s4,
      scoreRangeLabel: `${m4Min}–${m4Max}đ (${m4L} / ${m4R})`,
      targetScoreMin: m4Min,
      targetScoreMax: m4Max,
      targetListening: m4L,
      targetReading: m4R,
      breakthroughSummary: `Đạt ≥ ${m4Min}đ ở Full Test lần 2; Part 5 ≤ 25s; dọn ≥ 80% Error Bank (mastered)`,
      studentFriendlySummary: `Chạm vùng đệm ${m4Min}+ & dọn sạch ≥ 80% câu yếu`,
    },
    {
      id: 'M5',
      shortName: `Mốc 5 · Khóa ${m5Min}+`,
      title: 'Mốc 5 · Khóa phong độ thi thật',
      thresholdPercent: MILESTONE_THRESHOLDS.M5,
      suggestedSessionLabel: `Hết Tuần 10 (Buổi ${totalSessions})`,
      suggestedSessionNumber: totalSessions,
      scoreRangeLabel: `${m5Min}–${m5Max}+đ (${m5L} / ${m5R})`,
      targetScoreMin: m5Min,
      targetScoreMax: m5Max,
      targetListening: m5L,
      targetReading: m5R,
      breakthroughSummary: `Đạt ≥ ${m5Min - 5}đ trong 2 Full Test liên tiếp (lệch ≤ 20đ), tỷ lệ khoanh đại ≤ 8%`,
      studentFriendlySummary: `2 bài Full Test liên tiếp ≥ ${m5Min - 5}đ ổn định — sẵn sàng thi thật!`,
    },
  ];
}
