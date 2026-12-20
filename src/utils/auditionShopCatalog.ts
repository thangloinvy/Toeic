import { AUDITION_MODELS_RELEASE_BASE } from './auditionModelSource';
import type { AuditionAvatarId } from './vrmDanceChoreography';

export const AUDITION_SHOP_RELEASE_BASE =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/audition-shop-v1';

// Standardized "Sao Từ Vựng (★)" economy constants
export const VOCAB_STAR_LABEL = 'Sao Từ Vựng';
export const VOCAB_STAR_SYMBOL = '★';
export const VOCAB_STAR_STARTER_GIFT = 40;
export const VOCAB_STAR_RETRO_CAP = 150;
export const DAILY_SRS_STAR_CAP = 60;
export const DAILY_GAME_STAR_CAP = 60;
export const MIN_STAR_ACCURACY_PCT = 60;
export const MIN_GAME_DURATION_SEC = 15;
export const STREAK_DAILY_THRESHOLD_STARS = 30;

export const AUDITION_RECALL_MULTIPLIERS = {
  full_visible: 0.45,
  warmup_hint: 1.0,
  battle_recall: 1.5,
} as const;

export type AuditionPromptRecallMode = keyof typeof AUDITION_RECALL_MULTIPLIERS;
export type VocabSrsGradeChoice = 'forgot' | 'hard' | 'good' | 'easy';
export type VocabArcadeNonAuditionGame =
  | 'word_search'
  | 'match'
  | 'gravity'
  | 'word_scramble';

export type AuditionAccessorySlot = 'head' | 'back' | 'hand' | 'aura';

export type AuditionShopCategory = 'avatar' | 'accessory';
export type AuditionShopTab = 'characters' | 'outfits' | 'accessories' | 'effects';
export type AuditionShopCameraFocus = 'full' | 'head' | 'back' | 'hand' | 'aura';

export type AuditionShopBoneKey = 'head' | 'upperChest' | 'rightHand';

export interface AuditionShopAccessoryPlacement {
  bone: AuditionShopBoneKey;
  position: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  scale: number;
}

export interface AuditionShopItem {
  id: string;
  name: string;
  subtitle: string;
  category: AuditionShopCategory;
  shopTab: AuditionShopTab;
  cameraFocus: AuditionShopCameraFocus;
  previewImageUrl: string;
  accessorySlot?: AuditionAccessorySlot;
  priceCoins: number;
  themeColor: string;
  rarity: 'rare' | 'epic' | 'legendary';
  assetUrl: string;
  avatarPresetId?: AuditionAvatarId;
  placement?: AuditionShopAccessoryPlacement;
}

export type AuditionEquippedAccessoriesMap = Partial<
  Record<AuditionAccessorySlot, string | null>
>;

export interface StudentAuditionShopState {
  coinsBalance: number;
  lifetimeCoinsEarned: number;
  ownedItemIds: string[];
  equippedAvatarId: string | null;
  equippedAccessories: AuditionEquippedAccessoriesMap;
  dailyCapDate: string;
  dailySrsEarned: number;
  dailySrsCap: number;
  dailyGameEarned: number;
  dailyGameCap: number;
  studyStreakDays: number;
}

export interface VocabStarAwardResult {
  awarded: number;
  streakBonus: number;
  coinsBalance: number;
  lifetimeCoinsEarned: number;
  dailySrsEarned: number;
  dailySrsCap: number;
  dailyGameEarned: number;
  dailyGameCap: number;
  studyStreakDays: number;
  cappedOut: boolean;
  reason?: string | null;
}

