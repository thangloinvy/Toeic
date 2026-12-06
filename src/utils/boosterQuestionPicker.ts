import type {
  AnswerOption,
  AssignmentRecord,
  ErrorBankRecord,
  ErrorTagId,
  QuestionRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  ToeicPart,
} from '../types';
import type { DraftQuestionInput } from './bulkParser';
import { ERROR_TAXONOMY } from '../constants/errorTaxonomy';
import { extractCanonicalQuestionCode, formatCanonicalCodeLabel } from './questionAudioResolver';

const ALL_LETTERS: AnswerOption[] = ['A', 'B', 'C', 'D'];

/**
 * Shuffles options A-B-C-D for a Reading question so students cannot memorize
 * the letter position (e.g., B) from their previous attempt. Guarantees the
 * correct answer moves to a different slot whenever >= 2 valid options exist.
 */
export function shuffleReadingOptionsForRedo(
  q: {
    part: ToeicPart;
    group_id?: string | null;
    source_label: string;
    passage_text?: string | null;
    audio_script?: string | null;
    audio_url?: string | null;
    question_text: string;
    options: Record<string, string>;
    correct_option: string;
    explanation: string;
    evidence_sentence?: string | null;
    question_format?: QuestionRecord['question_format'];
    accepted_answers?: string[];
  },
  _orderIndex = 1,
  shuffleEnabled = true
): DraftQuestionInput {
  const activeLetters = ALL_LETTERS.filter((k) => Boolean((q.options[k] ?? '').trim()));
  const origKey = String(q.correct_option ?? 'A').trim().toUpperCase() as AnswerOption;

  if (!shuffleEnabled || activeLetters.length < 2 || !activeLetters.includes(origKey)) {
    return {
      part: q.part,
      group_id: q.group_id ?? null,
      source_label: q.source_label,
      passage_text: q.passage_text ?? null,
      audio_script: q.audio_script ?? null,
      audio_url: q.audio_url ?? null,
      question_text: q.question_text,
      options: {
        A: q.options.A ?? '',
        B: q.options.B ?? '',
        C: q.options.C ?? '',
        D: q.options.D ?? '',
      },
      correct_option: ALL_LETTERS.includes(origKey) ? origKey : 'A',
      explanation: q.explanation ?? '',
      evidence_sentence: q.evidence_sentence ?? null,
      question_format: q.question_format ?? 'mcq_single',
      accepted_answers: q.accepted_answers,
    };
  }

  // Build pairs and Fisher-Yates shuffle
  const entries = activeLetters.map((k) => ({
    letter: k,
    text: q.options[k] ?? '',
    isCorrect: k === origKey,
  }));

  for (let i = entries.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [entries[i], entries[j]] = [entries[j], entries[i]];
  }

  // Ensure the correct answer doesn't land on the exact same letter if possible
  const newCorrectPos = entries.findIndex((e) => e.isCorrect);
  if (newCorrectPos >= 0 && activeLetters[newCorrectPos] === origKey && entries.length > 1) {
    const swapIdx = (newCorrectPos + 1) % entries.length;
    [entries[newCorrectPos], entries[swapIdx]] = [entries[swapIdx], entries[newCorrectPos]];
  }

  const nextOptions: Record<AnswerOption, string> = {
    A: q.options.A ?? '',
    B: q.options.B ?? '',
    C: q.options.C ?? '',
    D: q.options.D ?? '',
  };
  let nextCorrectKey: AnswerOption = origKey;

  activeLetters.forEach((slotKey, idx) => {
    const entry = entries[idx];
    nextOptions[slotKey] = entry.text;
    if (entry.isCorrect) {
      nextCorrectKey = slotKey;
    }
  });

  return {
    part: q.part,
    group_id: q.group_id ?? null,
    source_label: q.source_label,
    passage_text: q.passage_text ?? null,
    audio_script: q.audio_script ?? null,
    audio_url: q.audio_url ?? null,
    question_text: q.question_text,
    options: nextOptions,
    correct_option: nextCorrectKey,
    explanation: q.explanation ?? '',
    evidence_sentence: q.evidence_sentence ?? null,
    question_format: q.question_format ?? 'mcq_single',
    accepted_answers: q.accepted_answers,
  };
}

