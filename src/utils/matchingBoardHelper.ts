import type {
  MatchingPayload,
  OrderingPayload,
  ReadingActivityRecord,
  ShortAnswerPayload,
} from '../types/reading';

export interface MatchingPairItem {
  id: string;
  text: string;
}

export interface ParsedMatchTileToken {
  side: 'left' | 'right';
  id: string;
}

/**
 * Chuẩn hóa token ID để so khớp không phân biệt hoa/thường và dấu ngoặc/dấu chấm thừa.
 * VD: "(A)", "a.", " a " -> "a"
 */
export function normalizeMatchingToken(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/^[([]+|[)\].:]+$/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Chuẩn hóa danh sách item trái/phải từ DB hoặc JSON để luôn có id và text hợp lệ.
 */
export function normalizeMatchingItems(
  items: readonly Partial<MatchingPairItem>[] | null | undefined,
  side: 'left' | 'right'
): MatchingPairItem[] {
  if (!Array.isArray(items)) return [];
  const usedIds = new Set<string>();
  return items
    .map((raw, idx) => {
      const fallbackId =
        side === 'left'
          ? String(idx + 1)
          : idx < 26
            ? String.fromCharCode(97 + idx)
            : `r${idx + 1}`;
      let baseId = String(raw?.id ?? '').trim() || fallbackId;
      if (usedIds.has(baseId)) {
        baseId = `${baseId}_${idx + 1}`;
      }
      usedIds.add(baseId);
      const text = String(raw?.text ?? '').trim();
      return { id: baseId, text: text || `(${baseId})` };
    });
}

/**
 * Tìm canonical ID tương ứng trong danh sách rightItems (hỗ trợ lệch hoa/thường hoặc dấu chấm).
 */
export function resolveRightItemId(
  rawRightId: unknown,
  rightItems: readonly MatchingPairItem[]
): string {
  const trimmed = String(rawRightId ?? '').trim();
  if (!trimmed) return '';
  const exact = rightItems.find((r) => r.id === trimmed);
  if (exact) return exact.id;
  const norm = normalizeMatchingToken(trimmed);
  if (!norm) return trimmed;
  const fuzzy = rightItems.find((r) => normalizeMatchingToken(r.id) === norm);
  return fuzzy?.id ?? trimmed;
}

/**
 * Tìm canonical ID tương ứng trong danh sách leftItems.
 */
export function resolveLeftItemId(
  rawLeftId: unknown,
  leftItems: readonly MatchingPairItem[]
): string {
  const trimmed = String(rawLeftId ?? '').trim();
  if (!trimmed) return '';
  const exact = leftItems.find((l) => l.id === trimmed);
  if (exact) return exact.id;
  const norm = normalizeMatchingToken(trimmed);
  if (!norm) return trimmed;
  const fuzzy = leftItems.find((l) => normalizeMatchingToken(l.id) === norm);
  return fuzzy?.id ?? trimmed;
}

/**
 * Chuẩn hóa bản đồ đáp án (student answer hoặc answer_key) theo ID chuẩn của leftItems/rightItems.
 */
export function normalizeMatchingAnswerMap(
  rawMap: unknown,
  leftItems: readonly MatchingPairItem[],
  rightItems: readonly MatchingPairItem[]
): Record<string, string> {
  if (!rawMap || Array.isArray(rawMap) || typeof rawMap !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawMap as Record<string, unknown>)) {
    const leftId = resolveLeftItemId(k, leftItems);
    const rightId = resolveRightItemId(v, rightItems);
    if (leftId && rightId) {
      result[leftId] = rightId;
    }
  }
  return result;
}

/**
 * Ghi nhận nối cặp leftId <-> rightId.
 * - Nếu rightId rỗng: gỡ nối của leftId.
 * - Khi số lượng lựa chọn phải >= số mục trái (nối 1-1 chuẩn), tự động chuyển quyền nối
 *   nếu rightId đang gắn ở left khác để tránh trùng đáp án vô ý.
 * - Khi rightItems ít hơn leftItems (dùng chung nhóm/nhân vật nhiều lần), giữ nguyên các cặp khác.
 */
