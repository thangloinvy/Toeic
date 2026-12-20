export interface ListeningReviewTimelineInput {
  questionNumber: number;
  isCorrect: boolean;
  evidenceSentence?: string | null;
  transcriptText?: string | null;
}

export interface ListeningTimelineMarker {
  label: string;
  startSec: number;
  endSec?: number;
  startRatio: number;
  endRatio: number;
  isWrong: boolean;
}

export interface ListeningReviewTimelinePlan {
  markers: ListeningTimelineMarker[];
  primaryEvidence: {
    startRatio: number;
    endRatio: number;
    label: string;
  } | null;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u201C\u201D"']/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Computes proportional listening review markers ("Câu X") for a shared audio group.
 * When `evidenceSentence` matches inside `transcriptText`, uses its normalized offset
 * padded slightly early for lead-in; otherwise distributes questions evenly.
 */
export function buildListeningReviewMarkers(
  groupItems: readonly ListeningReviewTimelineInput[],
): ListeningReviewTimelinePlan {
  if (!groupItems.length) {
    return { markers: [], primaryEvidence: null };
  }

  const count = groupItems.length;
  const fallbackTotalSec = Math.max(18, count * 12);

  const markers: ListeningTimelineMarker[] = groupItems.map((item, idx) => {
    const label = `Câu ${item.questionNumber}`;
    const isWrong = !item.isCorrect;

    let startRatio = idx / count;
    let endRatio = (idx + 1) / count;

    const transcript = normalizeForMatch(item.transcriptText ?? '');
    const evidence = normalizeForMatch(item.evidenceSentence ?? '');
    if (transcript.length >= 16 && evidence.length >= 8) {
      const hitIdx = transcript.indexOf(evidence);
      if (hitIdx >= 0) {
        const rawStart = hitIdx / transcript.length;
        const rawEnd = (hitIdx + evidence.length) / transcript.length;
        startRatio = clamp01(rawStart - 0.04);
        endRatio = clamp01(Math.max(rawEnd + 0.02, startRatio + 0.12));
        if (endRatio - startRatio < 0.12) {
          startRatio = clamp01(endRatio - 0.12);
        }
      }
    }

    const startSec = Math.round(startRatio * fallbackTotalSec);
    const endSec = Math.max(startSec + 2, Math.round(endRatio * fallbackTotalSec));

    return {
      label,
      startSec,
      endSec,
      startRatio: Number(startRatio.toFixed(4)),
      endRatio: Number(endRatio.toFixed(4)),
      isWrong,
    };
  });

  const firstWrong = markers.find((m) => m.isWrong) ?? null;
  const primaryEvidence = firstWrong
    ? {
        startRatio: firstWrong.startRatio,
        endRatio: firstWrong.endRatio,
        label: `Nghe lại ${firstWrong.label}`,
      }
    : null;

  return { markers, primaryEvidence };
}
