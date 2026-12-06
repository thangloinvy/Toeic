import type {
  ClinicErrorFixItem,
  ClinicErrorOptionKey,
  ClinicErrorSentencePart,
  ClinicTrapRules,
  UpsertStructureClinicInput,
} from '../types';

export type TrapIssueCode =
  | 'empty_sentence'
  | 'too_short'
  | 'missing_target_structure'
  | 'double_be_verb'
  | 'forbidden_phrase'
  | 'passive_infinitive';

export interface TrapIssue {
  code: TrapIssueCode;
  severity: 'error' | 'warning';
  matchedText?: string;
  socratic_hint_vi?: string;
  message_vi: string;
}

export interface TrapValidationResult {
  isValid: boolean;
  wordCount: number;
  issues: TrapIssue[];
}

/**
 * Tính độ trùng lặp từ vựng giữa 2 câu (0.0 -> 1.0) để tránh chép nguyên câu mẫu.
 */
export function computeWordOverlapSimilarity(
  sentenceA: string,
  sentenceB: string
): number {
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9'\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

  const wordsA = tokenize(sentenceA);
  const wordsB = tokenize(sentenceB);
  if (wordsA.length === 0 || wordsB.length === 0) return 0;

  const freqB = new Map<string, number>();
  for (const w of wordsB) freqB.set(w, (freqB.get(w) ?? 0) + 1);

  let intersection = 0;
  for (const w of wordsA) {
    const cnt = freqB.get(w) ?? 0;
    if (cnt > 0) {
      intersection += 1;
      freqB.set(w, cnt - 1);
    }
  }

  return (2 * intersection) / (wordsA.length + wordsB.length);
}

const IRREGULAR_PAST_PARTICIPLES = new Set([
  'been',
  'born',
  'brought',
  'built',
  'bought',
  'caught',
  'chosen',
  'cut',
  'done',
  'drawn',
  'driven',
  'eaten',
  'fallen',
  'fed',
  'felt',
  'found',
  'forgiven',
  'forgotten',
  'frozen',
  'given',
  'gone',
  'grown',
  'heard',
  'held',
  'hidden',
  'hit',
  'hurt',
  'kept',
  'known',
  'laid',
  'led',
  'left',
  'lent',
  'let',
  'lost',
  'made',
  'meant',
  'met',
  'paid',
  'put',
  'read',
  'ridden',
  'run',
  'said',
  'seen',
  'sold',
  'sent',
  'set',
  'shown',
  'shut',
  'spoken',
  'spent',
  'stood',
  'struck',
  'taken',
  'taught',
  'told',
  'thought',
  'thrown',
  'understood',
  'worn',
  'won',
  'written',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function normalizeForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/[.!?]+$/, '')
    .trim();
}

function isLikelyPastParticiple(word: string): boolean {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return false;
  if (IRREGULAR_PAST_PARTICIPLES.has(clean)) return true;
  if (clean.endsWith('ed') && clean.length > 4) return true;
  if (clean.endsWith('en') && clean.length > 5 && !['often', 'between', 'children', 'women'].includes(clean)) {
    return true;
  }
  return false;
}

/**
 * Deterministic 100% local TypeScript sentence trap validator (Zero API calls).
 */