function normalizeStemKey(text: string | null | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
}

function getTagSearchKeywords(tag: string | null | undefined): string[] {
  switch (tag) {
    case 'word_form':
      return ['suffix', 'noun', 'verb', 'adjective', 'adverb', 'từ loại', 'danh từ', 'tính từ', 'trạng từ', '-tion', '-ment', '-ly'];
    case 'verb_tense_voice':
      return ['tense', 'passive', 'active', 'participle', 'gerund', 'infinitive', 'thì', 'bị động', 'chia động từ'];
    case 'prep_conjunction':
      return ['preposition', 'conjunction', 'clause', 'despite', 'although', 'because', 'while', 'liên từ', 'giới từ'];
    case 'pronoun_agreement':
      return ['pronoun', 'reflexive', 'possessive', 'subject-verb', 'đại từ', 'số ít', 'số nhiều'];
    case 'collocation_vocab':
      return ['meaning', 'vocabulary', 'collocation', 'synonym', 'nghĩa', 'từ vựng'];
    case 'wh_word_miss':
      return ['who', 'where', 'when', 'why', 'how', 'which', 'what'];
    case 'sound_alike_trap':
    case 'same_word_trap':
      return ['homophone', 'similar sound', 'đồng âm', 'lặp từ', 'same word'];
    case 'yes_no_indirect':
      return ['indirect', 'actually', 'haven’t', "haven't", 'depends', 'gián tiếp'];
    case 'distractor_trap':
    case 'inference_miss':
      return ['infer', 'imply', 'most likely', 'not mentioned', 'except', 'suy luận', 'bẫy'];
    case 'paraphrase_gap':
    case 'synonym_paraphrase_gap':
      return ['paraphrase', 'synonym', 'đồng nghĩa', 'diễn đạt lại'];
    default: {
      const meta = tag ? ERROR_TAXONOMY[tag as ErrorTagId] : null;
      return meta ? [meta.label.toLowerCase()] : [];
    }
  }
}

export interface PickBoosterQuestionsInput {
  studentId: string;
  targetPart: ToeicPart;
  targetTag?: string | null;
  allQuestions: readonly QuestionRecord[];
  allAssignments?: readonly AssignmentRecord[];
  studentSubmissions: readonly SubmissionRecord[];
  studentSubmissionAnswers: readonly SubmissionAnswerRecord[];
  studentErrorBank: readonly ErrorBankRecord[];
  excludeQuestionIds?: readonly string[];
  limit?: number;
}

export interface PickBoosterQuestionsResult {
  matched: QuestionRecord[];
  totalPoolAvailable: number;
}

/**
 * Picks BRAND-NEW questions from the teacher's assignment bank for targeted remediation,
 * strictly excluding EVERY question already answered by `studentId` (via submissions +
 * submission_answers + error_bank + explicit excludeQuestionIds), matching canonical codes
 * and stems to prevent cross-assignment duplicate repeats.
 */
