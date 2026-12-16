import {
  ALL_ERROR_TAG_IDS,
  getTagLabel,
  getTagShortLabel,
  isLinguisticTag,
  normalizeAndMigrateLegacyTags,
  normalizeLegacyTag,
} from '../constants/errorTaxonomy';
import {
  AssignmentRecord,
  ErrorBankRecord,
  ErrorTag,
  QuestionRecord,
  ScoreCheckpointRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  ToeicPart,
} from '../types';
import { autoTagErrorQuestion, shouldAutoRefreshListeningDiagnosis } from './errorAutoTagger';
import { formatScaledScoreLabel } from './examScoringEngine';
import { resolveListeningScript } from './listeningScriptParser';
import {
  formatStudentGoalsHeadline,
  resolveStudentActiveTracks,
} from './studentGoalProfile';

export type ExamSkillScope = 'listening_only' | 'reading_only' | 'mixed';

export interface AnalyzedAnswerRow {
  question: QuestionRecord;
  answer: SubmissionAnswerRecord;
  errorItem?: ErrorBankRecord;
  isUnanswered: boolean;
  isSlowPart5: boolean;
  isRushedPart5: boolean;
  isReadingSlow: boolean;
  isReadingRushed: boolean;
  switchedCorrectToWrong: boolean;
  needsReview: boolean;
}

export interface ListeningTrapBucket {
  key: string;
  label: string;
  fullLabel: string;
  count: number;
  pct: number;
  questionIds: string[];
  tone: 'rose' | 'amber' | 'indigo' | 'violet';
}

export interface ReadingTimeComparisonItem {
  key: string;
  label: string;
  fullLabel: string;
  questionCount: number;
  actualSeconds: number;
  targetSeconds: number;
  actualMinutes: number;
  targetMinutes: number;
  overMinutes: number;
  overSeconds: number;
  status: 'on_track' | 'over_target' | 'rushed';
}

export interface PartAccuracyItem {
  part: ToeicPart;
  label: string;
  isListening: boolean;
  correct: number;
  wrong: number;
  total: number;
  percent: number;
}

export interface SubmissionDiagnostics {
  examSkillScope: ExamSkillScope;
  hasListening: boolean;
  hasReading: boolean;
  presentParts: ToeicPart[];
  rows: AnalyzedAnswerRow[];
  redFlags: {
    luckyGuessCorrectRows: AnalyzedAnswerRow[];
    slowPart5Rows: AnalyzedAnswerRow[];
    rushedPart5Rows: AnalyzedAnswerRow[];
    readingSlowRows: AnalyzedAnswerRow[];
    readingRushedRows: AnalyzedAnswerRow[];
    unansweredRows: AnalyzedAnswerRow[];
    maxWrongStreak: {
      length: number;
      rows: AnalyzedAnswerRow[];
    };
    switchedCorrectToWrongRows: AnalyzedAnswerRow[];
    tabSwitchCount: number;
  };
  partAccuracy: PartAccuracyItem[];
  listeningTrapBreakdown: ListeningTrapBucket[];
  readingTotalActualSeconds: number;
  readingTotalTargetSeconds: number;
  timeLogComparison: ReadingTimeComparisonItem[];
  topErrorTags: Array<{ tag: ErrorTag; count: number }>;
}

