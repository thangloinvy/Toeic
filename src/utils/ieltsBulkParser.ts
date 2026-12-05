import { assertNoBase64MediaUrl } from '../services/audioUrlService';
import {
  QuestionFormat,
  QuestionSkillSection,
} from '../types';
import { DraftQuestionInput } from './bulkParser';
import { expandAcceptedVariants } from './examScoringEngine';

export interface ParsedIeltsBulkResult {
  questions: DraftQuestionInput[];
  warnings: string[];
  errors: string[];
}

export const SAMPLE_IELTS_MARKDOWN = `=== PASSAGE | Skill: reading | Source: Cambridge IELTS 19 T1 P1 ===
Title: The Future of Urban Rooftop Gardens
Urban rooftops occupy up to a quarter of the surface area in modern megacities. When covered with lightweight soil and native plants, green roofs lower summer cooling demand by twenty percent and absorb heavy storm runoff. Critics once worried that moisture would damage concrete slabs, yet modern waterproof membranes last over forty years.

=== GROUP | Format: tfng_ynng ===
1. Green roofs can cover as much as 25 percent of urban ground surfaces.
Answer: TRUE
Evidence: Urban rooftops occupy up to a quarter of the surface area in modern megacities.
Explanation: "a quarter" đồng nghĩa với 25 percent.

2. All city governments already subsidize waterproof roof membranes.
Answer: NOT GIVEN
Explanation: Bài viết chỉ nhắc tuổi thọ màng chống thấm >40 năm, không đề cập trợ cấp của chính quyền.

=== GROUP | Format: gap_fill | Rule: NO MORE THAN TWO WORDS AND/OR A NUMBER ===
3. Green roofs reduce air-conditioning energy use in summer by ______ percent.
Answer: 20 / twenty
Explanation: Văn bản nêu rõ "twenty percent".

4. Modern protective ______ prevent water from harming building concrete.
Answer: (waterproof) membranes
Explanation: Chấp nhận cả "membranes" lẫn "waterproof membranes".

=== GROUP | Format: matching ===
Pool:
i. Financial barriers to rooftop farming
ii. Environmental benefits of vegetated roofs
iii. Durability of modern protective layers

5. Choose the best heading for the passage's focus on energy and storm runoff.
Answer: ii
Explanation: Đoạn mô tả lợi ích hạ nhiệt và thấm nước mưa.

=== GROUP | Format: mcq_multi ===
6. Choose TWO letters (A-E). Which TWO advantages of green roofs are mentioned?
A. Lowering summer cooling needs
B. Generating wind electricity
C. Absorbing heavy rainwater
D. Eliminating concrete completely
E. Doubling property taxes
Answer: A, C
Explanation: Đoạn văn nhắc tới hạ nhu cầu làm mát mùa hè (A) và thấm nước mưa lớn (C).

=== GROUP | Format: short_answer | Rule: NO MORE THAN THREE WORDS ===
7. How long can modern waterproof membranes last?
Answer: over 40 years / over forty years / 40 years
Explanation: Cụm từ cuối bài: "last over forty years".`;

export const SAMPLE_IELTS_JSON = JSON.stringify(
  {
    skill_section: 'reading',
    source_label: 'Cambridge IELTS Sample',
    passage_text:
      'Archaeologists discovered a Roman wooden tablet near Hadrian Wall dating back to 105 CE.',
    questions: [
      {
        question_format: 'tfng_ynng',
        question_text: 'The wooden tablet was discovered in southern Italy.',
        options: { TRUE: 'TRUE', FALSE: 'FALSE', 'NOT GIVEN': 'NOT GIVEN' },
        correct_option: 'FALSE',
        explanation: 'Nó được tìm thấy gần Hadrian Wall (Anh), không phải miền nam nước Ý.',
      },
      {
        question_format: 'gap_fill',
        question_text: 'The artifact dates back to ______ CE.',
        word_limit_rule: 'ONE WORD AND/OR A NUMBER',
        accepted_answers: ['105'],
        correct_option: '105',
      },
    ],
  },
  null,
  2
);

