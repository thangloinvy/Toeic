import { useMemo, useState } from 'react';
import type { ReadingActivityRecord, ReadingStudentActivityAnswer } from '../../types/reading';
import { evaluateReadingActivity } from '../../utils/readingEngine';
import { buildSentenceLinks, type SentenceLink } from './sentenceConnectorModel';
import { buildSentenceStories } from './sentenceStoryModel';

type Jump = { activityId: string; leftId?: string };

export type SentenceFlow = {
  link: SentenceLink;
  request?: Jump;
  pairResults?: Record<string, boolean>;
  navigate: (leftId?: string) => void;
};

export function useSentenceLinks(
  activities: readonly ReadingActivityRecord[],
  answers: Record<string, ReadingStudentActivityAnswer>,
  enabled: boolean,
  reviewPairs = false,
) {
  const links = useMemo(() => buildSentenceLinks(enabled ? activities : [], answers),
    [activities, answers, enabled]);
  const sentenceStories = useMemo(() => buildSentenceStories(activities, answers, links),
    [activities, answers, links]);
  const pairResults = useMemo(() => {
    const results = new Map<string, Record<string, boolean>>();
    if (reviewPairs) for (const activity of activities) {
      const link = links.get(activity.id);
      if (link?.sourceId !== activity.id) continue;
      const evaluation = evaluateReadingActivity(activity, answers[activity.id]);
      if (evaluation.hasKey) results.set(link.targetId, evaluation.itemCorrectMap);
    }
    return results;
  }, [activities, answers, links, reviewPairs]);
  const [request, setRequest] = useState<Jump>();

  function flowFor(activityId: string, selectActivity?: (id: string) => void): SentenceFlow | undefined {
    const link = links.get(activityId);
    if (!link) return;
    const destination = link.sourceId === activityId ? link.targetId : link.sourceId;
    return {
      link: sentenceStories.has(link.sourceId)
        ? { ...link, sourceLabel: 'phần ghép hai vế', targetLabel: 'phần từ nối' } : link,
      pairResults: pairResults.get(activityId),
      request: request?.activityId === activityId ? request : undefined,
      navigate(leftId) {
        selectActivity?.(destination);
        setRequest({ activityId: destination, leftId });
      },
    };
  }
  return { links, flowFor, sentenceStories };
}