export function formatSmartDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}p ${rem}s` : `${m}p`;
}

export function analyzeSubmission(
  submission: SubmissionRecord,
  questions: QuestionRecord[],
  answers: SubmissionAnswerRecord[],
  errorBank: ErrorBankRecord[],
  options?: { assignment?: AssignmentRecord | null }
): SubmissionDiagnostics {
  const assignmentTrack = options?.assignment?.track ?? null;
  const answerByQ = new Map(answers.map((a) => [a.question_id, a]));
  const errorByCompositeKey = new Map<string, ErrorBankRecord>();
  const errorByStudentLabelKey = new Map<string, ErrorBankRecord>();
  for (const eb of errorBank) {
    if (eb.student_id !== submission.student_id) continue;
    if (eb.question_id) {
      errorByCompositeKey.set(`${eb.student_id}__${eb.question_id}`, eb);
    } else if (eb.source_label) {
      errorByStudentLabelKey.set(`${eb.student_id}__label__${eb.source_label}`, eb);
    }
  }

  const orderedQuestions = questions.toSorted((a, b) => a.order_index - b.order_index);
  const rows: AnalyzedAnswerRow[] = [];

  for (const q of orderedQuestions) {
    const ans = answerByQ.get(q.id);
    if (!ans) continue;

    const isUnanswered =
      !ans.selected_option &&
      !(ans.text_answer && ans.text_answer.trim().length > 0) &&
      !(ans.multi_selected_options && ans.multi_selected_options.length > 0);

    // Tuyệt đối không tính tốc độ (chậm/vội) cho bài Listening (Part 1–4)
    const isReadingQuestion = q.part >= 5;
    const sec = isReadingQuestion ? Math.max(0, Math.round(ans.time_spent_seconds ?? 0)) : 0;

    const isSlowPart5 = q.part === 5 && sec > 35;
    const isRushedPart5 = q.part === 5 && !isUnanswered && sec > 0 && sec < 5;
    const isReadingSlow =
      isReadingQuestion &&
      ((q.part === 5 && sec > 35) ||
        (q.part === 6 && sec > 50) ||
        (q.part === 7 && sec > 90));
    const isReadingRushed =
      isReadingQuestion &&
      !isUnanswered &&
      sec > 0 &&
      sec < (q.part === 5 ? 5 : 4);

    const switchedCorrectToWrong =
      Boolean(ans.initial_option) &&
      ans.initial_option === q.correct_option &&
      !ans.is_correct;

    const errorItem =
      errorByCompositeKey.get(`${submission.student_id}__${q.id}`) ??
      errorByStudentLabelKey.get(`${submission.student_id}__label__${q.source_label}`);

    const needsReview =
      !ans.is_correct ||
      ans.is_lucky_guess ||
      isReadingSlow ||
      isReadingRushed;

    rows.push({
      question: q,
      answer: ans,
      errorItem,
      isUnanswered,
      isSlowPart5,
      isRushedPart5,
      isReadingSlow,
      isReadingRushed,
      switchedCorrectToWrong,
      needsReview,
    });
  }

  const luckyGuessCorrectRows = rows.filter(
    (r) => r.answer.is_correct && r.answer.is_lucky_guess
  );
  const slowPart5Rows = rows.filter((r) => r.isSlowPart5);
  const rushedPart5Rows = rows.filter((r) => r.isRushedPart5);
  const readingSlowRows = rows.filter((r) => r.isReadingSlow);
  const readingRushedRows = rows.filter((r) => r.isReadingRushed);
  const unansweredRows = rows.filter((r) => r.isUnanswered);
  const switchedCorrectToWrongRows = rows.filter((r) => r.switchedCorrectToWrong);

  // Chuỗi câu sai liên tiếp dài nhất
  let bestStreak: AnalyzedAnswerRow[] = [];
  let curStreak: AnalyzedAnswerRow[] = [];
  for (const r of rows) {
    if (!r.answer.is_correct) {
      curStreak.push(r);
      if (curStreak.length > bestStreak.length) {
        bestStreak = [...curStreak];
      }
    } else {
      curStreak = [];
    }
  }

  const partMap = new Map<ToeicPart, { correct: number; total: number }>();
  for (const r of rows) {
    const cur = partMap.get(r.question.part) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (r.answer.is_correct) cur.correct += 1;
    partMap.set(r.question.part, cur);
  }

  const presentParts = Array.from(partMap.keys()).sort((a, b) => a - b);
  const hasListening = presentParts.some((p) => p <= 4);
  const hasReading = presentParts.some((p) => p >= 5);
  const examSkillScope: ExamSkillScope =
    hasListening && hasReading
      ? 'mixed'
      : hasListening
      ? 'listening_only'
      : 'reading_only';

  const partAccuracy: PartAccuracyItem[] = presentParts.map((part) => {
    const stat = partMap.get(part) ?? { correct: 0, total: 0 };
    return {
      part,
      label: `Part ${part}`,
      isListening: part <= 4,
      correct: stat.correct,
      wrong: stat.total - stat.correct,
      total: stat.total,
      percent: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0,
    };
  });

  // Bản đồ Phân bố Bẫy Nghe (Listening Trap Breakdown) — bỏ qua hoàn toàn nhãn tốc độ
  const listeningProblemRows = rows.filter(
    (r) => r.question.part <= 4 && (!r.answer.is_correct || r.switchedCorrectToWrong || r.answer.is_lucky_guess)
  );
  const trapBucketsMap = new Map<
    string,
    { label: string; fullLabel: string; questionIds: Set<string>; tone: ListeningTrapBucket['tone'] }
  >();

  const addTrapHit = (
    key: string,
    questionId: string,
    customLabel?: string,
    customTone?: ListeningTrapBucket['tone']
  ) => {
    if (key === 'beh_slow_processing') return;
    const label = customLabel || getTagShortLabel(key) || getTagLabel(key);
    const fullLabel = getTagLabel(key) || label;
    const tone: ListeningTrapBucket['tone'] =
      customTone ??
      (key.startsWith('beh_changed')
        ? 'rose'
        : key.includes('echo') ||
          key.includes('similar') ||
          key.includes('yes_no') ||
          key.includes('wrong_speaker') ||
          key.includes('polite_pleaser')
        ? 'amber'
        : key.includes('indirect') ||
          key.includes('paraphrase') ||
          key.includes('contrast') ||
          key.includes('speech_act') ||
          key.includes('complex_stem')
        ? 'indigo'
        : 'violet');

    const existing = trapBucketsMap.get(key) ?? {
      label,
      fullLabel,
      questionIds: new Set<string>(),
      tone,
    };
    existing.questionIds.add(questionId);
    trapBucketsMap.set(key, existing);
  };

  for (const r of listeningProblemRows) {
    const q = r.question;
    const eb = r.errorItem;
    const groupMates = orderedQuestions.filter(
      (m) =>
        (Boolean(q.group_id) && m.group_id === q.group_id) ||
        (Boolean(q.audio_url) && m.audio_url === q.audio_url)
    );
    const orderInGroup = groupMates.findIndex((m) => m.id === q.id);
    const resolved = resolveListeningScript(q, groupMates);

    let normalizedTags = normalizeAndMigrateLegacyTags(eb?.error_tags ?? [], {
      part: q.part,
      questionText: q.question_text,
      explanation: q.explanation,
    });

    const shouldLiveDiagnose =
      normalizedTags.length === 0 ||
      !eb ||
      shouldAutoRefreshListeningDiagnosis(
        q.part,
        eb.auto_tag_reason,
        eb.diagnostic_evidence,
        resolved.script
      );

    if (shouldLiveDiagnose) {
      const autoRes = autoTagErrorQuestion({
        part: q.part,
        group_id: q.group_id,
        question_text: q.question_text,
        passage_text: q.passage_text,
        audio_script: resolved.script || q.audio_script,
        audio_url: q.audio_url,
        options: q.options,
        correct_option: q.correct_option,
        explanation: q.explanation,
        evidence_sentence: q.evidence_sentence,
        source_label: q.source_label,
        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
        groupQuestions: groupMates,
        selected_option: r.answer.selected_option ?? eb?.selected_option ?? null,
        initial_option: r.answer.initial_option ?? null,
        is_correct: r.answer.is_correct,
        is_lucky_guess: r.answer.is_lucky_guess,
        time_spent_seconds: 0,
        answer_change_count: r.answer.answer_change_count,
        audio_replay_count: r.answer.audio_replay_count,
      });
      if (normalizedTags.length === 0 || (eb && !eb.tag_verified)) {
        normalizedTags = autoRes.error_tags.filter(
          (id) => id !== 'beh_slow_processing' && id !== 'beh_rushed_reading'
        );
      }
    }

    if (r.switchedCorrectToWrong) {
      addTrapHit(
        'beh_changed_right_wrong',
        q.id,
        'Đổi Đúng → Sai (Dao động tâm lý)',
        'rose'
      );
    }

    // Ưu tiên lấy 1–2 nhãn ngôn ngữ Listening chính xác cho thống kê trực quan
    const linguisticOnly = normalizedTags.filter((id) => isLinguisticTag(id));
    const chosen = (linguisticOnly.length > 0 ? linguisticOnly : normalizedTags).slice(0, 2);
    if (chosen.length === 0 && !r.answer.is_correct) {
      addTrapHit(
        q.part === 2 ? 'p2_indirect_response' : 'p34_paraphrase_miss',
        q.id
      );
    } else {
      for (const tagId of chosen) {
        addTrapHit(tagId, q.id);
      }
    }
  }

  const denominator = Math.max(1, listeningProblemRows.length);
  const listeningTrapBreakdown: ListeningTrapBucket[] = Array.from(trapBucketsMap.entries())
    .map(([key, bucket]) => {
      const qIds = Array.from(bucket.questionIds);
      return {
        key,
        label: bucket.label,
        fullLabel: bucket.fullLabel,
        count: qIds.length,
        pct: Math.min(100, Math.round((qIds.length / denominator) * 100)),
        questionIds: qIds,
        tone: bucket.tone,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'));

  // Reading Time-Log: CHỈ render các Part Reading thực sự có trong đề & tự co giãn mục tiêu theo số câu thực tế!
  const isAcademicSlowTrack =
    assignmentTrack === 'ielts' || assignmentTrack === 'thptqg';
  const readingRowsByPart = new Map<ToeicPart, AnalyzedAnswerRow[]>();
  for (const r of rows) {
    if (r.question.part < 5) continue;
    const list = readingRowsByPart.get(r.question.part) ?? [];
    list.push(r);
    readingRowsByPart.set(r.question.part, list);
  }

  const timeLogComparison: ReadingTimeComparisonItem[] = [];
  const readingPartsPresent = Array.from(readingRowsByPart.keys()).sort((a, b) => a - b);

  for (const rPart of readingPartsPresent) {
    const pRows = readingRowsByPart.get(rPart) ?? [];
    if (pRows.length === 0) continue;
    const secPerQ = isAcademicSlowTrack
      ? 75
      : rPart === 5
      ? 25
      : rPart === 6
      ? 30
      : 55;
    const targetSeconds = pRows.length * secPerQ;
    const sumRowSeconds = pRows.reduce(
      (s, r) => s + Math.max(0, Math.round(r.answer.time_spent_seconds ?? 0)),
      0
    );

    const logKey =
      rPart === 5
        ? 'part5'
        : rPart === 6
        ? 'part6'
        : 'part7_single';
    const rawLogSec =
      rPart === 7
        ? (submission.time_log_by_part?.part7_single ?? 0) +
          (submission.time_log_by_part?.part7_double ?? 0) +
          (submission.time_log_by_part?.part7_triple ?? 0)
        : submission.time_log_by_part?.[logKey] ?? 0;

    const actualSeconds = Math.max(Math.round(rawLogSec), sumRowSeconds);
    const overSeconds = Math.max(0, actualSeconds - targetSeconds);
    const actualMinutes = Math.round((actualSeconds / 60) * 10) / 10;
    const targetMinutes = Math.round((targetSeconds / 60) * 10) / 10;
    const overMinutes = Math.max(0, Math.round(((actualSeconds - targetSeconds) / 60) * 10) / 10);

    const status: ReadingTimeComparisonItem['status'] =
      actualSeconds > targetSeconds * 1.1
        ? 'over_target'
        : actualSeconds > 0 && actualSeconds < targetSeconds * 0.35
        ? 'rushed'
        : 'on_track';

    const label = `Part ${rPart}`;
    const fullLabel = `Part ${rPart} (${pRows.length} câu · Chuẩn ${formatSmartDuration(targetSeconds)})`;

    timeLogComparison.push({
      key: `part${rPart}`,
      label,
      fullLabel,
      questionCount: pRows.length,
      actualSeconds,
      targetSeconds,
      actualMinutes,
      targetMinutes,
      overMinutes,
      overSeconds,
      status,
    });
  }

  const readingTotalActualSeconds = timeLogComparison.reduce(
    (s, item) => s + item.actualSeconds,
    0
  );
  const readingTotalTargetSeconds = timeLogComparison.reduce(
    (s, item) => s + item.targetSeconds,
    0
  );

  // Top error tags (bỏ qua beh_slow_processing nếu đề không có Reading)
  const tagCounts = new Map<ErrorTag, number>();
  for (const r of rows) {
    if (r.errorItem) {
      for (const tag of r.errorItem.error_tags) {
        if (r.question.part <= 4 && normalizeLegacyTag(tag, r.question.part) === 'beh_slow_processing') {
          continue;
        }
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
  }
  if (tagCounts.size === 0 && listeningTrapBreakdown.length > 0) {
    for (const tb of listeningTrapBreakdown.slice(0, 3)) {
      tagCounts.set(tb.label as ErrorTag, tb.count);
    }
  }
  if (tagCounts.size === 0) {
    for (const eb of errorBank.filter((e) => e.student_id === submission.student_id)) {
      for (const tag of eb.error_tags) {
        if (eb.part <= 4 && normalizeLegacyTag(tag, eb.part) === 'beh_slow_processing') {
          continue;
        }
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
  }
  const topErrorTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  return {
    examSkillScope,
    hasListening,
    hasReading,
    presentParts,
    rows,
    redFlags: {
      luckyGuessCorrectRows,
      slowPart5Rows,
      rushedPart5Rows,
      readingSlowRows,
      readingRushedRows,
      unansweredRows,
      maxWrongStreak: {
        length: bestStreak.length,
        rows: bestStreak,
      },
      switchedCorrectToWrongRows,
      tabSwitchCount: submission.tab_switch_count,
    },
    partAccuracy,
    listeningTrapBreakdown,
    readingTotalActualSeconds,
    readingTotalTargetSeconds,
    timeLogComparison,
    topErrorTags,
  };
}

export function formatDurationVi(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem} giây`;
  return `${m} phút ${rem < 10 ? '0' : ''}${rem} giây`;
}

