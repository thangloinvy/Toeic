import {
  ALL_ERROR_TAG_IDS,
  getTagLabel,
  getTagShortLabel,
  normalizeLegacyTag,
} from '../constants/errorTaxonomy';
import {
  AssignmentRecord,
  ErrorBankRecord,
  ErrorTag,
  PART_TIME_TARGETS,
  QuestionRecord,
  ScoreCheckpointRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  ToeicPart,
} from '../types';
import { formatScaledScoreLabel } from './examScoringEngine';

export interface AnalyzedAnswerRow {
  question: QuestionRecord;
  answer: SubmissionAnswerRecord;
  errorItem?: ErrorBankRecord;
  isSlowPart5: boolean;
  isRushedPart5: boolean;
  switchedCorrectToWrong: boolean;
  needsReview: boolean;
}

export interface SubmissionDiagnostics {
  rows: AnalyzedAnswerRow[];
  redFlags: {
    luckyGuessCorrectRows: AnalyzedAnswerRow[];
    slowPart5Rows: AnalyzedAnswerRow[];
    rushedPart5Rows: AnalyzedAnswerRow[];
    switchedCorrectToWrongRows: AnalyzedAnswerRow[];
    tabSwitchCount: number;
  };
  partAccuracy: Array<{
    part: ToeicPart;
    label: string;
    correct: number;
    total: number;
    percent: number;
  }>;
  timeLogComparison: Array<{
    key: string;
    label: string;
    fullLabel: string;
    actualMinutes: number;
    targetMinutes: number;
    overMinutes: number;
  }>;
  topErrorTags: Array<{ tag: ErrorTag; count: number }>;
}

export function analyzeSubmission(
  submission: SubmissionRecord,
  questions: QuestionRecord[],
  answers: SubmissionAnswerRecord[],
  errorBank: ErrorBankRecord[]
): SubmissionDiagnostics {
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

  const orderedQuestions = [...questions].sort((a, b) => a.order_index - b.order_index);
  const rows: AnalyzedAnswerRow[] = [];

  for (const q of orderedQuestions) {
    const ans = answerByQ.get(q.id);
    if (!ans) continue;
    const isSlowPart5 = q.part === 5 && ans.time_spent_seconds > 35;
    const isRushedPart5 = q.part === 5 && ans.time_spent_seconds < 5;
    const switchedCorrectToWrong =
      Boolean(ans.initial_option) &&
      ans.initial_option === q.correct_option &&
      !ans.is_correct;
    const errorItem =
      errorByCompositeKey.get(`${submission.student_id}__${q.id}`) ??
      errorByStudentLabelKey.get(`${submission.student_id}__label__${q.source_label}`);
    const needsReview =
      !ans.is_correct || ans.is_lucky_guess || isSlowPart5 || isRushedPart5;

    rows.push({
      question: q,
      answer: ans,
      errorItem,
      isSlowPart5,
      isRushedPart5,
      switchedCorrectToWrong,
      needsReview,
    });
  }

  const luckyGuessCorrectRows = rows.filter(
    (r) => r.answer.is_correct && r.answer.is_lucky_guess
  );
  const slowPart5Rows = rows.filter((r) => r.isSlowPart5);
  const rushedPart5Rows = rows.filter((r) => r.isRushedPart5);
  const switchedCorrectToWrongRows = rows.filter((r) => r.switchedCorrectToWrong);

  const partMap = new Map<ToeicPart, { correct: number; total: number }>();
  for (const r of rows) {
    const cur = partMap.get(r.question.part) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (r.answer.is_correct) cur.correct += 1;
    partMap.set(r.question.part, cur);
  }

  const partAccuracy = Array.from(partMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([part, stat]) => ({
      part,
      label: `Part ${part}`,
      correct: stat.correct,
      total: stat.total,
      percent: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0,
    }));

  const timeLogComparison = PART_TIME_TARGETS.map((t) => {
    const rawSec = submission.time_log_by_part?.[t.key] ?? 0;
    const actualMinutes = Math.round((rawSec / 60) * 10) / 10;
    return {
      key: t.key,
      label: t.label,
      fullLabel: t.fullLabel,
      actualMinutes,
      targetMinutes: t.targetMinutes,
      overMinutes: Math.max(0, Math.round((actualMinutes - t.targetMinutes) * 10) / 10),
    };
  });

  // Top error tags from linked error bank items + overall student errors
  const tagCounts = new Map<ErrorTag, number>();
  for (const r of rows) {
    if (r.errorItem) {
      for (const tag of r.errorItem.error_tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
  }
  if (tagCounts.size === 0) {
    for (const eb of errorBank.filter((e) => e.student_id === submission.student_id)) {
      for (const tag of eb.error_tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
  }
  const topErrorTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  return {
    rows,
    redFlags: {
      luckyGuessCorrectRows,
      slowPart5Rows,
      rushedPart5Rows,
      switchedCorrectToWrongRows,
      tabSwitchCount: submission.tab_switch_count,
    },
    partAccuracy,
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
  if (diagnostics.redFlags.slowPart5Rows.length > 0) {
    alerts.push(
      `${diagnostics.redFlags.slowPart5Rows.length} câu Part 5 tốn >35 giây (kẹt tách cụm)`
    );
  }
  if (diagnostics.redFlags.switchedCorrectToWrongRows.length > 0) {
    alerts.push(
      `${diagnostics.redFlags.switchedCorrectToWrongRows.length} câu đổi từ Đúng sang Sai`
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
      : '[BÁO CÁO HỌC TẬP TOEIC 1-1]';

  return [
    reportHeader,
    `• Học sinh: ${student.name}${assignment.track === 'ielts' || assignment.track === 'thptqg' ? '' : ` (Mục tiêu ${student.target_score})`}`,
    `• Bài luyện tập: ${assignment.title}`,
    `• Kết quả: ${submission.score_correct}/${submission.score_total} câu đúng (${pct}%)${scaledScoreStr ? ` → Quy đổi: ${scaledScoreStr}` : ''}`,
    `• Thời gian hoàn thành: ${formatDurationVi(submission.total_seconds)} (Mục tiêu: ${assignment.time_limit_minutes} phút)`,
    assignment.track !== 'ielts' && assignment.track !== 'thptqg'
      ? `• Điểm tiến bộ hiện tại: ${currentTotal}/${student.target_score}${delta > 0 ? ` (+${delta} so với đầu vào ${initialTotal})` : ''}`
      : null,
    alerts.length > 0 ? `• Lưu ý hành vi làm bài: ${alerts.join('; ')}.` : null,
    `• Top 3 lỗi trọng tâm cần vá buổi tới:\n${topTagsText}`,
    `→ Hẹn gặp ${student.name} ở buổi kèm 1-1 tới để xử lý triệt để các câu này nhé!`,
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

  return [
    `[TỔNG KẾT TIẾN ĐỘ TOEIC 1-1]`,
    `• Học sinh: ${student.name}`,
    `• Điểm hiện tại: ${currentTotal} (L ${student.current_listening} / R ${student.current_reading})`,
    `• Tiến bộ: ${delta >= 0 ? `+${delta}` : delta} điểm so với đầu vào ${initialTotal} • Mục tiêu: ${student.target_score}`,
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
    'Thời gian (giây)',
    'Số lần đổi đáp án',
    'Số lần nghe lại',
    'Nhãn lỗi',
    'Ghi chú giáo viên',
  ];

  const lines = [headers.map(escapeCsv).join(',')];
  rows.forEach((r) => {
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
        r.answer.time_spent_seconds,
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
        .filter(Boolean)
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
