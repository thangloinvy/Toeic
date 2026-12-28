import { useMemo, useState } from 'react';
import type { ReadingActivityRecord, ReadingStudentActivityAnswer } from '../../types/reading';
import { buildSentenceLinks, type SentenceLink } from './sentenceConnectorModel';

type Jump = { activityId: string; leftId?: string };

export type SentenceFlow = {
  link: SentenceLink;
  request?: Jump;
  navigate: (leftId?: string) => void;
};

export function useSentenceLinks(
  activities: readonly ReadingActivityRecord[],
  answers: Record<string, ReadingStudentActivityAnswer>,
  enabled: boolean,
) {
  const links = useMemo(() => buildSentenceLinks(enabled ? activities : [], answers),
    [activities, answers, enabled]);
  const [request, setRequest] = useState<Jump>();

  function flowFor(activityId: string, selectActivity?: (id: string) => void): SentenceFlow | undefined {
    const link = links.get(activityId);
    if (!link) return;
    const destination = link.sourceId === activityId ? link.targetId : link.sourceId;
    return {
      link,
      request: request?.activityId === activityId ? request : undefined,
      navigate(leftId) {
        selectActivity?.(destination);
        setRequest({ activityId: destination, leftId });
      },
    };
  }
  return { links, flowFor };
}
