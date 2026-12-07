import type {
  ErrorBankRecord,
  ListeningDiagnosticEvidence,
  SavedAnswerLoopRange,
} from '../types';

const STORAGE_KEY = 'toeic_error_taught_state_v1';

export interface ErrorTaughtEntry {
  taught: boolean;
  taughtAt: string | null;
}

export type ErrorTaughtMap = Record<string, ErrorTaughtEntry>;

export function buildErrorTaughtKeys(item: {
  id?: string | null;
  student_id?: string | null;
  question_id?: string | null;
}): string[] {
  const keys: string[] = [];
  if (item.id && item.id.trim()) {
    keys.push(item.id.trim());
  }
  if (item.student_id && item.question_id) {
    keys.push(`${item.student_id}::${item.question_id}`);
  }
  return keys;
}

export function readErrorTaughtMap(): ErrorTaughtMap {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as ErrorTaughtMap;
  } catch {
    return {};
  }
}

export function getErrorTaughtState(
  item: Pick<ErrorBankRecord, 'id' | 'student_id' | 'question_id' | 'diagnostic_evidence'>,
  localMap?: ErrorTaughtMap
): ErrorTaughtEntry {
  const keys = buildErrorTaughtKeys(item);
  if (localMap) {
    for (const k of keys) {
      const hit = localMap[k];
      if (hit && typeof hit.taught === 'boolean') {
        return {
          taught: hit.taught,
          taughtAt: hit.taughtAt ?? null,
        };
      }
    }
  }

  if (typeof item.diagnostic_evidence?.taught_in_class === 'boolean') {
    return {
      taught: item.diagnostic_evidence.taught_in_class,
      taughtAt: item.diagnostic_evidence.taught_at ?? null,
    };
  }

  const stored = readErrorTaughtMap();
  for (const k of keys) {
    const hit = stored[k];
    if (hit && typeof hit.taught === 'boolean') {
      return {
        taught: hit.taught,
        taughtAt: hit.taughtAt ?? null,
      };
    }
  }

  return { taught: false, taughtAt: null };
}

export function persistErrorTaughtLocal(
  item: Pick<ErrorBankRecord, 'id' | 'student_id' | 'question_id'>,
  taught: boolean,
  taughtAt: string | null
): ErrorTaughtMap {
  const next = { ...readErrorTaughtMap() };
  const entry: ErrorTaughtEntry = { taught, taughtAt };
  for (const k of buildErrorTaughtKeys(item)) {
    next[k] = entry;
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota/storage errors
    }
  }
  return next;
}

export function mergeTaughtIntoDiagnosticEvidence(
  existing: ListeningDiagnosticEvidence | null | undefined,
  taught: boolean,
  taughtAt: string | null
): ListeningDiagnosticEvidence {
  const base: ListeningDiagnosticEvidence = existing ?? {
    script_mode: 'partial',
    selected_option: null,
    correct_option: null,
    script_highlights: [],
  };
  return {
    ...base,
    taught_in_class: taught,
    taught_at: taught ? taughtAt : null,
  };
}

export function mergeAnswerLoopRangeIntoDiagnosticEvidence(
  existing: ListeningDiagnosticEvidence | null | undefined,
  range: SavedAnswerLoopRange | null
): ListeningDiagnosticEvidence {
  const base: ListeningDiagnosticEvidence = existing ?? {
    script_mode: 'partial',
    selected_option: null,
    correct_option: null,
    script_highlights: [],
  };
  return {
    ...base,
    answer_loop_range: range,
  };
}

export function preserveTaughtOnEvidence(
  nextEvidence: ListeningDiagnosticEvidence | null | undefined,
  prevEvidence: ListeningDiagnosticEvidence | null | undefined
): ListeningDiagnosticEvidence | null {
  let result: ListeningDiagnosticEvidence | null = nextEvidence ?? null;
  if (typeof prevEvidence?.taught_in_class === 'boolean') {
    result = mergeTaughtIntoDiagnosticEvidence(
      result,
      prevEvidence.taught_in_class,
      prevEvidence.taught_at ?? null
    );
  }
  if (
    prevEvidence?.answer_loop_range &&
    !result?.answer_loop_range
  ) {
    result = mergeAnswerLoopRangeIntoDiagnosticEvidence(
      result,
      prevEvidence.answer_loop_range
    );
  }
  return result;
}

export function formatTaughtAtVi(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