export const AUDITION_SHOP_CATALOG: readonly AuditionShopItem[] = [
  // Tier 1 · Khởi đầu (~3–4 ngày học đều)
  {
    id: 'head_neon_headphones',
    name: 'Tai nghe Neon Cyan',
    subtitle: 'Vòng LED xanh phát sáng + mic idol',
    category: 'accessory',
    shopTab: 'accessories',
    cameraFocus: 'head',
    previewImageUrl: '/icons/audition-shop/head_neon_headphones.webp',
    accessorySlot: 'head',
    priceCoins: 350,
    themeColor: '#22d3ee',
    rarity: 'rare',
    assetUrl: `${AUDITION_SHOP_RELEASE_BASE}/neon_headphones.glb`,
    placement: {
      bone: 'head',
      position: [0, 0.08, 0.0],
      scale: 1.0,
    },
  },
  {
    id: 'head_cyber_visor',
    name: 'Kính Cyber Hologram',
    subtitle: 'Tròng kính trong suốt neon hồng-xanh',
    category: 'accessory',
    shopTab: 'accessories',
    cameraFocus: 'head',
    previewImageUrl: '/icons/audition-shop/head_cyber_visor.webp',
    accessorySlot: 'head',
    priceCoins: 420,
    themeColor: '#ec4899',
    rarity: 'rare',
    assetUrl: `${AUDITION_SHOP_RELEASE_BASE}/cyber_visor.glb`,
    placement: {
      bone: 'head',
      position: [0, 0.08, 0.02],
      scale: 1.0,
    },
  },
  {
    id: 'hand_idol_lightstick',
    name: 'Lightstick Ngôi Sao',
    subtitle: 'Gậy phát sáng hòa nhạc với vòng vàng xoay',
    category: 'accessory',
    shopTab: 'accessories',
    cameraFocus: 'hand',
    previewImageUrl: '/icons/audition-shop/hand_idol_lightstick.webp',
    accessorySlot: 'hand',
    priceCoins: 480,
    themeColor: '#f472b6',
    rarity: 'rare',
    assetUrl: `${AUDITION_SHOP_RELEASE_BASE}/idol_lightstick.glb`,
    placement: {
      bone: 'rightHand',
      position: [0.02, -0.02, 0.04],
      rotation: [Math.PI * 0.42, 0, -0.15],
      scale: 0.92,
    },
  },
  // Tier 2 · Trung cấp (~7–10 ngày học đều)
  {
    id: 'head_star_crown',
    name: 'Vương miện Star Idol',
    subtitle: 'Vàng ánh kim 5 đỉnh đính đá hồng ngọc',
    category: 'accessory',
    shopTab: 'accessories',
    cameraFocus: 'head',
    previewImageUrl: '/icons/audition-shop/head_star_crown.webp',
    accessorySlot: 'head',
    priceCoins: 780,
    themeColor: '#f59e0b',
    rarity: 'epic',
    assetUrl: `${AUDITION_SHOP_RELEASE_BASE}/star_crown.glb`,
    placement: {
      bone: 'head',
      position: [0, 0.22, 0.02],
      rotation: [-0.08, 0, 0],
      scale: 1.05,
    },
  },
  {
    id: 'aura_star_halo',
    name: 'Hào quang Champagne',
    subtitle: 'Vòng sáng kép vàng kim lơ lửng trên đầu',
    category: 'accessory',
    shopTab: 'effects',
    cameraFocus: 'aura',
    previewImageUrl: '/icons/audition-shop/aura_star_halo.webp',
    accessorySlot: 'aura',
    priceCoins: 1050,
    themeColor: '#fde047',
    rarity: 'epic',
    assetUrl: `${AUDITION_SHOP_RELEASE_BASE}/star_halo.glb`,
    placement: {
      bone: 'head',
      position: [0, 0.36, -0.01],
      scale: 1.0,
    },
  },
  // Tier 3 · Cực phẩm / VIP (~2–3 tuần học đều)
  {
    id: 'back_crystal_wings',
    name: 'Cánh Pha Lê Aurora',
    subtitle: 'Cánh 4 tầng xanh pha lê phản quang cực phẩm',
    category: 'accessory',
    shopTab: 'effects',
    cameraFocus: 'back',
    previewImageUrl: '/icons/audition-shop/back_crystal_wings.webp',
    accessorySlot: 'back',
    priceCoins: 1600,
    themeColor: '#38bdf8',
    rarity: 'legendary',
    assetUrl: `${AUDITION_SHOP_RELEASE_BASE}/crystal_wings.glb`,
    placement: {
      bone: 'upperChest',
      position: [0, 0.06, -0.14],
      scale: 1.12,
    },
  },
  {
    id: 'avatar_vita',
    name: 'Vita · Cyber Idol',
    subtitle: 'Nhân vật VIP phong cách tương lai (CC0)',
    category: 'avatar',
    shopTab: 'characters',
    cameraFocus: 'full',
    previewImageUrl: '/icons/audition-shop/avatar_vita.webp',
    priceCoins: 2000,
    themeColor: '#ec4899',
    rarity: 'legendary',
    assetUrl: `${AUDITION_MODELS_RELEASE_BASE}/vita.vrm`,
    avatarPresetId: 'vita',
  },
  {
    id: 'avatar_victoria',
    name: 'Victoria · Pop Star',
    subtitle: 'Nhân vật VIP sân khấu ca nhạc (CC0)',
    category: 'avatar',
    shopTab: 'characters',
    cameraFocus: 'full',
    previewImageUrl: '/icons/audition-shop/avatar_victoria.webp',
    priceCoins: 2400,
    themeColor: '#a855f7',
    rarity: 'legendary',
    assetUrl: `${AUDITION_MODELS_RELEASE_BASE}/victoria.vrm`,
    avatarPresetId: 'victoria',
  },
];

