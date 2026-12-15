const PREFIX = 'toeic:student-video-draft:';
const TTL_MS = 2 * 60 * 60 * 1_000;
const makeKey = (studentId: string, assignmentId: string) =>
  `${PREFIX}${encodeURIComponent(studentId)}:${encodeURIComponent(assignmentId)}`;

function loadDraft(studentId: string, assignmentId: string) {
  try {
    const raw = sessionStorage.getItem(makeKey(studentId, assignmentId));
    if (!raw || raw.length > 1_400_000) return null;
    const draft = JSON.parse(raw) as {
      time?: number; questions?: string[]; answers?: string[]; revision?: number;
    } | null;
    if (!draft || !Array.isArray(draft.questions) || !Array.isArray(draft.answers) ||
        typeof draft.time !== 'number' || !Number.isFinite(draft.time) ||
        Date.now() - draft.time > TTL_MS || draft.time > Date.now() ||
        draft.questions.length === 0 || draft.questions.length > 60 ||
        draft.questions.length !== draft.answers.length ||
        !draft.questions.every(q => typeof q === 'string') ||
        !draft.answers.every(answer => typeof answer === 'string' && answer.length <= 5_000)) return null;
    const revision = draft.revision === undefined ? 1 : draft.revision;
    if (!Number.isSafeInteger(revision) || revision < 1 || revision > 2_147_483_647) return null;
    return { revision, questions: draft.questions, answers: draft.answers };
  } catch { return null; }
}

export function preferredVideoWorksheetRevision(studentId: string, assignmentId: string): number | undefined {
  return loadDraft(studentId, assignmentId)?.revision;
}

export function readVideoWorksheetDraft(studentId: string, assignmentId: string, questions: string[], revision = 1): string[] | null {
  const draft = loadDraft(studentId, assignmentId);
  if (!draft || draft.revision !== revision || draft.questions.length !== questions.length ||
      !questions.every((q, i) => draft.questions[i] === q)) return null;
  return draft.answers;
}

export function storeVideoWorksheetDraft(studentId: string, assignmentId: string, questions: string[], answers: string[], revision = 1) {
  try {
    const key = makeKey(studentId, assignmentId);
    if (!answers.some((answer) => answer.length > 0)) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), questions, answers, revision }));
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
