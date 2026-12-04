export type DetectedBulkFormat = 'json' | 'markdown_text';

export type LooseJsonResult<T> =
  | { ok: true; data: T; warnings: string[] }
  | { ok: false; error: string; line?: number };

/**
 * Bóc vỏ code fence ```json ... ``` hoặc ```markdown ... ``` nếu người dùng dán dính.
 */
export function stripCodeFences(raw: string): { text: string; stripped: boolean } {
  const trimmed = (raw ?? '').replace(/\r\n/g, '\n').trim();
  const m = trimmed.match(/^```(?:json|jsonc|markdown|md|txt|text)?\s*\n([\s\S]*?)\n?```$/i);
  if (m) {
    return { text: m[1].trim(), stripped: true };
  }
  return { text: trimmed, stripped: false };
}

/**
 * Tự động nhận diện đầu vào là JSON hay Text/Markdown.
 */
export function detectInputFormat(raw: string): DetectedBulkFormat {
  const { text } = stripCodeFences(raw);
  if (!text) return 'markdown_text';
  const first = text[0];
  if (first === '{' || first === '[') {
    return 'json';
  }
  return 'markdown_text';
}

function removeTrailingCommas(jsonText: string): string {
  // Remove trailing commas before } or ] outside of string literals
  let out = '';
  let inString = false;
  let escape = false;
  for (let i = 0; i < jsonText.length; i++) {
    const ch = jsonText[i];
    if (inString) {
      out += ch;
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < jsonText.length && /\s/.test(jsonText[j])) j++;
      if (jsonText[j] === '}' || jsonText[j] === ']') {
        continue; // skip trailing comma
      }
    }
    out += ch;
  }
  return out;
}

function estimateJsonErrorLine(text: string, errMessage: string): number | undefined {
  const lineCol = errMessage.match(/line\s+(\d+)/i);
  if (lineCol) return Number(lineCol[1]);
  const posMatch = errMessage.match(/position\s+(\d+)/i);
  if (posMatch) {
    const pos = Number(posMatch[1]);
    if (!Number.isNaN(pos)) {
      return text.slice(0, Math.min(pos, text.length)).split('\n').length;
    }
  }
  return undefined;
}

/**
 * Parse JSON an toàn có tự sửa các lỗi phổ biến (code fence, trailing comma, ngoặc kép thông minh).
 */
export function safeParseLooseJson<T = unknown>(raw: string): LooseJsonResult<T> {
  const warnings: string[] = [];
  const normalizedRaw = (raw ?? '').replace(/\r\n/g, '\n');
  const { text: unfenced, stripped } = stripCodeFences(normalizedRaw);
  if (stripped) {
    warnings.push('Đã tự động gỡ bỏ khung mã ```json ... ```.');
  }
  if (!unfenced) {
    return { ok: false, error: 'Nội dung JSON đang trống.' };
  }

  // Attempt 1: strict JSON.parse
  try {
    return { ok: true, data: JSON.parse(unfenced) as T, warnings };
  } catch {
    // Continue to auto-repair
  }

  // Attempt 2: remove trailing commas
  const noTrailing = removeTrailingCommas(unfenced);
  if (noTrailing !== unfenced) {
    try {
      warnings.push('Đã tự động xóa dấu phẩy thừa (trailing comma) trong JSON.');
      return { ok: true, data: JSON.parse(noTrailing) as T, warnings };
    } catch {
      // Continue to smart quotes repair
    }
  }

  // Attempt 3: replace smart quotes “ ” with " and remove trailing commas
  const repairedQuotes = removeTrailingCommas(
    unfenced.replace(/[\u201C\u201D]/g, '"')
  );
  try {
    warnings.push('Đã tự động chuẩn hóa ngoặc kép thông minh (“ ”) và dấu phẩy thừa trong JSON.');
    return { ok: true, data: JSON.parse(repairedQuotes) as T, warnings };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Cú pháp JSON không hợp lệ.';
    const line = estimateJsonErrorLine(repairedQuotes, msg);
    return {
      ok: false,
      error: line
        ? `Lỗi cú pháp JSON gần dòng ${line}: ${msg}`
        : `Lỗi cú pháp JSON: ${msg}`,
      line,
    };
  }
}

/**
 * Làm sạch ký tự rác từ PDF / OCR / Mathpix / Markdown nhưng giữ nguyên <u>...</u> và *...*.
 */
export function cleanOcrMarkdown(raw: string): string {
  const { text } = stripCodeFences(raw);
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Unescape Markdown underscores: \_\_\_ -> ___
    .replace(/\\_/g, '_')
    // Unescape escaped punctuation from OCR
    .replace(/\\([()[\]*\-])/g, '$1')
    // Normalize checkmark variants: $\checkmark$, (\checkmark), ☑ -> ✓
    .replace(/\$\s*\\checkmark\s*\$/gi, '✓')
    .replace(/\(\s*\\checkmark\s*\)/gi, '(✓)')
    .replace(/\\checkmark/gi, '✓')
    .replace(/[✔☑]/g, '✓')
    // Normalize numbered blanks: $^1$ ___ or ^1 ___ or (1) ___ -> {{1}}
    .replace(/\$\s*\^\{?(\d+)\}?\s*\$\s*_{2,}/g, '{{$1}}')
    .replace(/(?:^|\s)\^(\d+)\s*_{2,}/g, (m, n) => (m.startsWith(' ') ? ` {{${n}}}` : `{{${n}}}`))
    .replace(/\(\s*(\d+)\s*\)\s*_{3,}/g, '{{$1}}')
    // Normalize curly apostrophes/quotes gently only where needed, keep text natural
    .replace(/\u00A0/g, ' ')
    .trim();
}
