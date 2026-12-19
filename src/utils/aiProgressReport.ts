import {
  ERROR_TAXONOMY,
  ErrorTagId,
  getTagLabel,
  isKnownErrorTagId,
  normalizeLegacyTag,
} from '../constants/errorTaxonomy';
import {
  DEFAULT_WRITING_ERROR_TAGS,
  ErrorBankRecord,
  QuestionRecord,
  ReadingStudentActivityAnswer,
  SPEAKING_NOTE_CATEGORY_META,
  SpeakingNoteCategory,
  SpeakingSubmissionRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  ToeicPart,
  VocabCardRecord,
  WorkspaceSnapshot,
  WritingSubmissionRecord,
} from '../types';
import {
  computePartHealthScores,
  computePartStatsFromWorkspace,
  rankStudentWeaknesses,
} from './recommendationEngine';
import {
  buildMilestoneMarkdownSection,
  buildStudentProgressSummaryFromWorkspace,
  calculateStudentProgress,
} from './progressEngine';
import {
  buildStudentTrackGoals,
  formatStudentGoalsHeadline,
  resolveStudentActiveTracks,
} from './studentGoalProfile';
import { recomputeAllStudentTagMastery } from './transferMasteryEngine';
import { aggregateTopMissedWords } from './vocabGames';

export type HomeworkStatus = 'done_100' | 'late' | 'not_done' | 'unknown';

/** Các trường GV nhập tay trong hộp thoại (mục 1 và mục 7 của mẫu báo cáo). */
export interface AiReportManualInput {
  sessionNumber: string;
  totalSessions: string;
  nextSessionMinutes: string;
  homeworkStatus: HomeworkStatus;
  sinceDate: string; // yyyy-mm-dd hoặc rỗng = toàn bộ lịch sử
  studentSelfExplanation: string;
  listenReadGap: string;
  energyNotes: string;
  nextSessionRequests: string;
}

export const EMPTY_AI_REPORT_MANUAL: AiReportManualInput = {
  sessionNumber: '',
  totalSessions: '30',
  nextSessionMinutes: '120',
  homeworkStatus: 'unknown',
  sinceDate: '',
  studentSelfExplanation: '',
  listenReadGap: '',
  energyNotes: '',
  nextSessionRequests: '',
};

export interface AiProgressReportResult {
  markdown: string;
  json: Record<string, unknown>;
  fileBaseName: string;
  stats: { wrongActive: number; verified: number; vocabDue: number; gameSessions: number };
}

const HOMEWORK_LABEL: Record<HomeworkStatus, string> = {
  done_100: 'Hoàn thành 100%',
  late: 'Trễ',
  not_done: 'Chưa làm',
  unknown: 'Chưa ghi nhận',
};

function pct(n: number, d: number): string {
  return d > 0 ? `${Math.round((n / d) * 100)}%` : '–';
}

function truncate(s: string | null | undefined, max: number): string {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function compressNumbers(nums: number[]): string {
  const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
  const out: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    out.push(j > i ? `${sorted[i]}-${sorted[j]}` : String(sorted[i]));
    i = j + 1;
  }
  return out.join(',');
}

function parseSourceLabel(label: string, fallbackTitle: string): { prefix: string; num: number | null } {
  const m = label.match(/Q(?:uestion)?\s*(\d{1,3})/i);
  const num = m ? Number(m[1]) : null;
  let prefix = label
    .replace(/[\s\-–—:]*Q(?:uestion)?\s*\d{1,3}.*$/i, '')
    .replace(/[\s\-–—:]*P(?:art)?\s*[1-7]\s*$/i, '')
    .trim();
  // Nhãn cũ kiểu "Q32 - P3" không có tên đề → dùng tên bài tập
  if (!prefix || /^Q?\d{1,3}$/i.test(prefix) || /^P(?:art)?\s*[1-7]$/i.test(prefix)) {
    prefix = fallbackTitle || label;
  }
  return { prefix, num };
}

/** Gộp các cách viết khác nhau của cùng một đề: "2022-T1" ≈ "ETS 2022 - Test 1". */
function canonicalPrefixKey(prefix: string): string {
  return prefix
    .toLowerCase()
    .replace(/\bets\b/g, '')
    .replace(/\btest\b/g, 't')
    .replace(/[^a-z0-9]+/g, '');
}

function normalizeTag(item: ErrorBankRecord): ErrorTagId | string {
  const raw = item.primary_tag || item.error_tags?.[0] || '';
  return normalizeLegacyTag(raw, item.part) || 'chua_gan_nhan';
}

function tagLabelSafe(tag: string): string {
  return isKnownErrorTagId(tag) ? ERROR_TAXONOMY[tag].label : tag === 'chua_gan_nhan' ? 'Chưa gắn nhãn' : getTagLabel(tag);
}

function describeEvidence(item: ErrorBankRecord): string {
  const ev = item.diagnostic_evidence;
  const bits: string[] = [];
  if (ev?.matched_trap_pairs?.length) {
    bits.push(
      ev.matched_trap_pairs
        .slice(0, 2)
        .map((p) => `${p.from}↔${p.to} (${p.type === 'phonetic' ? 'cận âm' : 'lặp từ'})`)
        .join(', ')
    );
  }
  if (ev?.pivot_word) bits.push(`từ đảo chiều "${ev.pivot_word}"`);
  if (ev?.selected_found_in_speaker) {
    bits.push(`ý HS chọn do ${ev.selected_found_in_speaker === 'man' ? 'người Nam' : 'người Nữ'} nói`);
  }
  return bits.join('; ');
}