function detectIeltsFormatHint(raw: string): QuestionFormat | null {
  const lower = raw.toLowerCase();
  if (/tfng|ynng|true\s*\/\s*false|yes\s*\/\s*no/.test(lower)) return 'tfng_ynng';
  if (/gap_fill|gap-fill|summary|note|table|sentence\s*completion|completion/.test(lower)) {
    return 'gap_fill';
  }
  if (/matching|heading|feature|ending/.test(lower)) return 'matching';
  if (/mcq_multi|choose\s*(two|three|2|3)|multi/.test(lower)) return 'mcq_multi';
  if (/short_answer|short\s*answer/.test(lower)) return 'short_answer';
  if (/mcq_single|multiple\s*choice/.test(lower)) return 'mcq_single';
  return null;
}

function buildOptionsForIeltsQuestion(
  format: QuestionFormat,
  parsedOptions: Record<string, string>,
  questionText: string,
  correctRaw: string,
  pool: Array<{ key: string; text: string }> | null
): Record<string, string> {
  if (format === 'tfng_ynng') {
    const useYnng =
      /yes|no/i.test(correctRaw) ||
      /yes\s*\/\s*no\s*\/\s*not\s*given/i.test(questionText) ||
      Boolean(parsedOptions.YES);
    if (useYnng) {
      return {
        YES: 'YES',
        NO: 'NO',
        'NOT GIVEN': 'NOT GIVEN',
      };
    }
    return {
      TRUE: 'TRUE',
      FALSE: 'FALSE',
      'NOT GIVEN': 'NOT GIVEN',
    };
  }

  if (format === 'matching' && pool && pool.length > 0 && Object.keys(parsedOptions).length === 0) {
    const out: Record<string, string> = {};
    for (const item of pool) {
      out[item.key] = item.text;
    }
    return out;
  }

  if (format === 'gap_fill' || format === 'short_answer') {
    return Object.keys(parsedOptions).length > 0 ? parsedOptions : { A: '', B: '', C: '', D: '' };
  }

  return Object.keys(parsedOptions).length > 0
    ? parsedOptions
    : { A: 'Lựa chọn A', B: 'Lựa chọn B', C: 'Lựa chọn C', D: 'Lựa chọn D' };
}