export function commitMatchingPair(
  currentMap: Record<string, string>,
  rawLeftId: string,
  rawRightId: string,
  leftItems: readonly MatchingPairItem[],
  rightItems: readonly MatchingPairItem[],
  allowReuse = false,
): Record<string, string> {
  const leftId = resolveLeftItemId(rawLeftId, leftItems);
  const rightId = resolveRightItemId(rawRightId, rightItems);
  if (!leftId) return { ...currentMap };

  const next: Record<string, string> = { ...currentMap };
  if (!rightId) {
    delete next[leftId];
    return next;
  }

  const shouldEnforceOneToOne =
    rightItems.length === 0 || rightItems.length >= leftItems.length;
  if (!allowReuse && shouldEnforceOneToOne) {
    const rightNorm = normalizeMatchingToken(rightId);
    for (const [k, v] of Object.entries(next)) {
      if (k === leftId) continue;
      if (v === rightId || normalizeMatchingToken(v) === rightNorm) {
        delete next[k];
      }
    }
  }

  next[leftId] = rightId;
  return next;
}

/**
 * Gỡ bỏ mọi cặp đang nối tới rightId.
 */
export function unpairByRightId(
  currentMap: Record<string, string>,
  rightId: string
): Record<string, string> {
  const targetNorm = normalizeMatchingToken(rightId);
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(currentMap)) {
    if (v === rightId || normalizeMatchingToken(v) === targetNorm) continue;
    next[k] = v;
  }
  return next;
}

/**
 * Tìm mục trái chưa nối tiếp theo (bắt đầu sau currentLeftId rồi quay vòng lên đầu)
 * để hỗ trợ điều hướng chọn liên hoàn mượt mà.
 */
export function findNextUnpairedLeftId(
  leftItems: readonly MatchingPairItem[],
  pairedMap: Record<string, string>,
  currentLeftId?: string | null
): string | null {
  if (leftItems.length === 0) return null;
  const startIdx = currentLeftId
    ? Math.max(
        0,
        leftItems.findIndex((li) => li.id === currentLeftId)
      )
    : -1;
  for (let offset = 1; offset <= leftItems.length; offset++) {
    const candidate = leftItems[(startIdx + offset) % leftItems.length];
    if (candidate && candidate.id !== currentLeftId && !pairedMap[candidate.id]) {
      return candidate.id;
    }
  }
  return null;
}

export interface ExtractedMatchingPairsResult {
  leftItems: MatchingPairItem[];
  rightItems: MatchingPairItem[];
  reason: string;
}

function cleanMatchingItemText(raw: string): string {
  return raw
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
    .replace(/_{1,2}([^_]+)_{1,2}/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chuẩn hóa dòng trước khi tách số/chữ:
 * - Tách các hàng bảng Markdown (`| 1 earl | A ... |` hoặc `| 3 | earl | C | ... |`)
 * - Tách cặp nằm cùng 1 dòng phân tách bằng tab, 2+ khoảng trắng, hoặc dấu `—` / `|`.
 */
function expandCandidateMatchingLines(rawLines: readonly string[]): string[] {
  const out: string[] = [];
  for (const rawLine of rawLines) {
    const trimmed = String(rawLine ?? '').trim();
    if (!trimmed) continue;
    // Bỏ qua dòng phân cách bảng Markdown (| --- | --- |)
    if (/^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{0,}:?\s*\|?$/.test(trimmed)) {
      continue;
    }

    // Bảng Markdown có `|`
    if (trimmed.includes('|')) {
      const cells = trimmed
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells.length >= 2) {
        // Trường hợp `| 3 | earl | C | people who sell... |` (cột mã riêng)
        if (
          cells.length >= 4 &&
          /^\d{1,2}[.):\-]?$/.test(cells[0]) &&
          /^\(?[a-zA-Z][.):\-]?$/.test(cells[2])
        ) {
          out.push(`${cells[0]} ${cells[1]}`);
          out.push(`${cells[2]} ${cells.slice(3).join(' ')}`);
          continue;
        }
        for (let ci = 0; ci < cells.length; ci++) {
          if (
            ci + 1 < cells.length &&
            (/^\d{1,2}[.):\-]?$/.test(cells[ci]) || /^\(?[a-zA-Z][.):\-]?$/.test(cells[ci]))
          ) {
            out.push(`${cells[ci]} ${cells[ci + 1]}`);
            ci += 1;
          } else {
            out.push(cells[ci]);
          }
        }
        continue;
      }
    }

    // Dòng gộp 2 cột: `3 earl   C people who sell...` hoặc `1. word\ta. meaning`
    const twoColMatch = trimmed.match(
      /^(\*{0,2}\(?\d{1,2}\)?[.):\-]?\*{0,2}\s+.+?)(?:\t|\s{2,}|\s+[—–]\s+)(\*{0,2}\(?[a-zA-Z]\)?[.):\-]?\*{0,2}\s+.+)$/
    );
    if (twoColMatch) {
      out.push(twoColMatch[1].trim());
      out.push(twoColMatch[2].trim());
      continue;
    }

    out.push(trimmed);
  }
  return out;
}

