import { ToeicPart } from '../types';

export interface GroupableQuestion {
  part: ToeicPart;
  group_id?: string | null;
  audio_url?: string | null;
  passage_text?: string | null;
  source_label?: string;
  question_text?: string;
  order_index?: number;
}

export interface QuestionDisplayUnit<T extends GroupableQuestion> {
  kind: 'group' | 'single';
  part: ToeicPart;
  questions: T[];
  indices: number[];
  startNumber: number;
  endNumber: number;
  sharedAudioUrl: string | null;
  sharedPassageText: string | null;
}

/**
 * Extracts original TOEIC question number from source_label (e.g. "Q32", "ETS 2022 - T1 - Q33", "2022-T1-7"),
 * falling back to question_text prefix or order_index / 1-based position.
 */
export function extractQuestionNumber(
  q: Pick<GroupableQuestion, 'source_label' | 'question_text' | 'order_index'>,
  fallbackPosition: number
): number {
  const src = (q.source_label ?? '').trim();
  if (src) {
    // Prefer explicit Q32 / Question 32 / Câu 32 or trailing -32
    const qMatch =
      src.match(/(?:^|[^a-z0-9])(?:q|question|câu)\s*(\d{1,3})(?:$|[^0-9])/i) ??
      src.match(/(?:[-–—\s]|^)(\d{1,3})$/);
    if (qMatch) {
      const n = Number(qMatch[1]);
      if (n >= 1 && n <= 200) return n;
    }
  }

  const text = (q.question_text ?? '').trim();
  const textMatch = text.match(/^(?:q|question|câu)?\s*(\d{1,3})\s*[:.)]/i);
  if (textMatch) {
    const n = Number(textMatch[1]);
    if (n >= 1 && n <= 200) return n;
  }

  if (typeof q.order_index === 'number' && q.order_index > 0) {
    return q.order_index;
  }
  return fallbackPosition;
}

/**
 * Tách văn bản Double/Triple Passage khi có dấu ngăn cách `---` hoặc `[Passage 2]`, `[Passage 3]`.
 */
export function splitReadingPassages(passageText: string | null | undefined): string[] {
  const raw = (passageText ?? '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/\n\s*---+\s*\n|\n(?=\[\s*Passage\s+\d+\s*\])/i)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [raw];
}

/**
 * Groups consecutive Listening Part 3/4 questions AND Reading Part 6/7 questions sharing the same group_id or passage_text.
 */
export function groupQuestionsForDisplay<T extends GroupableQuestion>(
  questions: T[]
): QuestionDisplayUnit<T>[] {
  const units: QuestionDisplayUnit<T>[] = [];
  let i = 0;

  while (i < questions.length) {
    const first = questions[i];

    // Part 6 & Part 7: gộp các câu liên tiếp có cùng group_id hoặc cùng nội dung passage_text
    if (first.part === 6 || first.part === 7) {
      const firstGroupId = (first.group_id ?? '').trim();
      const firstPassage = (first.passage_text ?? '').trim();
      let end = i;

      if (firstGroupId) {
        while (
          end + 1 < questions.length &&
          questions[end + 1].part === first.part &&
          (questions[end + 1].group_id ?? '').trim() === firstGroupId
        ) {
          end += 1;
        }
      } else if (firstPassage) {
        while (
          end + 1 < questions.length &&
          questions[end + 1].part === first.part &&
          !(questions[end + 1].group_id ?? '').trim() &&
          (questions[end + 1].passage_text ?? '').trim() === firstPassage
        ) {
          end += 1;
        }
      }

      const slice = questions.slice(i, end + 1);
      if (slice.length > 1 || firstPassage) {
        const indices = slice.map((_, offset) => i + offset);
        const numbers = slice.map((item, offset) =>
          extractQuestionNumber(item, i + offset + 1)
        );
        units.push({
          kind: slice.length > 1 ? 'group' : 'single',
          part: first.part,
          questions: slice,
          indices,
          startNumber: numbers[0],
          endNumber: numbers[numbers.length - 1],
          sharedAudioUrl: null,
          sharedPassageText: firstPassage || null,
        });
        i = end + 1;
        continue;
      }
    }

    if (first.part !== 3 && first.part !== 4) {
      const num = extractQuestionNumber(first, i + 1);
      units.push({
        kind: 'single',
        part: first.part,
        questions: [first],
        indices: [i],
        startNumber: num,
        endNumber: num,
        sharedAudioUrl: first.audio_url ?? null,
        sharedPassageText: first.passage_text ?? null,
      });
      i += 1;
      continue;
    }

    const firstGroupId = (first.group_id ?? '').trim();
    const firstAudio = (first.audio_url ?? '').trim();
    let end = i;

    if (firstGroupId) {
      // Tier 1: Group all consecutive questions sharing the same group_id
      while (
        end + 1 < questions.length &&
        questions[end + 1].part === first.part &&
        (questions[end + 1].group_id ?? '').trim() === firstGroupId
      ) {
        end += 1;
      }
    } else if (firstAudio) {
      // Tier 2: Check if subsequent questions share the same non-empty audio_url
      let matchedSameAudio = false;
      while (
        end + 1 < questions.length &&
        questions[end + 1].part === first.part &&
        !(questions[end + 1].group_id ?? '').trim() &&
        (questions[end + 1].audio_url ?? '').trim() === firstAudio
      ) {
        end += 1;
        matchedSameAudio = true;
      }
      // Tier 3 (fallback when audio exists only on first question or legacy unlinked clips)
      if (!matchedSameAudio) {
        while (
          end + 1 < questions.length &&
          end - i + 1 < 3 &&
          questions[end + 1].part === first.part &&
          !(questions[end + 1].group_id ?? '').trim() &&
          !(questions[end + 1].audio_url ?? '').trim()
        ) {
          end += 1;
        }
      }
    } else {
      // Tier 3: Neither group_id nor audio_url matched -> group up to 3 consecutive Part 3/4 questions
      while (
        end + 1 < questions.length &&
        end - i + 1 < 3 &&
        questions[end + 1].part === first.part &&
        !(questions[end + 1].group_id ?? '').trim() &&
        !(questions[end + 1].audio_url ?? '').trim()
      ) {
        end += 1;
      }
    }

    const slice = questions.slice(i, end + 1);
    const indices = slice.map((_, offset) => i + offset);
    const numbers = slice.map((item, offset) =>
      extractQuestionNumber(item, i + offset + 1)
    );
    const sharedAudio =
      slice.map((q) => (q.audio_url ?? '').trim()).find(Boolean) ?? null;
    const sharedPassage =
      slice.map((q) => (q.passage_text ?? '').trim()).find(Boolean) ?? null;

    units.push({
      kind: 'group',
      part: first.part,
      questions: slice,
      indices,
      startNumber: numbers[0],
      endNumber: numbers[numbers.length - 1],
      sharedAudioUrl: sharedAudio,
      sharedPassageText: sharedPassage,
    });

    i = end + 1;
  }

  return units;
}
