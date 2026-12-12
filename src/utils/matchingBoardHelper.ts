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
  rightItems: readonly MatchingPairItem[]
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
  if (shouldEnforceOneToOne) {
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
