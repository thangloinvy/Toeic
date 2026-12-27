import { listeningText } from './listeningCues';
import { splitAcademicSentences } from './academicSentenceSplitter';
import {
  isPlaceholderListeningQuestionText,
  parsePart1Script,
  parsePart2Script,
  splitPipeTeacherNote,
} from './listeningScriptParser';

export interface ExtractKeyListeningInput {
  part: number;
  audio_script?: string | null;
  passage_text?: string | null;
  evidence_sentence?: string | null;
  question_text?: string | null;
  options?: Record<string, string> | null;
  correct_option?: string | null;
  part2Mode?: 'stem' | 'answer';
}

export interface ExtractedKeyListeningSentence {
  targetSentence: string;
  contextBefore: string | null;
  contextAfter: string | null;
  roleLabelVi: string;
  isAudioLetterLocked: boolean;
  part2AnswerAlternative?: string | null;
}

export interface ScriptCandidateSentence {
  index: number;
  sentence: string;
  contextBefore: string | null;
  contextAfter: string | null;
  labelVi?: string;
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'am',
  'be',
  'been',
  'being',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'by',
  'from',
  'as',
  'that',
  'this',
  'these',
  'those',
  'it',
  'its',
  'they',
  'them',
  'their',
  'he',
  'she',
  'him',
  'her',
  'his',
  'we',
  'us',
  'our',
  'you',
  'your',
  'i',
  'my',
  'and',
  'or',
  'but',
  'so',
  'if',
  'what',
  'when',
  'where',
  'who',
  'why',
  'how',
  'which',
  'do',
  'does',
  'did',
  'will',
  'would',
  'can',
  'could',
  'should',
  'have',
  'has',
  'had',
  'about',
  'most',
  'likely',
  'according',
  'speaker',
  'speakers',
  'man',
  'woman',
  'say',
  'mean',
  'mention',
  'imply',
  'next',
]);

export function cleanDictationSentenceRaw(raw?: string | null): string {
  const { englishText } = splitPipeTeacherNote(raw ?? '');
  return englishText
    .replace(/\r?\n/g, ' ')
    .replace(/^(?:[-•*▪‣]+\s*)+/, '')
    .replace(/^(?:Question|Câu|Q)\s*\d+\s*[.):\-\]]+\s*/i, '')
    .replace(/^(?:M|W|M\d|W\d|M-[A-Za-z]+|W-[A-Za-z]+|Man|Woman|Male|Female|Speaker\s*\d+|Narrator|Host|Interviewer|Guest)\s*:\s*/i, '')
    .replace(/^\s*(?:\(([A-D])\)|\[([A-D])\]|([A-D])[.):])\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitScriptIntoCleanSentences(rawScript: string): string[] {
  const clean = (rawScript ?? '').trim();
  if (!clean) return [];

  const lineCleaned = clean
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => cleanDictationSentenceRaw(line))
    .filter(Boolean)
    .join('\n');

  const paragraphs = splitAcademicSentences(lineCleaned);
  const out: string[] = [];
  for (const p of paragraphs) {
    for (const s of p.sentences) {
      const cleaned = cleanDictationSentenceRaw(s);
      if (cleaned && cleaned.split(/\s+/).length >= 2) {
        out.push(cleaned);
      }
    }
  }
  return out;
}

function findContextBySentence(
  allSentences: readonly string[],
  target: string
): { before: string | null; after: string | null } {
  const targetNorm = target.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  if (!targetNorm || allSentences.length === 0) {
    return { before: null, after: null };
  }
  const idx = allSentences.findIndex((s) => {
    const sNorm = s.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
    return sNorm === targetNorm || sNorm.includes(targetNorm) || targetNorm.includes(sNorm);
  });
  if (idx < 0) return { before: null, after: null };
  return {
    before: idx > 0 ? allSentences[idx - 1] : null,
    after: idx + 1 < allSentences.length ? allSentences[idx + 1] : null,
  };
}

