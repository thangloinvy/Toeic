import { VocabCardRecord } from '../types';

export type VocabStudyDirection = 'en_to_vi' | 'vi_media_to_en' | 'mixed';
export type ResolvedCardDirection = 'en_to_vi' | 'vi_media_to_en';

export const STUDY_DIRECTION_STORAGE_KEY = 'toeic_vocab_study_direction';
export const AUTO_SPEAK_FLIP_STORAGE_KEY = 'toeic_vocab_auto_speak_on_flip';
export const TYPING_CHECK_STORAGE_KEY = 'toeic_vocab_typing_check_enabled';

const VALID_DIRECTIONS: VocabStudyDirection[] = ['en_to_vi', 'vi_media_to_en', 'mixed'];

export function loadSavedStudyDirection(): VocabStudyDirection {
  if (typeof window === 'undefined') return 'en_to_vi';
  try {
    const raw = window.localStorage.getItem(STUDY_DIRECTION_STORAGE_KEY);
    if (raw && VALID_DIRECTIONS.includes(raw as VocabStudyDirection)) {
      return raw as VocabStudyDirection;
    }
  } catch {
    // ignore storage errors
  }
  return 'en_to_vi';
}

export function saveStudyDirection(direction: VocabStudyDirection): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDY_DIRECTION_STORAGE_KEY, direction);
  } catch {
    // ignore storage errors
  }
}

