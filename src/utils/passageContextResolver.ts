import type {
  AssignmentRecord,
  ErrorBankRecord,
  Part6NonTargetBlank,
  QuestionRecord,
  ResolvedSharedContext,
  TargetedRedoItemPayload,
  ToeicPart,
} from '../types';
import { stripOldOptionPrefix } from './optionShuffler';

export type ContextResolvableQuestion = (Omit<Partial<QuestionRecord>, 'options'> &
  Omit<Partial<ErrorBankRecord>, 'options'>) & {
  id: string;
  part: ToeicPart;
  question_text: string;
  options: Record<string, string>;
  correct_option: string;
  question_order?: number;
  passage_id?: string | null;
  passage_html?: string | null;
  image_url?: string | null;
};

export type WorkspaceAssignmentLike = AssignmentRecord & {
  questions?: ContextResolvableQuestion[];
};

const CONTEXTUAL_PARTS = new Set<number>([3, 4, 6, 7]);

function normalizeTextFingerprint(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140)
    .toLowerCase();
}

export function extractQuestionNumber(
  sourceLabel?: string | null,
  questionText?: string | null,
  fallbackOrder?: number | null
): number | null {
  const src = String(sourceLabel ?? '');
  const srcMatch =
    src.match(/(?:^|[^a-z0-9])q(?:uestion)?\s*0*(\d{1,3})\b/i) ||
    src.match(/(?:câu|question|#)\s*0*(\d{1,3})\b/i) ||
    src.match(/\b(\d{1,3})\s*$/);
  if (srcMatch) {
    const n = Number(srcMatch[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }

  const txt = String(questionText ?? '');
  const txtMatch =
    txt.match(/^\s*\[(\d{1,3})\]/) ||
    txt.match(/^\s*\(?(\d{1,3})[.)]\s/) ||
    txt.match(/(?:question|câu)\s*(\d{1,3})\b/i);
  if (txtMatch) {
    const n = Number(txtMatch[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }

  if (typeof fallbackOrder === 'number' && Number.isFinite(fallbackOrder) && fallbackOrder > 0) {
    return fallbackOrder;
  }
  return null;
}

function extractPassageRangeBounds(text: string | null | undefined): [number, number] | null {
  const clean = String(text ?? '');
  if (!clean) return null;

  const headerMatch = clean.match(
    /(?:questions?|câu|từ câu)\s*(\d{1,3})\s*[-–—~to]+\s*(\d{1,3})/i
  );
  if (headerMatch) {
    const a = Number(headerMatch[1]);
    const b = Number(headerMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && b >= a) {
      return [a, b];
    }
  }

  // Kiểm tra các mốc đục lỗ Part 6 kiểu [131] ... [134] hoặc -- 131 --
  const markerNums: number[] = [];
  const bracketRe = /(?:\[(\d{1,3})\]|[-–—]{2,}\s*(\d{1,3})\s*[-–—]{2,})/g;
  let m: RegExpExecArray | null;
  while ((m = bracketRe.exec(clean)) !== null) {
    const num = Number(m[1] || m[2]);
    // Tránh nhầm vị trí [1] [2] [3] [4] của câu chèn câu Part 7 (thường chỉ 1..4)
    if (Number.isFinite(num) && num >= 10) {
      markerNums.push(num);
    }
  }
  if (markerNums.length >= 2) {
    return [Math.min(...markerNums), Math.max(...markerNums)];
  }
  return null;
}

function questionHasContextMedia(q: ContextResolvableQuestion): boolean {
  return Boolean(
    q.passage_text?.trim() ||
      q.passage_html?.trim() ||
      q.image_url?.trim() ||
      (CONTEXTUAL_PARTS.has(q.part) && (q.audio_url?.trim() || q.audio_script?.trim()))
  );
}

function getOrderNum(q: ContextResolvableQuestion, idxFallback: number): number {
  if (typeof q.question_order === 'number' && Number.isFinite(q.question_order)) {
    return q.question_order;
  }
  if (typeof q.order_index === 'number' && Number.isFinite(q.order_index)) {
    return q.order_index;
  }
  return idxFallback + 1;
}

/**
 * Bộ kế thừa Đoạn văn / Ngữ cảnh chung thông minh:
 * - Truy tìm bài tập gốc & các câu cùng đoạn văn (ưu tiên group_id/passage_id, sau đó dò ngược câu neo).
 * - Cấp mã `passage_group_key` đồng nhất để không nhân đôi đoạn văn khi chọn nhiều câu cùng đoạn.
 * - Với Part 6 Đục lỗ: thu thập danh sách `non_target_blanks` để điền sẵn từ đúng màu dịu cho các ô không phải làm lại.
 */
export function resolveQuestionSharedContext(
  targetQuestion: ContextResolvableQuestion,
  allWorkspaceAssignments: readonly WorkspaceAssignmentLike[],
  allWorkspaceQuestions: readonly ContextResolvableQuestion[] = [],
  selectedQuestionIds?: ReadonlySet<string> | readonly string[]
): ResolvedSharedContext {
  const selectedIdSet = selectedQuestionIds
    ? selectedQuestionIds instanceof Set
      ? selectedQuestionIds
      : new Set(selectedQuestionIds as readonly string[])
    : null;
  const realTargetQId = targetQuestion.question_id || targetQuestion.id;

  // Ghép mọi câu hỏi từ assignment.questions lẫn allWorkspaceQuestions (khử trùng theo id)
  const poolMap = new Map<string, ContextResolvableQuestion>();
  for (const a of allWorkspaceAssignments) {
    for (const q of a.questions ?? []) {
      poolMap.set(q.id, q);
    }
  }
  for (const q of allWorkspaceQuestions) {
    poolMap.set(q.id, q);
  }

  const matchedOriginalQ = poolMap.get(realTargetQId);
  const resolvedTarget: ContextResolvableQuestion = matchedOriginalQ
    ? {
        ...matchedOriginalQ,
        ...targetQuestion,
        assignment_id: targetQuestion.assignment_id ?? matchedOriginalQ.assignment_id,
        group_id: targetQuestion.group_id ?? matchedOriginalQ.group_id,
        passage_id: targetQuestion.passage_id ?? matchedOriginalQ.passage_id,
        passage_text: targetQuestion.passage_text?.trim()
          ? targetQuestion.passage_text
          : matchedOriginalQ.passage_text,
        passage_html: targetQuestion.passage_html?.trim()
          ? targetQuestion.passage_html
          : matchedOriginalQ.passage_html,
        image_url: targetQuestion.image_url?.trim()
          ? targetQuestion.image_url
          : matchedOriginalQ.image_url,
        audio_url: targetQuestion.audio_url?.trim()
          ? targetQuestion.audio_url
          : matchedOriginalQ.audio_url,
        audio_script: targetQuestion.audio_script?.trim()
          ? targetQuestion.audio_script
          : matchedOriginalQ.audio_script,
      }
    : targetQuestion;

  const sourceAssignmentId = resolvedTarget.assignment_id ?? null;
  const sourceAssignment = sourceAssignmentId
    ? allWorkspaceAssignments.find((a) => a.id === sourceAssignmentId) ?? null
    : null;

  const assignmentQuestions = sourceAssignmentId
    ? Array.from(poolMap.values())
        .filter((q) => q.assignment_id === sourceAssignmentId)
        .sort((a, b) => getOrderNum(a, 0) - getOrderNum(b, 0))
    : [];

  const targetNum = extractQuestionNumber(
    resolvedTarget.source_label,
    resolvedTarget.question_text,
    resolvedTarget.question_order ?? resolvedTarget.order_index ?? null
  );

  // Tìm cụm câu anh em thuộc cùng 1 đoạn văn / hội thoại
  let groupSiblings: ContextResolvableQuestion[] = [];
  let anchorQuestion: ContextResolvableQuestion | null = null;

  const explicitGroupKey = (resolvedTarget.group_id || resolvedTarget.passage_id || '').trim();
  if (explicitGroupKey && assignmentQuestions.length > 0) {
    groupSiblings = assignmentQuestions.filter(
      (q) => (q.group_id || q.passage_id || '').trim() === explicitGroupKey
    );
    anchorQuestion =
      groupSiblings.find((q) => questionHasContextMedia(q)) ?? groupSiblings[0] ?? null;
  }

  // Ưu tiên 2: Nếu không có group_id/passage_id rõ ràng hoặc cần dò ngược trong các Part có ngữ cảnh chung
  if (groupSiblings.length <= 1 && assignmentQuestions.length > 0 && CONTEXTUAL_PARTS.has(resolvedTarget.part)) {
    const samePartList = assignmentQuestions.filter((q) => q.part === resolvedTarget.part);
    const targetIdx = samePartList.findIndex((q) => q.id === realTargetQId);

    if (targetIdx >= 0) {
      // Nếu các câu liền kề lưu chung 1 đoạn văn giống hệt nhau (fingerprint), gom chung cụm
      const targetFp = normalizeTextFingerprint(
        resolvedTarget.passage_text || resolvedTarget.passage_html || resolvedTarget.audio_script
      );

      // Tìm điểm neo (anchorIdx <= targetIdx)
      let anchorIdx = -1;

      if (resolvedTarget.part === 6 || resolvedTarget.part === 7 || resolvedTarget.part === 3 || resolvedTarget.part === 4) {
        // Kiểm tra xem câu hiện tại hoặc câu trước có mang phạm vi câu "Questions 147-149" / [131]-[134]
        for (let i = targetIdx; i >= 0; i -= 1) {
          const cand = samePartList[i];
          const candText = cand.passage_text || cand.passage_html || '';
          const bounds = extractPassageRangeBounds(candText);
          if (bounds && targetNum !== null && targetNum >= bounds[0] && targetNum <= bounds[1]) {
            anchorIdx = i;
            break;
          }
          // Nếu tìm thấy câu có passage_text / image_url / audio khác rỗng ngay phía trên mà chính target chưa có
          if (!questionHasContextMedia(resolvedTarget) && questionHasContextMedia(cand)) {
            anchorIdx = i;
            break;
          }
          // Nếu target có passage_text giống hệt câu liền trước, dò ngược lên đầu dải giống nhau
          if (targetFp && i < targetIdx) {
            const candFp = normalizeTextFingerprint(
              cand.passage_text || cand.passage_html || cand.audio_script
            );
            if (candFp === targetFp) {
              anchorIdx = i;
              continue;
            }
            if (candFp && candFp !== targetFp) {
              if (anchorIdx === -1) anchorIdx = i + 1;
              break;
            }
          }
        }

        if (anchorIdx === -1 && questionHasContextMedia(resolvedTarget)) {
          anchorIdx = targetIdx;
        }
      }

      if (anchorIdx >= 0) {
        anchorQuestion = samePartList[anchorIdx];
        const anchorBounds = extractPassageRangeBounds(
          anchorQuestion.passage_text || anchorQuestion.passage_html
        );
        const anchorFp = normalizeTextFingerprint(
          anchorQuestion.passage_text || anchorQuestion.passage_html || anchorQuestion.audio_script
        );

        const collected: ContextResolvableQuestion[] = [anchorQuestion];
        for (let j = anchorIdx + 1; j < samePartList.length; j += 1) {
          const nxt = samePartList[j];
          const nxtNum = extractQuestionNumber(nxt.source_label, nxt.question_text, j + 1);
          const nxtFp = normalizeTextFingerprint(
            nxt.passage_text || nxt.passage_html || nxt.audio_script
          );

          if (anchorBounds && nxtNum !== null) {
            if (nxtNum >= anchorBounds[0] && nxtNum <= anchorBounds[1]) {
              collected.push(nxt);
              continue;
            }
            break;
          }

          if (nxtFp && anchorFp && nxtFp === anchorFp) {
            collected.push(nxt);
            continue;
          }

          // Nếu câu kế tiếp là một câu neo mới (có passage_text/image riêng khác fingerprint), dừng lại
          if (questionHasContextMedia(nxt) && (!nxtFp || nxtFp !== anchorFp)) {
            break;
          }

          // Câu đi kèm liền sau câu neo chưa có passage_text (kiểu Q147 có passage, Q148/Q149 rỗng)
          if (!questionHasContextMedia(nxt)) {
            collected.push(nxt);
            continue;
          }
          break;
        }
        groupSiblings = collected;
      }
    }
  }

  if (groupSiblings.length === 0) {
    groupSiblings = [resolvedTarget];
  }

  const effectiveAnchor =
    anchorQuestion ??
    groupSiblings.find((q) => questionHasContextMedia(q)) ??
    groupSiblings[0] ??
    resolvedTarget;

  const finalPassageText =
    resolvedTarget.passage_text?.trim() || effectiveAnchor.passage_text?.trim() || null;
  const finalPassageHtml =
    resolvedTarget.passage_html?.trim() || effectiveAnchor.passage_html?.trim() || null;
  const finalImageUrl =
    resolvedTarget.image_url?.trim() || effectiveAnchor.image_url?.trim() || null;
  const finalAudioUrl =
    resolvedTarget.audio_url?.trim() || effectiveAnchor.audio_url?.trim() || null;
  const finalAudioScript =
    resolvedTarget.audio_script?.trim() || effectiveAnchor.audio_script?.trim() || null;

  const hasSharedContext =
    CONTEXTUAL_PARTS.has(resolvedTarget.part) ||
    Boolean(finalPassageText || finalPassageHtml || finalImageUrl) ||
    groupSiblings.length > 1;

  const anchorIdForKey = effectiveAnchor.id || realTargetQId;
  const passageGroupKey = explicitGroupKey
    ? `${sourceAssignmentId ?? 'local'}::grp::${explicitGroupKey}`
    : hasSharedContext
      ? `${sourceAssignmentId ?? 'local'}::anchor::${anchorIdForKey}`
      : `single::${realTargetQId}`;

  // Tạo nhãn phạm vi câu gốc (VD: Q147–149)
  const siblingNums = groupSiblings
    .map((q, i) => extractQuestionNumber(q.source_label, q.question_text, i + 1))
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  const minNum = siblingNums.length > 0 ? Math.min(...siblingNums) : null;
  const maxNum = siblingNums.length > 0 ? Math.max(...siblingNums) : null;
  const groupRangeLabel =
    minNum !== null && maxNum !== null
      ? minNum === maxNum
        ? `Q${minNum}`
        : `Q${minNum}–${maxNum}`
      : null;

  // Tính non_target_blanks cho Part 6 (điền từ đúng vào các ô trống KHÔNG được chọn giao)
  const nonTargetBlanks: Part6NonTargetBlank[] = [];
  if (resolvedTarget.part === 6 && groupSiblings.length > 1) {
    const selectedSet = selectedIdSet ?? new Set([realTargetQId]);
    groupSiblings.forEach((sib, idx) => {
      if (selectedSet.has(sib.id)) return;
      const num = extractQuestionNumber(sib.source_label, sib.question_text, idx + 1);
      if (num === null) return;
      const corKey = String(sib.correct_option ?? '').trim().toUpperCase();
      const rawAnsText = sib.options?.[corKey] ?? '';
      const filledText = stripOldOptionPrefix(rawAnsText) || corKey;
      nonTargetBlanks.push({
        question_id: sib.id,
        question_number: num,
        correct_option: corKey,
        filled_text: filledText,
      });
    });
  }

  const hiddenSiblingCount = Math.max(
    0,
    groupSiblings.length -
      (selectedIdSet
        ? groupSiblings.filter((s) => selectedIdSet.has(s.id)).length
        : 1)
  );

  return {
    passage_group_key: passageGroupKey,
    source_assignment_id: sourceAssignmentId,
    source_assignment_title: sourceAssignment?.title ?? null,
    anchor_question_id: effectiveAnchor.id ?? null,
    question_number: targetNum,
    group_range_label: groupRangeLabel,
    sibling_total_count: groupSiblings.length,
    hidden_sibling_count: hiddenSiblingCount,
    has_shared_context: hasSharedContext,
    passage_text: finalPassageText,
    passage_html: finalPassageHtml,
    image_url: finalImageUrl,
    audio_url: finalAudioUrl,
    audio_script: finalAudioScript,
    non_target_blanks: nonTargetBlanks,
  };
}

export interface Part6ClozeSegment {
  type: 'text' | 'target_blank' | 'filled_blank';
  content: string;
  questionNumber?: number;
}

/**
 * Tách đoạn văn Part 6 thành các segment để hiển thị:
 * - Ô trống KHÔNG giao làm lại -> tự điền từ đúng màu xám dịu
 * - Ô trống ĐƯỢC giao làm lại -> tô tím nổi bật `[133]`
 */
export function buildPart6ClozeSegments(
  passageText: string,
  targetNumbers: readonly (number | null | undefined)[],
  nonTargetBlanks: readonly Part6NonTargetBlank[]
): Part6ClozeSegment[] {
  const clean = passageText ?? '';
  if (!clean) return [];

  const targetSet = new Set(
    targetNumbers.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
  );
  const nonTargetMap = new Map(nonTargetBlanks.map((b) => [b.question_number, b]));

  const markerRe = /(\[\s*(\d{1,3})\s*\]|[-–—]{2,}\s*\(?\s*(\d{1,3})\s*\)?\s*[-–—]{2,}|\(\s*(\d{1,3})\s*\)\s*[-–—_]{2,})/g;
  const out: Part6ClozeSegment[] = [];
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = markerRe.exec(clean)) !== null) {
    const num = Number(m[2] || m[3] || m[4]);
    const isRelevantBlank = targetSet.has(num) || nonTargetMap.has(num);
    if (!isRelevantBlank) continue;

    if (m.index > cursor) {
      out.push({ type: 'text', content: clean.slice(cursor, m.index) });
    }
    if (targetSet.has(num)) {
      out.push({
        type: 'target_blank',
        questionNumber: num,
        content: `[${num}]`,
      });
    } else {
      const blank = nonTargetMap.get(num)!;
      out.push({
        type: 'filled_blank',
        questionNumber: num,
        content: blank.filled_text,
      });
    }
    cursor = m.index + m[0].length;
  }

  if (cursor < clean.length) {
    out.push({ type: 'text', content: clean.slice(cursor) });
  }
  return out.length > 0 ? out : [{ type: 'text', content: clean }];
}

export interface TargetedRedoContextGroup {
  groupKey: string;
  part: ToeicPart;
  hasSharedContext: boolean;
  groupRangeLabel: string | null;
  siblingTotalCount: number;
  passageText: string | null;
  passageHtml: string | null;
  imageUrl: string | null;
  audioUrl: string | null;
  audioScript: string | null;
  nonTargetBlanks: Part6NonTargetBlank[];
  items: TargetedRedoItemPayload[];
}

export function groupTargetedRedoItems(
  items: readonly TargetedRedoItemPayload[]
): TargetedRedoContextGroup[] {
  const groups: TargetedRedoContextGroup[] = [];
  const byKey = new Map<string, TargetedRedoContextGroup>();

  for (const item of items) {
    const key = item.passage_group_key || `single::${item.error_bank_id}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.items.push(item);
      if (!existing.passageText && item.passage_text) existing.passageText = item.passage_text;
      if (!existing.passageHtml && item.passage_html) existing.passageHtml = item.passage_html;
      if (!existing.imageUrl && item.image_url) existing.imageUrl = item.image_url;
      if (!existing.audioUrl && item.audio_url) existing.audioUrl = item.audio_url;
      if (!existing.audioScript && item.audio_script) existing.audioScript = item.audio_script;
      continue;
    }

    const created: TargetedRedoContextGroup = {
      groupKey: key,
      part: item.part,
      hasSharedContext: item.has_shared_context,
      groupRangeLabel: item.group_range_label,
      siblingTotalCount: item.sibling_total_count,
      passageText: item.passage_text ?? null,
      passageHtml: item.passage_html ?? null,
      imageUrl: item.image_url ?? null,
      audioUrl: item.audio_url ?? null,
      audioScript: item.audio_script ?? null,
      nonTargetBlanks: [...(item.non_target_blanks ?? [])],
      items: [item],
    };
    byKey.set(key, created);
    groups.push(created);
  }

  // Loại các non_target_blanks nếu chính câu đó đã có trong nhóm items được chọn
  for (const g of groups) {
    const selectedNums = new Set(
      g.items
        .map((it) => it.question_number)
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
    );
    const selectedQIds = new Set(
      g.items.map((it) => it.question_id).filter((id): id is string => Boolean(id))
    );
    g.nonTargetBlanks = g.nonTargetBlanks.filter(
      (b) => !selectedNums.has(b.question_number) && (!b.question_id || !selectedQIds.has(b.question_id))
    );
  }

  return groups;
}
