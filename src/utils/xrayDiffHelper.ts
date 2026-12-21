import type { PedagogicalInkStyle } from '../components/ui/patterns/PedagogicalInkSpan';
import type {
  ClinicXrayDiffPair,
  ClinicXrayMark,
  ClinicXrayMistake,
} from '../types';
import { computeWordLevelDiff } from './writingDiffEngine';

export interface XrayTextSegment {
  text: string;
  inkStyle?: PedagogicalInkStyle;
  color?: string;
}

interface XrayPresetSpec {
  wrong_marks: ClinicXrayMark[];
  fixed_marks: ClinicXrayMark[];
  diff_pairs: ClinicXrayDiffPair[];
}

// Fallback enrichment keyed by normalized wrong_sentence so clinics already saved in Supabase
// (without wrong_marks/fixed_marks/diff_pairs) automatically display focused pedagogical strokes.
const KNOWN_XRAY_PRESETS: Record<string, XrayPresetSpec> = {
  'it is in the interest of employees to be provided with free health checks.': {
    wrong_marks: [
      { text: 'interest', style: 'circle' },
      { text: 'employees to be provided', style: 'wavy' },
    ],
    fixed_marks: [
      { text: 'best interests', style: 'underline' },
      { text: 'employers to provide staff', style: 'underline' },
    ],
    diff_pairs: [
      { from: 'interest', to: 'best interests' },
      {
        from: 'employees',
        from_note: 'người nhận',
        to: 'employers',
        to_note: 'chủ thể quyết định',
      },
      {
        from: 'to be provided',
        from_note: 'bị động',
        to: 'to provide staff',
        to_note: 'chủ động',
      },
    ],
  },
  'it is in the interest of education is beneficial for government.': {
    wrong_marks: [
      { text: 'interest', style: 'circle' },
      { text: 'education', style: 'wavy' },
      { text: 'is beneficial', style: 'strike' },
    ],
    fixed_marks: [
      { text: 'best interests', style: 'underline' },
      { text: 'the government to invest heavily in education', style: 'underline' },
    ],
    diff_pairs: [
      { from: 'interest', to: 'best interests' },
      {
        from: 'education',
        from_note: 'vật trừu tượng',
        to: 'the government',
        to_note: 'người hưởng lợi',
      },
      {
        from: 'is beneficial',
        from_note: 'lặp nghĩa',
        to: 'to invest heavily in education',
        to_note: 'to + V',
        is_delete: true,
      },
    ],
  },
};

function normalizeSentenceKey(sentence: string): string {
  return sentence.trim().toLowerCase().replace(/\s+/g, ' ');
}

function resolvePreset(mistake: ClinicXrayMistake): XrayPresetSpec | null {
  return KNOWN_XRAY_PRESETS[normalizeSentenceKey(mistake.wrong_sentence)] ?? null;
}