/**
 * Tách các dòng bài tập Đọc mở rộng thành 2 cột Nối cặp (Matching),
 * hỗ trợ cả định dạng chuẩn (`1. ...` / `a. ...`), định dạng OCR MinerU mất dấu chấm
 * (`3 earl` / `C people who sell...`), bảng Markdown và dòng 2 cột.
 */
export function extractMatchingPairsFromLines(
  rawLines: readonly string[],
  instruction = ''
): ExtractedMatchingPairsResult | null {
  const lines = expandCandidateMatchingLines(rawLines);
  if (lines.length < 4) return null;

  const instrLower = instruction.toLowerCase();
  const hasMatchHint =
    /\bmatch\b|\bhalves\b|\bdefinitions?\b|\bmeanings?\b|\bdescriptions?\b|\bnối\b|\bghép\b/.test(
      instrLower
    );

  // Guard: Không nhầm với bài True/False hoặc Inline choice
  if (/true or false|t\s*\/\s*f/i.test(instrLower)) return null;

  const leftItems: MatchingPairItem[] = [];
  const rightItems: MatchingPairItem[] = [];
  const leftSeen = new Set<string>();
  const rightSeen = new Set<string>();

  let hasDotlessMarkers = false;
  let lastSide: 'left' | 'right' | null = null;

  // Trước kiểm tra nhanh có bao nhiêu marker chữ cái in hoa/thường
  const stripDecor = (s: string) =>
    s
      .replace(/^\*{1,3}|\*{1,3}$/g, '')
      .replace(/^\[(\d{1,2}|[a-zA-Z])\]\s*/, '$1. ')
      .trim();

  for (const raw of lines) {
    const cleanLead = stripDecor(raw);

    // 1a. Numbered có dấu (1. / 1) / 1: / 1 -)
    const numPunct = cleanLead.match(/^(\d{1,2})[.):\-]\s+(.+)$/);
    if (numPunct) {
      const id = numPunct[1];
      const text = cleanMatchingItemText(numPunct[2]);
      if (text && !leftSeen.has(id)) {
        leftSeen.add(id);
        leftItems.push({ id, text });
        lastSide = 'left';
        continue;
      }
    }

    // 1b. Numbered không dấu (MinerU: "3 earl", "4 merchants")
    const numPlain = cleanLead.match(/^(\d{1,2})\s+(.+)$/);
    if (numPlain) {
      const numVal = Number(numPlain[1]);
      const restText = cleanMatchingItemText(numPlain[2]);
      // Tránh bắt nhầm năm ("1908 ...") hoặc con số lớn trong đoạn văn
      if (numVal >= 1 && numVal <= 25 && restText && !leftSeen.has(numPlain[1])) {
        hasDotlessMarkers = true;
        leftSeen.add(numPlain[1]);
        leftItems.push({ id: numPlain[1], text: restText });
        lastSide = 'left';
        continue;
      }
    }

    // 2a. Lettered có dấu (a. / (A) / A) / a: / A -)
    const letPunct = cleanLead.match(/^\(?([a-zA-Z])\)?[.):\-]\s+(.+)$/);
    if (letPunct) {
      const id = letPunct[1].toLowerCase();
      const text = cleanMatchingItemText(letPunct[2]);
      if (text && !rightSeen.has(id)) {
        rightSeen.add(id);
        rightItems.push({ id, text });
        lastSide = 'right';
        continue;
      }
    }

    // 2b. Lettered không dấu (MinerU: "C people who sell things to others", "A criminal")
    const letPlain = cleanLead.match(/^([A-Za-z])\s+(.+)$/);
    if (letPlain) {
      const rawChar = letPlain[1];
      const id = rawChar.toLowerCase();
      const text = cleanMatchingItemText(letPlain[2]);
      // Bảo vệ: "A" / "a" đầu câu văn ("A man...", "a large...") vs nhãn A-H trong matching!
      // Chỉ chấp nhận chữ không dấu chấm nếu:
      // - Chữ từ b..p (không phải 'a' / 'i') HOẶC
      // - Chữ là 'A' / 'I' nhưng viết hoa và câu mô tả không bắt đầu bằng đại từ ngôi thứ nhất ("I am/have/was/'m/'ve/'ll") khi chưa có H
      const looksLikePronounI =
        rawChar === 'I' &&
        /^(?:am|is|was|were|have|had|will|would|can|could|do|did|don't|didn't|'m|'ve|'ll|'d|'re|think|saw|went)\b/.test(
          text
        ) &&
        !rightSeen.has('h');
      const isUpperLabel = rawChar >= 'A' && rawChar <= 'P';
      const isLowerLabelWithMatchHint =
        hasMatchHint && rawChar >= 'a' && rawChar <= 'p' && rawChar !== 'a';
      if (
        text &&
        !looksLikePronounI &&
        (isUpperLabel || isLowerLabelWithMatchHint) &&
        !rightSeen.has(id)
      ) {
        hasDotlessMarkers = true;
        rightSeen.add(id);
        rightItems.push({ id, text });
        lastSide = 'right';
        continue;
      }
    }

    // Dòng phụ nối tiếp cho item vừa parse trước đó (nếu câu dài bị ngắt dòng)
    if (lastSide === 'left' && leftItems.length > 0 && cleanLead.length <= 120) {
      const last = leftItems[leftItems.length - 1];
      last.text = `${last.text} ${cleanMatchingItemText(cleanLead)}`.trim();
    } else if (lastSide === 'right' && rightItems.length > 0 && cleanLead.length <= 140) {
      const last = rightItems[rightItems.length - 1];
      last.text = `${last.text} ${cleanMatchingItemText(cleanLead)}`.trim();
    }
  }

  if (leftItems.length < 2 || rightItems.length < 2) {
    return null;
  }

  // Bảo vệ chống nhận nhầm bài đọc tự do khi dùng marker không dấu chấm:
  // Nếu có marker không dấu chấm, yêu cầu:
  // - Số mục bên trái >= 2 (và liên tiếp/gần liên tiếp) VÀ các chữ cái bên phải nằm trong chuỗi dãy chữ cái hợp lý (từ a..p)
  if (hasDotlessMarkers && !hasMatchHint) {
    const rightCodes = rightItems.map((r) => r.id.charCodeAt(0) - 97);
    const allReasonableRange = rightCodes.every((c) => c >= 0 && c <= 15);
    const hasLetterSequence = rightCodes.some((c, i) => i > 0 && Math.abs(c - rightCodes[i - 1]) <= 2);
    if (!allReasonableRange || !hasLetterSequence) {
      return null;
    }
  }

  // Giữ thứ tự tăng dần tự nhiên cho số (1, 2, 3...) và chữ (a, b, c...)
  leftItems.sort((a, b) => Number(a.id) - Number(b.id));
  rightItems.sort((a, b) => a.id.localeCompare(b.id));

  return {
    leftItems,
    rightItems,
    reason: hasDotlessMarkers
      ? `Nhận diện ${leftItems.length} mục Trái & ${rightItems.length} thẻ Phải (định dạng MinerU/sách đọc)`
      : `Nhận diện ${leftItems.length} mục Trái & ${rightItems.length} thẻ Phải`,
  };
}

