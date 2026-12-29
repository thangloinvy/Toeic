import { getTrueFalseReasonAnswerKey, type ReadingActivityRecord, type TrueFalsePayload } from '../types/reading';

export const trueFalseTemplates = [
  { type: 'true_false', label: 'True / False' },
  { type: 'true_false_correction', label: 'True / False & Correction' },
] as const;

export type TrueFalseType = typeof trueFalseTemplates[number]['type'];

// Older books encoded the exercise in the instruction. An explicit choice always wins.
export function requiresCorrection(payload: TrueFalsePayload, instruction: string) {
  return payload.require_false_reason ?? /\b(?:correct|rewrite|change|fix)\s+(?:(?:all|the|any|each|these|those)\s+)*(?:false|wrong|incorrect|untrue)\b|\bmake (?:the )?false (?:sentences|statements) true\b|\b(?:if (?:it is |they are )?false|false statements?)[, :–-]+(?:please )?(?:correct|rewrite)\b|(?:sửa|viết lại)\s+(?:các |những )?câu (?:trả lời )?sai/iu.test(instruction);
}

export function needsCorrection(activity: ReadingActivityRecord) {
  return activity.activity_type === 'true_false' &&
    requiresCorrection(activity.payload as TrueFalsePayload, activity.instruction);
}

export function validCorrection(value: unknown, statement: string) {
  return typeof value === 'string' && !!value.trim() && value.trim() !== statement.trim();
}

export function firstMissingCorrection(activities: readonly ReadingActivityRecord[], answers: Record<string, unknown>) {
  for (const activity of activities) {
    if (!needsCorrection(activity)) continue;
    const choices = answers[activity.id] as Record<string, unknown> | undefined;
    const corrections = answers[getTrueFalseReasonAnswerKey(activity.id)] as Record<string, unknown> | undefined;
    const item = (activity.payload as TrueFalsePayload).items.find(({ id, text }) =>
      choices?.[id] === false && !validCorrection(corrections?.[id], text));
    if (item) return { activityId: activity.id, itemId: item.id };
  }
  return null;
}