function splitAcceptedAnswersList(rawAns: string): string[] {
  const parts = rawAns
    .split(/\s*\/\s*|\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const unique = new Set<string>();
  for (const part of parts) {
    unique.add(part);
    for (const expanded of expandAcceptedVariants(part)) {
      if (expanded) unique.add(expanded);
    }
  }
  return Array.from(unique);
}

/**
 * Parses IELTS Reading & Listening bulk input (Markdown/Text or JSON).
 * Validates external audio URLs against Base64 blockers.
 */
export function parseIeltsBulkInput(rawInput: string): ParsedIeltsBulkResult {
  const trimmed = rawInput.trim();
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!trimmed) {
    return {
      questions: [],
      warnings,
      errors: ['Nội dung trống. Vui lòng dán Text/Markdown hoặc JSON IELTS.'],
    };
  }

  // 1. JSON mode
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as
        | Record<string, unknown>
        | Array<Record<string, unknown>>;
      const rootObj = Array.isArray(parsed) ? { questions: parsed } : parsed;
      const defaultPassage =
        typeof rootObj.passage_text === 'string' ? rootObj.passage_text.trim() : null;
      const defaultAudio =
        typeof rootObj.audio_url === 'string' ? rootObj.audio_url.trim() : null;
      if (defaultAudio) assertNoBase64MediaUrl(defaultAudio);
      const defaultSkill: QuestionSkillSection =
        rootObj.skill_section === 'listening' ? 'listening' : 'reading';
      const defaultSource = String(rootObj.source_label ?? 'IELTS').trim() || 'IELTS';

      const rawList = Array.isArray(rootObj.questions) ? rootObj.questions : [];
      const questions: DraftQuestionInput[] = rawList.map((raw, idx) => {
        const format =
          (detectIeltsFormatHint(String(raw.question_format ?? '')) ??
            'mcq_single') as QuestionFormat;
        const qAudio = typeof raw.audio_url === 'string' ? raw.audio_url.trim() : defaultAudio;
        if (qAudio) assertNoBase64MediaUrl(qAudio);

        const rawOpts = (raw.options ?? {}) as Record<string, unknown>;
        const cleanOpts: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawOpts)) {
          cleanOpts[k] = String(v ?? '').trim();
        }
        const pool = Array.isArray(raw.shared_options_pool)
          ? (raw.shared_options_pool as Array<Record<string, unknown>>).map((p) => ({
              key: String(p.key ?? '').trim(),
              text: String(p.text ?? '').trim(),
            }))
          : null;

        const rawCorrect = String(raw.correct_option ?? '').trim();
        const acceptedArr = Array.isArray(raw.accepted_answers)
          ? raw.accepted_answers.map((x: unknown) => String(x).trim()).filter(Boolean)
          : format === 'mcq_multi'
          ? rawCorrect.split(/[,;\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean)
          : format === 'gap_fill' || format === 'short_answer'
          ? splitAcceptedAnswersList(rawCorrect)
          : [];

        const finalCorrect =
          format === 'mcq_multi'
            ? acceptedArr.join(',') || rawCorrect.toUpperCase()
            : rawCorrect || acceptedArr[0] || '';

        return {
          part: defaultSkill === 'listening' ? 3 : 7,
          group_id:
            typeof raw.group_id === 'string'
              ? raw.group_id
              : defaultPassage || qAudio
              ? `ielts-${format}-g1`
              : null,
          source_label: String(raw.source_label ?? `${defaultSource} #${idx + 1}`),
          passage_text:
            typeof raw.passage_text === 'string' ? raw.passage_text : defaultPassage,
          audio_url: qAudio,
          audio_script: typeof raw.audio_script === 'string' ? raw.audio_script : null,
          question_text: String(raw.question_text ?? '').trim(),
          options: buildOptionsForIeltsQuestion(
            format,
            cleanOpts,
            String(raw.question_text ?? ''),
            finalCorrect,
            pool
          ),
          correct_option: finalCorrect || 'A',
          correct_option_missing: !finalCorrect,
          accepted_answers: acceptedArr,
          word_limit_rule:
            typeof raw.word_limit_rule === 'string' ? raw.word_limit_rule : null,
          shared_options_pool: pool,
          question_format: format,
          skill_section:
            raw.skill_section === 'listening'
              ? 'listening'
              : raw.skill_section === 'reading'
              ? 'reading'
              : defaultSkill,
          explanation: String(raw.explanation ?? '').trim(),
          evidence_sentence:
            typeof raw.evidence_sentence === 'string' ? raw.evidence_sentence : null,
        };
      });

      return { questions, warnings, errors };
    } catch (err) {
      if (err instanceof Error && err.message.includes('Base64')) {
        return { questions: [], warnings, errors: [err.message] };
      }
      warnings.push('JSON IELTS chưa chuẩn — chuyển sang bộ tách Text/Markdown.');
    }
  }

  // 2. Markdown / Text Mode
  const lines = trimmed.split(/\r?\n/);
  let currentPassage: string | null = null;
  let currentAudioUrl: string | null = null;
  let currentSkill: QuestionSkillSection = 'reading';
  let currentSource = 'IELTS';
  let currentFormat: QuestionFormat = 'mcq_single';
  let currentWordRule: string | null = null;
  let currentPool: Array<{ key: string; text: string }> | null = null;
  let groupCounter = 1;
  let currentGroupId = 'ielts-g1';

  let mode: 'none' | 'passage' | 'pool' | 'questions' = 'none';
  const passageBuffer: string[] = [];

  type TempQ = {
    numberLabel?: string;
    question_text: string;
    options: Record<string, string>;
    correct_raw: string;
    explanation: string;
    evidence_sentence: string | null;
    format: QuestionFormat;
    word_limit_rule: string | null;
    pool: Array<{ key: string; text: string }> | null;
    group_id: string;
    passage_text: string | null;
    audio_url: string | null;
    skill_section: QuestionSkillSection;
    source_label: string;
  };

  const items: TempQ[] = [];
  let activeQ: TempQ | null = null;

  const flushPassage = () => {
    if (passageBuffer.length > 0) {
      currentPassage = passageBuffer.join('\n').trim();
      passageBuffer.length = 0;
    }
  };

  const flushQ = () => {
    if (!activeQ || !activeQ.question_text.trim()) {
      activeQ = null;
      return;
    }
    items.push(activeQ);
    activeQ = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    // Header: === PASSAGE ... ===
    const pHeader = line.match(/^={2,}\s*PASSAGE(?:\s*\|\s*(.+))?\s*={2,}$/i);
    if (pHeader) {
      flushQ();
      flushPassage();
      mode = 'passage';
      const meta = pHeader[1] ?? '';
      const sk = meta.match(/Skill\s*:\s*(listening|reading)/i);
      if (sk) currentSkill = sk[1].toLowerCase() as QuestionSkillSection;
      const src = meta.match(/Source\s*:\s*([^|]+)/i);
      if (src) currentSource = src[1].trim();
      const aud = meta.match(/Audio\s*:\s*([^|]+)/i);
      if (aud) {
        currentAudioUrl = aud[1].trim();
        assertNoBase64MediaUrl(currentAudioUrl);
      }
      groupCounter++;
      currentGroupId = `ielts-g${groupCounter}`;
      continue;
    }

    // Header: === GROUP | Format: ... | Rule: ... ===
    const gHeader = line.match(/^={2,}\s*GROUP(?:\s*\|\s*(.+))?\s*={2,}$/i);
    if (gHeader) {
      flushQ();
      flushPassage();
      mode = 'questions';
      currentPool = null;
      currentWordRule = null;
      groupCounter++;
      currentGroupId = `ielts-g${groupCounter}`;
      const meta = gHeader[1] ?? '';
      const fmtM = meta.match(/Format\s*:\s*([^|]+)/i);
      if (fmtM) {
        currentFormat = detectIeltsFormatHint(fmtM[1]) ?? 'mcq_single';
      }
      const ruleM = meta.match(/Rule\s*:\s*([^|]+)/i);
      if (ruleM) {
        currentWordRule = ruleM[1].trim();
      }
      const audM = meta.match(/Audio\s*:\s*([^|]+)/i);
      if (audM) {
        currentAudioUrl = audM[1].trim();
        assertNoBase64MediaUrl(currentAudioUrl);
      }
      continue;
    }

    if (mode === 'passage') {
      const audLine = line.match(/^Audio\s*:\s*(.+)$/i);
      if (audLine) {
        currentAudioUrl = audLine[1].trim();
        assertNoBase64MediaUrl(currentAudioUrl);
        continue;
      }
      if (/^Title\s*:/i.test(line)) {
        passageBuffer.push(line.replace(/^Title\s*:\s*/i, '').trim());
      } else {
        passageBuffer.push(rawLine);
      }
      continue;
    }

    if (/^Pool\s*:\s*$/i.test(line)) {
      flushQ();
      mode = 'pool';
      currentPool = [];
      continue;
    }

    if (mode === 'pool') {
      const poolItem = line.match(/^([ivxIVX]+|[A-G])[.)]\s+(.+)$/);
      if (poolItem) {
        currentPool = currentPool ?? [];
        currentPool.push({ key: poolItem[1].trim(), text: poolItem[2].trim() });
        continue;
      }
      if (!line) {
        mode = 'questions';
        continue;
      }
      mode = 'questions';
    }

    if (!line) continue;

    // Standalone option line A..G
    const optMatch = line.match(/^(\*{1,2})?\(?([A-G])\)?[.):]\s*(.+)$/);
    if (optMatch && activeQ) {
      const key = optMatch[2].toUpperCase();
      let txt = optMatch[3].trim();
      const starred = Boolean(optMatch[1]) || /^\*+|\*+$/.test(txt);
      txt = txt.replace(/^\*+|\*+$/g, '').trim();
      activeQ.options[key] = txt;
      if (starred && !activeQ.correct_raw) {
        activeQ.correct_raw = key;
      }
      continue;
    }

    const ansMatch = line.match(/^(?:Answer|Ans|Key|Đáp án)\s*:\s*(.+)$/i);
    if (ansMatch && activeQ) {
      activeQ.correct_raw = ansMatch[1].trim();
      continue;
    }

    const expMatch = line.match(/^(?:Explanation|Explain|Giải thích)\s*:\s*(.+)$/i);
    if (expMatch && activeQ) {
      activeQ.explanation = expMatch[1].trim();
      continue;
    }

    const evMatch = line.match(/^(?:Evidence|Bằng chứng)\s*:\s*(.+)$/i);
    if (evMatch && activeQ) {
      activeQ.evidence_sentence = evMatch[1].trim();
      continue;
    }

    // New numbered question
    const qStart = line.match(/^(?:Q(?:uestion)?\s*)?(\d+)[.)]\s+(.+)$/i);
    if (qStart) {
      flushQ();
      flushPassage();
      mode = 'questions';
      const qTxt = qStart[2].trim();
      let inferredFmt = currentFormat;
      if (currentFormat === 'mcq_single') {
        if (/_{3,}/.test(qTxt)) inferredFmt = 'gap_fill';
        else if (/choose\s+(two|three|2|3)\s+letters/i.test(qTxt)) inferredFmt = 'mcq_multi';
        else if (/(true|false|yes|no)\s*\/\s*(not given)/i.test(qTxt)) inferredFmt = 'tfng_ynng';
      }
      activeQ = {
        numberLabel: qStart[1],
        question_text: qTxt,
        options: {},
        correct_raw: '',
        explanation: '',
        evidence_sentence: null,
        format: inferredFmt,
        word_limit_rule: currentWordRule,
        pool: currentPool,
        group_id: currentGroupId,
        passage_text: currentPassage,
        audio_url: currentAudioUrl,
        skill_section: currentSkill,
        source_label: `${currentSource} Q${qStart[1]}`,
      };
      continue;
    }

    // Continuation of question text
    if (activeQ) {
      activeQ.question_text = `${activeQ.question_text} ${line}`.trim();
    } else {
      passageBuffer.push(rawLine);
    }
  }

  flushQ();

  if (items.length === 0) {
    errors.push(
      'Không tìm thấy câu hỏi IELTS nào. Vui lòng đánh số câu (1., 2., 3...) và kèm dòng Answer: ...'
    );
    return { questions: [], warnings, errors };
  }

  const draftQuestions: DraftQuestionInput[] = items.map((it) => {
    const rawAns = it.correct_raw.trim();
    const isMulti = it.format === 'mcq_multi';
    const isText = it.format === 'gap_fill' || it.format === 'short_answer';
    const accepted = isMulti
      ? rawAns
          .split(/[,;\s]+/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : isText
      ? splitAcceptedAnswersList(rawAns)
      : [];

    const canonicalCorrect = isMulti
      ? accepted.join(',')
      : it.format === 'tfng_ynng'
      ? rawAns.toUpperCase()
      : rawAns;

    if (!canonicalCorrect && accepted.length === 0) {
      warnings.push(`${it.source_label}: Thiếu đáp án chuẩn.`);
    }

    return {
      part: it.skill_section === 'listening' ? 3 : 7,
      group_id: it.passage_text || it.audio_url || it.pool ? it.group_id : null,
      source_label: it.source_label,
      passage_text: it.passage_text,
      audio_url: it.audio_url,
      audio_script: null,
      question_text: it.question_text,
      options: buildOptionsForIeltsQuestion(
        it.format,
        it.options,
        it.question_text,
        canonicalCorrect,
        it.pool
      ),
      correct_option: canonicalCorrect || 'A',
      correct_option_missing: !canonicalCorrect && accepted.length === 0,
      accepted_answers: accepted,
      word_limit_rule: it.word_limit_rule,
      shared_options_pool: it.pool,
      question_format: it.format,
      skill_section: it.skill_section,
      explanation: it.explanation,
      evidence_sentence: it.evidence_sentence,
    };
  });

  return { questions: draftQuestions, warnings, errors };
}
