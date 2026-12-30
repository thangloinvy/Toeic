import { ensureDemoPin5678Student } from './studentHub';
import { saveDemoSnapshot, loadDemoSnapshot } from './storage';
import { isDemoUnlockPin } from '../../utils/vocabGames';
import { DAILY_GAME_STAR_CAP, DAILY_SRS_STAR_CAP, MIN_STAR_ACCURACY_PCT, STREAK_DAILY_THRESHOLD_STARS, VOCAB_STAR_RETRO_CAP, VOCAB_STAR_STARTER_GIFT, computeAuditionMatchCoinReward, computeStreakMilestoneBonus, computeVocabArcadeGameStarReward, computeVocabSrsStarReward, getAuditionShopItemById, getVietnamDateKey, type AuditionEquippedAccessoriesMap, type AuditionPromptRecallMode, type StudentAuditionShopState, type VocabArcadeNonAuditionGame, type VocabSrsGradeChoice, type VocabStarAwardResult } from '../../utils/auditionShopCatalog';
import { WorkspaceSnapshot } from '../../types';

function getDemoShopWalletKey(snap: WorkspaceSnapshot, pin: string): string {
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = cleanPin
    ? snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin)
    : snap.students[0];
  return student?.id ?? (cleanPin || 'demo-default');
}

interface DemoStoredWallet {
  coinsBalance: number;
  lifetimeCoinsEarned: number;
  ownedItemIds: string[];
  equippedAvatarId: string | null;
  equippedAccessories: AuditionEquippedAccessoriesMap;
  dailyCapDate: string;
  dailySrsEarned: number;
  dailyGameEarned: number;
  dailySrsCardIds: string[];
  studyStreakDays: number;
  lastStreakDate: string;
}

function toPublicShopState(w: DemoStoredWallet): StudentAuditionShopState {
  return {
    coinsBalance: w.coinsBalance,
    lifetimeCoinsEarned: w.lifetimeCoinsEarned,
    ownedItemIds: [...w.ownedItemIds],
    equippedAvatarId: w.equippedAvatarId ?? null,
    equippedAccessories: { ...(w.equippedAccessories ?? {}) },
    dailyCapDate: w.dailyCapDate,
    dailySrsEarned: w.dailySrsEarned,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: w.dailyGameEarned,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: w.studyStreakDays,
  };
}

function ensureDemoShopWallet(
  snap: WorkspaceSnapshot,
  walletKey: string
): DemoStoredWallet {
  if (!snap.auditionShopWallets) {
    snap.auditionShopWallets = {};
  }
  const today = getVietnamDateKey();
  const existing = snap.auditionShopWallets[walletKey];
  if (existing) {
    const rolled: DemoStoredWallet = {
      coinsBalance: existing.coinsBalance,
      lifetimeCoinsEarned: existing.lifetimeCoinsEarned,
      ownedItemIds: [...existing.ownedItemIds],
      equippedAvatarId: existing.equippedAvatarId ?? null,
      equippedAccessories: { ...(existing.equippedAccessories ?? {}) },
      dailyCapDate: existing.dailyCapDate || today,
      dailySrsEarned: existing.dailyCapDate === today ? (existing.dailySrsEarned ?? 0) : 0,
      dailyGameEarned: existing.dailyCapDate === today ? (existing.dailyGameEarned ?? 0) : 0,
      dailySrsCardIds:
        existing.dailyCapDate === today ? [...(existing.dailySrsCardIds ?? [])] : [],
      studyStreakDays: existing.studyStreakDays ?? 0,
      lastStreakDate: existing.lastStreakDate ?? '',
    };
    if (existing.dailyCapDate !== today) {
      snap.auditionShopWallets[walletKey] = rolled;
      saveDemoSnapshot(snap);
    }
    return rolled;
  }
  const starterTotal = VOCAB_STAR_STARTER_GIFT + VOCAB_STAR_RETRO_CAP; // 190 ★ (cannot buy cheapest 350 ★ item)
  const created: DemoStoredWallet = {
    coinsBalance: starterTotal,
    lifetimeCoinsEarned: starterTotal,
    ownedItemIds: [],
    equippedAvatarId: null,
    equippedAccessories: {},
    dailyCapDate: today,
    dailySrsEarned: 0,
    dailyGameEarned: 0,
    dailySrsCardIds: [],
    studyStreakDays: 0,
    lastStreakDate: '',
  };
  snap.auditionShopWallets[walletKey] = created;
  saveDemoSnapshot(snap);
  return created;
}

