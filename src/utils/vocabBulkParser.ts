import { VocabMediaType } from '../types';
import { normalizeMediaUrl } from './vocabMedia';

export interface ParsedVocabDraftRow {
  id: string;
  lineNumber: number;
  word: string;
  part_of_speech: string;
  common_trap_meaning: string;
  toeic_meaning: string;
  example_sentence: string;
  media_url: string;
  media_type: VocabMediaType | null;
  isMissingWord: boolean;
  isMissingMeaning: boolean;
  isValid: boolean;
}

export const MAX_STUDENT_BULK_VOCAB_ITEMS = 100;

export const SAMPLE_STUDENT_VOCAB_BULK_TEXT = `1. itinerary (n) /aɪˈtɪn.ər.er.i/ | lịch trình chuyến đi | Please send me your travel itinerary.
2. reimburse (v) - hoàn trả, bồi hoàn chi phí
3. put off (phr v): trì hoãn
4. tentative (adj) | tạm thời, chưa chắc chắn | The tentative schedule was shared today.
5. resilient (adj) = kiên cường, phục hồi nhanh`;

export const SAMPLE_VOCAB_BULK_TEXT = `Từ vựng | Nghĩa hay nhầm | Nghĩa TOEIC | Câu ví dụ
|---|---|---|---
1. **address** | địa chỉ nhà | giải quyết, xử lý (vấn đề) | The committee will address the staffing shortage tomorrow.
2. \`complimentary\` | khen ngợi | miễn phí (kèm theo dịch vụ) | Guests receive complimentary breakfast during their stay.
- accommodate | cung cấp chỗ ở | đáp ứng (nhu cầu, yêu cầu) | We will accommodate your scheduling request.
tentative | tạm thời, chưa chắc chắn | The tentative schedule was sent to all department heads.
minutes - biên bản cuộc họp
reimburse | bồi hoàn, hoàn trả chi phí | Employees will be reimbursed for travel expenses.`;

