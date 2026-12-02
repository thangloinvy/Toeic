import { VocabMediaType } from '../types';
import { normalizeMediaUrl } from './vocabMedia';

export interface ParsedVocabDraftRow {
  id: string;
  lineNumber: number;
  word: string;
  common_trap_meaning: string;
  toeic_meaning: string;
  example_sentence: string;
  media_url: string;
  media_type: VocabMediaType | null;
  isMissingWord: boolean;
  isMissingMeaning: boolean;
  isValid: boolean;
}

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
    first === 'phrase';
  if (firstMatchesHeader) return true;
  return (
    joined.includes('từ vựng') &&
    (joined.includes('nghĩa') || joined.includes('ví dụ') || joined.includes('meaning'))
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

  // Fallback 2 cột: "Từ vựng - Nghĩa TOEIC" (ưu tiên khoảng trắng quanh dấu gạch để giữ từ ghép như "up-to-date")
  const spacedDashMatch = raw.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (spacedDashMatch) {
    return [cleanCell(spacedDashMatch[1]), cleanCell(spacedDashMatch[2])];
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

    results.push(
      validateVocabDraftRow({
        id: `vbulk-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        lineNumber: idx + 1,
        word,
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