function isRedundantPhrase(text: string): boolean {
  return /\b(is|are|was|were)\s+(beneficial|good|useful|helpful|important|necessary)\b/i.test(
    text
  ) || /\bis\b.*\bis\b/i.test(text);
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function trimEdgePunctAndSpace(raw: string): {
  leading: string;
  core: string;
  trailing: string;
} {
  const leadMatch = raw.match(/^\s*/);
  const leading = leadMatch ? leadMatch[0] : '';
  const afterLead = raw.slice(leading.length);
  const trailMatch = afterLead.match(/[.,;:!?\s]*$/);
  const trailing = trailMatch ? trailMatch[0] : '';
  const core = afterLead.slice(0, afterLead.length - trailing.length);
  return { leading, core, trailing };
}

function applyExplicitMarks(
  sentence: string,
  marks: ClinicXrayMark[],
  overrideStyle?: PedagogicalInkStyle,
  fallbackColor?: string
): XrayTextSegment[] | null {
  if (!sentence || marks.length === 0) return null;

  const lowerSentence = sentence.toLowerCase();
  const spans: Array<{
    start: number;
    end: number;
    inkStyle: PedagogicalInkStyle;
    color?: string;
  }> = [];

  let searchCursor = 0;
  for (const mark of marks) {
    const cleanTarget = mark.text.trim();
    if (!cleanTarget) continue;
    let idx = lowerSentence.indexOf(cleanTarget.toLowerCase(), searchCursor);
    if (idx < 0) {
      idx = lowerSentence.indexOf(cleanTarget.toLowerCase());
    }
    if (idx < 0) continue;

    const end = idx + cleanTarget.length;
    const rawStyle: PedagogicalInkStyle =
      overrideStyle ?? (mark.style === 'underline' ? 'underline' : mark.style);
    spans.push({
      start: idx,
      end,
      inkStyle: rawStyle,
      color: mark.color ?? fallbackColor,
    });
    if (end > searchCursor) {
      searchCursor = end;
    }
  }

  if (spans.length === 0) return null;

  spans.sort((a, b) => a.start - b.start);

  const segments: XrayTextSegment[] = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start < cursor) continue;
    if (sp.start > cursor) {
      segments.push({ text: sentence.slice(cursor, sp.start) });
    }
    segments.push({
      text: sentence.slice(sp.start, sp.end),
      inkStyle: sp.inkStyle,
      color: sp.color,
    });
    cursor = sp.end;
  }
  if (cursor < sentence.length) {
    segments.push({ text: sentence.slice(cursor) });
  }
  return segments;
}

export function buildWrongSentenceSegments(
  mistake: ClinicXrayMistake
): XrayTextSegment[] {
  const sentence = mistake.wrong_sentence ?? '';
  if (!sentence) return [];

  const preset = resolvePreset(mistake);
  const explicitMarks =
    mistake.wrong_marks && mistake.wrong_marks.length > 0
      ? mistake.wrong_marks
      : preset?.wrong_marks;

  const teacherOverride =
    mistake.ink_style && mistake.ink_style !== 'auto'
      ? mistake.ink_style
      : undefined;

  if (explicitMarks && explicitMarks.length > 0) {
    const segs = applyExplicitMarks(
      sentence,
      explicitMarks,
      teacherOverride,
      'var(--fc-ui-error)'
    );
    if (segs) return segs;
  }

  // Fallback for teacher-authored X-Ray entries without explicit marks:
  // compute word-level diff against fixed_sentence so ONLY wrong words are marked.
  const diffTokens = computeWordLevelDiff(sentence, mistake.fixed_sentence ?? '');
  const segments: XrayTextSegment[] = [];
  let markedCount = 0;

  for (const tok of diffTokens) {
    if (tok.type === 'insert') continue;
    if (tok.type === 'equal') {
      segments.push({ text: tok.value });
      continue;
    }

    const { leading, core, trailing } = trimEdgePunctAndSpace(tok.value);
    if (leading) segments.push({ text: leading });
    if (core) {
      markedCount += 1;
      const autoStyle: PedagogicalInkStyle = isRedundantPhrase(core)
        ? 'strike'
        : countWords(core) <= 2
          ? 'circle'
          : 'wavy';
      segments.push({
        text: core,
        inkStyle: teacherOverride ?? autoStyle,
        color: 'var(--fc-ui-error)',
      });
    }
    if (trailing) segments.push({ text: trailing });
  }

  if (markedCount > 0) {
    return segments;
  }

  const trap = (mistake.highlight_trap ?? '').trim();
  if (trap) {
    const trapStyle: PedagogicalInkStyle =
      teacherOverride ?? (isRedundantPhrase(trap) ? 'strike' : 'wavy');
    const trapSegs = applyExplicitMarks(
      sentence,
      [{ text: trap, style: trapStyle }],
      teacherOverride,
      'var(--fc-ui-error)'
    );
    if (trapSegs) return trapSegs;
  }

  return [{ text: sentence }];
}