export function pickNewBoosterQuestionsFromBank(
  input: PickBoosterQuestionsInput
): PickBoosterQuestionsResult {
  const {
    studentId,
    targetPart,
    targetTag,
    allQuestions,
    allAssignments = [],
    studentSubmissions,
    studentSubmissionAnswers,
    studentErrorBank,
    excludeQuestionIds = [],
    limit = 5,
  } = input;

  const studentSubIds = new Set(
    studentSubmissions.filter((s) => s.student_id === studentId).map((s) => s.id)
  );
  const attemptedQIds = new Set<string>(excludeQuestionIds);
  const attemptedCanonicalCodes = new Set<string>();
  const attemptedStems = new Set<string>();

  const questionById = new Map(allQuestions.map((q) => [q.id, q]));

  for (const sa of studentSubmissionAnswers) {
    if (!studentSubIds.has(sa.submission_id)) continue;
    attemptedQIds.add(sa.question_id);
    const orig = questionById.get(sa.question_id);
    if (orig) {
      const code = formatCanonicalCodeLabel(
        extractCanonicalQuestionCode(orig.source_label, orig.question_text, orig.audio_url)
      );
      if (code) attemptedCanonicalCodes.add(code.toLowerCase());
      const st = normalizeStemKey(orig.question_text);
      if (st.length >= 12) attemptedStems.add(st);
    }
  }

  for (const eb of studentErrorBank) {
    if (eb.student_id !== studentId) continue;
    if (eb.question_id) attemptedQIds.add(eb.question_id);
    const code = formatCanonicalCodeLabel(
      extractCanonicalQuestionCode(eb.source_label, eb.question_text, eb.audio_url)
    );
    if (code) attemptedCanonicalCodes.add(code.toLowerCase());
    const st = normalizeStemKey(eb.question_text);
    if (st.length >= 12) attemptedStems.add(st);
  }

  // Also exclude questions already sitting inside a booster/redo drill assigned specifically to this student
  const assignedRemediationAssignIds = new Set(
    allAssignments
      .filter(
        (a) =>
          (a.student_id === studentId ||
            (Array.isArray(a.assigned_student_ids) &&
              a.assigned_student_ids.includes(studentId))) &&
          ((a.code ?? '').toUpperCase().startsWith('REDO-') ||
            (a.code ?? '').toUpperCase().startsWith('BOOST-'))
      )
      .map((a) => a.id)
  );

  const keywords = getTagSearchKeywords(targetTag);
  const isListening = targetPart <= 4;

  const eligible: Array<{ q: QuestionRecord; score: number }> = [];
  const seenCodes = new Set<string>();
  const seenStems = new Set<string>();

  for (const q of allQuestions) {
    if (attemptedQIds.has(q.id)) continue;
    if (assignedRemediationAssignIds.has(q.assignment_id)) continue;
    if (q.question_format && q.question_format !== 'mcq_single') continue;

    // Must match broad skill domain (Listening vs Reading)
    const qIsListening = q.part <= 4;
    if (qIsListening !== isListening) continue;

    // Require usable stem text (avoid bare placeholder Q7 lines with no script/text)
    const hasUsableStem =
      q.part >= 5
        ? Boolean((q.question_text ?? '').trim())
        : Boolean((q.audio_url ?? '').trim() || (q.audio_script ?? '').trim());
    if (!hasUsableStem) continue;

    const code = formatCanonicalCodeLabel(
      extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
    )?.toLowerCase();
    if (code && (attemptedCanonicalCodes.has(code) || seenCodes.has(code))) continue;

    const stem = normalizeStemKey(q.question_text);
    if (stem.length >= 12 && (attemptedStems.has(stem) || seenStems.has(stem))) continue;

    let score = 0;
    if (q.part === targetPart) score += 100;
    else if (Math.abs(q.part - targetPart) === 1) score += 20;

    if (keywords.length > 0) {
      const haystack = `${q.question_text} ${q.explanation} ${q.source_label}`.toLowerCase();
      for (const kw of keywords) {
        if (haystack.includes(kw)) score += 15;
      }
    }

    if (code) seenCodes.add(code);
    if (stem.length >= 12) seenStems.add(stem);
    eligible.push({ q, score });
  }

  eligible.sort((a, b) => b.score - a.score);

  // Prefer exact part matches when available; allow same-skill fallback only if needed
  const exactPartPool = eligible.filter((x) => x.q.part === targetPart);
  const poolToUse = exactPartPool.length > 0 ? exactPartPool : eligible;

  return {
    matched: poolToUse.slice(0, Math.max(1, limit)).map((x) => x.q),
    totalPoolAvailable: poolToUse.length,
  };
}