const SHOP_ITEM_MAP = new Map<string, AuditionShopItem>(
  AUDITION_SHOP_CATALOG.map((item) => [item.id, item])
);

export function createEmptyVocabStarWalletState(dateKey?: string): StudentAuditionShopState {
  return {
    coinsBalance: 0,
    lifetimeCoinsEarned: 0,
    ownedItemIds: [],
    equippedAvatarId: null,
    equippedAccessories: {},
    dailyCapDate: dateKey ?? getVietnamDateKey(),
    dailySrsEarned: 0,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: 0,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: 0,
  };
}

export function getAuditionShopItemById(itemId: string | null | undefined): AuditionShopItem | null {
  if (!itemId) return null;
  return SHOP_ITEM_MAP.get(itemId) ?? null;
}

export function getShopCameraFocusForItem(
  item: AuditionShopItem | null | undefined
): AuditionShopCameraFocus {
  return item?.cameraFocus ?? 'full';
}

export function mapShopAvatarIdToPresetId(
  shopItemId: string | null | undefined
): AuditionAvatarId | null {
  const item = getAuditionShopItemById(shopItemId);
  return item?.category === 'avatar' && item.avatarPresetId ? item.avatarPresetId : null;
}

/**
 * Formats a date as YYYY-MM-DD in Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7).
 */
export function getVietnamDateKey(date: Date = new Date()): string {
  const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(vnMs).toISOString().slice(0, 10);
}

/**
 * Computes streak milestone bonus awarded once per day on Day 3 / Day 7 multiples
 * when daily earned stars reach >= STREAK_DAILY_THRESHOLD_STARS.
 */
export function computeStreakMilestoneBonus(nextStreakDays: number): number {
  const safe = Math.max(0, Math.floor(Number.isFinite(nextStreakDays) ? nextStreakDays : 0));
  if (safe <= 0) return 0;
  if (safe % 7 === 0) return 35;
  if (safe % 3 === 0) return 15;
  return 0;
}

/**
 * Computes Flashcard SRS star reward (deduped per card per day, capped at 60 ★/day).
 */
export function computeVocabSrsStarReward(params: {
  gradeChoice: VocabSrsGradeChoice;
  typedCorrect?: boolean;
  alreadyRewardedToday?: boolean;
  dailySrsEarned: number;
}): { awarded: number; cappedOut: boolean; reason?: 'forgot' | 'duplicate' | 'daily_cap' } {
  if (params.alreadyRewardedToday) {
    return { awarded: 0, cappedOut: false, reason: 'duplicate' };
  }
  if (params.gradeChoice === 'forgot') {
    return { awarded: 0, cappedOut: false, reason: 'forgot' };
  }
  const remaining = Math.max(0, DAILY_SRS_STAR_CAP - Math.max(0, params.dailySrsEarned));
  if (remaining <= 0) {
    return { awarded: 0, cappedOut: true, reason: 'daily_cap' };
  }

  let raw = params.gradeChoice === 'hard' ? 2 : 3;
  if (params.typedCorrect) {
    raw += 1;
  }
  const awarded = Math.min(remaining, raw);
  return {
    awarded,
    cappedOut: awarded < raw,
    reason: awarded < raw ? 'daily_cap' : undefined,
  };
}

/**
 * Computes Audition 3D match star reward with active recall multiplier & daily game cap.
 * Quit mid-song (!isCompleted) or accuracy < 60% yields 0 ★.
 */