function maybeApplyDemoStreak(wallet: DemoStoredWallet): number {
  const today = getVietnamDateKey();
  if (wallet.lastStreakDate === today) return 0;
  if (wallet.dailySrsEarned + wallet.dailyGameEarned < STREAK_DAILY_THRESHOLD_STARS) {
    return 0;
  }
  const yesterday = getVietnamDateKey(new Date(Date.now() - 86_400_000));
  const nextStreak =
    wallet.lastStreakDate === yesterday ? (wallet.studyStreakDays || 0) + 1 : 1;
  const bonus = computeStreakMilestoneBonus(nextStreak);
  wallet.studyStreakDays = nextStreak;
  wallet.lastStreakDate = today;
  wallet.coinsBalance += bonus;
  wallet.lifetimeCoinsEarned += bonus;
  return bonus;
}

export function demoGetStudentAuditionShopState(pin: string): StudentAuditionShopState {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  return toPublicShopState(ensureDemoShopWallet(snap, key));
}

export function demoPurchaseAuditionShopItem(
  itemId: string,
  pin: string
): { wallet: StudentAuditionShopState; pricePaid: number; alreadyOwned?: boolean } {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);

  const builtIn = getAuditionShopItemById(itemId);
  const teacherAvatar = !builtIn
    ? (snap.auditionAvatars ?? []).find((a) => a.id === itemId && a.is_active !== false && a.tier === 'shop_premium')
    : undefined;
  const price = builtIn?.priceCoins ?? teacherAvatar?.price_coins ?? null;
  if (price === null) {
    throw new Error('Vật phẩm không tồn tại hoặc chưa mở bán.');
  }

  if (wallet.ownedItemIds.includes(itemId)) {
    return { wallet: toPublicShopState(wallet), pricePaid: 0, alreadyOwned: true };
  }
  if (wallet.coinsBalance < price) {
    throw new Error(
      `Không đủ Sao Từ Vựng để mua vật phẩm này (cần ${price} ★, hiện có ${wallet.coinsBalance} ★).`
    );
  }

  wallet.coinsBalance -= price;
  wallet.ownedItemIds = [...wallet.ownedItemIds, itemId];
  snap.auditionShopWallets![key] = wallet;

  if (teacherAvatar) {
    snap.auditionAvatars = (snap.auditionAvatars ?? []).map((a) =>
      a.id === teacherAvatar.id
        ? {
            ...a,
            unlocked_student_ids: Array.from(new Set([...(a.unlocked_student_ids ?? []), key])),
          }
        : a
    );
  }
  saveDemoSnapshot(snap);
  return {
    wallet: toPublicShopState(wallet),
    pricePaid: price,
    alreadyOwned: false,
  };
}

export function demoEquipAuditionShopItems(
  params: {
    equippedAvatarId: string | null;
    equippedAccessories: AuditionEquippedAccessoriesMap;
  },
  pin: string
): StudentAuditionShopState {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);
  const owned = new Set(wallet.ownedItemIds);
  const cleanAccessories: AuditionEquippedAccessoriesMap = {};

  for (const slot of ['head', 'back', 'hand', 'aura'] as const) {
    const id = params.equippedAccessories[slot];
    if (id) {
      if (!owned.has(id)) {
        throw new Error(`Bạn chưa sở hữu vật phẩm ${id}.`);
      }
      cleanAccessories[slot] = id;
    }
  }

  wallet.equippedAvatarId = params.equippedAvatarId || null;
  wallet.equippedAccessories = cleanAccessories;
  snap.auditionShopWallets![key] = wallet;
  saveDemoSnapshot(snap);
  return toPublicShopState(wallet);
}

