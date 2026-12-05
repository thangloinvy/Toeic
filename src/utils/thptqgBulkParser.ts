import { QuestionFormat } from '../types';
import { DraftQuestionInput } from './bulkParser';

export interface ParsedThptqgBulkResult {
  questions: DraftQuestionInput[];
  warnings: string[];
  errors: string[];
}

export const SAMPLE_THPTQG_MARKDOWN = `=== SECTION: thpt_leaflet_cloze | Đọc điền Tờ rơi / Thông báo ===
Read the following advertisement and mark the letter A, B, C, or D on your answer sheet to indicate the option that best fits each of the numbered blanks from 1 to 2.
**GREEN EARTH VOLUNTEER WEEKEND**
Join hundreds of students this Saturday to clean local parks and plant native trees!
We are looking for (1) ______ young people who care deeply about sustainable cities. Don't forget (2) ______ reusable water bottles and sun hats.

1. A. energetic   B. energy   C. energetically   D. energize
2. A. bringing   B. to bring   C. bring   D. brought

=== SECTION: thpt_arrangement | Sắp xếp hội thoại / lá thư / đoạn văn ===
3. Mark the letter A, B, C or D to indicate the best arrangement of utterances or sentences to make a meaningful exchange:
a. Nam: That sounds awesome! Let's meet at the school gate at 7:30 a.m.
b. Lan: Hi Nam, are you joining our Green Earth clean-up this Saturday?
c. Nam: Definitely! I already signed up with two friends from Class 12A.
A. b - c - a
B. a - b - c
C. c - b - a
D. b - a - c

=== SECTION: thpt_clause_cloze | Đọc điền mệnh đề / câu dài ===
Read the following passage and choose the option that best fits the numbered blank.
Community recycling stations have doubled in number over the past decade. Urban planners note that households sort plastic more consistently (4) ______.
4.
A. because clear color-coded bins are placed near apartment exits
B. although plastic packaging has completely vanished from stores
C. unless municipal trucks stop collecting glass every Monday
D. whose neighbors refused to recycle paper waste earlier

=== SECTION: thpt_reading_comp | Đọc hiểu [I]–[IV] ===
Read the following passage and mark the letter A, B, C, or D on your answer sheet to indicate the best answer.
[I] Electric buses are rapidly replacing older diesel fleets across major Vietnamese cities. [II] Each vehicle runs silently and eliminates **tailpipe emissions** along congested avenues. [III] However, transit agencies still invest heavily in fast-charging depots to keep buses running smoothly during rush hours. [IV]

5. Where in the passage does the following sentence best fit?
"Lower maintenance costs further motivate cities to expand clean transit."
A. [I]
B. [II]
C. [III]
D. [IV]

=== ANSWER KEY ===
1.A 2.B 3.A 4.A 5.D
1: Trước danh từ "young people" cần tính từ energetic.
2: Cấu trúc forget to V (nhớ phải làm gì).
3: Lan hỏi trước (b) -> Nam đáp đồng ý (c) -> Nam hẹn giờ (a).
4: Mệnh đề nguyên nhân hợp logic với thói quen phân loại rác.
5: Bổ sung thêm lợi ích chi phí bảo trì ở vị trí [IV] trước kết luận thách thức.`;

export const SAMPLE_THPTQG_JSON = JSON.stringify(
  {
    questions: [
      {
        question_format: 'thpt_leaflet_cloze',
        passage_text: 'Join our **Summer Coding Camp** to build (1) ______ skills.',
        question_text: 'Chọn đáp án đúng cho chỗ trống (1)',
        options: { A: 'practical', B: 'practice', C: 'practically', D: 'practitioner' },
        correct_option: 'A',
        explanation: 'Trước danh từ skills cần tính từ practical.',
      },
      {
        question_format: 'thpt_arrangement',
        question_text:
          'Sắp xếp các câu sau:\na. Min: Sure, what time?\nb. Hoa: Can we review Unit 4 together?\n',
        options: { A: 'b - a', B: 'a - b', C: 'b - b', D: 'a - a' },
        correct_option: 'A',
      },
    ],
  },
  null,
  2
);