export function computeAuditionMatchCoinReward(params: {
  score: number;
  accuracy: number;
  isCompleted: boolean;
  beatRival: boolean;
  maxCombo: number;
  promptMode?: AuditionPromptRecallMode;
  dailyGameEarned?: number;
}): number {
  const safeAccuracy = Math.max(
    0,
    Math.min(100, Number.isFinite(params.accuracy) ? params.accuracy : 0)
  );
  const safeCombo = Math.max(0, Number.isFinite(params.maxCombo) ? params.maxCombo : 0);

  if (!params.isCompleted || safeAccuracy < MIN_STAR_ACCURACY_PCT) {
    return 0;
  }

  const remaining = Math.max(
    0,
    DAILY_GAME_STAR_CAP - Math.max(0, params.dailyGameEarned ?? 0)
  );
  if (remaining <= 0) return 0;

  let base = 12;
  if (safeAccuracy >= 90) base += 10;
  else if (safeAccuracy >= 75) base += 6;
  else base += 2;

  if (params.beatRival) base += 5;
  if (safeCombo >= 8) base += 5;
  else if (safeCombo >= 4) base += 2;

  const mode = params.promptMode ?? 'warmup_hint';
  const mult = AUDITION_RECALL_MULTIPLIERS[mode] ?? 1.0;
  const raw = Math.max(1, Math.round(base * mult));
  return Math.min(remaining, raw);
}

/**
 * Computes star reward for the 4 non-Audition Vocab Arcade games
 * (Word Search, Match, Gravity, Word Scramble), sharing DAILY_GAME_STAR_CAP = 60 ★/day.
 */
export function computeVocabArcadeGameStarReward(params: {
  gameType: VocabArcadeNonAuditionGame;
  accuracy: number | null;
  durationSeconds: number;
  sourceMode?: 'due_or_weak' | 'all';
  dailyGameEarned?: number;
}): {
  awarded: number;
  cappedOut: boolean;
  reason?: 'low_accuracy' | 'too_short' | 'daily_cap';
} {
  const safeDuration = Math.max(
    0,
    Number.isFinite(params.durationSeconds) ? params.durationSeconds : 0
  );
  if (safeDuration < MIN_GAME_DURATION_SEC) {
    return { awarded: 0, cappedOut: false, reason: 'too_short' };
  }

  const safeAcc =
    params.accuracy === null || !Number.isFinite(params.accuracy)
      ? 100
      : Math.max(0, Math.min(100, params.accuracy));
  if (safeAcc < MIN_STAR_ACCURACY_PCT) {
    return { awarded: 0, cappedOut: false, reason: 'low_accuracy' };
  }

  const remaining = Math.max(
    0,
    DAILY_GAME_STAR_CAP - Math.max(0, params.dailyGameEarned ?? 0)
  );
  if (remaining <= 0) {
    return { awarded: 0, cappedOut: true, reason: 'daily_cap' };
  }

  const isTypingRecall =
    params.gameType === 'gravity' || params.gameType === 'word_scramble';
  let raw = isTypingRecall ? 18 : 12;
  if (safeAcc >= 90) raw += isTypingRecall ? 8 : 6;
  else if (safeAcc >= 75) raw += isTypingRecall ? 4 : 3;

  if (params.sourceMode === 'due_or_weak') {
    raw += isTypingRecall ? 4 : 3;
  }

  const awarded = Math.min(remaining, raw);
  return {
    awarded,
    cappedOut: awarded < raw,
    reason: awarded < raw ? 'daily_cap' : undefined,
  };
}

export function formatVocabStars(amount: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  return `${safe.toLocaleString('vi-VN')} ${VOCAB_STAR_SYMBOL}`;
}

/**
 * Resolves the active accessory shop items to attach to the 3D dancer,
 * letting an optional live preview item temporarily override its slot.
 */
export function resolveEquippedShopAccessories(params: {
  equipped: AuditionEquippedAccessoriesMap;
  ownedItemIds: readonly string[];
  previewItemId?: string | null;
}): AuditionShopItem[] {
  const ownedSet = new Set(params.ownedItemIds);
  const bySlot = new Map<AuditionAccessorySlot, AuditionShopItem>();

  for (const slot of ['head', 'back', 'hand', 'aura'] as const) {
    const itemId = params.equipped[slot];
    if (!itemId || !ownedSet.has(itemId)) continue;
    const item = getAuditionShopItemById(itemId);
    if (item && item.category === 'accessory' && item.placement) {
      bySlot.set(slot, item);
    }
  }

  if (params.previewItemId) {
    const previewItem = getAuditionShopItemById(params.previewItemId);
    if (
      previewItem &&
      previewItem.category === 'accessory' &&
      previewItem.accessorySlot &&
      previewItem.placement
    ) {
      bySlot.set(previewItem.accessorySlot, previewItem);
    }
  }

  return Array.from(bySlot.values());
}
