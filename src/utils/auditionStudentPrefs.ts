import type {
  AuditionBattleMode,
  AuditionGraphicsQuality,
  AuditionPaceMode,
  AuditionPromptMode,
  AuditionTrackId,
} from './vocabAuditionEngine';

export interface AuditionStudentPrefs {
  trackId: AuditionTrackId | null;
  battleMode: AuditionBattleMode;
  promptMode: AuditionPromptMode;
  paceMode: AuditionPaceMode;
  graphicsQuality: AuditionGraphicsQuality;
  offsetMs: number;
  musicMuted: boolean;
  ttsVolume: number;
  musicVolume: number;
  sfxVolume: number;
  progressiveEnabled: boolean;
  avatarKey: string | null;
}

export const AUDITION_PREFS_STORAGE_PREFIX = 'fc_audition_student_prefs_v1:';

export const DEFAULT_AUDITION_STUDENT_PREFS: AuditionStudentPrefs = {
  trackId: null,
  battleMode: 'rival_dancer',
  promptMode: 'full_visible',
  paceMode: 'normal',
  graphicsQuality: 'high',
  offsetMs: 0,
  musicMuted: false,
  ttsVolume: 0.35,
  musicVolume: 1,
  sfxVolume: 1,
  progressiveEnabled: true,
  avatarKey: null,
};

const VALID_BATTLE_MODES: ReadonlySet<AuditionBattleMode> = new Set([
  'solo',
  'rival_rookie',
  'rival_dancer',
  'rival_idol',
]);

const VALID_PROMPT_MODES: ReadonlySet<AuditionPromptMode> = new Set([
  'full_visible',
  'warmup_hint',
  'battle_recall',
]);

const VALID_PACE_MODES: ReadonlySet<AuditionPaceMode> = new Set([
  'ultra_slow',
  'relaxed',
  'normal',
  'fast',
  'crazy',
]);

const VALID_GRAPHICS_QUALITIES: ReadonlySet<AuditionGraphicsQuality> = new Set([
  'high',
  'medium',
  'lite_2d',
]);

function clampNumber(raw: unknown, min: number, max: number, fallback: number): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

/**
 * Computes a collision-safe localStorage key scoped per student identifier.
 */
export function getAuditionPrefsStorageKey(studentKey?: string | null): string {
  const normalized = String(studentKey ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  return `${AUDITION_PREFS_STORAGE_PREFIX}${normalized || 'DEFAULT'}`;
}

/**
 * Validates and clamps raw parsed preferences so corrupt storage never breaks gameplay.
 */
export function normalizeAuditionStudentPrefs(raw: unknown): AuditionStudentPrefs {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const trackId =
    typeof obj.trackId === 'string' && obj.trackId.trim().length > 0
      ? (obj.trackId.trim() as AuditionTrackId)
      : null;

  const avatarKey =
    typeof obj.avatarKey === 'string' && obj.avatarKey.trim().length > 0
      ? obj.avatarKey.trim()
      : null;

  const battleMode = VALID_BATTLE_MODES.has(obj.battleMode as AuditionBattleMode)
    ? (obj.battleMode as AuditionBattleMode)
    : DEFAULT_AUDITION_STUDENT_PREFS.battleMode;

  const promptMode = VALID_PROMPT_MODES.has(obj.promptMode as AuditionPromptMode)
    ? (obj.promptMode as AuditionPromptMode)
    : DEFAULT_AUDITION_STUDENT_PREFS.promptMode;

  const paceMode = VALID_PACE_MODES.has(obj.paceMode as AuditionPaceMode)
    ? (obj.paceMode as AuditionPaceMode)
    : DEFAULT_AUDITION_STUDENT_PREFS.paceMode;

  const graphicsQuality = VALID_GRAPHICS_QUALITIES.has(
    obj.graphicsQuality as AuditionGraphicsQuality
  )
    ? (obj.graphicsQuality as AuditionGraphicsQuality)
    : DEFAULT_AUDITION_STUDENT_PREFS.graphicsQuality;

  return {
    trackId,
    battleMode,
    promptMode,
    paceMode,
    graphicsQuality,
    offsetMs: Math.round(clampNumber(obj.offsetMs, -250, 250, DEFAULT_AUDITION_STUDENT_PREFS.offsetMs)),
    musicMuted:
      typeof obj.musicMuted === 'boolean'
        ? obj.musicMuted
        : DEFAULT_AUDITION_STUDENT_PREFS.musicMuted,
    ttsVolume: Number(
      clampNumber(obj.ttsVolume, 0, 1, DEFAULT_AUDITION_STUDENT_PREFS.ttsVolume).toFixed(2)
    ),
    musicVolume: Number(
      clampNumber(obj.musicVolume, 0, 1, DEFAULT_AUDITION_STUDENT_PREFS.musicVolume).toFixed(2)
    ),
    sfxVolume: Number(
      clampNumber(obj.sfxVolume, 0, 1, DEFAULT_AUDITION_STUDENT_PREFS.sfxVolume).toFixed(2)
    ),
    progressiveEnabled:
      typeof obj.progressiveEnabled === 'boolean'
        ? obj.progressiveEnabled
        : DEFAULT_AUDITION_STUDENT_PREFS.progressiveEnabled,
    avatarKey,
  };
}

export function loadAuditionStudentPrefs(
  studentKey?: string | null
): AuditionStudentPrefs {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_AUDITION_STUDENT_PREFS };
  }
  try {
    const key = getAuditionPrefsStorageKey(studentKey);
    const raw = window.localStorage.getItem(key);
    if (!raw) return { ...DEFAULT_AUDITION_STUDENT_PREFS };
    return normalizeAuditionStudentPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AUDITION_STUDENT_PREFS };
  }
}

export function saveAuditionStudentPrefs(
  studentKey: string | null | undefined,
  patch: Partial<AuditionStudentPrefs>
): AuditionStudentPrefs {
  const current = loadAuditionStudentPrefs(studentKey);
  const next = normalizeAuditionStudentPrefs({ ...current, ...patch });
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const key = getAuditionPrefsStorageKey(studentKey);
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore quota / privacy mode storage errors
    }
  }
  return next;
}
