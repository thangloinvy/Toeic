import type { DialogueAnswer } from '../../components/reading/dialogueExerciseModel';
import { getSupabaseClient } from '../supabaseClient';
import { loadDemoStore, resolveEffectiveStudentPin, useLiveSupabase } from './sharedRpcHelpers';

export async function checkReadingDialogue(
  pin: string, bookId: string, activityId: string, answer: DialogueAnswer,
): Promise<boolean> {
  const effectivePin = resolveEffectiveStudentPin(pin);
  if (!useLiveSupabase()) {
    const { demoCheckReadingDialogue } = await loadDemoStore();
    return demoCheckReadingDialogue(effectivePin, bookId, activityId, answer);
  }

  const { data, error } = await getSupabaseClient()!.rpc('check_reading_dialogue', {
    p_pin: effectivePin || null,
    p_book_id: bookId,
    p_activity_id: activityId,
    p_order: answer.order,
    p_names: answer.names,
  });
  if (error || typeof data !== 'boolean') throw new Error('Chưa kiểm tra được bài. Em hãy thử lại.');
  return data;
}
