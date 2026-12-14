import { useEffect, useState } from 'react';
import { dataService } from '../services/dataService';

type Details = Awaited<ReturnType<typeof dataService.fetchGradingDetails>>;

export function useGradingDetails(examId?: string, sectionId?: string) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Details; failed?: boolean }>();
  const id = examId ?? sectionId;
  const kind = examId ? 'exam' : 'reading';
  const key = [kind, id, retry].join(':');
  useEffect(() => {
    if (!id) {
      setResult(undefined);
      return;
    }
    let cancelled = false;
    void dataService.fetchGradingDetails(kind, id).then(
      data => { if (!cancelled) setResult({ key, data }); },
      () => { if (!cancelled) setResult({ key, failed: true }); }
    );
    return () => { cancelled = true; };
  }, [id, key, kind]);
  return {
    ...(result?.key === key ? result : {}),
    retry: () => setRetry(n => n + 1),
    required: !!id,
  };
}
