import { AUDITION_MODELS_RELEASE_BASE, type AuditionAvatarId } from './vrmDanceChoreography';

export const AUDITION_SHOP_RELEASE_BASE =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/audition-shop-v1';

export type AuditionAccessorySlot = 'head' | 'back' | 'hand' | 'aura';

export type AuditionShopCategory = 'avatar' | 'accessory';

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
}

export const AUDITION_SHOP_CATALOG: readonly AuditionShopItem[] = [
  {
    id: 'head_neon_headphones',
    name: 'Tai nghe Neon Cyan',
    subtitle: 'Vòng LED xanh phát sáng + mic idol',
    category: 'accessory',
    accessorySlot: 'head',
    priceCoins: 150,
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
    accessorySlot: 'head',
    priceCoins: 180,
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
    accessorySlot: 'hand',
    priceCoins: 200,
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
  {
    id: 'head_star_crown',
    name: 'Vương miện Star Idol',
    subtitle: 'Vàng ánh kim 5 đỉnh đính đá hồng ngọc',
    category: 'accessory',
    accessorySlot: 'head',
    priceCoins: 220,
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
    accessorySlot: 'aura',
    priceCoins: 300,
    themeColor: '#fde047',
    rarity: 'epic',
    assetUrl: `${AUDITION_SHOP_RELEASE_BASE}/star_halo.glb`,
    placement: {
      bone: 'head',
      position: [0, 0.36, -0.01],
      scale: 1.0,
    },
  },
  {
    id: 'back_crystal_wings',
    name: 'Cánh Pha Lê Aurora',
    subtitle: 'Cánh 4 tầng xanh pha lê phản quang cực phẩm',
    category: 'accessory',
    accessorySlot: 'back',
    priceCoins: 420,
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
    priceCoins: 500,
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
    priceCoins: 600,
    themeColor: '#a855f7',
    rarity: 'legendary',
    assetUrl: `${AUDITION_MODELS_RELEASE_BASE}/victoria.vrm`,
    avatarPresetId: 'victoria',
  },
];

const SHOP_ITEM_MAP = new Map<string, AuditionShopItem>(
  AUDITION_SHOP_CATALOG.map((item) => [item.id, item])
);

export function getAuditionShopItemById(itemId: string | null | undefined): AuditionShopItem | null {
  if (!itemId) return null;
  return SHOP_ITEM_MAP.get(itemId) ?? null;
}

export function mapShopAvatarIdToPresetId(
  shopItemId: string | null | undefined
): AuditionAvatarId | null {
  const item = getAuditionShopItemById(shopItemId);
  return item?.category === 'avatar' && item.avatarPresetId ? item.avatarPresetId : null;
}

export function computeAuditionMatchCoinReward(params: {
  score: number;
  accuracy: number;
  isCompleted: boolean;
  beatRival: boolean;
  maxCombo: number;
}): number {
  const safeScore = Math.max(0, Number.isFinite(params.score) ? params.score : 0);
  const safeAccuracy = Math.max(0, Math.min(100, Number.isFinite(params.accuracy) ? params.accuracy : 0));
  const safeCombo = Math.max(0, Number.isFinite(params.maxCombo) ? params.maxCombo : 0);

  if (!params.isCompleted) {
    return safeScore > 0 ? Math.max(10, Math.min(40, Math.round(safeScore / 150))) : 0;
  }

  let reward = 35; // Base completion reward
  reward += Math.min(120, Math.round(safeScore / 100));
  if (safeAccuracy >= 85) reward += 25;
  else if (safeAccuracy >= 70) reward += 12;
  if (params.beatRival) reward += 30;
  if (safeCombo >= 8) reward += 20;
  else if (safeCombo >= 4) reward += 10;
  return Math.min(240, reward);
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