export function validateStudentSentence(
  sentence: string,
  rules: ClinicTrapRules,
  options?: { extraMustIncludeAny?: string[] }
): TrapValidationResult {
  const trimmed = sentence.trim();
  const wordCount = countWords(trimmed);
  const issues: TrapIssue[] = [];

  if (!trimmed) {
    return {
      isValid: false,
      wordCount: 0,
      issues: [
        {
          code: 'empty_sentence',
          severity: 'error',
          socratic_hint_vi:
            'Em hãy tự gõ trọn vẹn một câu tiếng Anh vào khung viết trước nhé.',
          message_vi:
            'Em hãy tự gõ một câu tiếng Anh hoàn chỉnh vào ô bên dưới trước khi kiểm tra nhé.',
        },
      ],
    };
  }

  const minWords = Math.max(4, rules.min_words || 8);
  if (wordCount < minWords) {
    issues.push({
      code: 'too_short',
      severity: 'error',
      socratic_hint_vi:
        'Câu của em còn hơi ngắn — thử bổ sung thêm chủ ngữ/tân ngữ hoặc mục đích rõ hơn xem sao?',
      message_vi: `Câu hiện có ${wordCount} từ, còn hơi ngắn. Em hãy phát triển đủ ý tối thiểu ${minWords} từ nhé.`,
    });
  }

  // 1. Check required target structure
  const requiredPool = (
    options?.extraMustIncludeAny && options.extraMustIncludeAny.length > 0
      ? options.extraMustIncludeAny
      : rules.must_include_any ?? []
  )
    .map((p) => p.trim())
    .filter(Boolean);

  if (requiredPool.length > 0) {
    const normalizedLower = trimmed.toLowerCase().replace(/\s+/g, ' ');
    const matched = requiredPool.some((phrase) =>
      normalizedLower.includes(phrase.toLowerCase().replace(/\s+/g, ' '))
    );
    if (!matched) {
      issues.push({
        code: 'missing_target_structure',
        severity: 'error',
        socratic_hint_vi:
          'Em thử kiểm tra xem đã đưa đúng cụm cấu trúc mục tiêu (và dạng số nhiều nếu cần) vào câu chưa nhé?',
        message_vi: `Câu chưa chứa cụm cấu trúc mục tiêu (${requiredPool.slice(0, 3).join(' / ')}). Em kiểm tra lại chính tả và số nhiều nếu có nhé!`,
      });
    }
  }

  // 2. Check double finite BE verb in a single clause
  if (rules.forbid_double_be_verb) {
    // Strip non-finite "to be" first so legitimate "needs to be ..." doesn't false-trigger
    const withoutToBe = trimmed.replace(/\bto\s+be\b/gi, ' __TO_BE__ ');
    // Split at legitimate clause boundaries
    const clauseSegments = withoutToBe.split(
      /(?:[;:]|,\s*(?:and|but|so|yet|while|whereas)\b|\b(?:that|which|who|whom|whose|where|when|because|although|though|even though|since|if|unless|while|whereas|once|after|before)\b)/i
    );

    const finiteBeRegex = /\b(?:am|is|are|was|were|isn't|aren't|wasn't|weren't)\b/gi;
    for (const seg of clauseSegments) {
      const matches = seg.match(finiteBeRegex);
      if (matches && matches.length >= 2) {
        issues.push({
          code: 'double_be_verb',
          severity: 'error',
          matchedText: matches[1],
          socratic_hint_vi:
            'Em thử đọc lại câu xem trong cùng một mệnh đề có đang lỡ xuất hiện 2 động từ chính không nhé?',
          message_vi: `Câu đang bị thừa 2 động từ chính (${matches[0]} ... ${matches[1]}). Khi mở đầu bằng 'It is in the best interests of [Ai đó]', theo sau phải là 'to + V nguyên mẫu'!`,
        });
        break;
      }
    }
  }

  // 3. Check forbidden redundant / trap phrases
  for (const rule of rules.forbidden_words_or_phrases ?? []) {
    const pattern = rule.pattern?.trim();
    if (!pattern) continue;
    const regex = new RegExp(
      `\\b${escapeRegex(pattern).replace(/\s+/g, '\\s+')}\\b`,
      'i'
    );
    const match = trimmed.match(regex);
    if (match) {
      issues.push({
        code: 'forbidden_phrase',
        severity: 'error',
        matchedText: match[0],
        socratic_hint_vi:
          'Em thử soi kỹ lại cụm từ vừa được đánh dấu xem nó có bị lặp lại nghĩa đã nằm sẵn trong cấu trúc mục tiêu không nhé?',
        message_vi: rule.reason_vi,
      });
    }
  }

  // 4. Check awkward passive infinitive inside "in the (best) interests of [X] to be + V3/ed"
  if (rules.forbid_passive_infinitive) {
    const passiveMatch = trimmed.match(
      /\bin\s+the\s+(?:best\s+)?interests?\s+of\s+[^.,!?;]{2,65}?\s+to\s+be\s+([a-z]+)/i
    );
    if (passiveMatch && isLikelyPastParticiple(passiveMatch[1])) {
      issues.push({
        code: 'passive_infinitive',
        severity: 'error',
        matchedText: `to be ${passiveMatch[1]}`,
        socratic_hint_vi:
          'Em thử kiểm tra lại chủ thể sau "of" và động từ phía sau xem đã ở dạng chủ động tự nhiên chưa nhé?',
        message_vi:
          "Hạn chế dùng bị động 'to be + V3/ed' gượng gạo ở đây. Hãy đổi đối tượng sau 'of' thành người chủ động ra quyết định (VD: employers / schools / the government) + 'to V chủ động', hoặc đưa 'V-ing' lên đầu câu!",
      });
    }
  }

  const hasError = issues.some((i) => i.severity === 'error');
  return {
    isValid: !hasError,
    wordCount,
    issues,
  };
}

