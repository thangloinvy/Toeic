/**
 * Làm sạch từ/cụm từ được người dùng tô đen (bỏ dấu câu thừa ở đầu/cuối).
 */
export function cleanSelectedWord(raw: string): string {
  return raw
    .replace(/^[\s.,;:!?'"()[\]{}<>“”‘’—–\-/\\]+/, '')
    .replace(/[\s.,;:!?'"()[\]{}<>“”‘’—–\-/\\]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Trích xuất trọn vẹn câu văn chứa đoạn chữ vừa tô đen từ văn bản xung quanh.
 */
export function extractContainingSentence(
  surroundingText: string,
  selectedWord: string,
  selectionStart = 0
): string {
  const normalizedText = surroundingText.replace(/\s+/g, ' ').trim();
  if (!normalizedText) return selectedWord;
  if (!selectedWord) return normalizedText;

  // Offsets from a DOM Range refer to the uncollapsed whitespace in textContent.
  const prefix = surroundingText.slice(0, selectionStart).replace(/\s+/g, ' ').trimStart();
  const text = normalizedText.toLowerCase();
  const word = selectedWord.toLowerCase();
  const atSelection = text.indexOf(word, prefix.length);
  const idx = atSelection < 0 ? text.indexOf(word) : atSelection;
  if (idx === -1) {
    // Fallback nếu không khớp chính xác chuỗi
    return normalizedText.length <= 220
      ? normalizedText
      : `${normalizedText.slice(0, 217)}...`;
  }

  // Tìm ranh giới đầu câu (. ! ? hoặc đầu chuỗi)
  let start = idx;
  while (start > 0) {
    const ch = normalizedText[start - 1];
    if (ch === '.' || ch === '!' || ch === '?' || ch === '\n') {
      break;
    }
    start -= 1;
  }

  // Tìm ranh giới cuối câu (. ! ? hoặc hết chuỗi)
  let end = idx + selectedWord.length;
  while (end < normalizedText.length) {
    const ch = normalizedText[end];
    if (ch === '.' || ch === '!' || ch === '?') {
      end += 1;
      break;
    }
    if (ch === '\n') break;
    end += 1;
  }

  const sentence = normalizedText.slice(start, end).trim();
  return sentence || normalizedText;
}
