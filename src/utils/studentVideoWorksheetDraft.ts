const PREFIX = 'toeic:student-video-draft:';
const TTL_MS = 2 * 60 * 60 * 1_000;
const makeKey = (studentId: string, assignmentId: string) =>
  `${PREFIX}${encodeURIComponent(studentId)}:${encodeURIComponent(assignmentId)}`;

export function readVideoWorksheetDraft(studentId: string, assignmentId: string, questions: string[]): string[] | null {
  try {
    const key = makeKey(studentId, assignmentId);
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    if (raw.length > 1_400_000) {
      sessionStorage.removeItem(key);
      return null;
    }
    let draft: { time?: number; questions?: string[]; answers?: string[] } | null;
    try { draft = JSON.parse(raw) as typeof draft; }
    catch { sessionStorage.removeItem(key); return null; }
    if (!draft || !Array.isArray(draft.questions) || !Array.isArray(draft.answers)) {
      sessionStorage.removeItem(key);
      return null;
    }
    if (!draft.time || Date.now() - draft.time > TTL_MS ||
      draft.questions?.length !== questions.length || draft.answers?.length !== questions.length ||
      !questions.every((q, i) => draft.questions?.[i] === q) ||
      !draft.answers.every((answer) => typeof answer === 'string' && answer.length <= 5_000)) {
      sessionStorage.removeItem(key);
      return null;
    }
    return draft.answers;
  } catch {
    return null;
  }
}

export function storeVideoWorksheetDraft(studentId: string, assignmentId: string, questions: string[], answers: string[]) {
  try {
    const key = makeKey(studentId, assignmentId);
    if (!answers.some((answer) => answer.length > 0)) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), questions, answers }));
    return true;
  } catch {
    return false;
  }
}

export function clearVideoWorksheetDrafts(studentId?: string, assignmentId?: string) {
  try {
    if (studentId && assignmentId) {
      sessionStorage.removeItem(makeKey(studentId, assignmentId));
      return;
    }
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(studentId ? `${PREFIX}${encodeURIComponent(studentId)}:` : PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // Temporary storage may be blocked; no persisted draft to rely on.
  }
}
