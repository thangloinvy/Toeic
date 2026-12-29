import { validCorrection, type TrueFalseType } from './trueFalse';

// Keep one question and one answer per slot in existing worksheets and pinned revisions.
export function videoPrompt(raw: string) {
  const marker = /^\[type:\s*(true_false(?:_correction)?)\]\s*/i.exec(raw);
  const type = marker?.[1].toLowerCase() as TrueFalseType | undefined;
  return { type, statement: raw.slice(marker?.[0].length ?? 0), correction: type === 'true_false_correction' };
}

export function formatVideoPrompt(type: TrueFalseType | undefined, statement: string) {
  return type ? `[type: ${type}] ${statement}` : statement;
}

export function videoChoice(raw: string) {
  const [head, ...lines] = raw.split('\n');
  return { picked: head === 'True' ? true : head === 'False' ? false : null, rewrite: lines.join('\n') };
}

export function formatVideoChoice(picked: boolean, rewrite: string) {
  return (picked ? 'True' : 'False') + (rewrite ? '\n' + rewrite : '');
}

export function videoAnswerComplete(question: string, answer: string) {
  const prompt = videoPrompt(question);
  if (!prompt.type) return !!answer.trim();
  const { picked, rewrite } = videoChoice(answer);
  return picked !== null && (picked || !prompt.correction || validCorrection(rewrite, prompt.statement));
}

// A draft retains the rewrite when toggling back to True. Only submit active text.
export function submittedVideoAnswer(question: string, answer: string) {
  const prompt = videoPrompt(question);
  if (!prompt.type) return answer;
  const { picked, rewrite } = videoChoice(answer);
  if (picked === null) return '';
  return formatVideoChoice(picked, !picked && prompt.correction ? rewrite.trim() : '');
}

export function videoTruthToken(value: string) {
  if (/^(true|t|đúng)$/i.test(value.trim())) return 'true';
  if (/^(false|f|sai)$/i.test(value.trim())) return 'false';
  return null;
}
