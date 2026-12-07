import type { AssignmentRecord, QuestionRecord } from '../types';
import {
  getSavedAudioBaseUrl,
  resolveAudioUrl,
  type GitHubReleaseAsset,
} from '../services/audioUrlService';
import { extractAudioFileKey } from './audioMapping';
import {
  buildWorkspaceQuestionLookup,
  extractCanonicalQuestionCode,
  isRealHttpAudioUrl,
  isRelativeAudioAssetRef,
  resolveQuestionRealAudioAndScript,
  type WorkspaceQuestionLookup,
} from './questionAudioResolver';

export interface AudioResolvableQuestion {
  id?: string | null;
  question_id?: string | null;
  assignment_id?: string | null;
  part: number;
  group_id?: string | null;
  order_index?: number | null;
  source_label?: string | null;
  question_text?: string | null;
  audio_url?: string | null;
  audioUrl?: string | null;
  audio_script?: string | null;
}

export type AudioWorkspaceAssignment = Pick<AssignmentRecord, 'id'> & {
  audio_url?: string | null;
  questions?: readonly QuestionRecord[];
};

export interface ResolveQuestionAudioOptions {
  allQuestions?: readonly QuestionRecord[];
  workspaceLookup?: WorkspaceQuestionLookup | null;
  githubAssets?: readonly GitHubReleaseAsset[] | null;
}

export interface ResolvedQuestionAudioResult {
  audioUrl: string | null;
  tier: 1 | 2 | 3 | 4 | 'github' | 'none';
}

export function isPlayableAudioUrl(url?: string | null): boolean {
  return isRealHttpAudioUrl(url);
}

function toPlayableAudioUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  if (isRealHttpAudioUrl(rawUrl)) return rawUrl.trim();
  if (isRelativeAudioAssetRef(rawUrl)) {
    const base = getSavedAudioBaseUrl();
    if (base) {
      const resolved = resolveAudioUrl(rawUrl, base);
      if (resolved && isRealHttpAudioUrl(resolved)) return resolved.trim();
    }
  }
  return null;
}

function collectAllWorkspaceQuestions(
  allWorkspaceAssignments?: readonly AudioWorkspaceAssignment[] | null,
  extraQuestions?: readonly QuestionRecord[] | null
): QuestionRecord[] {
  const byId = new Map<string, QuestionRecord>();
  const push = (q: QuestionRecord) => {
    if (!q?.id) return;
    if (!byId.has(q.id)) {
      byId.set(q.id, q);
    }
  };
  if (extraQuestions) {
    for (const q of extraQuestions) push(q);
  }
  if (allWorkspaceAssignments) {
    for (const asg of allWorkspaceAssignments) {
      if (asg.questions) {
        for (const q of asg.questions) push(q);
      }
    }
  }
  return Array.from(byId.values());
}

/**
 * 4-Tier Audio Source Inheritance Resolver:
 * Tier 1: Direct `targetQuestion.audio_url` / `targetQuestion.audioUrl`
 * Tier 2: Sibling / cluster questions in the same assignment (`group_id` or preceding Part 3/4/IELTS cluster anchor Q32 -> Q33/Q34)
 * Tier 3: Cross-assignment match by `question_id` or normalized canonical code (e.g. `2022-T1-Q7`), plus GitHub Release assets
 * Tier 4: Parent assignment shared `audio_url`
 */