function detectThptSectionFormat(raw: string): QuestionFormat {
  const lower = raw.toLowerCase();
  if (/thpt_leaflet_cloze|leaflet|tờ rơi|thông báo|quảng cáo|advertisement|announcement/.test(lower)) {
    return 'thpt_leaflet_cloze';
  }
  if (/thpt_arrangement|arrangement|sắp xếp/.test(lower)) {
    return 'thpt_arrangement';
  }
  if (/thpt_clause_cloze|clause|mệnh đề/.test(lower)) {
    return 'thpt_clause_cloze';
  }
  if (/thpt_reading_comp|reading_comp|đọc hiểu|\[i\]/.test(lower)) {
    return 'thpt_reading_comp';
  }
  return 'mcq_single';
}

function parseTrailingKeyAndExplanations(lines: string[]): {
  answerMap: Map<number, string>;
  explanationMap: Map<number, string>;
} {
  const answerMap = new Map<number, string>();
  const explanationMap = new Map<number, string>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Compact keys: "1.A 2.B 3.C" or "1-A 2-B" or "1. A"
    const keyMatches = Array.from(line.matchAll(/(?:^|\s)(\d{1,2})\s*[.:)\-]\s*([A-D])(?=\s|$|,|;)/gi));
    if (keyMatches.length >= 1 && !/:\s*\S{8,}/.test(line)) {
      for (const m of keyMatches) {
        answerMap.set(Number(m[1]), m[2].toUpperCase());
      }
      continue;
    }

    const expMatch = line.match(/^(?:Câu\s*)?(\d{1,2})\s*[.:)]\s*(.+)$/i);
    if (expMatch) {
      const qNum = Number(expMatch[1]);
      const rest = expMatch[2].trim();
      const firstOpt = rest.match(/^([A-D])(?:\s*[—\-–.:]\s*(.+))?$/i);
      if (firstOpt) {
        answerMap.set(qNum, firstOpt[1].toUpperCase());
        if (firstOpt[2]) explanationMap.set(qNum, firstOpt[2].trim());
      } else {
        explanationMap.set(qNum, rest);
      }
    }
  }

  return { answerMap, explanationMap };
}

function cleanMarkedOption(raw: string): { text: string; starred: boolean } {
  const trimmed = raw.trim();
  const starred =
    /^\*+|\*+$/.test(trimmed) ||
    /^<u>[\s\S]+<\/u>$/i.test(trimmed) ||
    /^<b>[\s\S]+<\/b>$/i.test(trimmed);
  const text = trimmed
    .replace(/<\/?(?:u|b|strong|em)>/gi, '')
    .replace(/^\*+|\*+$/g, '')
    .trim();
  return { text, starred };
}

/**
 * Parses new 40-question THPT QG English format (Text/Markdown or JSON).
 */
