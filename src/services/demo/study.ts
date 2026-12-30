import { loadDemoSnapshot, saveDemoSnapshot } from './storage';
import { ensureDemoPin5678Student } from './studentHub';
import { ErrorMasteryThreshold, getErrorMasteryThreshold, setErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { VocabStudyDirection, saveStudyDirection } from '../../utils/vocabStudy';
import { isDemoUnlockPin } from '../../utils/vocabGames';
import { StudentVocabDeckPayload, VocabCardDirectionalTelemetryInput, VocabCardRecord } from '../../types';

export function demoGetStudentVocabDeck(
  pin: string,
  studentId?: string | null
): StudentVocabDeckPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = studentId
    ? snap.students.find((s) => s.id === studentId && s.pin_code.trim().toUpperCase() === cleanPin)
    : snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);

  if (!student) {
    throw new Error('Mã PIN 4 số không chính xác. (Gợi ý Demo: 4601)');
  }

  const cards = snap.vocabCards
    .filter((c) => c.student_id === student.id && (c.status ?? 'approved') === 'approved')
    .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));

  const pendingCards = snap.vocabCards
    .filter((c) => c.student_id === student.id && c.status === 'pending')
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  return {
    student: { id: student.id, name: student.name },
    cards,
    pending_cards: pendingCards,
  };
}

export function demoGradeVocabCardAsTeacher(
  cardId: string,
  masteryLevel: number,
  nextReviewAt: string
): VocabCardRecord {
  const snap = loadDemoSnapshot();
  const card = snap.vocabCards.find((c) => c.id === cardId);
  if (!card) throw new Error('Không tìm thấy thẻ từ vựng.');
  const updated: VocabCardRecord = {
    ...card,
    mastery_level: Math.max(0, Math.min(5, masteryLevel)),
    next_review_at: nextReviewAt,
  };
  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? updated : c));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoGradeStudentVocabCard(
  cardId: string,
  pin: string,
  masteryLevel: number,
  nextReviewAt: string,
  telemetry?: VocabCardDirectionalTelemetryInput
): VocabCardRecord {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim().toUpperCase();
  const card = snap.vocabCards.find((c) => c.id === cardId);
  if (!card) throw new Error('Không tìm thấy thẻ từ vựng.');
  const student = snap.students.find(
    (s) => s.id === card.student_id && s.pin_code.trim().toUpperCase() === cleanPin
  );
  if (!student) throw new Error('Mã PIN không hợp lệ.');

  const clampedMastery = Math.max(0, Math.min(5, masteryLevel));
  const dir: 'en_to_vi' | 'vi_to_en' =
    telemetry?.direction === 'vi_to_en' || telemetry?.direction === 'vi_media_to_en'
      ? 'vi_to_en'
      : 'en_to_vi';
  const isCorrect =
    typeof telemetry?.isCorrect === 'boolean'
      ? telemetry.isCorrect
      : telemetry?.gradeChoice === 'good' || telemetry?.gradeChoice === 'easy'
        ? true
        : telemetry?.gradeChoice === 'forgot' || telemetry?.gradeChoice === 'hard'
          ? false
          : clampedMastery >= 2;

  const updated: VocabCardRecord = {
    ...card,
    mastery_level: clampedMastery,
    next_review_at: nextReviewAt,
    en_to_vi_correct:
      (card.en_to_vi_correct ?? 0) + (dir === 'en_to_vi' && isCorrect ? 1 : 0),
    en_to_vi_wrong:
      (card.en_to_vi_wrong ?? 0) + (dir === 'en_to_vi' && !isCorrect ? 1 : 0),
    vi_to_en_correct:
      (card.vi_to_en_correct ?? 0) + (dir === 'vi_to_en' && isCorrect ? 1 : 0),
    vi_to_en_wrong:
      (card.vi_to_en_wrong ?? 0) + (dir === 'vi_to_en' && !isCorrect ? 1 : 0),
    last_review_direction: dir,
    last_reviewed_at: new Date().toISOString(),
  };
  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? updated : c));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoFetchTeacherPedagogySettings(): {
  mastery_streak_threshold: ErrorMasteryThreshold;
} {
  return {
    mastery_streak_threshold: getErrorMasteryThreshold(),
  };
}

export function demoSaveTeacherPedagogySettings(
  threshold: ErrorMasteryThreshold
): { mastery_streak_threshold: ErrorMasteryThreshold } {
  setErrorMasteryThreshold(threshold);
  return {
    mastery_streak_threshold: getErrorMasteryThreshold(),
  };
}

export function demoFetchStudentPedagogySettings(): {
  mastery_streak_threshold: ErrorMasteryThreshold;
} {
  return {
    mastery_streak_threshold: getErrorMasteryThreshold(),
  };
}

export function demoSaveStudentVocabStudyDirection(direction: VocabStudyDirection): void {
  saveStudyDirection(direction);
}