export function resolveQuestionAudioWithMeta(
  targetQuestion: AudioResolvableQuestion,
  allWorkspaceAssignments?: readonly AudioWorkspaceAssignment[] | null,
  options?: ResolveQuestionAudioOptions
): ResolvedQuestionAudioResult {
  // TOEIC Reading Parts 5-7 have no question audio
  if (targetQuestion.part >= 5 && targetQuestion.part <= 7) {
    return { audioUrl: null, tier: 'none' };
  }

  // Tier 1: Direct URL on targetQuestion (supports snake_case and camelCase)
  const directCandidate =
    toPlayableAudioUrl(targetQuestion.audio_url) ??
    toPlayableAudioUrl(targetQuestion.audioUrl);
  if (directCandidate) {
    return { audioUrl: directCandidate, tier: 1 };
  }

  const combinedQuestions = collectAllWorkspaceQuestions(
    allWorkspaceAssignments,
    options?.allQuestions
  );

  // Locate linked question in workspace if targetQuestion is an ErrorBankRecord without assignment_id/group_id
  const targetLookupId = targetQuestion.question_id ?? targetQuestion.id ?? null;
  const linkedQuestion = targetLookupId
    ? combinedQuestions.find((q) => q.id === targetLookupId) ?? null
    : null;

  // Direct hit from linked question ID counts as Tier 1/3 resolution
  if (linkedQuestion) {
    const linkedDirect = toPlayableAudioUrl(linkedQuestion.audio_url);
    if (linkedDirect) {
      const sameAssignment =
        Boolean(targetQuestion.assignment_id) &&
        linkedQuestion.assignment_id === targetQuestion.assignment_id;
      return {
        audioUrl: linkedDirect,
        tier: sameAssignment ? 1 : 3,
      };
    }
  }

  const effectiveAssignmentId =
    targetQuestion.assignment_id ?? linkedQuestion?.assignment_id ?? null;
  const effectiveGroupId =
    targetQuestion.group_id ?? linkedQuestion?.group_id ?? null;
  const effectiveOrderIndex =
    targetQuestion.order_index ?? linkedQuestion?.order_index ?? null;
  const targetCode = extractCanonicalQuestionCode(
    targetQuestion.source_label,
    targetQuestion.question_text,
    targetQuestion.audio_url ?? targetQuestion.audioUrl
  );

  // Tier 2: Sibling & preceding cluster inheritance within the same assignment
  if (effectiveAssignmentId || effectiveGroupId) {
    const sameAsgQuestions = effectiveAssignmentId
      ? combinedQuestions.filter((q) => q.assignment_id === effectiveAssignmentId)
      : [];

    // 2a) Exact shared group_id sibling
    if (effectiveGroupId) {
      const pool =
        sameAsgQuestions.length > 0 ? sameAsgQuestions : combinedQuestions;
      for (const mate of pool) {
        if (mate.group_id === effectiveGroupId) {
          const mateUrl = toPlayableAudioUrl(mate.audio_url);
          if (mateUrl) {
            return { audioUrl: mateUrl, tier: 2 };
          }
        }
      }
    }

    // 2b) Cluster fallback for Part 3, Part 4 & IELTS Listening (e.g. Q32 holds audio for Q33 & Q34)
    const isGroupedListeningPart =
      targetQuestion.part === 3 ||
      targetQuestion.part === 4 ||
      targetQuestion.part >= 8;

    if (isGroupedListeningPart && sameAsgQuestions.length > 0) {
      const samePartSorted = sameAsgQuestions
        .filter((q) => q.part === targetQuestion.part)
        .sort((a, b) => a.order_index - b.order_index);

      // Check numeric range match within same assignment (e.g. filename "32-34.mp3" for Q33)
      if (targetCode.qKey && !targetCode.qKey.includes('-')) {
        const qNum = Number(targetCode.qKey);
        if (Number.isFinite(qNum)) {
          for (const mate of samePartSorted) {
            const mateUrl = toPlayableAudioUrl(mate.audio_url);
            if (!mateUrl) continue;
            const fileKey = extractAudioFileKey(mateUrl);
            if (
              fileKey.rangeStart !== null &&
              fileKey.rangeEnd !== null &&
              qNum >= fileKey.rangeStart &&
              qNum <= fileKey.rangeEnd
            ) {
              return { audioUrl: mateUrl, tier: 2 };
            }
          }
        }
      }

      // Check preceding sibling within the same 3-question cluster (anchor Q is 1..3 steps earlier)
      const anchorPos =
        effectiveOrderIndex !== null
          ? samePartSorted.findIndex(
              (q) =>
                (targetLookupId && q.id === targetLookupId) ||
                q.order_index === effectiveOrderIndex
            )
          : -1;

      if (anchorPos > 0) {
        const minIdx = Math.max(0, anchorPos - 3);
        for (let idx = anchorPos - 1; idx >= minIdx; idx -= 1) {
          const candidate = samePartSorted[idx];
          if (
            effectiveGroupId &&
            candidate.group_id &&
            candidate.group_id !== effectiveGroupId
          ) {
            continue;
          }
          const mateUrl = toPlayableAudioUrl(candidate.audio_url);
          if (mateUrl) {
            return { audioUrl: mateUrl, tier: 2 };
          }
        }
      }
    }
  }

  // Tier 3: Cross-assignment canonical code lookup (e.g. 2022-T1-Q7) + Part 3/4 range match + GitHub assets
  const lookup =
    options?.workspaceLookup ??
    (combinedQuestions.length > 0
      ? buildWorkspaceQuestionLookup(combinedQuestions)
      : null);

  if (lookup || (options?.githubAssets && options.githubAssets.length > 0)) {
    const cross = resolveQuestionRealAudioAndScript(
      {
        id: targetQuestion.id ?? undefined,
        question_id: targetQuestion.question_id ?? undefined,
        part: targetQuestion.part,
        source_label: targetQuestion.source_label,
        question_text: targetQuestion.question_text,
        audio_url: targetQuestion.audio_url ?? targetQuestion.audioUrl,
        audio_script: targetQuestion.audio_script,
      },
      lookup,
      options?.githubAssets
    );

    if (cross.audioUrl && isPlayableAudioUrl(cross.audioUrl)) {
      return {
        audioUrl: cross.audioUrl,
        tier: cross.audioSource === 'github_release' ? 'github' : 3,
      };
    }
  }

  // Tier 3b: Cross-assignment cluster range match for Part 3 / 4 (e.g. another test holds "2022-T1-32-34.mp3")
  if (
    (targetQuestion.part === 3 || targetQuestion.part === 4 || targetQuestion.part >= 8) &&
    targetCode.qKey &&
    !targetCode.qKey.includes('-')
  ) {
    const qNum = Number(targetCode.qKey);
    if (Number.isFinite(qNum)) {
      for (const q of combinedQuestions) {
        if (q.part !== targetQuestion.part) continue;
        const qPlayable = toPlayableAudioUrl(q.audio_url);
        if (!qPlayable) continue;
        const qCanon = extractCanonicalQuestionCode(
          q.source_label,
          q.question_text,
          q.audio_url
        );
        if (targetCode.year && qCanon.year && targetCode.year !== qCanon.year) continue;
        if (targetCode.testNum && qCanon.testNum && targetCode.testNum !== qCanon.testNum) {
          continue;
        }
        const fKey = extractAudioFileKey(qPlayable);
        if (
          fKey.rangeStart !== null &&
          fKey.rangeEnd !== null &&
          qNum >= fKey.rangeStart &&
          qNum <= fKey.rangeEnd
        ) {
          return { audioUrl: qPlayable, tier: 3 };
        }
      }
    }
  }

  // Tier 4: Parent assignment shared audio_url fallback
  if (effectiveAssignmentId && allWorkspaceAssignments?.length) {
    const parentAsg = allWorkspaceAssignments.find(
      (a) => a.id === effectiveAssignmentId
    );
    const parentUrl = toPlayableAudioUrl(parentAsg?.audio_url);
    if (parentUrl) {
      return { audioUrl: parentUrl, tier: 4 };
    }
  }

  return { audioUrl: null, tier: 'none' };
}

/**
 * Resolves a playable audio URL for any Listening question using the 4-tier hierarchy.
 */
export function resolveQuestionAudioUrl(
  targetQuestion: AudioResolvableQuestion,
  allWorkspaceAssignments?: readonly AudioWorkspaceAssignment[] | null,
  options?: ResolveQuestionAudioOptions
): string | null {
  return resolveQuestionAudioWithMeta(
    targetQuestion,
    allWorkspaceAssignments,
    options
  ).audioUrl;
}