export function buildFixedSentenceSegments(
  mistake: ClinicXrayMistake
): XrayTextSegment[] {
  const sentence = mistake.fixed_sentence ?? '';
  if (!sentence) return [];

  const preset = resolvePreset(mistake);
  const explicitMarks =
    mistake.fixed_marks && mistake.fixed_marks.length > 0
      ? mistake.fixed_marks
      : preset?.fixed_marks;

  if (explicitMarks && explicitMarks.length > 0) {
    const segs = applyExplicitMarks(
      sentence,
      explicitMarks.map((m) => ({
        ...m,
        style: m.style === 'box' ? 'box' : 'underline',
      })),
      undefined,
      'var(--fc-study-success)'
    );
    if (segs) return segs;
  }

  // Fallback for custom X-Ray entries: underline ONLY inserted/changed phrases (NEVER whole sentence!)
  const diffTokens = computeWordLevelDiff(mistake.wrong_sentence ?? '', sentence);
  const segments: XrayTextSegment[] = [];
  let markedCount = 0;

  for (const tok of diffTokens) {
    if (tok.type === 'delete') continue;
    if (tok.type === 'equal') {
      segments.push({ text: tok.value });
      continue;
    }

    const { leading, core, trailing } = trimEdgePunctAndSpace(tok.value);
    if (leading) segments.push({ text: leading });
    if (core) {
      markedCount += 1;
      segments.push({
        text: core,
        inkStyle: 'underline',
        color: 'var(--fc-study-success)',
      });
    }
    if (trailing) segments.push({ text: trailing });
  }

  if (markedCount > 0) {
    return segments;
  }

  return [{ text: sentence }];
}

export function resolveXrayDiffPairs(
  mistake: ClinicXrayMistake
): ClinicXrayDiffPair[] {
  if (mistake.diff_pairs && mistake.diff_pairs.length > 0) {
    return mistake.diff_pairs;
  }

  const preset = resolvePreset(mistake);
  if (preset && preset.diff_pairs.length > 0) {
    return preset.diff_pairs;
  }

  const diffTokens = computeWordLevelDiff(
    mistake.wrong_sentence ?? '',
    mistake.fixed_sentence ?? ''
  );
  const pairs: ClinicXrayDiffPair[] = [];

  for (let i = 0; i < diffTokens.length && pairs.length < 4; i++) {
    const curr = diffTokens[i];
    if (curr.type !== 'delete') continue;
    const fromText = trimEdgePunctAndSpace(curr.value).core;
    if (!fromText) continue;

    const next = diffTokens[i + 1];
    if (next && next.type === 'insert') {
      const toText = trimEdgePunctAndSpace(next.value).core;
      if (toText) {
        pairs.push({
          from: fromText,
          to: toText,
          is_delete: isRedundantPhrase(fromText),
        });
        i += 1;
        continue;
      }
    }

    if (isRedundantPhrase(fromText)) {
      pairs.push({
        from: fromText,
        from_note: 'cụm thừa',
        to: 'lược bỏ',
        is_delete: true,
      });
    }
  }

  return pairs;
}

export function getPedagogicalInkForIeltsTag(
  tagCode: string,
  mustFix?: boolean
): PedagogicalInkStyle {
  const upper = tagCode.toUpperCase().trim();
  if (upper === 'SP' || upper.includes('REDUND') || upper.includes('DEL')) {
    return 'strike';
  }
  if (upper === 'VOC' || upper === 'COL' || upper.includes('LEX')) {
    return 'circle';
  }
  if (upper === 'GRM' || upper === 'SEN') {
    return 'wavy';
  }
  if (upper === 'TR' || upper === 'COH' || upper === 'CC') {
    return 'underline';
  }
  return mustFix ? 'wavy' : 'underline';
}

export function speakEnglishSentence(
  text: string,
  onEnd?: () => void
): boolean {
  const clean = text.trim();
  if (
    !clean ||
    typeof window === 'undefined' ||
    typeof window.speechSynthesis === 'undefined' ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    onEnd?.();
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    const voices = synth.getVoices?.() ?? [];
    const preferredVoice =
      voices.find((v) => /^en[-_](US|GB)$/i.test(v.lang)) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (preferredVoice) {
      utterance.voice = preferredVoice;
      utterance.lang = preferredVoice.lang;
    } else {
      utterance.lang = 'en-US';
    }
    utterance.rate = 0.95;
    utterance.pitch = 1.0;
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    synth.speak(utterance);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}
