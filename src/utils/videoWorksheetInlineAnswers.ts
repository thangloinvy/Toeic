import { videoPrompt } from './videoTrueFalse';
import { parseVideoWorksheetMarkdown, type VideoMarkdownBlock } from './videoWorksheetMarkdown';

export const VIDEO_WORKSHEET_ANSWER_MARKER = '[[answer]]';
const MAX_QUESTIONS = 60;
const MAX_LABEL_LENGTH = 2_000;
const MARKER_END = /(?:^|[ \t]+)\[\[answer\]\]$/;
const BLANK = /_{3,}/g;

export type InlineAnswerPlacement = 'after' | 'blank';
export type InlineAnswerAnchor = string;
export interface InlineAnswerSlot {
  index: number;
  placement: InlineAnswerPlacement;
  label: string;
}
export interface InlineAnswerLayout {
  slots: ReadonlyMap<InlineAnswerAnchor, readonly InlineAnswerSlot[]>;
  count: number;
  removeMarkers: boolean;
}
type Position = { anchor: InlineAnswerAnchor; placement?: InlineAnswerPlacement };
type Location = {
  anchor: InlineAnswerAnchor;
  text: string;
  kind: 'line' | 'figure' | 'cell';
  context?: string;
};

export const worksheetAnchor = {
  heading: (b: number) => 'h:' + b,
  line: (b: number, l: number) => 'p:' + b + ':' + l,
  item: (b: number, i: number) => 'l:' + b + ':' + i,
  cell: (b: number, r: number, c: number) => 't:' + b + ':' + r + ':' + c,
  image: (b: number) => 'f:' + b,
};

export function stripWorksheetAnswerMarker(text: string): string {
  return text.replace(MARKER_END, '').replace(numberedToken, '').trimEnd();
}
export function splitWorksheetBlanks(text: string): string[] {
  return text.split(BLANK);
}
function labelText(text: string): string {
  return stripWorksheetAnswerMarker(text)
    .replace(/\[([^\]\n]+)\]\([^\n)]+\)/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*|(?<!\*)\*([^*\n]+)\*|\x60([^\x60\n]+)\x60/g,
      (_all, strong?: string, emphasis?: string, code?: string) => strong ?? emphasis ?? code ?? '')
    .normalize('NFC').trim().replace(/\s+/g, ' ');
}
function locations(blocks: readonly VideoMarkdownBlock[]): Location[] {
  const out: Location[] = [];
  blocks.forEach((block, b) => {
    if (block.kind === 'heading') out.push({ anchor: worksheetAnchor.heading(b), text: block.text, kind: 'line' });
    if (block.kind === 'paragraph') block.text.split('\n').forEach((text, i) =>
      out.push({ anchor: worksheetAnchor.line(b, i), text, kind: 'line' }));
    if (block.kind === 'list') block.items.forEach((item, i) =>
      out.push({ anchor: worksheetAnchor.item(b, i), text: item.text, kind: 'line' }));
    if (block.kind === 'image') out.push({ anchor: worksheetAnchor.image(b), text: block.alt, kind: 'figure' });
    if (block.kind === 'table') {
      const columns = block.columns.map(labelText);
      block.rows.forEach((row, r) => {
        const rowLabels: { label: string; index: number }[] = [];
        for (const [index, cell] of row.entries()) {
          if (MARKER_END.test(cell)) continue;
          const label = labelText(cell);
          if (label) rowLabels.push({ label, index });
          if (rowLabels.length === 2) break;
        }
        row.forEach((text, c) => {
          const rowLabel = rowLabels.find(item => item.index !== c)?.label;
          const context = [columns[c] || 'Cột ' + (c + 1), rowLabel || 'Dòng ' + (r + 1)].join(' · ');
          out.push({ anchor: worksheetAnchor.cell(b, r, c), text, kind: 'cell', context });
        });
      });
    }
  });
  return out;
}
function assemble(positions: readonly Position[], found: readonly Location[], removeMarkers: boolean): InlineAnswerLayout | null {
  if (!positions.length || positions.length > MAX_QUESTIONS) return null;
  const lookup = new Map(found.map(location => [location.anchor, location]));
  const slots = new Map<InlineAnswerAnchor, InlineAnswerSlot[]>();
  for (const [index, info] of positions.entries()) {
    const location = lookup.get(info.anchor);
    if (!location) return null;
    const entries = slots.get(info.anchor) ?? [];
    const placement = info.placement ?? 'after';
    const label = location.context || labelText(location.text).replace(/_{3,}/g, '…');
    entries.push({ index, placement, label: label + (placement === 'blank' && location.kind === 'cell' ? ' · ô trống ' + (entries.length + 1) : '') });
    slots.set(info.anchor, entries);
  }
  for (const [anchor, entries] of slots) {
    const source = lookup.get(anchor)!;
    if (entries[0].placement === 'blank') {
      if (entries.some(slot => slot.placement !== 'blank') ||
          splitWorksheetBlanks(source.text).length - 1 !== entries.length) return null;
    } else if (entries.length !== 1) return null;
  }
  return { slots, count: positions.length, removeMarkers };
}

