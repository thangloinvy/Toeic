export interface EvidenceMatchRange {
  start: number;
  end: number;
}

function normalizeQuotesPreserveLength(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Tìm vị trí [start, end] của `evidenceSentence` bên trong `passage`
 * với độ linh hoạt cao: bỏ qua khác biệt khoảng trắng thừa, xuống dòng,
 * chữ hoa/thường và dấu ngoặc kép cong/thẳng.
 */
export function findEvidenceRangeInText(
  passage: string,
  evidenceSentence: string | null | undefined
): EvidenceMatchRange | null {
  if (!passage || !evidenceSentence) return null;

  const cleanedEvidence = normalizeQuotesPreserveLength(evidenceSentence)
    .trim()
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, '')
    .trim();

  if (cleanedEvidence.length < 3) return null;

  const normalizedPassage = normalizeQuotesPreserveLength(passage);
  const tokens = cleanedEvidence.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;

  const pattern = tokens.map(escapeRegExp).join('\\s+');
  try {
    const regex = new RegExp(pattern, 'i');
    const match = regex.exec(normalizedPassage);
    if (match && match.index !== undefined) {
      return {
        start: match.index,
        end: match.index + match[0].length,
      };
    }
  } catch {
    return null;
  }

  return null;
}