export function demoAwardAuditionMatchCoins(
  params: {
    score: number;
    accuracy: number;
    isCompleted: boolean;
    beatRival: boolean;
    maxCombo: number;
    promptMode?: AuditionPromptRecallMode;
  },
  pin: string
): VocabStarAwardResult & { coinsAwarded: number } {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);
  const remaining = Math.max(0, DAILY_GAME_STAR_CAP - wallet.dailyGameEarned);
  const reward = computeAuditionMatchCoinReward({
    ...params,
    dailyGameEarned: wallet.dailyGameEarned,
  });

  let reason: string | null = null;
  let cappedOut = false;
  if (!params.isCompleted) reason = 'incomplete';
  else if (params.accuracy < MIN_STAR_ACCURACY_PCT) reason = 'low_accuracy';
  else if (remaining <= 0) {
    reason = 'daily_cap';
    cappedOut = true;
  } else if (reward >= remaining) {
    cappedOut = true;
    reason = 'daily_cap';
  }

  let streakBonus = 0;
  if (reward > 0) {
    wallet.coinsBalance += reward;
    wallet.lifetimeCoinsEarned += reward;
    wallet.dailyGameEarned += reward;
    streakBonus = maybeApplyDemoStreak(wallet);
  }
  snap.auditionShopWallets![key] = wallet;
  saveDemoSnapshot(snap);

  return {
    coinsAwarded: reward,
    awarded: reward,
    streakBonus,
    coinsBalance: wallet.coinsBalance,
    lifetimeCoinsEarned: wallet.lifetimeCoinsEarned,
    dailySrsEarned: wallet.dailySrsEarned,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: wallet.dailyGameEarned,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: wallet.studyStreakDays,
    cappedOut,
    reason,
  };
}

export function demoAwardVocabSrsStars(
  params: {
    cardId: string;
    gradeChoice: VocabSrsGradeChoice;
    typedCorrect?: boolean;
  },
  pin: string
): VocabStarAwardResult {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);
  const alreadyRewarded = wallet.dailySrsCardIds.includes(params.cardId);

  const calc = computeVocabSrsStarReward({
    gradeChoice: params.gradeChoice,
    typedCorrect: params.typedCorrect,
    alreadyRewardedToday: alreadyRewarded,
    dailySrsEarned: wallet.dailySrsEarned,
  });

  let streakBonus = 0;
  if (calc.awarded > 0) {
    wallet.coinsBalance += calc.awarded;
    wallet.lifetimeCoinsEarned += calc.awarded;
    wallet.dailySrsEarned += calc.awarded;
    wallet.dailySrsCardIds = [...wallet.dailySrsCardIds, params.cardId];
    streakBonus = maybeApplyDemoStreak(wallet);
  }
  snap.auditionShopWallets![key] = wallet;
  saveDemoSnapshot(snap);

  return {
    awarded: calc.awarded,
    streakBonus,
    coinsBalance: wallet.coinsBalance,
    lifetimeCoinsEarned: wallet.lifetimeCoinsEarned,
    dailySrsEarned: wallet.dailySrsEarned,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: wallet.dailyGameEarned,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: wallet.studyStreakDays,
    cappedOut: calc.cappedOut,
    reason: calc.reason ?? null,
  };
}

export function demoAwardVocabGameStars(
  params: {
    gameType: VocabArcadeNonAuditionGame;
    accuracy: number | null;
    durationSeconds: number;
    sourceMode?: 'due_or_weak' | 'all';
  },
  pin: string
): VocabStarAwardResult {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);

  const calc = computeVocabArcadeGameStarReward({
    ...params,
    dailyGameEarned: wallet.dailyGameEarned,
  });

  let streakBonus = 0;
  if (calc.awarded > 0) {
    wallet.coinsBalance += calc.awarded;
    wallet.lifetimeCoinsEarned += calc.awarded;
    wallet.dailyGameEarned += calc.awarded;
    streakBonus = maybeApplyDemoStreak(wallet);
  }
  snap.auditionShopWallets![key] = wallet;
  saveDemoSnapshot(snap);

  return {
    awarded: calc.awarded,
    streakBonus,
    coinsBalance: wallet.coinsBalance,
    lifetimeCoinsEarned: wallet.lifetimeCoinsEarned,
    dailySrsEarned: wallet.dailySrsEarned,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: wallet.dailyGameEarned,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: wallet.studyStreakDays,
    cappedOut: calc.cappedOut,
    reason: calc.reason ?? null,
  };
}