function tokenizeMeaningfulWords(text: string): string[] {
  return (text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function normalizeStem(word: string): string {
  return word
    .replace(/(?:ings?|ers?|est|ed|ies|es|s)$/i, (m) =>
      m === 'ies' ? 'y' : ''
    )
    .toLowerCase();
}

function scoreSentenceMatch(
  sentence: string,
  questionText: string,
  correctOptionText: string
): number {
  const sentTokens = tokenizeMeaningfulWords(sentence);
  if (sentTokens.length === 0) return -1;

  const sentSet = new Set(sentTokens);
  const sentStems = new Set(sentTokens.map(normalizeStem));

  const qTokens = tokenizeMeaningfulWords(questionText);
  const cTokens = tokenizeMeaningfulWords(correctOptionText);

  let score = 0;

  for (const w of cTokens) {
    if (/^\d+$/.test(w) && sentSet.has(w)) {
      score += 5;
    } else if (sentSet.has(w)) {
      score += 4;
    } else if (sentStems.has(normalizeStem(w))) {
      score += 2.5;
    }
  }

  for (const w of qTokens) {
    if (sentSet.has(w)) {
      score += 2;
    } else if (sentStems.has(normalizeStem(w))) {
      score += 1.2;
    }
  }

  // Slight boost for substantial informative sentences (5..24 words)
  if (sentTokens.length >= 4 && sentTokens.length <= 22) {
    score += 0.5;
  }

  return score;
}

export function listScriptCandidateSentences(
  rawScript: string | null | undefined,
  part: number
): ScriptCandidateSentence[] {
  const script = listeningText((rawScript ?? '').trim());
  if (!script) return [];

  if (part === 1) {
    const p1 = parsePart1Script(script);
    if (p1.length > 0) {
      return p1.map((st, idx) => {
        const clean = cleanDictationSentenceRaw(st.text);
        return {
          index: idx,
          sentence: clean,
          contextBefore: null,
          contextAfter: null,
          labelVi: `Lựa chọn (${st.option})`,
        };
      });
    }
  }

  if (part === 2) {
    const p2 = parsePart2Script(script);
    const candidates: ScriptCandidateSentence[] = [];
    if (p2.promptText) {
      candidates.push({
        index: 0,
        sentence: cleanDictationSentenceRaw(p2.promptText),
        contextBefore: null,
        contextAfter: null,
        labelVi: 'Câu hỏi gốc trong băng',
      });
    }
    (['A', 'B', 'C'] as const).forEach((opt) => {
      const resp = p2.responses[opt];
      if (resp) {
        candidates.push({
          index: candidates.length,
          sentence: cleanDictationSentenceRaw(resp),
          contextBefore: p2.promptText ? cleanDictationSentenceRaw(p2.promptText) : null,
          contextAfter: null,
          labelVi: `Đáp án (${opt})`,
        });
      }
    });
    if (candidates.length > 0) return candidates;
  }

  const all = splitScriptIntoCleanSentences(script);
  return all.map((sentence, idx) => ({
    index: idx,
    sentence,
    contextBefore: idx > 0 ? all[idx - 1] : null,
    contextAfter: idx + 1 < all.length ? all[idx + 1] : null,
    labelVi: `Câu ${idx + 1}`,
  }));
}

export function extractKeyListeningSentence(
  input: ExtractKeyListeningInput
): ExtractedKeyListeningSentence {
  const rawScript = listeningText((input.audio_script ?? input.passage_text ?? '').trim());
  const allSentences = splitScriptIntoCleanSentences(rawScript);
  const correctKey = (input.correct_option ?? '').trim().toUpperCase();
  const isAudioLetterLocked = input.part === 1 || input.part === 2;

  // Priority 2 special handling for TOEIC Part 2
  if (input.part === 2 && rawScript) {
    const p2 = parsePart2Script(rawScript);
    const stemClean = cleanDictationSentenceRaw(p2.promptText);
    const rawAns =
      correctKey === 'A' || correctKey === 'B' || correctKey === 'C'
        ? p2.responses[correctKey]
        : undefined;
    const ansClean = rawAns ? cleanDictationSentenceRaw(rawAns) : null;

    if (input.part2Mode === 'answer' && ansClean) {
      return {
        targetSentence: ansClean,
        contextBefore: stemClean || null,
        contextAfter: null,
        roleLabelVi:
          'Nghe và chép lại CÂU TRẢ LỜI ĐÚNG trong băng (đã ẩn ký hiệu A/B/C)',
        isAudioLetterLocked: true,
        part2AnswerAlternative: stemClean || null,
      };
    }

    if (stemClean) {
      return {
        targetSentence: stemClean,
        contextBefore: null,
        contextAfter: null,
        roleLabelVi: 'Nghe và chép lại chính xác CÂU HỎI GỐC trong băng',
        isAudioLetterLocked: true,
        part2AnswerAlternative: ansClean,
      };
    }
  }

  // Priority 1: explicit evidence_sentence
  const cleanEvidence = cleanDictationSentenceRaw(input.evidence_sentence);
  if (cleanEvidence && cleanEvidence.split(/\s+/).length >= 2) {
    const ctx = findContextBySentence(allSentences, cleanEvidence);
    return {
      targetSentence: cleanEvidence,
      contextBefore: ctx.before,
      contextAfter: ctx.after,
      roleLabelVi:
        input.part === 1
          ? 'Nghe và chép lại câu mô tả đúng bức tranh (ẩn ký hiệu A/B/C/D)'
          : input.part === 2
            ? 'Nghe và chép lại chính xác câu chốt trong băng'
            : 'Nghe và chép lại CÂU BẰNG CHỨNG chứa đáp án',
      isAudioLetterLocked,
    };
  }

  // Priority 3: TOEIC Part 1
  if (input.part === 1 && rawScript) {
    const p1 = parsePart1Script(rawScript);
    const chosen =
      p1.find((item) => item.option === correctKey) ??
      p1[0];
    if (chosen) {
      return {
        targetSentence: cleanDictationSentenceRaw(chosen.text),
        contextBefore: null,
        contextAfter: null,
        roleLabelVi:
          'Nghe và chép lại câu mô tả đúng bức tranh (ẩn ký hiệu A/B/C/D)',
        isAudioLetterLocked: true,
      };
    }
  }

  // Priority 4: Part 3, Part 4, IELTS Listening, THPT QG -> score sentences
  if (allSentences.length > 0) {
    const qText = isPlaceholderListeningQuestionText(input.question_text)
      ? ''
      : input.question_text ?? '';
    const correctOptionText =
      (correctKey && input.options?.[correctKey]) || '';

    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < allSentences.length; i++) {
      const sScore = scoreSentenceMatch(
        allSentences[i],
        qText,
        correctOptionText
      );
      if (sScore > bestScore) {
        bestScore = sScore;
        bestIdx = i;
      }
    }

    return {
      targetSentence: allSentences[bestIdx],
      contextBefore: bestIdx > 0 ? allSentences[bestIdx - 1] : null,
      contextAfter:
        bestIdx + 1 < allSentences.length ? allSentences[bestIdx + 1] : null,
      roleLabelVi:
        'Nghe và chép lại CÂU CHỐT THEN CHỐT dùng để trả lời câu hỏi',
      isAudioLetterLocked,
    };
  }

  // Fallback if script isn't entered yet
  const fallbackOption =
    correctKey && input.options?.[correctKey]
      ? cleanDictationSentenceRaw(input.options[correctKey])
      : '';
  return {
    targetSentence: fallbackOption,
    contextBefore: null,
    contextAfter: null,
    roleLabelVi: isAudioLetterLocked
      ? 'Nghe và chép lại chính xác câu nghe quan trọng'
      : 'Nghe và chép lại câu bằng chứng chứa đáp án',
    isAudioLetterLocked,
  };
}