/**
 * Parses "[A: ...] ... [B: ...] ... [C: ...] ... [D: ...]" into alternating plain text
 * and underlined A/B/C/D chunks.
 */
export function parseMarkedErrorSentence(markup: string): ClinicErrorSentencePart[] {
  const input = (markup ?? '').trim();
  if (!input) return [];

  const parts: ClinicErrorSentencePart[] = [];
  const tagRe = /\[([A-D])\s*:\s*([^\]]+)\]/gi;
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(input)) !== null) {
    if (m.index > cursor) {
      parts.push({ text: input.slice(cursor, m.index) });
    }
    const opt = m[1].toUpperCase() as ClinicErrorOptionKey;
    const chunkText = m[2].trim();
    if (chunkText) {
      parts.push({ text: chunkText, option: opt });
    }
    cursor = tagRe.lastIndex;
  }

  if (cursor < input.length) {
    parts.push({ text: input.slice(cursor) });
  }

  return parts;
}

export function stripErrorSentenceMarkup(markup: string): string {
  const parts = parseMarkedErrorSentence(markup);
  if (parts.length === 0) return (markup ?? '').trim();
  return parts
    .map((p) => p.text)
    .join('')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function serializeErrorSentenceParts(
  parts: readonly ClinicErrorSentencePart[]
): string {
  return parts
    .map((p) => (p.option ? `[${p.option}: ${p.text}]` : p.text))
    .join('');
}

export function resolveErrorFixParts(
  item: ClinicErrorFixItem
): ClinicErrorSentencePart[] {
  if (Array.isArray(item.sentence_parts) && item.sentence_parts.length > 0) {
    return item.sentence_parts;
  }
  if (item.marked_sentence?.trim()) {
    return parseMarkedErrorSentence(item.marked_sentence);
  }
  return [];
}

export function isInteractiveErrorFixItem(item: ClinicErrorFixItem): boolean {
  if (!item.error_option || !/^[A-D]$/.test(item.error_option)) return false;
  const parts = resolveErrorFixParts(item);
  const opts = new Set(parts.map((p) => p.option).filter(Boolean));
  return opts.has('A') && opts.has('B') && opts.has('C') && opts.has('D');
}

export function buildReconstructedErrorFixSentence(
  parts: readonly ClinicErrorSentencePart[],
  targetOption: ClinicErrorOptionKey,
  replacement: string
): string {
  const cleanRepl = replacement.trim();
  return parts
    .map((p) => {
      if (p.option === targetOption) {
        return cleanRepl || p.text;
      }
      return p.text;
    })
    .join('')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export interface SpotAndFixEvaluation {
  status: 'wrong_option' | 'right_option_wrong_fix' | 'passed';
  passed: boolean;
  message_vi: string;
  revealHint: boolean;
  fixedPhrase?: string;
}

/**
 * Evaluates Stage 3 (Error Doctor) A/B/C/D spot-the-error + short replacement phrase.
 */
export function evaluateSpotAndFixAttempt(params: {
  item: ClinicErrorFixItem;
  selectedOption: ClinicErrorOptionKey | null;
  replacementText: string;
  rules: ClinicTrapRules;
}): SpotAndFixEvaluation {
  const { item, selectedOption, replacementText, rules } = params;
  const parts = resolveErrorFixParts(item);
  const errorOpt = item.error_option;

  if (!selectedOption) {
    return {
      status: 'wrong_option',
      passed: false,
      message_vi: 'Em hãy chọn vị trí gạch chân (A, B, C hoặc D) chứa lỗi trước nhé.',
      revealHint: false,
    };
  }

  // Case 1: Student picked a distractor option (not the true error)
  if (errorOpt && selectedOption !== errorOpt) {
    const distractorNote =
      item.distractor_notes?.[selectedOption]?.trim() ||
      `Phần (${selectedOption}) thực chất đã đúng ngữ pháp trong câu này.`;
    return {
      status: 'wrong_option',
      passed: false,
      message_vi: `${distractorNote} Em hãy đọc kỹ gợi ý tư duy bên trên để tìm đúng vị trí sai nhé!`,
      revealHint: true,
    };
  }

  // Case 2: Right option selected -> validate short replacement phrase
  const rawRepl = replacementText.trim();
  const normRepl = normalizeForCompare(rawRepl);
  const targetPartIdx = parts.findIndex((p) => p.option === selectedOption);
  const origPhrase = targetPartIdx >= 0 ? parts[targetPartIdx].text : '';
  const normOrig = normalizeForCompare(origPhrase);

  if (!normRepl) {
    return {
      status: 'right_option_wrong_fix',
      passed: false,
      message_vi: `Em đã bắt đúng ổ bệnh ở vị trí (${selectedOption})! Giờ hãy gõ cụm từ ngắn để thay thế cho "${origPhrase}".`,
      revealHint: false,
    };
  }

  if (normRepl === normOrig) {
    return {
      status: 'right_option_wrong_fix',
      passed: false,
      message_vi: `Em đã chọn đúng vị trí (${selectedOption}), nhưng cụm gõ vào đang giống hệt cụm sai ban đầu ("${origPhrase}"). Hãy sửa lại cụm này nhé!`,
      revealHint: true,
    };
  }

  // Guard duplicate boundary word (e.g., typing "In the" when " the interest of" immediately follows [A: It is in])
  const nextPartText =
    targetPartIdx >= 0 && targetPartIdx + 1 < parts.length
      ? parts[targetPartIdx + 1].text.trimStart()
      : '';
  const nextFirstWord = nextPartText.split(/\s+/)[0]?.toLowerCase() ?? '';
  if (
    nextFirstWord &&
    normRepl.endsWith(` ${nextFirstWord}`) &&
    !(item.accepted_replacements ?? []).some(
      (acc) => normalizeForCompare(acc) === normRepl
    )
  ) {
    const trimmedWithoutBoundary = rawRepl
      .replace(new RegExp(`\\s+${escapeRegex(nextFirstWord)}\\s*$`, 'i'), '')
      .trim();
    return {
      status: 'right_option_wrong_fix',
      passed: false,
      message_vi: `Em đã bắt đúng vị trí (${selectedOption})! Lưu ý ngay sau chỗ gạch chân đã có sẵn chữ "${nextFirstWord}" rồi — em bỏ chữ "${nextFirstWord}" ở cuối cụm sửa (chỉ gõ "${trimmedWithoutBoundary}") nhé!`,
      revealHint: false,
    };
  }

  const reconstructed = buildReconstructedErrorFixSentence(
    parts,
    selectedOption,
    rawRepl
  );

  // Check trap rules on reconstructed sentence / phrase (passive infinitive, double be, forbidden words)
  const trapCheck = validateStudentSentence(reconstructed, {
    ...rules,
    must_include_any: [],
    min_words: 4,
  });

  if (!trapCheck.isValid && trapCheck.issues.length > 0) {
    return {
      status: 'right_option_wrong_fix',
      passed: false,
      message_vi: `Em đã bắt đúng ổ bệnh ở vị trí (${selectedOption})! Tuy nhiên cụm sửa này vẫn dính bẫy: ${trapCheck.issues[0].message_vi}`,
      revealHint: true,
    };
  }

  const matchesAccepted = (item.accepted_replacements ?? []).some(
    (acc) => normalizeForCompare(acc) === normRepl
  );

  let matchesRegex = false;
  if (!matchesAccepted && item.replacement_regex) {
    try {
      const rx = new RegExp(item.replacement_regex, 'i');
      matchesRegex = rx.test(rawRepl.replace(/[.!?]+$/, '').trim());
    } catch {
      matchesRegex = false;
    }
  }

  const matchesFullRef = item.reference_answers.some(
    (ref) => normalizeForCompare(ref) === normalizeForCompare(reconstructed)
  );

  if (matchesAccepted || matchesRegex || matchesFullRef) {
    return {
      status: 'passed',
      passed: true,
      message_vi:
        item.explanation_vi ||
        'Chuẩn xác! Em đã bắt đúng vị trí lỗi và sửa cụm từ hoàn toàn tự nhiên.',
      revealHint: false,
      fixedPhrase: rawRepl.replace(/[.!?]+$/, '').trim(),
    };
  }

  // Diagnostic hint for leftover passive or dummy "it"
  if (/\bto\s+be\s+[a-z]+/i.test(rawRepl)) {
    return {
      status: 'right_option_wrong_fix',
      passed: false,
      message_vi: `Em đã bắt đúng ổ bệnh ở vị trí (${selectedOption})! Nhưng cụm sửa vẫn dùng bị động "to be + V3/ed" — hãy đổi sang chủ thể chủ động + "to V" nhé!`,
      revealHint: true,
    };
  }

  if (/\bit\s+is\b/i.test(rawRepl) && /\bit\b/i.test(origPhrase)) {
    return {
      status: 'right_option_wrong_fix',
      passed: false,
      message_vi: `Em đã bắt đúng vị trí (${selectedOption})! Hãy bỏ chữ "it" bị thừa hoặc cấu trúc chủ ngữ giả ở vị trí này đi nhé.`,
      revealHint: true,
    };
  }

  return {
    status: 'right_option_wrong_fix',
    passed: false,
    message_vi: `Em đã bắt đúng ổ bệnh ở vị trí (${selectedOption})! Tuy nhiên cụm thay thế "${rawRepl}" chưa khớp cấu trúc chuẩn của câu này. Xem lại "Xem trước câu hoàn chỉnh" rồi điều chỉnh ngắn gọn nhé!`,
    revealHint: true,
  };
}

/**
 * Evaluates Stage 3 (Error Doctor) sentence fix attempt against reference answers
 * AND local trap rules so creative valid fixes are also accepted (legacy fallback).
 */
export function evaluateErrorFixAttempt(
  attempt: string,
  item: ClinicErrorFixItem,
  rules: ClinicTrapRules
): { passed: boolean; message_vi: string; trapResult: TrapValidationResult } {
  const normAttempt = normalizeForCompare(attempt);
  const normWrong = normalizeForCompare(item.wrong_sentence);

  if (!normAttempt) {
    return {
      passed: false,
      message_vi: 'Em hãy gõ lại câu hoàn chỉnh đã được sửa vào ô bên dưới nhé.',
      trapResult: validateStudentSentence(attempt, rules),
    };
  }

  if (normAttempt === normWrong) {
    return {
      passed: false,
      message_vi: 'Câu này vẫn y hệt câu sai ban đầu — em hãy sửa chỗ bẫy được gạch dưới nhé!',
      trapResult: validateStudentSentence(attempt, rules),
    };
  }

  const matchesReference = item.reference_answers.some(
    (ref) => normalizeForCompare(ref) === normAttempt
  );

  const trapResult = validateStudentSentence(attempt, {
    ...rules,
    min_words: Math.min(rules.min_words || 8, 6),
  });

  if (matchesReference || trapResult.isValid) {
    return {
      passed: true,
      message_vi: item.explanation_vi || 'Chính xác! Em đã xử lý dứt điểm cái bẫy cấu trúc này.',
      trapResult,
    };
  }

  return {
    passed: false,
    message_vi:
      trapResult.issues[0]?.message_vi ||
      'Câu sửa vẫn còn vướng bẫy cấu trúc. Em xem lại gợi ý hoặc nút Công thức nhé!',
    trapResult,
  };
}

/**
 * Deterministic shuffle helper for Stage 2 chunk ordering cards.
 */
export function shuffleChunksDeterministically(
  chunks: readonly string[],
  seedKey: string
): string[] {
  const arr = [...chunks];
  if (arr.length <= 1) return arr;
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let i = arr.length - 1; i > 0; i--) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const j = Math.abs(hash) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // Ensure it's not identical to original order when > 1 unique chunks
  if (arr.join(' ') === chunks.join(' ') && arr.length > 1) {
    [arr[0], arr[arr.length - 1]] = [arr[arr.length - 1], arr[0]];
  }
  return arr;
}

/**
 * Parses quick JSON or structured Markdown input into a valid UpsertStructureClinicInput draft.
 */
export function parseQuickClinicInput(
  rawInput: string
): { ok: true; draft: UpsertStructureClinicInput } | { ok: false; error: string } {
  const raw = rawInput.trim();
  if (!raw) {
    return { ok: false, error: 'Nội dung nhập nhanh đang trống.' };
  }

  // Strip ```json ... ``` or ``` ... ``` fences if pasted from an LLM
  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenceMatch ? fenceMatch[1] : raw).trim();

  if (candidate.startsWith('{')) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      const title = String(parsed.title ?? '').trim();
      const targetStructure = String(parsed.target_structure ?? '').trim();
      if (!title || !targetStructure) {
        return {
          ok: false,
          error: 'JSON thiếu trường bắt buộc "title" hoặc "target_structure".',
        };
      }

      const rawTheory = (parsed.theory_guide ?? {}) as Record<string, unknown>;
      const rawPractice = (parsed.practice_steps ?? {}) as Record<string, unknown>;
      const rawTraps = (parsed.trap_rules ?? {}) as Record<string, unknown>;

      const draft: UpsertStructureClinicInput = {
        title,
        target_structure: targetStructure,
        track: (['ielts', 'toeic', 'thptqg', 'communication', 'general'].includes(
          String(parsed.track ?? '')
        )
          ? parsed.track
          : 'ielts') as UpsertStructureClinicInput['track'],
        cefr_or_band: String(parsed.cefr_or_band ?? 'Band 6.0 - 7.5+'),
        status: 'published',
        teacher_personal_note:
          typeof parsed.teacher_personal_note === 'string'
            ? parsed.teacher_personal_note
            : null,
        target_class_ids: [],
        assigned_student_ids: [],
        due_at: null,
        theory_guide: {
          core_meaning_vi: String(rawTheory.core_meaning_vi ?? ''),
          core_register_note_vi:
            typeof rawTheory.core_register_note_vi === 'string'
              ? rawTheory.core_register_note_vi
              : undefined,
          formulas: Array.isArray(rawTheory.formulas) ? rawTheory.formulas : [],
          xray_mistakes: Array.isArray(rawTheory.xray_mistakes)
            ? rawTheory.xray_mistakes
            : [],
          concept_check_questions: Array.isArray(rawTheory.concept_check_questions)
            ? rawTheory.concept_check_questions
            : [],
          concept_check_pool: Array.isArray(rawTheory.concept_check_pool)
            ? rawTheory.concept_check_pool
            : undefined,
        },
        practice_steps: {
          inline_choices: Array.isArray(rawPractice.inline_choices)
            ? rawPractice.inline_choices
            : [],
          chunk_orderings: Array.isArray(rawPractice.chunk_orderings)
            ? rawPractice.chunk_orderings
            : [],
          error_fixes: Array.isArray(rawPractice.error_fixes)
            ? (rawPractice.error_fixes as ClinicErrorFixItem[]).map((ef, idx) => {
                const marked = ef.marked_sentence?.trim();
                const parts =
                  Array.isArray(ef.sentence_parts) && ef.sentence_parts.length > 0
                    ? ef.sentence_parts
                    : marked
                      ? parseMarkedErrorSentence(marked)
                      : undefined;
                const cleanWrong =
                  ef.wrong_sentence?.trim() ||
                  (marked ? stripErrorSentenceMarkup(marked) : '');
                return {
                  ...ef,
                  id: ef.id || `ef-${idx + 1}`,
                  wrong_sentence: cleanWrong,
                  sentence_parts: parts,
                  trap_hint_vi: ef.trap_hint_vi || ef.subtle_hint_vi || '',
                  reference_answers: Array.isArray(ef.reference_answers)
                    ? ef.reference_answers
                    : [],
                };
              })
            : [],
          production_prompts: Array.isArray(rawPractice.production_prompts)
            ? rawPractice.production_prompts
            : [],
        },
        trap_rules: {
          must_include_any: Array.isArray(rawTraps.must_include_any)
            ? rawTraps.must_include_any.map(String)
            : [targetStructure],
          forbidden_words_or_phrases: Array.isArray(rawTraps.forbidden_words_or_phrases)
            ? rawTraps.forbidden_words_or_phrases
            : [],
          forbid_double_be_verb: Boolean(rawTraps.forbid_double_be_verb ?? true),
          forbid_passive_infinitive: Boolean(rawTraps.forbid_passive_infinitive ?? false),
          min_words: Number(rawTraps.min_words ?? 8),
        },
      };

      if (draft.theory_guide.formulas.length === 0) {
        return {
          ok: false,
          error: 'JSON cần có ít nhất 1 công thức trong "theory_guide.formulas".',
        };
      }

      return { ok: true, draft };
    } catch (err) {
      return {
        ok: false,
        error: `JSON không hợp lệ: ${err instanceof Error ? err.message : 'Lỗi cú pháp'}.`,
      };
    }
  }

  // Fallback lightweight Markdown parser (# Title, ## Target, ## Meaning, ## Formula, ## Example, ## Mistake, ## Prompt)
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const titleLine = lines.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, '') ?? '';
  const targetLine =
    lines
      .find((l) => /^(?:cấu trúc|structure|target)\s*:/i.test(l))
      ?.split(':')
      .slice(1)
      .join(':')
      .trim() ?? '';
  const meaningLine =
    lines
      .find((l) => /^(?:nghĩa|meaning|phương trình)\s*:/i.test(l))
      ?.split(':')
      .slice(1)
      .join(':')
      .trim() ?? '';
  const formulaLine =
    lines
      .find((l) => /^(?:công thức|formula)\s*:/i.test(l))
      ?.split(':')
      .slice(1)
      .join(':')
      .trim() ?? '';
  const exampleLine =
    lines
      .find((l) => /^(?:ví dụ|example)\s*:/i.test(l))
      ?.split(':')
      .slice(1)
      .join(':')
      .trim() ?? '';

  // Optional Stage 3 lines:
  // "Lỗi: [A: It is] in [B: the best interests] of [C: students to be given] more [D: career advice]. | Đáp án: C | Sửa: schools to give / universities to provide | Gợi ý: ... | Giải thích: ..."
  const mdErrorFixes: ClinicErrorFixItem[] = lines
    .filter((l) => /^(?:lỗi|error\s*fix|sửa\s*lỗi)\s*:/i.test(l))
    .map((line, idx) => {
      const body = line.split(':').slice(1).join(':').trim();
      const chunks = body.split('|').map((s) => s.trim());
      const markedSentence = chunks[0] ?? '';
      let errorOption: ClinicErrorOptionKey = 'C';
      let accepted: string[] = [];
      let subtleHint = '';
      let explanation = '';

      for (const piece of chunks.slice(1)) {
        if (/^(?:đáp án|lỗi|answer)\s*:/i.test(piece)) {
          const ltr = piece.split(':').slice(1).join(':').trim().toUpperCase();
          if (ltr === 'A' || ltr === 'B' || ltr === 'C' || ltr === 'D') {
            errorOption = ltr;
          }
        } else if (/^(?:sửa|fix|thay)\s*:/i.test(piece)) {
          accepted = piece
            .split(':')
            .slice(1)
            .join(':')
            .split('/')
            .map((s) => s.trim())
            .filter(Boolean);
        } else if (/^(?:gợi ý|hint)\s*:/i.test(piece)) {
          subtleHint = piece.split(':').slice(1).join(':').trim();
        } else if (/^(?:giải thích|explain)\s*:/i.test(piece)) {
          explanation = piece.split(':').slice(1).join(':').trim();
        }
      }

      const parts = parseMarkedErrorSentence(markedSentence);
      const wrongSentence = stripErrorSentenceMarkup(markedSentence);
      const refAnswers =
        parts.length > 0 && accepted[0]
          ? [buildReconstructedErrorFixSentence(parts, errorOption, accepted[0])]
          : [];

      return {
        id: `ef-md-${idx + 1}`,
        wrong_sentence: wrongSentence,
        marked_sentence: markedSentence,
        sentence_parts: parts,
        error_option: errorOption,
        accepted_replacements: accepted,
        subtle_hint_vi: subtleHint,
        trap_hint_vi: subtleHint,
        reference_answers: refAnswers,
        explanation_vi:
          explanation ||
          `Sửa vị trí (${errorOption}) thành "${accepted[0] ?? ''}".`,
      };
    });

  if (!titleLine && !targetLine) {
    return {
      ok: false,
      error:
        'Không nhận diện được định dạng Markdown/JSON. Hãy dán JSON theo mẫu hoặc dùng các dòng `# Tiêu đề`, `Cấu trúc: ...`, `Nghĩa: ...`, `Công thức: ...`.',
    };
  }

  const finalTarget = targetLine || titleLine;
  return {
    ok: true,
    draft: {
      title: titleLine || `Phòng khám Cấu trúc: ${finalTarget}`,
      target_structure: finalTarget,
      track: 'ielts',
      cefr_or_band: 'Band 6.0 - 7.5+',
      status: 'published',
      target_class_ids: [],
      assigned_student_ids: [],
      teacher_personal_note: null,
      due_at: null,
      theory_guide: {
        core_meaning_vi: meaningLine || `${finalTarget}: cấu trúc trọng tâm cần nắm vững.`,
        formulas: [
          {
            id: 'f-md-1',
            label: 'Công thức chuẩn',
            formula_pattern: formulaLine || finalTarget,
            usage_note_vi: 'Ghi nhớ trật tự từ và động từ đi kèm.',
            good_example_en: exampleLine || `Practice using ${finalTarget} naturally.`,
            good_example_vi: 'Ví dụ minh họa mẫu chuẩn ngữ pháp.',
          },
        ],
        xray_mistakes: [],
        concept_check_questions: [
          {
            id: 'cc-md-1',
            question_vi: `Cấu trúc "${finalTarget}" được dùng chuẩn nhất theo công thức nào?`,
            options: [
              formulaLine || finalTarget,
              'Ghép trực tiếp theo từng chữ tiếng Việt và lặp 2 động từ to be',
            ],
            correct_index: 0,
            explanation_vi: 'Luôn bám theo khung công thức chuẩn đã học để tránh dịch word-by-word.',
          },
        ],
      },
      practice_steps: {
        inline_choices: [],
        chunk_orderings: [],
        error_fixes: mdErrorFixes,
        production_prompts: [
          {
            id: 'prod-md-1',
            topic_label: 'Tự đặt câu áp dụng',
            context_vi: `Em hãy tự đặt 1 câu tiếng Anh hoàn chỉnh có sử dụng cấu trúc "${finalTarget}".`,
            must_include_any: [finalTarget],
            sample_answer_en: exampleLine || '',
          },
        ],
      },
      trap_rules: {
        must_include_any: [finalTarget],
        forbidden_words_or_phrases: [],
        forbid_double_be_verb: true,
        forbid_passive_infinitive: false,
        min_words: 8,
      },
    },
  };
}
