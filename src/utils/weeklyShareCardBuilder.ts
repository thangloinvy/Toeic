import { retests, retentionSummary, sevenDayWindow } from './coaching';
import { getTagLabel, isKnownErrorTagId, normalizeLegacyTag } from '../constants/errorTaxonomy';
import type {
  ErrorTagId,
  QuestionRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
} from '../types';
import type { StudentDiagnosticContextData } from './studentDiagnosticReportBuilder';
import { getAttemptDateKey } from './transferMasteryEngine';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface WeeklyVolumeMetrics {
  completedTasksCount: number;
  answeredQuestionsCount: number;
  vocabReviewedThisWeekCount: number;
  vocabOnScheduleTotal: number;
  activeDaysCount: number;
  streakDays: number;
}

export interface WeeklyProgressMetricsDelta {
  hasPriorWeekBaseline: boolean;
  resolvedAndMasteredCount: number;
  masteredCount: number;
  resolvedCount: number;
  currentAccuracyPct: number | null;
  priorAccuracyPct: number | null;
  currentConfidencePct: number | null;
  priorConfidencePct: number | null;
  currentLuckyGuessRatePct: number | null;
  priorLuckyGuessRatePct: number | null;
  currentPart5AvgSeconds: number | null;
  priorPart5AvgSeconds: number | null;
  part5SpeedGainSeconds: number | null;
}