function cleanCell(raw: string): string {
  let s = raw.trim();
  // Bỏ **...**, __...__, `...`
  s = s.replace(/^\*\*(.+)\*\*$/g, '$1');
  s = s.replace(/^__(.+)__$/g, '$1');
  s = s.replace(/^`(.+)`$/g, '$1');
  s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
  s = s.replace(/`([^`]+)`/g, '$1');
  return s.trim();
}

function stripLeadingListMarker(line: string): string {
  // Bỏ số thứ tự đầu dòng: "1. ", "1) ", "- ", "* ", "• "
  return line
    .replace(/^\s*(?:\d+[.)]\s+|[-*•+]\s+)/, '')
    .trim();
}

function isMarkdownDividerLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  // VD: |---|---| hoặc --- hoặc :---:|:---:
  return /^[\s|:\-]+$/.test(trimmed) && trimmed.includes('-');
}

const TRAILING_POS_RE =
  /\s+(\((?:n|v|adj|adv|prep|conj|pron|interj|phr\.?\s*v\.?|phrase|idiom|noun|verb|adjective|adverb)(?:\s*\/\s*(?:n|v|adj|adv|prep|conj|pron|interj|phr\.?\s*v\.?|phrase|idiom|noun|verb|adjective|adverb))*\))\s*$/i;
const TRAILING_IPA_RE = /\s+(\/[^/]{1,40}\/)\s*$/;

export function extractHeadwordAndPos(rawWordCell: string): {
  word: string;
  partOfSpeech: string;
} {
  let working = rawWordCell.trim();
  let posTag = '';
  let ipaTag = '';

  for (let pass = 0; pass < 2; pass += 1) {
    if (!ipaTag) {
      const ipaMatch = working.match(TRAILING_IPA_RE);
      if (ipaMatch && working.slice(0, ipaMatch.index).trim()) {
        ipaTag = ipaMatch[1].trim();
        working = working.slice(0, ipaMatch.index).trim();
        continue;
      }
    }
    if (!posTag) {
      const posMatch = working.match(TRAILING_POS_RE);
      if (posMatch && working.slice(0, posMatch.index).trim()) {
        posTag = posMatch[1].trim();
        working = working.slice(0, posMatch.index).trim();
        continue;
      }
    }
    break;
  }

  const partOfSpeech = [posTag, ipaTag].filter(Boolean).join(' ');
  return { word: working, partOfSpeech };
}

function isHeaderRow(cells: string[]): boolean {
  if (cells.length === 0) return false;
  const first = cells[0].toLowerCase().trim();
  const joined = cells.join(' ').toLowerCase();
  const firstMatchesHeader =
    first === 'từ vựng' ||
    first === 'từ' ||
    first === 'word' ||
    first === 'vocabulary' ||
    first === 'vocab' ||
    first === 'phrase' ||
    first === 'term';
  if (firstMatchesHeader) {
    if (first !== 'term' || cells.length >= 2) return true;
  }
  return (
    (joined.includes('từ vựng') || joined.includes('term')) &&
    (joined.includes('nghĩa') ||
      joined.includes('ví dụ') ||
      joined.includes('meaning') ||
      joined.includes('definition'))
  );
}

function splitLineIntoCells(cleanedLine: string): string[] {
  let raw = cleanedLine;
  // Nếu là bảng Markdown dạng "| a | b | c |" thì bỏ | ở hai đầu
  if (raw.startsWith('|') && raw.endsWith('|') && raw.length > 1) {
    raw = raw.slice(1, -1);
  }

  if (raw.includes('|')) {
    return raw.split('|').map(cleanCell);
  }
  if (raw.includes('\t')) {
    return raw.split('\t').map(cleanCell);
  }
  if (raw.includes(';')) {
    return raw.split(';').map(cleanCell);
  }

  // Fallback 2 cột: "Từ vựng - Nghĩa" (ưu tiên khoảng trắng quanh dấu gạch để giữ từ ghép như "up-to-date")
  const spacedDashMatch = raw.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (spacedDashMatch) {
    return [cleanCell(spacedDashMatch[1]), cleanCell(spacedDashMatch[2])];
  }

  // Fallback mũi tên / dấu bằng: "word -> meaning" hoặc "word = meaning"
  const arrowOrEqMatch = raw.match(/^(.+?)\s*(?:→|->|=>|=)\s*(.+)$/);
  if (arrowOrEqMatch) {
    const left = cleanCell(arrowOrEqMatch[1]);
    const right = cleanCell(arrowOrEqMatch[2]);
    if (left && right) {
      return [left, right];
    }
  }

  // Fallback dấu hai chấm: "word: meaning" (không cắt nhầm URL https://...)
  const colonMatch = raw.match(/^([^:]{1,90}?)\s*:\s+(.+)$/);
  if (colonMatch) {
    const left = cleanCell(colonMatch[1]);
    const right = cleanCell(colonMatch[2]);
    if (left && right && !/^https?$/i.test(left)) {
      return [left, right];
    }
  }

  return [cleanCell(raw)];
}

export function validateVocabDraftRow(
  row: Omit<ParsedVocabDraftRow, 'isMissingWord' | 'isMissingMeaning' | 'isValid'>
): ParsedVocabDraftRow {
  const isMissingWord = !row.word.trim();
  const isMissingMeaning = !row.toeic_meaning.trim();
  return {
    ...row,
    isMissingWord,
    isMissingMeaning,
    isValid: !isMissingWord && !isMissingMeaning,
  };
}

export function parseVocabBulkText(rawText: string): ParsedVocabDraftRow[] {
  const lines = rawText.split(/\r?\n/);
  const results: ParsedVocabDraftRow[] = [];

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;
    if (isMarkdownDividerLine(trimmed)) return;

    const withoutMarker = stripLeadingListMarker(trimmed);
    if (!withoutMarker) return;

    const cells = splitLineIntoCells(withoutMarker);
    if (isHeaderRow(cells)) return;

    let word = '';
    let commonTrap = '';
    let toeicMeaning = '';
    let exampleSentence = '';
    let mediaUrl = '';

    if (cells.length >= 5) {
      word = cells[0] ?? '';
      commonTrap = cells[1] ?? '';
      toeicMeaning = cells[2] ?? '';
      exampleSentence = cells[3] ?? '';
      mediaUrl = cells[4] ?? '';
    } else if (cells.length === 4) {
      word = cells[0] ?? '';
      commonTrap = cells[1] ?? '';
      toeicMeaning = cells[2] ?? '';
      exampleSentence = cells[3] ?? '';
    } else if (cells.length === 3) {
      word = cells[0] ?? '';
      commonTrap = '';
      toeicMeaning = cells[1] ?? '';
      exampleSentence = cells[2] ?? '';
    } else if (cells.length === 2) {
      word = cells[0] ?? '';
      commonTrap = '';
      toeicMeaning = cells[1] ?? '';
      exampleSentence = '';
    } else {
      word = cells[0] ?? '';
    }

    const normalizedMedia = mediaUrl ? normalizeMediaUrl(mediaUrl) : null;
    const headword = extractHeadwordAndPos(word);

    results.push(
      validateVocabDraftRow({
        id: `vbulk-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        lineNumber: idx + 1,
        word: headword.word,
        part_of_speech: headword.partOfSpeech,
        common_trap_meaning: commonTrap,
        toeic_meaning: toeicMeaning,
        example_sentence: exampleSentence,
        media_url: normalizedMedia?.url ?? '',
        media_type: normalizedMedia ? normalizedMedia.type : null,
      })
    );
  });

  return results;
}