export function parseThptqgBulkInput(rawInput: string): ParsedThptqgBulkResult {
  const trimmed = rawInput.trim();
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!trimmed) {
    return {
      questions: [],
      warnings,
      errors: ['Nội dung trống. Vui lòng dán đề THPT QG (Text/Markdown hoặc JSON).'],
    };
  }

  // 1. JSON mode
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as
        | Record<string, unknown>
        | Array<Record<string, unknown>>;
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.questions)
        ? (parsed.questions as Array<Record<string, unknown>>)
        : [];
      const questions: DraftQuestionInput[] = list.map((raw, idx) => {
        const fmt = detectThptSectionFormat(String(raw.question_format ?? ''));
        const opts = (raw.options ?? {}) as Record<string, unknown>;
        const ans = String(raw.correct_option ?? '').trim().toUpperCase();
        return {
          part: fmt === 'thpt_reading_comp' ? 7 : fmt === 'thpt_leaflet_cloze' ? 5 : 6,
          group_id:
            typeof raw.group_id === 'string'
              ? raw.group_id
              : raw.passage_text
              ? `thpt-${fmt}-g1`
              : null,
          source_label: String(raw.source_label ?? `THPT QG Câu ${idx + 1}`),
          passage_text: typeof raw.passage_text === 'string' ? raw.passage_text : null,
          audio_url: null,
          audio_script: null,
          question_text: String(raw.question_text ?? `Câu ${idx + 1}`).trim(),
          options: {
            A: String(opts.A ?? '').trim(),
            B: String(opts.B ?? '').trim(),
            C: String(opts.C ?? '').trim(),
            D: String(opts.D ?? '').trim(),
          },
          correct_option: (['A', 'B', 'C', 'D'].includes(ans) ? ans : 'A') as 'A' | 'B' | 'C' | 'D',
          correct_option_missing: !['A', 'B', 'C', 'D'].includes(ans),
          question_format: fmt === 'mcq_single' ? 'mcq_single' : fmt,
          skill_section: 'reading',
          explanation: String(raw.explanation ?? '').trim(),
          evidence_sentence: null,
        };
      });
      return { questions, warnings, errors };
    } catch {
      warnings.push('JSON THPT QG chưa hợp lệ — đang phân tích bằng parser Text/Markdown.');
    }
  }

  // 2. Markdown / Text Mode
  const allLines = trimmed.split(/\r?\n/);
  const keySectionIdx = allLines.findIndex((l) =>
    /^={2,}\s*(?:ANSWER KEY|ĐÁP ÁN|BẢNG ĐÁP ÁN)\s*={2,}$/i.test(l.trim())
  );

  const bodyLines = keySectionIdx >= 0 ? allLines.slice(0, keySectionIdx) : allLines;
  const keyLines = keySectionIdx >= 0 ? allLines.slice(keySectionIdx + 1) : [];
  const { answerMap, explanationMap } = parseTrailingKeyAndExplanations(keyLines);

  let currentFormat: QuestionFormat = 'thpt_leaflet_cloze';
  let currentPassageLines: string[] = [];
  let currentPassage: string | null = null;
  let groupSeq = 1;
  let currentGroupId = 'thpt-g1';

  type TempQ = {
    num: number;
    question_text: string;
    options: Record<'A' | 'B' | 'C' | 'D', string>;
    correct: string;
    explanation: string;
    format: QuestionFormat;
    group_id: string | null;
    passage_text: string | null;
  };

  const items: TempQ[] = [];
  let activeQ: TempQ | null = null;

  const commitPassageIfAny = () => {
    if (currentPassageLines.length > 0) {
      const joined = currentPassageLines.join('\n').trim();
      if (joined) currentPassage = joined;
      currentPassageLines = [];
    }
  };

  const flushQ = () => {
    if (!activeQ) return;
    items.push(activeQ);
    activeQ = null;
  };

  for (const rawLine of bodyLines) {
    const line = rawLine.trim();

    const secHeader = line.match(/^={2,}\s*SECTION\s*:\s*([^|=]+)(?:\|.*)?={2,}$/i);
    if (secHeader) {
      flushQ();
      currentFormat = detectThptSectionFormat(secHeader[1]);
      currentPassageLines = [];
      currentPassage = null;
      groupSeq++;
      currentGroupId = `thpt-${currentFormat}-g${groupSeq}`;
      continue;
    }

    if (
      /^(?:Read the following|Mark the letter)/i.test(line) &&
      !line.match(/^\d+[.)]/)
    ) {
      flushQ();
      if (/advertisement|announcement|leaflet/i.test(line)) {
        currentFormat = 'thpt_leaflet_cloze';
      } else if (/arrangement/i.test(line)) {
        currentFormat = 'thpt_arrangement';
        currentPassage = null;
        currentPassageLines = [];
      } else if (/reading|best answer/i.test(line)) {
        currentFormat = 'thpt_reading_comp';
      }
      groupSeq++;
      currentGroupId = `thpt-${currentFormat}-g${groupSeq}`;
      continue;
    }

    if (!line) {
      if (activeQ && Object.values(activeQ.options).some(Boolean)) {
        flushQ();
      } else if (currentPassageLines.length > 0) {
        currentPassageLines.push('');
      }
      continue;
    }

    // Inline 4 options on one line: "1. A. foo   B. bar   C. baz   D. qux" or "A. foo B. bar..."
    const inlineWithNum = line.match(
      /^(?:Question\s*)?(\d{1,2})[.)]\s+A[.)]\s+(.+?)\s+B[.)]\s+(.+?)\s+C[.)]\s+(.+?)\s+D[.)]\s+(.+)$/i
    );
    if (inlineWithNum) {
      flushQ();
      commitPassageIfAny();
      const num = Number(inlineWithNum[1]);
      const a = cleanMarkedOption(inlineWithNum[2]);
      const b = cleanMarkedOption(inlineWithNum[3]);
      const c = cleanMarkedOption(inlineWithNum[4]);
      const d = cleanMarkedOption(inlineWithNum[5]);
      const starredAns = a.starred ? 'A' : b.starred ? 'B' : c.starred ? 'C' : d.starred ? 'D' : '';
      items.push({
        num,
        question_text: `Điền vào chỗ trống (${num})`,
        options: { A: a.text, B: b.text, C: c.text, D: d.text },
        correct: starredAns,
        explanation: '',
        format: currentFormat,
        group_id: currentPassage ? currentGroupId : null,
        passage_text: currentPassage,
      });
      continue;
    }

    // Separate option line: A. ... / **A.** ...
    const optLine = line.match(/^(\*{1,2})?\(?([A-D])\)?[.):]\s*(.+)$/);
    if (optLine && activeQ) {
      const key = optLine[2].toUpperCase() as 'A' | 'B' | 'C' | 'D';
      const cleaned = cleanMarkedOption(optLine[3]);
      activeQ.options[key] = cleaned.text;
      if (optLine[1] || cleaned.starred) {
        activeQ.correct = key;
      }
      continue;
    }

    const ansMatch = line.match(/^(?:Answer|Ans|Đáp án)\s*:\s*([A-D])/i);
    if (ansMatch && activeQ) {
      activeQ.correct = ansMatch[1].toUpperCase();
      continue;
    }

    const expMatch = line.match(/^(?:Explanation|Giải thích|Lời giải)\s*:\s*(.+)$/i);
    if (expMatch && activeQ) {
      activeQ.explanation = expMatch[1].trim();
      continue;
    }

    // Numbered question line: "3. Mark the letter..." or "4."
    const qMatch = line.match(/^(?:Question\s*)?(\d{1,2})[.)]\s*(.*)$/i);
    if (qMatch) {
      flushQ();
      commitPassageIfAny();
      const num = Number(qMatch[1]);
      const qBody = qMatch[2].trim();
      let qFmt = currentFormat;
      if (/arrangement|utterances|meaningful exchange/i.test(qBody)) {
        qFmt = 'thpt_arrangement';
      } else if (/\[I\]|\[II\]|where in the passage/i.test(qBody)) {
        qFmt = 'thpt_reading_comp';
      }
      activeQ = {
        num,
        question_text: qBody || `Chọn đáp án đúng cho câu (${num})`,
        options: { A: '', B: '', C: '', D: '' },
        correct: '',
        explanation: '',
        format: qFmt,
        group_id: qFmt === 'thpt_arrangement' ? null : currentPassage ? currentGroupId : null,
        passage_text: qFmt === 'thpt_arrangement' ? null : currentPassage,
      };
      continue;
    }

    if (activeQ) {
      activeQ.question_text = `${activeQ.question_text}\n${line}`.trim();
    } else {
      currentPassageLines.push(rawLine);
    }
  }

  flushQ();

  if (items.length === 0) {
    errors.push(
      'Không nhận diện được câu hỏi THPT QG nào. Hãy đánh số câu 1., 2., 3... kèm lựa chọn A. B. C. D.'
    );
    return { questions: [], warnings, errors };
  }

  const draftQuestions: DraftQuestionInput[] = items.map((it) => {
    const finalAns = (it.correct || answerMap.get(it.num) || '').toUpperCase();
    const finalExp = it.explanation || explanationMap.get(it.num) || '';
    if (!['A', 'B', 'C', 'D'].includes(finalAns)) {
      warnings.push(`Câu ${it.num}: Chưa tìm thấy đáp án chuẩn A/B/C/D.`);
    }
    const inferredPart =
      it.format === 'thpt_reading_comp' ? 7 : it.format === 'thpt_leaflet_cloze' ? 5 : 6;
    return {
      part: inferredPart,
      group_id: it.group_id,
      source_label: `THPT QG Câu ${it.num}`,
      passage_text: it.passage_text,
      audio_url: null,
      audio_script: null,
      question_text: it.question_text,
      options: it.options,
      correct_option: (['A', 'B', 'C', 'D'].includes(finalAns) ? finalAns : 'A') as
        | 'A'
        | 'B'
        | 'C'
        | 'D',
      correct_option_missing: !['A', 'B', 'C', 'D'].includes(finalAns),
      question_format: it.format,
      skill_section: 'reading',
      explanation: finalExp,
      evidence_sentence: null,
    };
  });

  return { questions: draftQuestions, warnings, errors };
}