export function buildAiBoosterPrompt(params: {
  part: ToeicPart;
  primaryTag?: string | null;
  sampleErrors: readonly ErrorBankRecord[];
  count?: number;
}): string {
  const { part, primaryTag, sampleErrors, count = 5 } = params;
  const tagMeta = primaryTag ? ERROR_TAXONOMY[primaryTag as ErrorTagId] : null;
  const tagLabel = tagMeta ? `${tagMeta.label} (${tagMeta.hint})` : 'dạng lỗi đang yếu';

  const samples = sampleErrors
    .slice(0, 3)
    .map((eb, idx) => {
      const opts = ['A', 'B', 'C', 'D']
        .filter((k) => Boolean(eb.options[k]?.trim()))
        .map((k) => `(${k}) ${eb.options[k]}`)
        .join(' | ');
      return `Ví dụ ${idx + 1} (${eb.source_label}):\n${eb.question_text}\n${opts}\nĐáp án đúng: ${eb.correct_option} | HS chọn nhầm: ${eb.last_selected_option ?? eb.selected_option ?? '—'}`;
    })
    .join('\n\n');

  return [
    `Hãy đóng vai chuyên gia ra đề TOEIC chuẩn ETS. Tạo cho tôi đúng ${count} câu hỏi MỚI HOÀN TOÀN (không trùng câu mẫu) cho Part ${part}, tập trung xoáy sâu vào lỗ hổng: ${tagLabel}.`,
    samples ? `\nDưới đây là câu học sinh hay sai để bám đúng độ khó và bẫy nhiễu:\n${samples}` : '',
    `\nYÊU CẦU ĐỊNH DẠNG BẮT BUỘC (để dán nhập 1-click vào hệ thống):`,
    `Source: BOOSTER | Part ${part} | ${tagMeta?.label ?? 'Luyện bổ sung'}`,
    `Q1. [Nội dung câu hỏi tiếng Anh]`,
    `(A) [Phương án A]`,
    `(B) [Phương án B]`,
    `(C) [Phương án C]`,
    part !== 2 ? `(D) [Phương án D]` : '',
    `Đáp án: A`,
    `Giải thích: [Giải thích ngắn bằng tiếng Việt tại sao A đúng và các bẫy còn lại sai]`,
  ]
    .filter(Boolean)
    .join('\n');
}

const STOPWORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'almost', 'already', 'always', 'among',
  'another', 'answer', 'around', 'because', 'before', 'being', 'below', 'between', 'could',
  'didnt', 'doesnt', 'doing', 'during', 'either', 'every', 'first', 'found', 'getting',
  'going', 'great', 'having', 'heres', 'however', 'inside', 'instead', 'into', 'likely',
  'looking', 'making', 'maybe', 'meeting', 'might', 'month', 'morning', 'never', 'nothing',
  'office', 'other', 'people', 'place', 'please', 'question', 'really', 'right', 'should',
  'since', 'someone', 'something', 'still', 'thank', 'thanks', 'their', 'there', 'these',
  'thing', 'think', 'those', 'three', 'through', 'today', 'tomorrow', 'under', 'until',
  'using', 'where', 'which', 'while', 'without', 'would', 'yesterday', 'wrong', 'correct',
  'select', 'choose', 'following', 'according', 'speaker', 'woman', 'talking', 'conversation',
]);

export interface SuggestedBoosterVocab {
  word: string;
  sourceLabel: string;
  exampleSentence: string;
  toeicMeaning: string;
  trapMeaning: string;
}

export function extractSuggestedVocabFromErrors(
  errors: readonly ErrorBankRecord[],
  maxItems = 10
): SuggestedBoosterVocab[] {
  const counts = new Map<
    string,
    { word: string; freq: number; sourceLabel: string; exampleSentence: string }
  >();

  for (const eb of errors) {
    const rawBlob = [
      eb.question_text,
      eb.audio_script ?? '',
      eb.evidence_sentence ?? '',
      eb.options?.A ?? '',
      eb.options?.B ?? '',
      eb.options?.C ?? '',
      eb.options?.D ?? '',
    ].join(' ');

    const tokens = rawBlob.match(/\b[A-Za-z]{5,18}\b/g) ?? [];
    for (const rawWord of tokens) {
      const lower = rawWord.toLowerCase();
      if (STOPWORDS.has(lower)) continue;
      const existing = counts.get(lower);
      if (existing) {
        existing.freq += 1;
      } else {
        const cleanExample = (eb.evidence_sentence || eb.question_text || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 140);
        counts.set(lower, {
          word: lower,
          freq: 1,
          sourceLabel: eb.source_label || `Part ${eb.part}`,
          exampleSentence: cleanExample,
        });
      }
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => b.freq - a.freq || b.word.length - a.word.length)
    .slice(0, maxItems)
    .map((item) => ({
      word: item.word,
      sourceLabel: item.sourceLabel,
      exampleSentence: item.exampleSentence,
      toeicMeaning: '(Điền nhanh nghĩa trọng tâm TOEIC/IELTS)',
      trapMeaning: '',
    }));
}