export function buildZaloReportText(params: {
  student: StudentRecord;
  assignment: AssignmentRecord;
  submission: SubmissionRecord;
  diagnostics: SubmissionDiagnostics;
  checkpoints: ScoreCheckpointRecord[];
}): string {
  const { student, assignment, submission, diagnostics, checkpoints } = params;
  const studentCps = [...checkpoints]
    .filter((c) => c.student_id === student.id)
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  const firstCp = studentCps[0];
  const initialTotal = firstCp
    ? firstCp.listening + firstCp.reading
    : student.current_listening + student.current_reading;
  const currentTotal = student.current_listening + student.current_reading;
  const delta = currentTotal - initialTotal;

  const pct =
    submission.score_total > 0
      ? Math.round((submission.score_correct / submission.score_total) * 100)
      : 0;

  const topTagsText =
    diagnostics.topErrorTags.length > 0
      ? diagnostics.topErrorTags
          .map((t, i) => `  ${i + 1}. ${t.tag} (${t.count} câu)`)
          .join('\n')
      : '  1. Cần phân loại thêm nhãn lỗi trong buổi chữa bài tới';

  const alerts: string[] = [];
  if (diagnostics.redFlags.luckyGuessCorrectRows.length > 0) {
    alerts.push(
      `${diagnostics.redFlags.luckyGuessCorrectRows.length} câu đúng nhưng khoanh đại (cần chữa kỹ)`
    );
  }
  if (diagnostics.hasReading && diagnostics.redFlags.readingSlowRows.length > 0) {
    alerts.push(
      `${diagnostics.redFlags.readingSlowRows.length} câu Reading xử lý chậm (kẹt tách cụm)`
    );
  }
  if (diagnostics.redFlags.switchedCorrectToWrongRows.length > 0) {
    alerts.push(
      `${diagnostics.redFlags.switchedCorrectToWrongRows.length} câu đổi từ Đúng sang Sai`
    );
  }
  if (diagnostics.redFlags.unansweredRows.length > 0) {
    alerts.push(
      `${diagnostics.redFlags.unansweredRows.length} câu bỏ trống chưa chọn`
    );
  }

  const scaledScoreStr = formatScaledScoreLabel({
    track: assignment.track,
    score_scale_type: submission.score_scale_type,
    scaled_score: submission.scaled_score,
    score_correct: submission.score_correct,
    score_total: submission.score_total,
  });

  const reportHeader =
    assignment.track === 'ielts'
      ? '[BÁO CÁO HỌC TẬP IELTS 1-1]'
      : assignment.track === 'thptqg'
      ? '[BÁO CÁO ĐỀ THI THPT QUỐC GIA]'
      : assignment.track === 'communication'
      ? '[BÁO CÁO GIAO TIẾP & PHẢN XẠ]'
      : assignment.track === 'speed_reading'
      ? '[BÁO CÁO ĐỌC NHANH]'
      : '[BÁO CÁO HỌC TẬP TOEIC]';

  const isListeningOnly = diagnostics.examSkillScope === 'listening_only';
  const topTrap = diagnostics.listeningTrapBreakdown[0];
  const wrongCount = Math.max(0, submission.score_total - submission.score_correct);

  return [
    reportHeader,
    `• Học sinh: ${student.name}${assignment.track === 'toeic' ? ` (Mục tiêu ${student.target_score})` : ''}`,
    `• Bài luyện tập: ${assignment.title}`,
    `• Kết quả: ${submission.score_correct}/${submission.score_total} câu đúng (${pct}%)${scaledScoreStr ? ` → Quy đổi: ${scaledScoreStr}` : ''}`,
    isListeningOnly
      ? `• Điểm nghẽn Nghe hiểu: ${wrongCount} câu sai · ${diagnostics.redFlags.switchedCorrectToWrongRows.length} đổi Đúng → Sai${topTrap ? ` · Bẫy chính: ${topTrap.label}` : ''}`
      : `• Thời gian hoàn thành: ${formatDurationVi(submission.total_seconds)} (Mục tiêu Reading: ${formatSmartDuration(diagnostics.readingTotalTargetSeconds || assignment.time_limit_minutes * 60)})`,
    assignment.track === 'toeic' &&
    currentTotal > 0
      ? `• Điểm tiến bộ hiện tại: ${currentTotal}/${student.target_score}${delta > 0 ? ` (+${delta} so với đầu vào ${initialTotal})` : ''}`
      : null,
    alerts.length > 0 ? `• Lưu ý hành vi làm bài: ${alerts.join('; ')}.` : null,
    `• Top 3 lỗi trọng tâm cần vá buổi tới:\n${topTagsText}`,
    `→ Hẹn gặp ${student.name} ở buổi kèm tiếp theo để xử lý triệt để các câu này nhé!`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildStudentOverallZaloReport(params: {
  student: StudentRecord;
  checkpoints: ScoreCheckpointRecord[];
  errorBank: ErrorBankRecord[];
}): string {
  const { student, checkpoints, errorBank } = params;
  const studentCps = [...checkpoints]
    .filter((c) => c.student_id === student.id)
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  const firstCp = studentCps[0];
  const initialTotal = firstCp ? firstCp.listening + firstCp.reading : 460;
  const currentTotal = student.current_listening + student.current_reading;
  const delta = currentTotal - initialTotal;

  const studentErrors = errorBank.filter(
    (e) => e.student_id === student.id && e.status !== 'mastered'
  );
  const tagMap = new Map<ErrorTag, number>();
  for (const e of studentErrors) {
    for (const tag of e.error_tags) {
      if (e.part <= 4 && normalizeLegacyTag(tag, e.part) === 'beh_slow_processing') {
        continue;
      }
      tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
    }
  }
  const top3 = Array.from(tagMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const topText =
    top3.length > 0
      ? top3.map(([t, c], i) => `  ${i + 1}. ${t} (${c} câu yếu)`).join('\n')
      : '  (Đang cập nhật dữ liệu phân tích lỗi)';

  const hasToeic = resolveStudentActiveTracks(student).includes('toeic');
  const goalsHeadline = formatStudentGoalsHeadline(student);

  return [
    `[TỔNG KẾT TIẾN ĐỘ · FLUENCY COACH]`,
    `• Học sinh: ${student.name}`,
    ...(hasToeic
      ? [
          `• Điểm hiện tại: ${currentTotal} (L ${student.current_listening} / R ${student.current_reading})`,
          `• Tiến bộ: ${delta >= 0 ? `+${delta}` : delta} điểm so với đầu vào ${initialTotal} • Mục tiêu: ${goalsHeadline}`,
        ]
      : [`• Mục tiêu cá nhân: ${goalsHeadline}`]),
    `• Số câu yếu chưa khắc phục: ${studentErrors.length} câu`,
    `• Top 3 lỗi cần tập trung:\n${topText}`,
  ].join('\n');
}

export function exportSubmissionCsv(
  student: StudentRecord,
  assignment: AssignmentRecord,
  rows: AnalyzedAnswerRow[]
): void {
  const escapeCsv = (val: unknown) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };

  const headers = [
    'STT',
    'Part',
    'Nguồn đề',
    'Câu hỏi',
    'HS chọn',
    'Đáp án đầu',
    'Đáp án đúng',
    'Kết quả',
    'Khoanh đại',
    'Thời gian Reading (giây)',
    'Số lần đổi đáp án',
    'Số lần nghe lại',
    'Nhãn lỗi',
    'Ghi chú giáo viên',
  ];

  const lines = [headers.map(escapeCsv).join(',')];
  rows.forEach((r) => {
    const isReadingRow = r.question.part >= 5;
    lines.push(
      [
        r.question.order_index,
        `Part ${r.question.part}`,
        r.question.source_label,
        r.question.question_text,
        r.answer.selected_option ?? 'Bỏ trống',
        r.answer.initial_option ?? '',
        r.question.correct_option,
        r.answer.is_correct ? 'Đúng' : 'Sai',
        r.answer.is_lucky_guess ? 'Có' : 'Không',
        isReadingRow && r.answer.time_spent_seconds > 0 ? r.answer.time_spent_seconds : '',
        r.answer.answer_change_count,
        r.answer.audio_replay_count,
        r.errorItem?.error_tags.join(' | ') ?? '',
        r.errorItem?.teacher_note ?? '',
      ]
        .map(escapeCsv)
        .join(',')
    );
  });

  const csvContent = '\uFEFF' + lines.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Bao-cao-${assignment.code}-${student.name.replace(/\s+/g, '-')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function computeGlobalErrorTagStats(errorBank: ErrorBankRecord[]) {
  const counts = new Map<string, { total: number; unresolved: number }>();

  for (const e of errorBank) {
    const uniqueNormalized = new Set(
      (e.error_tags ?? [])
        .map((t) => normalizeLegacyTag(t, e.part))
        .filter((id) => Boolean(id) && !(e.part <= 4 && id === 'beh_slow_processing'))
    );
    uniqueNormalized.forEach((tagId) => {
      const cur = counts.get(tagId) ?? { total: 0, unresolved: 0 };
      cur.total += 1;
      if (e.status !== 'mastered') cur.unresolved += 1;
      counts.set(tagId, cur);
    });
  }

  const allKeys = Array.from(
    new Set([...counts.keys(), ...ALL_ERROR_TAG_IDS.slice(0, 6)])
  );

  return allKeys
    .map((tagId) => {
      const c = counts.get(tagId) ?? { total: 0, unresolved: 0 };
      const label = getTagLabel(tagId);
      const short = getTagShortLabel(tagId);
      return {
        tag: label,
        tagId,
        shortLabel: short.length > 22 ? `${short.slice(0, 20)}…` : short,
        total: c.total,
        unresolved: c.unresolved,
      };
    })
    .filter((row) => row.total > 0)
    .sort((a, b) => b.unresolved - a.unresolved || b.total - a.total);
}