export interface ActivityMatchingUpgradeProposal {
  activityId: string;
  sectionId: string;
  payload: MatchingPayload;
  reason: string;
}

/**
 * Kiểm tra một hoạt động đã lưu (thường bị parse nhầm thành `short_answer` hoặc `ordering`)
 * xem có thực chất là bài tập Nối cặp (Matching) cần nâng cấp lên thẻ ghép cặp hay không.
 */
export function detectMatchingUpgradeFromActivity(
  activity: ReadingActivityRecord
): ActivityMatchingUpgradeProposal | null {
  if (activity.activity_type === 'matching') return null;
  if (
    activity.activity_type !== 'short_answer' &&
    activity.activity_type !== 'ordering' &&
    activity.activity_type !== 'fill_word_bank'
  ) {
    return null;
  }

  const candidateLines: string[] = [];
  if (activity.activity_type === 'short_answer') {
    const p = activity.payload as ShortAnswerPayload;
    if (p?.reading_box?.text?.trim()) {
      candidateLines.push(...p.reading_box.text.split(/\r?\n/));
    }
    if (Array.isArray(p?.questions)) {
      for (const q of p.questions) {
        if (q?.prompt?.trim()) {
          candidateLines.push(...q.prompt.split(/\r?\n/));
        }
      }
    }
  } else if (activity.activity_type === 'ordering') {
    const p = activity.payload as OrderingPayload;
    if (Array.isArray(p?.items)) {
      for (const it of p.items) {
        const prefix = it.label || it.id;
        candidateLines.push(`${prefix}. ${it.text}`);
      }
    }
  }

  if (candidateLines.length < 4 && activity.instruction?.includes('\n')) {
    candidateLines.push(...activity.instruction.split(/\r?\n/));
  }

  const extracted = extractMatchingPairsFromLines(
    candidateLines,
    activity.instruction ?? ''
  );
  if (!extracted) return null;

  return {
    activityId: activity.id,
    sectionId: activity.section_id,
    payload: {
      left_items: extracted.leftItems,
      right_items: extracted.rightItems,
    },
    reason: extracted.reason,
  };
}