export function loadBooleanPref(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function saveBooleanPref(key: string, value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

/**
 * Chọn chiều học thông minh cho chế độ Trộn 2 chiều:
 * - Từ mới (mastery_level <= 1): ưu tiên Anh -> Việt (80%)
 * - Từ ôn lại (mastery_level >= 2): ưu tiên Việt -> Anh (80%)
 */
export function pickMixedCardDirection(
  card: Pick<VocabCardRecord, 'mastery_level'>,
  randomFn: () => number = Math.random
): ResolvedCardDirection {
  const threshold = card.mastery_level >= 2 ? 0.8 : 0.2;
  return randomFn() < threshold ? 'vi_media_to_en' : 'en_to_vi';
}

export function buildMixedDirectionsForQueue(
  cards: Array<Pick<VocabCardRecord, 'mastery_level'>>,
  randomFn: () => number = Math.random
): ResolvedCardDirection[] {
  return cards.map((card) => pickMixedCardDirection(card, randomFn));
}

let cachedBestEnglishVoice: SpeechSynthesisVoice | null | undefined;

/**
 * Picks the most natural en-US voice the device offers (neural/online voices beat the robotic default).
 */
function pickBestEnglishVoice(): SpeechSynthesisVoice | null {
  if (cachedBestEnglishVoice !== undefined && cachedBestEnglishVoice !== null) {
    return cachedBestEnglishVoice;
  }
  try {
    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return null;
    const english = voices.filter((v) => /^en[-_]US/i.test(v.lang));
    const pool = english.length > 0 ? english : voices.filter((v) => /^en/i.test(v.lang));
    const score = (v: SpeechSynthesisVoice): number => {
      const name = v.name.toLowerCase();
      let s = 0;
      if (/natural|neural|online/.test(name)) s += 6;
      if (/google us english|samantha|ava|allison|aria|jenny|zoe|evan/.test(name)) s += 4;
      if (!v.localService) s += 2;
      if (/en[-_]us/i.test(v.lang)) s += 1;
      if (/compact|novelty|whisper|bad news|bells|boing|bubbles|cellos|deranged|good news|hysterical|organ|trinoids|zarvox/.test(name)) s -= 8;
      return s;
    };
    const best = [...pool].sort((a, b) => score(b) - score(a))[0] ?? null;
    cachedBestEnglishVoice = best;
    return best;
  } catch {
    return null;
  }
}

export function speakEnglishWord(
  word: string,
  rate = 0.95,
  volume = 1,
  hooks?: { onStart?: () => void; onEnd?: () => void }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const clean = word.trim();
  if (!clean) return;
  const safeVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
  if (safeVolume <= 0.005) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'en-US';
    const voice = pickBestEnglishVoice();
    if (voice) utter.voice = voice;
    utter.rate = rate;
    utter.volume = safeVolume;
    if (hooks?.onStart) utter.onstart = hooks.onStart;
    if (hooks?.onEnd) {
      utter.onend = hooks.onEnd;
      utter.onerror = hooks.onEnd;
    }
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

/**
 * Tạo gợi ý chữ cái đầu và độ dài từ:
 * VD: "reserve" -> "r _ _ _ _ _ _"
 *     "check in" -> "c _ _ _ _   i _"
 */
export function buildLetterMaskHint(word: string): string {
  const clean = word.trim();
  if (!clean) return '';

  const tokens = clean.split(/\s+/).filter(Boolean);
  return tokens
    .map((token) => {
      const chars = Array.from(token);
      if (chars.length <= 1) return chars[0] ?? '';
      return chars
        .map((ch, idx) => {
          if (idx === 0) return ch;
          return /[a-zA-Z0-9\u00C0-\u024F]/.test(ch) ? '_' : ch;
        })
        .join(' ');
    })
    .join('   ');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildInflectedWordPattern(token: string): string {
  const clean = token.trim();
  if (!clean) return '';
  if (!/^[a-zA-Z0-9'-]+$/.test(clean)) {
    return escapeRegex(clean);
  }

  // Consonant + 'y' (e.g. comply -> comply/complies/complied/complying)
  if (clean.length >= 3 && /[bcdfghjklmnpqrstvwxz]y$/i.test(clean)) {
    const stem = escapeRegex(clean.slice(0, -1));
    return `${stem}(?:y|ies|ied|ying)`;
  }

  // Silent 'e' (e.g. reserve -> reserve/reserves/reserved/reserving/reserver)
  if (clean.length >= 3 && /[a-df-z]e$/i.test(clean)) {
    const stem = escapeRegex(clean.slice(0, -1));
    return `${stem}(?:e|es|ed|d|ing|er|ers)?`;
  }

  // CVC doubled final consonant (e.g. submit -> submits/submitted/submitting)
  if (clean.length >= 3 && /[aeiou][bcdfghjklmnpqrstvwxz]$/i.test(clean)) {
    const lastChar = escapeRegex(clean.slice(-1));
    return `${escapeRegex(clean)}${lastChar}?(?:s|es|ed|d|ing|er|est)?`;
  }

  return `${escapeRegex(clean)}(?:s|es|ed|d|ing|er|est)?`;
}

/**
 * Tạo RegExp bắt chính xác từ khóa (kể cả cụm từ & biến thể -s/-es/-ed/-ing).
 */
export function buildKeywordMatchRegex(keyword: string): RegExp | null {
  const cleanKey = keyword.trim();
  if (!cleanKey) return null;

  const tokens = cleanKey.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;

  const phrasePattern = tokens.map((t) => buildInflectedWordPattern(t)).join('\\s+');
  const startsWordChar = /^[a-zA-Z0-9]/.test(cleanKey);
  const endsWordChar = /[a-zA-Z0-9]$/.test(cleanKey);
  const prefix = startsWordChar ? '\\b' : '';
  const suffix = endsWordChar ? '\\b' : '';

  try {
    return new RegExp(`(${prefix}${phrasePattern}${suffix})`, 'gi');
  } catch {
    return new RegExp(`(${escapeRegex(cleanKey)})`, 'gi');
  }
}

/**
 * Che từ khóa trong câu ví dụ (hỗ trợ biến thể -s/-es/-ed/-ing) bằng "_______".
 */
export function maskKeywordInSentence(sentence: string, keyword: string): string {
  if (!sentence) return '';
  const regex = buildKeywordMatchRegex(keyword);
  if (!regex) return sentence;
  return sentence.replace(regex, '_______');
}

export function splitSentenceWithKeywordHighlight(
  sentence: string,
  keyword: string
): Array<{ text: string; isMatch: boolean }> {
  if (!sentence) return [];
  const regex = buildKeywordMatchRegex(keyword);
  if (!regex) return [{ text: sentence, isMatch: false }];

  const result: Array<{ text: string; isMatch: boolean }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(sentence)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    if (match.index > lastIndex) {
      result.push({
        text: sentence.slice(lastIndex, match.index),
        isMatch: false,
      });
    }
    result.push({
      text: match[0],
      isMatch: true,
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < sentence.length) {
    result.push({
      text: sentence.slice(lastIndex),
      isMatch: false,
    });
  }

  return result.length > 0 ? result : [{ text: sentence, isMatch: false }];
}

export function checkTypedVocabAnswer(typed: string, targetWord: string): boolean {
  const normTyped = typed.trim().replace(/\s+/g, ' ').toLowerCase();
  const normTarget = targetWord.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!normTyped || !normTarget) return false;
  return normTyped === normTarget;
}

export function isTypingKeyboardEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable;
}

export type VocabReviewDirectionKey = 'en_to_vi' | 'vi_to_en';
export type VocabGradeChoice = 'forgot' | 'hard' | 'good' | 'easy';

/**
 * Chuẩn hóa telemetry 2 chiều ôn tập SRS:
 * - en_to_vi: Nhận diện thụ động (Nhìn Anh -> Nhớ nghĩa Việt)
 * - vi_to_en: Truy xuất chủ động (Nhìn nghĩa Việt/ảnh -> Tự bật từ tiếng Anh)
 */
export function resolveVocabReviewTelemetry(
  choice: VocabGradeChoice,
  resolvedDirection: ResolvedCardDirection,
  typingStatus?: 'correct' | 'incorrect' | null
): { direction: VocabReviewDirectionKey; isCorrect: boolean } {
  const direction: VocabReviewDirectionKey =
    resolvedDirection === 'vi_media_to_en' ? 'vi_to_en' : 'en_to_vi';

  if (choice === 'forgot' || typingStatus === 'incorrect') {
    return { direction, isCorrect: false };
  }
  if (choice === 'good' || choice === 'easy') {
    return { direction, isCorrect: true };
  }
  // choice === 'hard'
  return {
    direction,
    isCorrect: typingStatus === 'correct',
  };
}