export type WorksheetAuthorLayout =
  | { kind: 'manual' }
  | { kind: 'invalid'; error: string }
  | { kind: 'inline'; questions: string[]; layout: InlineAnswerLayout };


const NUMBERED_PREFIX = '[[answer:';
const imageDirective = /^\[\[answer:([1-9]\d{0,2}):image\]\]$/;
const numberedToken = /\[\[answer:([1-9]\d{0,2})(?::image)?\]\]/g;

export function isWorksheetImageAnswerMarker(text: string): boolean {
  return imageDirective.test(text.trim());
}

export function nextWorksheetAnswerMarker(source: string): string | null {
  if (!source.includes(NUMBERED_PREFIX)) return VIDEO_WORKSHEET_ANSWER_MARKER;
  const used = new Set(Array.from(source.matchAll(numberedToken), marker => Number(marker[1])));
  for (let index = 1; index <= MAX_QUESTIONS; index++) {
    if (!used.has(index)) return '[[answer:' + index + ']]';
  }
  return null;
}

function numberedMarkersOutsideFences(source: string): boolean {
  let fence: string | null = null;
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const opener = /^(`{3,}|~{3,})/.exec(raw.trim())?.[1];
    if (fence) {
      if (raw.includes(NUMBERED_PREFIX)) return false;
      if (opener && raw.trim() === opener && opener[0] === fence[0] && opener.length >= fence.length) fence = null;
    } else if (opener) {
      if (raw.includes(NUMBERED_PREFIX)) return false;
      fence = opener;
    }
  }
  return true;
}

function buildNumberedWorksheetLayout(source: string, parsed?: VideoMarkdownBlock[], authorCheck = false): WorksheetAuthorLayout {
  const error = 'Không hiển thị được một ô trả lời. Để mã ở cuối dòng câu hỏi, cuối ô bảng, ngay sau dấu gạch trống hoặc để mã :image ở dòng riêng dưới ảnh. Không đặt mã trong khối mã hay liên kết.';
  if (source.includes(VIDEO_WORKSHEET_ANSWER_MARKER)) return { kind: 'invalid', error: 'Không trộn ô không đánh số với ô được đánh số của bản sao.' };
  const count = source.split(NUMBERED_PREFIX, MAX_QUESTIONS + 2).length - 1;
  if (!count || count > MAX_QUESTIONS || (authorCheck && !numberedMarkersOutsideFences(source))) return { kind: 'invalid', error };
  const blocks = parsed ?? parseVideoWorksheetMarkdown(source);
  const found = locations(blocks);
  const fields = new Map<number, Position & { label: string }>();
  const record = (index: number, field: Position & { label: string }) => {
    if (index < 1 || index > MAX_QUESTIONS || fields.has(index)) return false;
    fields.set(index, field);
    return true;
  };
  const knownImageAnchors = new Set<string>();
  for (const [b, block] of blocks.entries()) {
    if (block.kind !== 'paragraph') continue;
    // A following instruction may share this paragraph; bind only its
    // first standalone directive to the preceding rendered image.
    const imageMarker = imageDirective.exec(block.text.split('\n', 1)[0].trim());
    if (!imageMarker) continue;
    const image = blocks[b - 1];
    if (image?.kind !== 'image' || (authorCheck && !image.src) || !record(Number(imageMarker[1]), {
      anchor: worksheetAnchor.image(b - 1), label: image.alt || 'Ảnh minh họa',
    })) return { kind: 'invalid', error };
    knownImageAnchors.add(worksheetAnchor.line(b, 0));
  }
  for (const location of found) {
    if (knownImageAnchors.has(location.anchor) || !location.text.includes(NUMBERED_PREFIX)) continue;
    if (location.kind === 'figure' || (authorCheck && location.kind !== 'cell' && location.text.includes('|'))) {
      return { kind: 'invalid', error };
    }
    const tokens = Array.from(location.text.matchAll(numberedToken));
    if (!tokens.length || (authorCheck && Array.from(location.text.replace(numberedToken, '')).length > 1500)) return { kind: 'invalid', error };
    const masked = location.text.replace(numberedToken, token => ' '.repeat(token.length));
    const protectedRanges = Array.from(masked.matchAll(/\x60[^\x60]*\x60|\[[^\]\n]+\]\([^\n)]+\)/g));
    if (tokens.some(token => /:image\]\]$/.test(token[0]) || (authorCheck && location.text.charAt(token.index - 1) === '\\') || protectedRanges.some(range =>
      token.index >= range.index && token.index < range.index + range[0].length))) return { kind: 'invalid', error };
    const label = labelText(location.text);
    const combinedLabel = videoPrompt(label).type ? label : location.context ? location.context + (label ? ': ' + label : '') : label;
    const blank = tokens.every(token => /_{3,}[ \t]*$/.test(location.text.slice(0, token.index)));
    if (blank) {
      if (!combinedLabel || splitWorksheetBlanks(stripWorksheetAnswerMarker(location.text)).length - 1 !== tokens.length) {
        return { kind: 'invalid', error };
      }
      for (const [i, token] of tokens.entries()) {
        if (!record(Number(token[1]), {
          anchor: location.anchor, placement: 'blank', label: combinedLabel + ' · ô trống ' + (i + 1),
        })) return { kind: 'invalid', error };
      }
    } else {
      const token = tokens[0];
      const suffix = location.text.slice(token.index + token[0].length);
      const hasPrompt = location.kind === 'cell' || /[^#*_\s.!?,:;…-]/.test(label);
      if (tokens.length !== 1 || !/^[- \t.!?,:;…*]*$/.test(suffix) || !hasPrompt || !combinedLabel ||
          !record(Number(token[1]), { anchor: location.anchor, label: combinedLabel })) return { kind: 'invalid', error };
    }
  }
  if (fields.size !== count) return { kind: 'invalid', error };
  const ordered: (Position & { label: string })[] = [];
  for (let index = 1; index <= count; index++) {
    const field = fields.get(index);
    if (!field) return { kind: 'invalid', error };
    ordered.push(field);
  }
  if (ordered.some(({ label }) => label.length > MAX_LABEL_LENGTH)) {
    return { kind: 'invalid', error: 'Dòng có ô trả lời quá dài. Giữ mỗi câu trong 2.000 ký tự.' };
  }
  const layout = assemble(ordered, found, true);
  if (layout) {
    // A cell is visually row-major, even if its storage slots are not.
    // Reorder only the rendered slots, never the questions/answer indexes.
    const slots = new Map(layout.slots);
    for (const location of found) {
      const entries = slots.get(location.anchor);
      if (entries?.[0].placement === 'blank') {
        const byIndex = new Map(entries.map(slot => [slot.index + 1, slot]));
        const readingOrder = Array.from(location.text.matchAll(numberedToken), token => byIndex.get(Number(token[1])));
        if (readingOrder.some(slot => !slot)) return { kind: 'invalid', error };
        const label = location.context || labelText(location.text).replace(/_{3,}/g, '…');
        slots.set(location.anchor, (readingOrder as InlineAnswerSlot[]).map((slot, i) => ({
          ...slot, label: label + (location.kind === 'cell' ? ' · ô trống ' + (i + 1) : ''),
        })));
      }
    }
    return { kind: 'inline', questions: ordered.map(({ label }) => label), layout: { ...layout, slots } };
  }
  return { kind: 'invalid', error };
}

function revisionBindingShape(source: string, layout: InlineAnswerLayout, blocks: VideoMarkdownBlock[]) {
  const tableOrdinals = new Map<number, number>();
  const imageOrdinals = new Map<number, number>();
  blocks.forEach((block, index) => {
    if (block.kind === 'table') tableOrdinals.set(index, tableOrdinals.size);
    if (block.kind === 'image') imageOrdinals.set(index, imageOrdinals.size);
  });
  const groups = new Map<string, number>();
  const locationsByIndex = new Map<number, [string, InlineAnswerSlot]>();
  for (const [key, slots] of layout.slots) {
    for (const slot of slots) locationsByIndex.set(slot.index, [key, slot]);
  }
  let section = 0;
  let lineInSection = 0;
  const signature: unknown[][] = [];
  for (const input of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = input.trim();
    if (!line) continue;
    if (/^#{1,6}[ \t]+.+$/.test(line)) {
      section += 1;
      lineInSection = 0;
    } else {
      lineInSection += 1;
    }
    for (const token of line.matchAll(numberedToken)) {
      const [key, slot] = locationsByIndex.get(Number(token[1]) - 1)!;
      const [kind, block, row, column] = key.split(':');
      if (!groups.has(key)) groups.set(key, groups.size);
      const host = groups.get(key);
      const index = Number(block);
      if (kind === 'f') {
        const image = blocks[index];
        signature.push(['image', section, imageOrdinals.get(index), image.kind === 'image' ? image.src : null]);
      } else if (kind === 't') {
        signature.push(['table', section, tableOrdinals.get(index), row, column, host, slot.placement]);
      } else {
        const ordered = kind === 'l' ? /^(\d{1,6})[.)]/.exec(line)?.[1] : null;
        signature.push([kind, section, lineInSection, ordered === undefined || ordered === null ? null : Number(ordered), host, slot.placement]);
      }
    }
  }
  return signature;
}

/**
 * Keep persisted numbered revisions readable by student tabs that are still
 * using the previous renderer. Cosmetic characters belong to the prompt, not
 * to the answer directive. The editor validates both before and after this.
 */
export function normalizeWorksheetRevisionMarkdown(source: string): string {
  const normalizeHost = (input: string) => {
    if (!input.includes(NUMBERED_PREFIX)) return input;
    const fixedBlank = input.replace(/(_{3,})[ \t]+(?=\[\[answer:[1-9]\d?\]\])/g, '$1');
    const terminal = /^(.*?)(\[\[answer:[1-9]\d?\]\])([- \t.!?,:;…*]*)$/.exec(fixedBlank);
    if (!terminal || /_{3,}$/.test(terminal[1])) return fixedBlank;
    const [, prompt, marker, suffix] = terminal;
    if (!suffix.trim() && (!prompt.trim() || /\s$/.test(prompt))) return fixedBlank;
    const suffixText = suffix.trim();
    const trailingSpace = /[ \t]*$/.exec(suffix)?.[0] ?? '';
    return prompt.trimEnd() + suffixText + ' ' + marker + trailingSpace;
  };
  const withTerminalSlots = source.replace(/[^\r\n]+/g, line => {
    if (!line.includes(NUMBERED_PREFIX)) return line;
    return line.split(/(?<!\\)\|/).map(normalizeHost).join('|');
  });
  // An older renderer recognizes an image directive only when it has its
  // own paragraph. A blank line does not change the answer-bearing location.
  return withTerminalSlots.replace(
    /(^[ \t]*\[\[answer:[1-9]\d?:image\]\][ \t]*)(\r\n|\r|\n)(?=[^\r\n])/gm,
    '$1$2$2',
  );
}

/** Published revisions may change wording and formatting without rebinding answers. */
export function validateWorksheetRevisionEdit(baseline: string, edited: string, expectedCount: number): string | null {
  const originalTokens = Array.from(baseline.matchAll(numberedToken), match => match[0]);
  const newTokens = Array.from(edited.matchAll(numberedToken), match => match[0]);
  if (originalTokens.length !== expectedCount || newTokens.length !== expectedCount ||
      originalTokens.some((token, index) => newTokens[index] !== token)) {
    return 'Giữ nguyên mã ô trả lời (ví dụ [[answer:1]]): không thêm, xóa, đổi số hay đổi thứ tự mã.';
  }
  const originalBlocks = parseVideoWorksheetMarkdown(baseline);
  const nextBlocks = parseVideoWorksheetMarkdown(edited);
  const original = buildNumberedWorksheetLayout(baseline, originalBlocks);
  const next = buildNumberedWorksheetLayout(edited, nextBlocks, true);
  if (next.kind === 'invalid') return next.error;
  if (original.kind !== 'inline' || next.kind !== 'inline' || next.layout.count !== expectedCount) {
    return 'Không xác định được đủ ô trả lời. Giữ nguyên các mã ô trong bản đang dùng.';
  }
  const beforeShape = revisionBindingShape(baseline, original.layout, originalBlocks);
  const afterShape = revisionBindingShape(edited, next.layout, nextBlocks);
  const changed = beforeShape.findIndex((slot, i) => JSON.stringify(slot) !== JSON.stringify(afterShape[i]));
  if (changed >= 0) {
    return 'Mã ' + originalTokens[changed] + ' không còn ở đúng dòng hỏi, ô bảng, dấu gạch trống hoặc ảnh ban đầu. Hãy đưa mã về chỗ cũ; vẫn có thể sửa lời văn, định dạng và dòng trống.';
  }
  return null;
}

/** A teacher marks the actual prompt/cell once; generated labels and indexes follow reading order. */
export function buildWorksheetAuthorLayout(source: string): WorksheetAuthorLayout {
  if (source.includes(NUMBERED_PREFIX)) return buildNumberedWorksheetLayout(source);
  if (!source.includes(VIDEO_WORKSHEET_ANSWER_MARKER)) return { kind: 'manual' };
  const allMarkers = source.split(VIDEO_WORKSHEET_ANSWER_MARKER, MAX_QUESTIONS + 2).length - 1;
  if (allMarkers > MAX_QUESTIONS) return { kind: 'invalid', error: 'Phiếu hỗ trợ tối đa 60 ô trả lời.' };
  const found = locations(parseVideoWorksheetMarkdown(source));
  const marked = found.filter(location => location.kind !== 'figure' && MARKER_END.test(location.text));
  if (marked.length !== allMarkers || marked.some(({ text }) =>
    // Reserve the marker for document text; a marker in a code/link/image construct is invalid.
    ((stripWorksheetAnswerMarker(text).match(/\x60/g) ?? []).length % 2) !== 0)) {
    return { kind: 'invalid', error: 'Mỗi dòng câu hỏi hoặc ô bảng chỉ có một [[answer]] ở cuối. Đừng đặt dấu trong mã, liên kết hay ảnh.' };
  }
  if (marked.some(location => location.kind !== 'cell' && !labelText(location.text))) {
    return { kind: 'invalid', error: 'Đặt [[answer]] sau câu hỏi gốc hoặc trong ô bảng, không đặt riêng trên dòng trống.' };
  }
  const generated = marked.map((location, index) => {
    const label = labelText(location.text);
    return videoPrompt(label).type ? label : location.context ? location.context + (label ? ': ' + label : '') : label || 'Mục trả lời ' + (index + 1);
  });
  if (generated.some(question => question.length > MAX_LABEL_LENGTH)) {
    return { kind: 'invalid', error: 'Dòng có ô trả lời quá dài. Giữ mỗi câu trong 2.000 ký tự.' };
  }
  const layout = assemble(marked.map(({ anchor }) => ({ anchor })), found, true);
  return layout ? { kind: 'inline', questions: generated, layout } : { kind: 'invalid', error: 'Không xác định được các ô trả lời.' };
}

// Single legacy layout for a previously assigned worksheet. These are only
// fingerprints and positions, not worksheet text, media, teacher, or class data.
// Both digests must match; never infer the legacy arrangement from size/title.
const LEGACY_SOURCE_SHA = '330d79f65563b61a22e7b767f1795ae086c60c0750e3e39e30596e80bcf6ff54';
const LEGACY_QUESTIONS_SHA = 'cd3a7a1e28bb0cea700d966767457ee4da3b9c2bace55d3e4bcb4de45c9dabaa';
async function digest(text: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}

function legacyPositions(): Position[] {
  const list = (b: number, n: number, placement?: InlineAnswerPlacement): Position[] =>
    Array.from({ length: n }, (_, i) => ({ anchor: worksheetAnchor.item(b, i), placement }));
  return [
    ...list(3, 3),
    ...[5, 6, 7, 8, 9].map(b => ({ anchor: worksheetAnchor.image(b) })),
    ...list(11, 6),
    { anchor: worksheetAnchor.line(14, 0) },
    ...Array.from({ length: 5 }, (_, r) => ({ anchor: worksheetAnchor.cell(17, r, 1) })),
    ...[2, 1, 2, 2, 1].flatMap((n, r) =>
      Array.from({ length: n }, (): Position => ({ anchor: worksheetAnchor.cell(17, r, 2), placement: 'blank' }))),
    ...list(20, 5, 'blank'),
    ...list(23, 4),
    { anchor: worksheetAnchor.line(24, 0) },
  ];
}

/** All stored indexes must match a published layout; missing or ambiguous layouts keep the safe legacy form. */
export async function resolveWorksheetInlineAnswers(source: string, questions: readonly string[]): Promise<InlineAnswerLayout | null> {
  const authored = buildWorksheetAuthorLayout(source);
  if (authored.kind !== 'manual') {
    return authored.kind === 'inline' && authored.questions.length === questions.length &&
      authored.questions.every((question, index) => question === questions[index]) ? authored.layout : null;
  }
  if (!questions.length || questions.length > MAX_QUESTIONS) return null;
  if (questions.length === 38 && await digest(JSON.stringify(questions)) === LEGACY_QUESTIONS_SHA &&
      await digest(source) === LEGACY_SOURCE_SHA) {
    const found = locations(parseVideoWorksheetMarkdown(source));
    const positions = legacyPositions();
    return positions.length === questions.length ? assemble(positions, found, false) : null;
  }

  // Generic legacy authoring sometimes repeats the exact document prompts in
  // the old question field. Only a complete unique one-to-one match is safe.
  const found = locations(parseVideoWorksheetMarkdown(source));
  const byLabel = new Map<string, Location[]>();
  for (const location of found) {
    if (location.kind === 'figure') continue;
    const label = labelText(location.text);
    if (!label) continue;
    const matches = byLabel.get(label);
    if (!matches) byLabel.set(label, [location]);
    else if (matches.length === 1) matches.push(location);
  }
  const used = new Set<string>();
  const positions: Position[] = [];
  for (const question of questions) {
    const matches = byLabel.get(labelText(question));
    if (matches?.length !== 1 || used.has(matches[0].anchor)) return null;
    used.add(matches[0].anchor);
    positions.push({ anchor: matches[0].anchor });
  }
  return assemble(positions, found, false);
}