export function parseReadingMatchTileToken(raw: string): ParsedMatchTileToken | null {
  if (raw.startsWith('L:')) return { side: 'left', id: raw.slice(2) };
  if (raw.startsWith('R:')) return { side: 'right', id: raw.slice(2) };
  return null;
}

/**
 * Kiểm tra element nguồn khi pointerdown có phải nút bấm/select/input lồng bên trong thẻ không
 * để tránh bắt nhầm thao tác kéo khi người dùng muốn bấm nút con.
 */
export function isInteractiveMatchChildElement(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).closest !== 'function') return false;
  return Boolean(
    (target as HTMLElement).closest(
      'button, select, option, input, textarea, a, [data-no-match-drag="true"]'
    )
  );
}

/**
 * Tìm tileId đích nằm dưới tọa độ con trỏ/ngón tay thông qua attribute data-match-tile-id.
 */
export function resolveMatchTileIdAtPoint(
  clientX: number,
  clientY: number,
  ignoreTileId?: string | null
): string | null {
  if (typeof document === 'undefined') return null;
  const elements =
    typeof document.elementsFromPoint === 'function'
      ? document.elementsFromPoint(clientX, clientY)
      : ([document.elementFromPoint(clientX, clientY)].filter(Boolean) as Element[]);

  for (const el of elements) {
    const tileEl = (el as HTMLElement).closest?.('[data-match-tile-id]');
    if (!tileEl) continue;
    const candidateId = tileEl.getAttribute('data-match-tile-id');
    if (!candidateId) continue;
    if (ignoreTileId && candidateId === ignoreTileId) continue;
    if (tileEl.getAttribute('data-match-disabled') === 'true') continue;
    return candidateId;
  }
  return null;
}