export interface WeeklyShareCardPayload {
  studentId: string;
  studentName: string;
  classLabel: string;
  targetLabel: string;
  periodLabel: string;
  generatedAtIso: string;
  hasAnyCurrentWeekActivity: boolean;
  volume: WeeklyVolumeMetrics;
  deltas: WeeklyProgressMetricsDelta;
  highlights: string[];
  nextWeekFocus: string[];
  encouragementQuote: string;
  summaryMessageText: string;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function formatShortDateVn(ms: number): string {
  const vnDate = new Date(ms + 7 * 60 * 60 * 1000);
  const d = String(vnDate.getUTCDate()).padStart(2, '0');
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

function formatFullPeriodLabel(weekStartMs: number, nowMs: number): string {
  const vnEnd = new Date(nowMs + 7 * 60 * 60 * 1000);
  return `${formatShortDateVn(weekStartMs)} – ${formatShortDateVn(nowMs)}/${vnEnd.getUTCFullYear()}`;
}

function parseMs(iso?: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function resolveFriendlyTargetLabel(student: StudentRecord): string {
  const tracks = student.active_tracks ?? ['toeic'];
  if (tracks.includes('toeic') && student.target_score > 0) {
    return `Mục tiêu TOEIC ${student.target_score}+`;
  }
  if (tracks.includes('ielts') && student.track_targets?.ielts?.target_overall) {
    return `Mục tiêu IELTS ${student.track_targets.ielts.target_overall.toFixed(1)}`;
  }
  if (tracks.includes('thptqg') && student.track_targets?.thptqg?.target_score) {
    return `Mục tiêu THPTQG ${student.track_targets.thptqg.target_score.toFixed(1)}/10`;
  }
  return student.track_targets?.communication?.target_goal
    ? `Mục tiêu: ${student.track_targets.communication.target_goal}`
    : 'Lộ trình tiếng Anh 1-kèm-1';
}

function toParentFriendlyTagTopic(tagId: string, part: number): string {
  const norm = normalizeLegacyTag(tagId, part);
  const rawLabel = isKnownErrorTagId(norm) ? getTagLabel(norm as ErrorTagId) : '';
  if (!rawLabel) {
    if (part <= 2) return `Phản xạ Nghe hiểu Part ${part}`;
    if (part <= 4) return `Nghe nắm ý chính & từ khóa thay thế Part ${part}`;
    if (part <= 6) return `Ngữ pháp & chọn từ đúng ngữ cảnh Part ${part}`;
    return 'Đọc tìm dẫn chứng chính xác trong bài đọc Part 7';
  }
  // Loại bỏ ghi chú kỹ thuật nội bộ như ngoặc đơn quá dài
  const cleaned = rawLabel.replace(/\([^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim();
  const partScope = part <= 4 ? `Nghe Part ${part}` : `Đọc Part ${part}`;
  return `${partScope}: ${cleaned}`;
}

function computeStreakDays(activeDayKeys: Set<string>, nowMs: number): number {
  let streak = 0;
  for (let offset = 0; offset < 7; offset += 1) {
    const dayKey = getAttemptDateKey(new Date(nowMs - offset * DAY_MS).toISOString());
    if (activeDayKeys.has(dayKey)) {
      streak += 1;
    } else if (offset === 0) {
      // Hôm nay chưa học thì vẫn tính chuỗi tới hôm qua nếu hôm qua có học
      continue;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Tổng hợp dữ liệu 7 ngày gần nhất thành "Thẻ Tổng kết Tuần" bằng ngôn ngữ
 * khích lệ, dễ hiểu, không dùng thuật ngữ kỹ thuật chuyên môn, sẵn sàng gửi cho
 * Học viên & Phụ huynh qua Zalo / Messenger.
 * Tự động xử lý an toàn khi học sinh mới học tuần đầu (chưa có dữ liệu tuần trước).
 */
export function buildWeeklyShareCard(
  student: StudentRecord,
  contextData: StudentDiagnosticContextData,
  options?: { nowIso?: string }
): WeeklyShareCardPayload {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const parsedNow = parseMs(nowIso);
  const nowMs = parsedNow ?? Date.now();
  const currentWeekStartMs = sevenDayWindow(nowMs);
  const priorWeekStartMs = currentWeekStartMs - 7 * DAY_MS;

  const isInCurrentWeek = (iso?: string | null): boolean => {
    const ms = parseMs(iso);
    return ms !== null && ms >= currentWeekStartMs && ms <= nowMs;
  };
  const isInPriorWeek = (iso?: string | null): boolean => {
    const ms = parseMs(iso);
    return ms !== null && ms >= priorWeekStartMs && ms < currentWeekStartMs;
  };

  // Cô lập tuyệt đối dữ liệu theo student.id
  const validOtherIds = new Set(
    (contextData.allStudents ?? [])
      .filter((s) => s.id !== student.id)
      .map((s) => s.id)
  );
  const belongsToStudent = (stuId?: string | null): boolean =>
    Boolean(stuId) && stuId === student.id && !validOtherIds.has(stuId!);

  const studentClassIds = new Set(
    (contextData.classMembers ?? [])
      .filter((m) => belongsToStudent(m.student_id))
      .map((m) => m.class_id)
  );
  const classNames = (contextData.classes ?? [])
    .filter((c) => studentClassIds.has(c.id))
    .map((c) => c.name);
  const classLabel = classNames[0]
    ? /^lớp\s/i.test(classNames[0].trim())
      ? classNames[0].trim()
      : `Lớp ${classNames[0].trim()}`
    : 'Lớp Kèm 1-1';

  const questions = contextData.questions ?? [];
  const questionById = new Map<string, QuestionRecord>(
    questions.map((q) => [q.id, q])
  );

  // 1. Bài nộp CBT trong 2 tuần
  const studentSubmissions = (contextData.submissions ?? []).filter((s) =>
    belongsToStudent(s.student_id)
  );
  const curSubs = studentSubmissions.filter((s) => isInCurrentWeek(s.submitted_at));
  const prevSubs = studentSubmissions.filter((s) => isInPriorWeek(s.submitted_at));

  const subById = new Map<string, SubmissionRecord>(
    studentSubmissions.map((s) => [s.id, s])
  );
  const studentAnswers = (contextData.submissionAnswers ?? []).filter((sa) =>
    subById.has(sa.submission_id)
  );

  const curSubIdSet = new Set(curSubs.map((s) => s.id));
  const prevSubIdSet = new Set(prevSubs.map((s) => s.id));

  const curAnswers = studentAnswers.filter((sa) => curSubIdSet.has(sa.submission_id));
  const prevAnswers = studentAnswers.filter((sa) => prevSubIdSet.has(sa.submission_id));

  // 2. Redo & Reading hoàn thành trong tuần hiện tại
  const curErrorRedos = (contextData.errorRedos ?? []).filter(
    (er) =>
      belongsToStudent(er.student_id) &&
      er.workflow_status === 'completed' &&
      isInCurrentWeek(er.completed_at)
  );
  const curListeningRedos = (contextData.listeningRedos ?? []).filter(
    (lr) =>
      belongsToStudent(lr.task?.student_id) &&
      (lr.task?.workflow_status === 'completed' ||
        Boolean(lr.submission?.submitted_at)) &&
      isInCurrentWeek(lr.submission?.submitted_at)
  );
  const curReadingSubs = (contextData.readingSubmissions ?? []).filter(
    (rs) =>
      belongsToStudent(rs.student_id) &&
      isInCurrentWeek(rs.submitted_at)
  );

  // 3. Từ vựng SRS trong tuần & tổng đang giữ đúng lịch
  const approvedVocabCards = (contextData.vocabCards ?? []).filter(
    (vc) =>
      belongsToStudent(vc.student_id) && (vc.status ?? 'approved') === 'approved'
  );
  const vocabReviewedThisWeek = approvedVocabCards.filter((vc) =>
    isInCurrentWeek(vc.last_reviewed_at)
  );
  const vocabOnScheduleTotal = approvedVocabCards.filter((vc) => {
    const nextMs = parseMs(vc.next_review_at);
    return (
      vc.mastery_level >= 1 &&
      nextMs !== null &&
      nextMs > nowMs - DAY_MS
    );
  }).length;

  // 4. Kho câu yếu & khóa lỗ hổng trong tuần / tổng thể
  const allErrors = (contextData.errorBank ?? []).filter((eb) =>
    belongsToStudent(eb.student_id)
  );
  const masteredCount = allErrors.filter(eb => isInCurrentWeek(eb.mastered_at)).length;
  const resolvedCount = allErrors.filter(eb => isInCurrentWeek(eb.resolved_at)).length;
  const resolvedAndMasteredCount = allErrors.filter(eb =>
    isInCurrentWeek(eb.mastered_at) || isInCurrentWeek(eb.resolved_at)).length;
  // Include last week's corrections whose observation window closed this week.
  const checks = retests(student.id, allErrors, contextData.studentTagAttempts ?? [], nowMs, priorWeekStartMs, questionById)
    .filter(r => r.corrected >= currentWeekStartMs || r.deadline >= currentWeekStartMs &&
      (!r.attempt || Date.parse(r.attempt.created_at) >= currentWeekStartMs));
  const retention = retentionSummary(checks);

  // 5. Số ngày học thực tế trong 7 ngày qua
  const activeDayKeys = new Set<string>();
  const addActivityIso = (iso?: string | null) => {
    if (isInCurrentWeek(iso)) {
      activeDayKeys.add(getAttemptDateKey(iso));
    }
  };
  curSubs.forEach((s) => addActivityIso(s.submitted_at));
  curErrorRedos.forEach((er) => addActivityIso(er.completed_at));
  curListeningRedos.forEach((lr) => addActivityIso(lr.submission?.submitted_at));
  curReadingSubs.forEach((rs) => addActivityIso(rs.submitted_at));
  vocabReviewedThisWeek.forEach((vc) => addActivityIso(vc.last_reviewed_at));
  allErrors.forEach((eb) => {
    addActivityIso(eb.resolved_at);
    addActivityIso(eb.mastered_at);
  });

  const activeDaysCount = Math.min(7, activeDayKeys.size);
  const streakDays = computeStreakDays(activeDayKeys, nowMs);

  // 6. Khối lượng rèn luyện tuần
  const answeredQuestionsFromSubs =
    curAnswers.length > 0
      ? curAnswers.length
      : curSubs.reduce((sum, s) => sum + Math.max(0, s.score_total), 0);
  const answeredQuestionsFromRedos =
    curErrorRedos.reduce((sum, r) => sum + Math.max(0, r.score_total || r.items.length), 0) +
    curListeningRedos.reduce(
      (sum, lr) => sum + Math.max(0, lr.submission?.completed_count ?? 0),
      0
    );
  const answeredQuestionsCount = answeredQuestionsFromSubs + answeredQuestionsFromRedos;

  const completedTasksCount =
    curSubs.length +
    curErrorRedos.length +
    curListeningRedos.length +
    curReadingSubs.length;

  // 7. Chỉ số chất lượng làm bài & so sánh tuần trước (nếu có)
  const computeWindowStats = (
    subs: readonly SubmissionRecord[],
    answers: readonly SubmissionAnswerRecord[]
  ) => {
    let totalQ = answers.length;
    let correctQ = answers.filter((a) => a.is_correct).length;
    if (totalQ === 0 && subs.length > 0) {
      totalQ = subs.reduce((s, r) => s + Math.max(0, r.score_total), 0);
      correctQ = subs.reduce((s, r) => s + Math.max(0, r.score_correct), 0);
    }
    const accuracyPct = totalQ > 0 ? Math.round((correctQ / totalQ) * 100) : null;

    const luckyCount = answers.filter((a) => a.is_lucky_guess).length;
    const luckyRatePct =
      answers.length >= 3 ? round1((luckyCount / answers.length) * 100) : null;
    const confidencePct =
      luckyRatePct !== null ? round1(Math.max(0, 100 - luckyRatePct)) : null;

    const p5Times = answers
      .filter((a) => {
        const q = questionById.get(a.question_id);
        return q?.part === 5 && typeof a.time_spent_seconds === 'number' && a.time_spent_seconds > 0;
      })
      .map((a) => a.time_spent_seconds);
    const part5AvgSeconds =
      p5Times.length >= 3
        ? round1(p5Times.reduce((s, t) => s + t, 0) / p5Times.length)
        : null;

    return {
      totalQ,
      accuracyPct,
      luckyRatePct,
      confidencePct,
      part5AvgSeconds,
    };
  };

  const curStats = computeWindowStats(curSubs, curAnswers);
  const prevStats = computeWindowStats(prevSubs, prevAnswers);
  const hasPriorWeekBaseline = prevSubs.length > 0 || prevAnswers.length > 0;

  const part5SpeedGainSeconds =
    curStats.part5AvgSeconds !== null &&
    prevStats.part5AvgSeconds !== null
      ? round1(prevStats.part5AvgSeconds - curStats.part5AvgSeconds)
      : null;

  // 8. Xây dựng các điểm sáng tiến bộ (tiếng Việt gần gũi, khích lệ, không thuật ngữ)
  const highlights: string[] = [];

  if (retention.total && contextData.studentTagAttempts) {
    highlights.push(retention.tested
      ? `Kiểm tra lại ${retention.tested}/${retention.total} kỹ năng sau trung bình ${retention.meanDays} ngày. Đạt ${retention.passed}/${retention.tested} ở câu mới đầu tiên, không đoán và trong giới hạn thời gian hoặc số lượt nghe.`
      : `Còn ${retention.pending} kỹ năng đã sửa chưa có kết quả kiểm tra bằng câu mới trong 7 ngày.`);
  }
  if (resolvedAndMasteredCount > 0) {
    highlights.push(`Trong tuần, đã sửa ${resolvedCount} câu và đạt mức làm chủ ở ${masteredCount} câu.`);
  }

  if (hasPriorWeekBaseline) {
    if (
      curStats.luckyRatePct !== null &&
      prevStats.luckyRatePct !== null &&
      prevStats.luckyRatePct - curStats.luckyRatePct >= 3
    ) {
      highlights.push(
        `Làm bài chắc chắn hơn rõ rệt — tỷ lệ khoanh đoán mò giảm từ ${prevStats.luckyRatePct}% xuống còn ${curStats.luckyRatePct}%.`
      );
    } else if (curStats.confidencePct !== null && curStats.confidencePct >= 85) {
      highlights.push(
        `Duy trì phong độ làm bài rất chắc tay (${curStats.confidencePct}% câu trả lời có căn cứ rõ ràng, không đoán mò).`
      );
    }

    if (part5SpeedGainSeconds !== null && part5SpeedGainSeconds >= 1) {
      highlights.push(
        `Tốc độ xử lý câu ngữ pháp ngắn nhanh hơn ${part5SpeedGainSeconds} giây/câu (từ ${prevStats.part5AvgSeconds}s xuống ${curStats.part5AvgSeconds}s/câu).`
      );
    }

    if (
      curStats.accuracyPct !== null &&
      prevStats.accuracyPct !== null &&
      curStats.accuracyPct > prevStats.accuracyPct
    ) {
      highlights.push(
        `Độ chính xác chung khi làm bài tăng từ ${prevStats.accuracyPct}% lên ${curStats.accuracyPct}%.`
      );
    }
  } else {
    // Học sinh mới tuần đầu tiên — tuyệt đối không so sánh giả với tuần trước
    if (curStats.accuracyPct !== null) {
      const confidenceTail =
        curStats.confidencePct !== null
          ? ` (${curStats.confidencePct}% câu làm chắc chắn, không khoanh đại)`
          : '';
      highlights.push(
        `Hoàn thành tuần khởi động đầu tiên với tỷ lệ làm đúng ${curStats.accuracyPct}%${confidenceTail}.`
      );
    }
    if (curStats.part5AvgSeconds !== null) {
      highlights.push(
        `Thiết lập nhịp phản xạ câu ngắn tuần đầu ở mức trung bình ${curStats.part5AvgSeconds} giây/câu.`
      );
    }
  }

  if (vocabReviewedThisWeek.length > 0 || vocabOnScheduleTotal > 0) {
    if (vocabReviewedThisWeek.length > 0) {
      highlights.push(
        `Chủ động ôn đều ${vocabReviewedThisWeek.length} thẻ từ vựng trong tuần, nâng tổng số từ nhớ đúng lịch lên ${vocabOnScheduleTotal} từ.`
      );
    } else {
      highlights.push(
        `Đang giữ đúng nhịp ghi nhớ dài hạn cho ${vocabOnScheduleTotal} từ vựng trọng tâm.`
      );
    }
  }

  if (highlights.length === 0) {
    highlights.push(
      'Chưa đủ dữ liệu để so sánh kết quả. Tuần tới, hãy thử một bài ngắn để theo dõi tiến bộ.'
    );
  }

  // 9. 1–2 Trọng tâm tuần tới bằng ngôn ngữ đời thường cho Học viên & Phụ huynh
  const unmasteredErrors = allErrors.filter((eb) => eb.status !== 'mastered' && eb.status !== 'resolved');
  const topicCounts = new Map<string, { label: string; weight: number }>();

  for (const eb of unmasteredErrors) {
    const rawTag = eb.primary_tag ?? eb.error_tags?.[0] ?? '';
    const topicLabel = toParentFriendlyTagTopic(rawTag, eb.part);
    const key = `${eb.part <= 4 ? 'L' : 'R'}::${topicLabel}`;
    const cur = topicCounts.get(key) ?? { label: topicLabel, weight: 0 };
    cur.weight += (eb.status === 'relapsed' ? 3 : 1) * Math.max(1, eb.wrong_count ?? 1);
    topicCounts.set(key, cur);
  }

  const nextWeekFocus: string[] = Array.from(topicCounts.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2)
    .map((item) => item.label);

  const followup = checks.find(r => r.outcome === 'retry') ?? checks.find(r => !r.attempt);
  if (followup && contextData.studentTagAttempts) {
    nextWeekFocus.unshift('Kiểm tra lại bằng câu mới · ' + toParentFriendlyTagTopic(followup.tag, followup.source.part));
    nextWeekFocus.splice(2);
  }
  if (nextWeekFocus.length === 0) {
    nextWeekFocus.push(
      'Duy trì thói quen ôn từ vựng 15 phút/ngày và luyện thêm đề mới để mở rộng vốn câu thực chiến.'
    );
  } else if (nextWeekFocus.length === 1 && approvedVocabCards.length > 0) {
    nextWeekFocus.push(
      'Giữ đều nhịp ôn từ vựng theo chiều nghĩa Việt → tiếng Anh 10 từ mỗi ngày.'
    );
  }

  const hasAnyCurrentWeekActivity =
    completedTasksCount > 0 ||
    answeredQuestionsCount > 0 ||
    vocabReviewedThisWeek.length > 0 ||
    activeDaysCount > 0;

  const periodLabel = formatFullPeriodLabel(currentWeekStartMs, nowMs);
  const targetLabel = resolveFriendlyTargetLabel(student);

  const encouragementQuote =
    activeDaysCount >= 5
      ? 'Sự đều đặn mỗi ngày chính là chìa khóa giúp điểm số bứt phá bền vững!'
      : hasAnyCurrentWeekActivity
        ? 'Mỗi ngày tiến bộ một chút — chỉ cần 15 phút tập trung là đủ tạo khác biệt!'
        : 'Tuần mới bắt đầu thật nhẹ nhàng với 15 phút khởi động mỗi ngày cùng thầy/cô!';

  const correctionSummary = 'Đã sửa ' + resolvedCount + ' câu · Làm chủ ' + masteredCount + ' câu trong tuần.';
  const reportHighlights = [
    ...(resolvedAndMasteredCount ? [] : [correctionSummary]),
    ...highlights.slice(0, 3),
  ];
  const summaryLines = [
    `📊 TỔNG KẾT TUẦN HỌC (${periodLabel})`,
    `👤 Học viên: ${student.name} · ${classLabel} (${targetLabel})`,
    '',
    `📌 Khối lượng rèn luyện tuần qua:`,
    `• Hoàn thành: ${completedTasksCount} bài luyện (${answeredQuestionsCount} câu hỏi)`,
    `• Từ vựng ôn trong tuần: ${vocabReviewedThisWeek.length} từ (${vocabOnScheduleTotal} từ đang giữ đúng lịch)`,
    `• Độ đều đặn: ${activeDaysCount}/7 ngày có học${streakDays > 1 ? ` (chuỗi ${streakDays} ngày liên tiếp)` : ''}`,
    '',
    `✨ Điểm sáng tiến bộ:`,
    ...reportHighlights.map((h) => `• ${h}`),
    '',
    `🎯 Trọng tâm tuần tới (1–2 mục):`,
    ...nextWeekFocus.slice(0, 2).map((f) => `• ${f}`),
    '',
    `💬 ${encouragementQuote}`,
  ];

  return {
    studentId: student.id,
    studentName: student.name,
    classLabel,
    targetLabel,
    periodLabel,
    generatedAtIso: nowIso,
    hasAnyCurrentWeekActivity,
    volume: {
      completedTasksCount,
      answeredQuestionsCount,
      vocabReviewedThisWeekCount: vocabReviewedThisWeek.length,
      vocabOnScheduleTotal,
      activeDaysCount,
      streakDays,
    },
    deltas: {
      hasPriorWeekBaseline,
      resolvedAndMasteredCount,
      masteredCount,
      resolvedCount,
      currentAccuracyPct: curStats.accuracyPct,
      priorAccuracyPct: prevStats.accuracyPct,
      currentConfidencePct: curStats.confidencePct,
      priorConfidencePct: prevStats.confidencePct,
      currentLuckyGuessRatePct: curStats.luckyRatePct,
      priorLuckyGuessRatePct: prevStats.luckyRatePct,
      currentPart5AvgSeconds: curStats.part5AvgSeconds,
      priorPart5AvgSeconds: prevStats.part5AvgSeconds,
      part5SpeedGainSeconds,
    },
    highlights: reportHighlights,
    nextWeekFocus: nextWeekFocus.slice(0, 2),
    encouragementQuote,
    summaryMessageText: summaryLines.join('\n'),
  };
}