interface AnsRow {
  answer: SubmissionAnswerRecord;
  question: QuestionRecord;
  submittedAt: string;
}

export function buildStudentProgressReport(
  ws: WorkspaceSnapshot,
  studentId: string,
  manual: AiReportManualInput,
  writingSubmissions: WritingSubmissionRecord[] = [],
  speakingSubmissions: SpeakingSubmissionRecord[] = []
): AiProgressReportResult {
  const student = ws.students.find((s) => s.id === studentId);
  if (!student) throw new Error('Không tìm thấy học sinh.');

  const sinceMs = manual.sinceDate ? new Date(`${manual.sinceDate}T00:00:00`).getTime() : 0;
  const inRange = (iso: string | null | undefined) =>
    !sinceMs || (iso ? new Date(iso).getTime() >= sinceMs : false);

  const qById = new Map(ws.questions.map((q) => [q.id, q]));
  const assignById = new Map(ws.assignments.map((a) => [a.id, a]));

  const subs: SubmissionRecord[] = ws.submissions
    .filter((s) => s.student_id === studentId && s.status !== undefined && inRange(s.submitted_at))
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
  const subIds = new Set(subs.map((s) => s.id));
  const subById = new Map(subs.map((s) => [s.id, s]));

  const rows: AnsRow[] = [];
  for (const a of ws.submissionAnswers) {
    if (!subIds.has(a.submission_id)) continue;
    const q = qById.get(a.question_id);
    if (!q) continue;
    rows.push({ answer: a, question: q, submittedAt: subById.get(a.submission_id)?.submitted_at ?? '' });
  }

  // ---------------- Section 1: đề & câu đã dùng ----------------
  const usedMap = new Map<string, { display: string; part: number; nums: number[] }>();
  for (const r of rows) {
    const title = assignById.get(subById.get(r.answer.submission_id)?.assignment_id ?? '')?.title ?? '';
    const { prefix, num } = parseSourceLabel(r.question.source_label, title);
    const key = `${canonicalPrefixKey(prefix)}|${r.question.part}`;
    const entry = usedMap.get(key) ?? { display: prefix, part: r.question.part, nums: [] };
    if (num !== null) entry.nums.push(num);
    usedMap.set(key, entry);
  }
  const usedByPrefix = new Map<string, string[]>();
  Array.from(usedMap.values())
    .sort((a, b) => a.display.localeCompare(b.display) || a.part - b.part)
    .forEach(({ display, part, nums }) => {
      const list = usedByPrefix.get(display) ?? [];
      list.push(`P${part}: ${nums.length ? `Q${compressNumbers(nums)}` : 'n/a'}`);
      usedByPrefix.set(display, list);
    });
  const usedLines = Array.from(usedByPrefix.entries()).map(([p, l]) => `${p} - ${l.join('; ')}`);

  // ---------------- Reading ----------------
  const readingSubs = (ws.readingSubmissions ?? []).filter(
    (r) => r.student_id === studentId && (!sinceMs || inRange(r.updated_at))
  );
  const readingSections = ws.readingSections ?? [];
  const readingActivities = ws.readingActivities ?? [];
  const readingBooks = ws.readingBooks ?? [];

  const readingBookReports = readingBooks
    .map((book) => {
      const secs = readingSections
        .filter((s) => s.book_id === book.id)
        .sort((a, b) => a.sort_order - b.sort_order);
      const secReports = secs
        .map((sec) => {
          const sub = readingSubs.find((r) => r.section_id === sec.id);
          if (!sub) return null;
          const acts = readingActivities.filter((a) => a.section_id === sec.id);
          const openAnswers: Array<{ exercise: string; text: string }> = [];
          for (const act of acts) {
            if (act.activity_type !== 'short_answer' && act.activity_type !== 'writing_project') continue;
            const ans = sub.answers?.[act.id] as ReadingStudentActivityAnswer;
            let text = '';
            if (ans && typeof ans === 'object' && !Array.isArray(ans)) {
              const o = ans as unknown as { text?: string; responses?: Record<string, string>; choice?: string };
              if (typeof o.text === 'string') text = o.text;
              else if (o.responses) text = Object.values(o.responses).filter(Boolean).join(' | ');
              if (o.choice) text = `[${o.choice}] ${text}`;
            }
            if (text.trim()) openAnswers.push({ exercise: act.title ?? act.instruction.slice(0, 40), text: truncate(text, 320) });
          }
          return {
            section: sec.title,
            status: sub.status,
            auto_score: `${sub.auto_score}/${sub.auto_total}`,
            time_minutes: Math.round((sub.time_spent_seconds ?? 0) / 60),
            teacher_feedback: truncate(sub.teacher_feedback, 300) || null,
            open_answers: openAnswers,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
      return secReports.length > 0 ? { book: book.title, total_sections: secs.length, sections: secReports } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // ---------------- Section 2: hiệu suất theo Part ----------------
  const partStatsAll = computePartStatsFromWorkspace(subs, ws.submissionAnswers, ws.questions, studentId);
  const allErrorsOfStudent = ws.errorBank.filter((e) => e.student_id === studentId);
  const activeErrors = allErrorsOfStudent.filter((e) => e.status !== 'mastered');
  const health = computePartHealthScores(partStatsAll, activeErrors);

  const perPart = ([1, 2, 3, 4, 5, 6, 7] as ToeicPart[])
    .map((part) => {
      const pr = rows.filter((r) => r.question.part === part);
      if (pr.length === 0) return null;
      const correct = pr.filter((r) => r.answer.is_correct).length;
      const lucky = pr.filter((r) => r.answer.is_lucky_guess).length;
      const luckyCorrect = pr.filter((r) => r.answer.is_lucky_guess && r.answer.is_correct).length;
      const timeSum = pr.reduce((s, r) => s + Math.max(0, r.answer.time_spent_seconds ?? 0), 0);
      const replays2 = pr.filter((r) => (r.answer.audio_replay_count ?? 0) >= 2).length;
      const over35 = pr.filter((r) => (r.answer.time_spent_seconds ?? 0) > 35).length;
      const over90 = pr.filter((r) => (r.answer.time_spent_seconds ?? 0) > 90).length;
      const changedRW = pr.filter(
        (r) =>
          r.answer.initial_option &&
          r.answer.initial_option === r.question.correct_option &&
          r.answer.selected_option !== r.question.correct_option
      ).length;
      const blank = pr.filter((r) => !r.answer.selected_option).length;
      const partErr = activeErrors.filter((e) => e.part === part);
      const openingMiss = partErr.filter((e) => normalizeTag(e) === 'p34_missed_opening').length;
      return {
        part,
        total: pr.length,
        correct,
        real_correct: correct - luckyCorrect,
        lucky_guess: lucky,
        avg_seconds: Math.round(timeSum / pr.length),
        over_35s: over35,
        over_90s: over90,
        replay_ge2: replays2,
        changed_right_to_wrong: changedRW,
        blank,
        opening_8s_miss: openingMiss,
        health: health.find((h) => h.part === part)?.healthScore ?? null,
        level: health.find((h) => h.part === part)?.level ?? null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // ---------------- Section 3: Top lỗi gốc ----------------
  const verifiedCount = activeErrors.filter((e) => e.tag_verified).length;
  const tagGroups = new Map<string, ErrorBankRecord[]>();
  for (const e of activeErrors) {
    const t = String(normalizeTag(e));
    const arr = tagGroups.get(t) ?? [];
    arr.push(e);
    tagGroups.set(t, arr);
  }
  const topTags = Array.from(tagGroups.entries())
    .map(([tag, items]) => {
      const ev = Array.from(new Set(items.map(describeEvidence).filter(Boolean))).slice(0, 3);
      const reasons = Array.from(
        new Set(
          items
            .map((i) => truncate(i.auto_tag_reason, 140))
            .filter((r) => r && !/cần giáo viên kiểm tra|chưa rõ loại bẫy|Chưa có từ khóa bẫy|chưa đủ dữ liệu/i.test(r))
        )
      ).slice(0, 2);
      return {
        tag,
        label: tagLabelSafe(tag),
        count: items.length,
        verified: items.filter((i) => i.tag_verified).length,
        parts: Array.from(new Set(items.map((i) => i.part))).sort(),
        evidence: ev,
        reasons,
        teacher_notes: Array.from(new Set(items.map((i) => truncate(i.teacher_note, 100)).filter(Boolean))).slice(0, 2),
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const tagMasteryCalc = recomputeAllStudentTagMastery(
    studentId,
    ws.studentTagAttempts ?? [],
    ws.errorBank,
    ws.studentTagMastery ?? []
  ).tagMasteries;
  const relapsedTags = tagMasteryCalc.filter((m) => m.status === 'relapsed');
  const resolvedOnlyTags = tagMasteryCalc.filter((m) => m.status === 'resolved_only');
  const transferMasteredTags = tagMasteryCalc.filter((m) => m.status === 'mastered');

  const ranked = rankStudentWeaknesses(activeErrors, 5, tagMasteryCalc).map((w) => ({
    tag: w.tag,
    label: w.tagLabel,
    part: w.part,
    priority_score: w.priorityScore,
    active_errors: w.activeErrorCount,
    repeated_wrong: w.totalWrongRepeats,
    lucky_guess: w.luckyGuessCount,
    is_relapsed: Boolean(w.isRelapsed),
    mastery_status: w.masteryStatus ?? 'weak',
    drill: w.prescription.recommendedDrillType,
  }));

  // ---------------- Section 4: câu sai tiêu biểu ----------------
  const lastAnswerByQ = new Map<string, AnsRow>();
  for (const r of rows) {
    const prev = lastAnswerByQ.get(r.question.id);
    if (!prev || r.submittedAt > prev.submittedAt) lastAnswerByQ.set(r.question.id, r);
  }
  const sortedForSample = activeErrors.toSorted(
    (a, b) =>
      Number(b.tag_verified) - Number(a.tag_verified) ||
      (b.wrong_count ?? 1) - (a.wrong_count ?? 1) ||
      (b.auto_confidence ?? 0) - (a.auto_confidence ?? 0)
  );
  const sampleErrors: ErrorBankRecord[] = [];
  const seenTags = new Set<string>();
  for (const e of sortedForSample) {
    const t = String(normalizeTag(e));
    if (!seenTags.has(t)) {
      seenTags.add(t);
      sampleErrors.push(e);
    }
    if (sampleErrors.length >= 5) break;
  }
  for (const e of sortedForSample) {
    if (sampleErrors.length >= 5) break;
    if (!sampleErrors.includes(e)) sampleErrors.push(e);
  }

  const toErrorDetail = (e: ErrorBankRecord, includeContent: boolean) => {
    const last = e.question_id ? lastAnswerByQ.get(e.question_id) : undefined;
    const tag = String(normalizeTag(e));
    const base = {
      source: e.source_label,
      part: e.part,
      chose: e.last_selected_option ?? e.selected_option ?? null,
      correct: e.correct_option,
      seconds: last?.answer.time_spent_seconds ?? e.last_time_spent_seconds ?? null,
      replays: last?.answer.audio_replay_count ?? null,
      lucky_guess: Boolean(e.last_is_lucky_guess),
      times_wrong: e.wrong_count ?? 1,
      tag,
      tag_label: tagLabelSafe(tag),
      tag_verified: Boolean(e.tag_verified),
      confidence: e.auto_confidence ?? null,
      reason: truncate(e.auto_tag_reason, 220) || null,
      evidence: describeEvidence(e) || null,
      teacher_note: truncate(e.teacher_note, 160) || null,
    };
    if (!includeContent) return base;
    return {
      ...base,
      question: truncate(e.question_text, 260),
      options: e.options,
      explanation: truncate(e.explanation, 220) || null,
    };
  };

  // ---------------- Section 5: từ vựng & game ----------------
  const myCards: VocabCardRecord[] = ws.vocabCards.filter((c) => c.student_id === studentId);
  const approved = myCards.filter((c) => (c.status ?? 'approved') === 'approved');
  const nowMs = Date.now();
  const dueCards = approved.filter((c) => new Date(c.next_review_at).getTime() <= nowMs);
  const weakCards = approved
    .filter((c) => c.mastery_level <= 1)
    .sort((a, b) => a.mastery_level - b.mastery_level)
    .slice(0, 8);
  const sessions = (ws.vocabGameSessions ?? []).filter(
    (s) => s.student_id === studentId && (!sinceMs || inRange(s.played_at))
  );
  const missedWords = aggregateTopMissedWords(sessions, approved, 8);
  const gameSummary = (['word_search', 'word_scramble', 'match', 'gravity', 'audition'] as const)
    .map((g) => {
      const list = sessions.filter((s) => s.game_type === g);
      if (list.length === 0) return null;
      const accs = list.map((s) => s.accuracy).filter((x): x is number => typeof x === 'number');
      return {
        game: g,
        plays: list.length,
        best_score: Math.max(...list.map((s) => s.score)),
        avg_accuracy: accs.length ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) : null,
        last_played: list.map((s) => s.played_at).sort().slice(-1)[0],
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const recentProposeSince = sinceMs || nowMs - 7 * 86400000;
  const studentProposed = myCards.filter(
    (c) => c.requested_by === 'student' && new Date(c.created_at).getTime() >= recentProposeSince
  );

  // ---------------- IELTS Writing & 7 Mã lỗi ----------------
  const scopedWriting = writingSubmissions
    .filter((w) => w.student_id === studentId && (!sinceMs || inRange(w.updated_at)))
    .sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  const writingTagTotals: Record<string, number> = {};
  for (const w of scopedWriting) {
    if (w.error_summary_counts && Object.keys(w.error_summary_counts).length > 0) {
      for (const [k, v] of Object.entries(w.error_summary_counts)) {
        writingTagTotals[k] = (writingTagTotals[k] ?? 0) + (Number(v) || 0);
      }
    } else {
      for (const ann of w.annotations ?? []) {
        writingTagTotals[ann.tag_code] = (writingTagTotals[ann.tag_code] ?? 0) + 1;
      }
    }
  }
  const writingBands = scopedWriting
    .map((w) => w.criteria_scores?.overall_band)
    .filter((b): b is number => typeof b === 'number');
  const writingSummary = {
    total_submissions: scopedWriting.length,
    completed_count: scopedWriting.filter((w) => w.workflow_status === 'completed').length,
    needs_redo_count: scopedWriting.filter((w) => w.workflow_status === 'needs_redo').length,
    band_trend: writingBands,
    latest_band: writingBands.length > 0 ? writingBands[writingBands.length - 1] : null,
    high_risk_flags: scopedWriting.filter((w) => w.draft1_telemetry?.ai_risk_level === 'high').length,
    error_counts_by_tag: DEFAULT_WRITING_ERROR_TAGS.map((t) => ({
      code: t.code,
      label: t.label,
      count: writingTagTotals[t.code] ?? 0,
    })).filter((x) => x.count > 0),
  };

  // ---------------- Speaking & Shadowing ----------------
  const scopedSpeaking = speakingSubmissions
    .filter((s) => s.student_id === studentId && (!sinceMs || inRange(s.updated_at)))
    .sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  const speakingCatCounts: Record<string, number> = {};
  const speakingPronunWords: string[] = [];
  for (const s of scopedSpeaking) {
    for (const n of s.timestamp_notes ?? []) {
      speakingCatCounts[n.category] = (speakingCatCounts[n.category] ?? 0) + 1;
      if (n.error_word_or_phrase) {
        speakingPronunWords.push(n.error_word_or_phrase);
      }
    }
  }
  const speakingBands = scopedSpeaking
    .map((s) => s.rubric_scores?.overall_band)
    .filter((b): b is number => typeof b === 'number');
  const shadowingPcts = scopedSpeaking
    .map((s) => s.rubric_scores?.shadowing_match_pct)
    .filter((p): p is number => typeof p === 'number');
  const speakingSummary = {
    total_submissions: scopedSpeaking.length,
    completed_count: scopedSpeaking.filter((s) => s.workflow_status === 'completed').length,
    needs_redo_count: scopedSpeaking.filter((s) => s.workflow_status === 'needs_redo').length,
    band_trend: speakingBands,
    latest_band: speakingBands.length > 0 ? speakingBands[speakingBands.length - 1] : null,
    avg_shadowing_match_pct:
      shadowingPcts.length > 0
        ? Math.round(shadowingPcts.reduce((a, b) => a + b, 0) / shadowingPcts.length)
        : null,
    note_counts_by_category: (
      Object.keys(SPEAKING_NOTE_CATEGORY_META) as SpeakingNoteCategory[]
    )
      .map((cat) => ({
        category: cat,
        label: SPEAKING_NOTE_CATEGORY_META[cat].label,
        count: speakingCatCounts[cat] ?? 0,
      }))
      .filter((x) => x.count > 0),
    flagged_words_or_phrases: Array.from(new Set(speakingPronunWords)).slice(0, 12),
  };

  // ---------------- Dựng JSON ----------------
  const activeTracks = resolveStudentActiveTracks(student);
  const hasToeicTrack = activeTracks.includes('toeic');
  const isToeicOnly = activeTracks.length === 1 && hasToeicTrack;
  const trackGoals = buildStudentTrackGoals(student);
  const goalsHeadline = formatStudentGoalsHeadline(student);
  const targetText = `${student.current_listening + student.current_reading} → ${student.target_score}`;
  const sessionLabel = manual.sessionNumber.trim() || '[Số]';
  const progressSummary = buildStudentProgressSummaryFromWorkspace(ws, studentId);
  const milestoneProgress =
    hasToeicTrack && progressSummary ? calculateStudentProgress(progressSummary) : null;

  const json: Record<string, unknown> = {
    report_type: isToeicOnly ? 'toeic_student_progress_report' : 'student_progress_report',
    generated_at: new Date().toISOString(),
    scope: { since: manual.sinceDate || 'toàn bộ lịch sử', submissions_included: subs.length },
    ai_instructions: {
      role: isToeicOnly
        ? 'Bạn là chuyên gia luyện thi TOEIC 1-1. Dữ liệu dưới đây của MỘT học sinh, đã ẩn danh (không PIN/ID).'
        : 'Bạn là chuyên gia huấn luyện tiếng Anh 1-1 (IELTS / THPT QG / Giao tiếp / TOEIC). Dữ liệu dưới đây của MỘT học sinh, đã ẩn danh (không PIN/ID).',
      tasks: [
        'Chẩn đoán 3 nguyên nhân gốc rễ lớn nhất (ưu tiên lỗi lặp lại, đã được GV duyệt nhãn).',
        'Phân biệt lỗi kiến thức, lỗi kỹ năng (nghe/đọc trước 8s), lỗi hành vi (khoanh đại, đổi đáp án, quá giờ).',
        'Đề xuất giáo án buổi tới theo đúng thời lượng, kèm phân bổ phút cho từng phần.',
        'Gợi ý bài tập BTVN cụ thể (Part, số câu, giới hạn thời gian).',
        'Chỉ ra từ vựng cần ôn trước và cách ôn (SRS/Game/Active Recall).',
      ],
      notes: [
        'real_correct = số câu đúng trừ các câu đúng nhưng HS tự đánh dấu khoanh đại.',
        'tag_verified=false nghĩa là nhãn do máy gắn, chưa được GV duyệt, độ tin cậy thấp hơn.',
        'Mục "teacher_observations" là quan sát định tính của GV và có trọng số cao nhất.',
      ],
    },
    student: {
      alias: 'HS',
      name: student.name,
      active_tracks: activeTracks,
      track_goals: trackGoals.map((g) => g.shortBadge),
      current_listening: student.current_listening,
      current_reading: student.current_reading,
      target_score: student.target_score,
    },
    milestone_progress: milestoneProgress
      ? {
          total_percent: milestoneProgress.totalPercent,
          raw_total_percent: milestoneProgress.rawTotalPercent,
          current_milestone: milestoneProgress.currentMilestone.title,
          next_milestone: milestoneProgress.nextMilestone?.title ?? null,
          completed_sessions: milestoneProgress.summary.student_profile.completed_sessions,
          total_sessions: milestoneProgress.summary.student_profile.total_sessions,
          pillars: milestoneProgress.pillars,
          red_flags: milestoneProgress.redFlags,
          is_milestone_held: milestoneProgress.isMilestoneHeld,
        }
      : null,
    context: {
      session_number: manual.sessionNumber || null,
      total_sessions: manual.totalSessions || null,
      next_session_minutes: manual.nextSessionMinutes || null,
      previous_homework: HOMEWORK_LABEL[manual.homeworkStatus],
      materials_used: usedLines,
    },
    submissions: subs.map((s) => ({
      assignment: assignById.get(s.assignment_id)?.title ?? 'Bài tập',
      submitted_at: s.submitted_at,
      score: `${s.score_correct}/${s.score_total}`,
      minutes: Math.round(s.total_seconds / 60),
      tab_switches: s.tab_switch_count,
    })),
    part_performance: perPart,
    root_cause_ranking: topTags,
    transfer_mastery_breakdown: {
      relapsed_tags: relapsedTags.map((t) => ({ tag: t.tag_id, label: tagLabelSafe(t.tag_id), recent_accuracy: t.recent_unseen_accuracy })),
      resolved_only_tags: resolvedOnlyTags.map((t) => ({ tag: t.tag_id, label: tagLabelSafe(t.tag_id) })),
      transfer_mastered_tags: transferMasteredTags.map((t) => ({ tag: t.tag_id, label: tagLabelSafe(t.tag_id), distinct_days: t.unseen_distinct_days })),
    },
    priority_weaknesses: ranked,
    active_errors: activeErrors.map((e) => toErrorDetail(e, true)),
    vocabulary: {
      approved_total: approved.length,
      due_count: dueCards.length,
      low_mastery_words: weakCards.map((c) => ({ word: c.word, meaning: c.toeic_meaning, mastery: c.mastery_level })),
      due_words: dueCards.slice(0, 12).map((c) => c.word),
      pending_requests: myCards.filter((c) => c.status === 'pending').map((c) => c.word),
      student_proposed_recent: studentProposed.map((c) => ({ word: c.word, status: c.status ?? 'approved', note: truncate(c.student_note, 80) || null })),
      direction_stats: 'Chưa ghi nhận (lựa chọn chiều học lưu cục bộ trên máy học sinh)',
    },
    game: {
      sessions: sessions.length,
      by_game: gameSummary,
      most_missed_words: missedWords.map((m) => ({ word: m.word, times_missed: m.count, meaning: m.card?.toeic_meaning ?? null })),
    },
    extensive_reading: readingBookReports,
    ielts_writing: writingSummary,
    speaking_shadowing: speakingSummary,
    teacher_observations: {
      student_self_explanation: manual.studentSelfExplanation.trim() || null,
      listen_vs_read_gap: manual.listenReadGap.trim() || null,
      energy_and_mood: manual.energyNotes.trim() || null,
      requests_for_next_session: manual.nextSessionRequests.trim() || null,
    },
    tag_glossary: Object.fromEntries(
      Array.from(
        new Set([
          ...activeErrors.map((e) => String(normalizeTag(e))),
          ...ranked.map((r) => r.tag as string),
        ])
      )
        .filter((t) => isKnownErrorTagId(t))
        .map((t) => [t, ERROR_TAXONOMY[t as ErrorTagId].label])
    ),
  };

  // ---------------- Dựng Markdown theo mẫu ----------------
  const L: string[] = [];
  const dash = (v: string) => (v.trim() ? v.trim() : '[GV bổ sung]');

  L.push(`# BÁO CÁO TIẾN ĐỘ SAU BUỔI ${sessionLabel} – HỌC SINH: ${student.name}`);
  L.push('');
  if (milestoneProgress) {
    L.push(buildMilestoneMarkdownSection(milestoneProgress));
    L.push('');
  }
  L.push('## 1. Bối cảnh & Ngữ liệu');
  L.push(
    `- Mục tiêu: ${goalsHeadline}${
      hasToeicTrack
        ? ` (${targetText} · LC hiện ${student.current_listening} / RC hiện ${student.current_reading})`
        : ''
    } | Đã học: ${manual.sessionNumber || '?'}/${manual.totalSessions || '?'} buổi`
  );
  L.push(
    `- Thời lượng buổi tới: ${manual.nextSessionMinutes || '?'} phút | BTVN buổi trước: ${HOMEWORK_LABEL[manual.homeworkStatus]}`
  );
  L.push(
    `- Phạm vi dữ liệu: ${manual.sinceDate ? `từ ${manual.sinceDate}` : 'toàn bộ lịch sử'} · ${subs.length} bài nộp`
  );
  L.push(`- Đề & câu đã dùng: ${usedLines.length ? usedLines.join(' | ') : 'Chưa có bài nộp trong phạm vi'}`);
  if (readingBookReports.length) {
    L.push(
      `- Extensive Reading: ${readingBookReports
        .map((b) => `${b.book} – đã nộp ${b.sections.length}/${b.total_sections} mục (${b.sections.map((s) => s.section).join(', ')})`)
        .join(' | ')}`
    );
  } else {
    L.push('- Extensive Reading: Chưa có bài nộp');
  }
  L.push('');

  L.push('## 2. Hiệu suất & Hành vi CBT theo Part');
  if (perPart.length === 0) L.push('- Chưa có dữ liệu bài nộp.');
  for (const p of perPart) {
    const parts: string[] = [`Part ${p.part}: ${p.correct}/${p.total} đúng (${pct(p.correct, p.total)})`];
    if (p.lucky_guess > 0) parts.push(`Thực trừ khoanh đại: ${p.real_correct}/${p.total}`);
    parts.push(`TB: ${p.avg_seconds}s/câu`);
    if (p.part <= 4) {
      parts.push(`Nghe lại ≥2 lần: ${p.replay_ge2} câu`);
      if (p.part >= 3) parts.push(`Đọc trước 8s: ${p.opening_8s_miss > 0 ? `Bị hụt đầu băng (${p.opening_8s_miss} câu)` : 'Đạt'}`);
    } else {
      parts.push(`Câu >35s: ${p.over_35s}`);
      parts.push(`Đổi Đúng→Sai: ${p.changed_right_to_wrong}`);
    }
    if (p.blank > 0) parts.push(`Bỏ trống: ${p.blank}`);
    if (p.health !== null) parts.push(`Điểm sức khỏe: ${p.health}/100`);
    L.push(`- ${parts.join(' | ')}`);
  }
  L.push('');

  L.push(`## 3. Top Lỗi gốc rễ (Error Bank – ${verifiedCount}/${activeErrors.length} câu đã duyệt nhãn)`);
  if (relapsedTags.length > 0) {
    L.push(
      `- **Kỹ năng tái phát (Relapsed — ưu tiên #1):** ${relapsedTags
        .map((t) => `${tagLabelSafe(t.tag_id)} (chính xác 4 câu mới gần nhất: ${t.recent_unseen_accuracy}%)`)
        .join(', ')}`
    );
  }
  if (resolvedOnlyTags.length > 0) {
    L.push(
      `- **Mới sửa câu cũ chưa chứng minh trên câu mới (Resolved-only):** ${resolvedOnlyTags
        .map((t) => tagLabelSafe(t.tag_id))
        .join(', ')}`
    );
  }
  if (transferMasteredTags.length > 0) {
    L.push(
      `- **Đã làm chủ chuyển giao (Transfer-Verified Mastered):** ${transferMasteredTags
        .map((t) => `${tagLabelSafe(t.tag_id)} (${t.unseen_distinct_days} ngày câu mới)`)
        .join(', ')}`
    );
  }
  if (topTags.length === 0) L.push('- Hiện không còn câu sai tồn đọng.');
  topTags.forEach((t, i) => {
    const note = [...t.evidence, ...t.reasons].filter(Boolean).slice(0, 3).join(' ; ');
    L.push(
      `${i + 1}. ${t.label} – ${t.count} câu (Part ${t.parts.join('/')}${t.verified < t.count ? `, ${t.count - t.verified} chưa duyệt` : ''})${note ? ` – Ghi chú: ${note}` : ''}`
    );
  });
  L.push('');

  L.push('## 4. Mẫu 3–5 câu sai tiêu biểu');
  if (sampleErrors.length === 0) L.push('- Không có.');
  for (const e of sampleErrors) {
    const d = toErrorDetail(e, false) as ReturnType<typeof toErrorDetail> & {
      seconds: number | null;
      replays: number | null;
    };
    const bits = [
      `Chọn (${d.chose ?? 'bỏ trống'})`,
      `Đúng (${d.correct})`,
      d.part <= 4 ? (d.replays ? `Nghe ${d.replays} lần` : null) : d.seconds !== null ? `${d.seconds}s` : null,
      d.chose && d.chose === d.correct ? 'Đúng nhưng chưa chắc (khoanh đại/đã đánh dấu)' : null,
      d.lucky_guess ? 'Khoanh đại' : null,
      `Sai ${d.times_wrong} lần`,
      `Lỗi: ${d.tag_label}${d.tag_verified ? '' : ' (máy gắn)'}`,
      d.evidence,
    ].filter(Boolean);
    L.push(`- [${d.source} | P${d.part}]: ${bits.join(' | ')}`);
  }
  L.push('');

  L.push('## 5. Từ vựng SRS & Game');
  L.push(
    `- Từ quá hạn SRS: ${dueCards.length}/${approved.length} | Chiều Việt+Ảnh→Anh: Chưa ghi nhận (lưu cục bộ trên máy HS)`
  );
  L.push(
    `- Từ hay sai trong Game/SRS: ${
      missedWords.length || weakCards.length
        ? [
            ...missedWords.map((m) => `${m.word} (sai ${m.count} lần${m.card ? `, ${m.card.toeic_meaning}` : ''})`),
            ...weakCards
              .filter((c) => !missedWords.some((m) => m.word.toLowerCase() === c.word.toLowerCase()))
              .slice(0, Math.max(0, 8 - missedWords.length))
              .map((c) => `${c.word} (mức nhớ ${c.mastery_level})`),
          ].join('; ')
        : 'Chưa có dữ liệu'
    }`
  );
  if (gameSummary.length) {
    L.push(
      `- Game: ${gameSummary
        .map((g) => `${g.game} ${g.plays} lượt, điểm cao nhất ${g.best_score}${g.avg_accuracy !== null ? `, chính xác TB ${g.avg_accuracy}%` : ''}`)
        .join(' | ')}`
    );
  } else {
    L.push('- Game: Chưa chơi lượt nào trong phạm vi.');
  }
  L.push(
    `- Từ mới HS đề xuất${manual.sinceDate ? '' : ' (7 ngày gần nhất)'}: ${
      studentProposed.length
        ? studentProposed.map((c) => `${c.word}${c.status === 'pending' ? ' (chờ duyệt)' : ''}`).join(', ')
        : 'Không có'
    }`
  );
  L.push('');

  L.push('## 6. Extensive Reading');
  if (readingBookReports.length === 0) L.push('- Chưa có dữ liệu.');
  for (const b of readingBookReports) {
    L.push(`- ${b.book}: ${b.sections.map((s) => `${s.section} ${s.auto_score}`).join(', ')}`);
    for (const s of b.sections) {
      if (s.teacher_feedback) L.push(`  - Nhận xét GV (${s.section}): ${s.teacher_feedback}`);
      for (const oa of s.open_answers.slice(0, 3)) L.push(`  - Bài mở/viết (${s.section} – ${oa.exercise}): "${oa.text}"`);
    }
  }
  L.push('');

  if (scopedWriting.length > 0) {
    L.push('### IELTS Writing & 7 Mã lỗi');
    L.push(
      `- Đã nộp: ${writingSummary.total_submissions} bài (Hoàn thành: ${writingSummary.completed_count}, Đợi sửa Bản 2: ${writingSummary.needs_redo_count})${
        writingSummary.latest_band !== null
          ? ` | Band gần nhất: ${writingSummary.latest_band.toFixed(1)}`
          : ''
      }`
    );
    if (writingSummary.error_counts_by_tag.length > 0) {
      L.push(
        `- Phân bố lỗi Writing: ${writingSummary.error_counts_by_tag
          .map((e) => `${e.code} (${e.label}): ${e.count}`)
          .join(' · ')}`
      );
    }
    if (writingSummary.high_risk_flags > 0) {
      L.push(`- Cảnh báo trung thực AI (Mức Đỏ): ${writingSummary.high_risk_flags} bài`);
    }
    L.push('');
  }

  if (scopedSpeaking.length > 0) {
    L.push('### Speaking & Shadowing');
    L.push(
      `- Đã nộp: ${speakingSummary.total_submissions} bài (Hoàn thành: ${speakingSummary.completed_count}, Thu âm lại: ${speakingSummary.needs_redo_count})${
        speakingSummary.latest_band !== null
          ? ` | Band gần nhất: ${speakingSummary.latest_band.toFixed(1)}`
          : ''
      }${
        speakingSummary.avg_shadowing_match_pct !== null
          ? ` | Shadowing TB: ${speakingSummary.avg_shadowing_match_pct}%`
          : ''
      }`
    );
    if (speakingSummary.note_counts_by_category.length > 0) {
      L.push(
        `- Phân bố nhận xét theo mốc giây: ${speakingSummary.note_counts_by_category
          .map((c) => `${c.label}: ${c.count}`)
          .join(' · ')}`
      );
    }
    if (speakingSummary.flagged_words_or_phrases.length > 0) {
      L.push(
        `- Từ/cụm sai phát âm hoặc cần nâng cấp: ${speakingSummary.flagged_words_or_phrases.join(', ')}`
      );
    }
    L.push('');
  }

  L.push('## 7. Quan sát định tính trên lớp của GV (Quan trọng nhất)');
  L.push(`- Lý do HS tự giải thích khi chọn sai: ${dash(manual.studentSelfExplanation)}`);
  L.push(`- Lỗi nghe-nhìn (nhìn script biết, nghe không ra): ${dash(manual.listenReadGap)}`);
  L.push(`- Điểm tụt năng lượng / Tâm lý: ${dash(manual.energyNotes)}`);
  L.push(`- Yêu cầu đặc biệt cho buổi tới của GV: ${dash(manual.nextSessionRequests)}`);
  L.push('');
  L.push('---');
  L.push('### Yêu cầu cho AI');
  L.push(
    `Dựa trên báo cáo trên, hãy: (1) chẩn đoán 3 nguyên nhân gốc rễ chính, (2) lập giáo án buổi tới ${manual.nextSessionMinutes || '120'} phút có phân bổ thời gian, (3) giao BTVN cụ thể (Part, số câu, giới hạn giờ), (4) danh sách từ vựng cần ôn trước. Ưu tiên mục 7 (quan sát của GV) và các lỗi đã được duyệt nhãn.`
  );

  const fileBaseName = `bao-cao-${student.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .toLowerCase()}-${new Date().toISOString().slice(0, 10)}`;

  return {
    markdown: L.join('\n'),
    json,
    fileBaseName,
    stats: {
      wrongActive: activeErrors.length,
      verified: verifiedCount,
      vocabDue: dueCards.length,
      gameSessions: sessions.length,
    },
  };
}
