import type { AuditionPreferences } from './useAuditionPreferences';
import React, { useCallback, useEffect, useMemo } from 'react';
import { dataService } from '../../../../services/dataService';
import type { AuditionAvatarAssetRecord } from '../../../../types';
import {
  AUDITION_SHOP_CATALOG,
  getAuditionShopItemById,
  getShopCameraFocusForItem,
  resolveEquippedShopAccessories,
  type AuditionShopCameraFocus,
  type AuditionShopItem,
  type AuditionShopTab,
  type StudentAuditionShopState,
} from '../../../../utils/auditionShopCatalog';
import {
  AUDITION_AVATAR_PRESETS,
  pickRivalAvatarPreset,
  type AuditionAvatarOutfitTint,
  type AuditionPresetTier,
} from '../../../../utils/vrmDanceChoreography';
import { AUDITION_THEME } from '../../../../utils/auditionThemeTokens';

export interface StudentAvatarOption {
  key: string;
  name: string;
  subtitle: string;
  modelUrl: string | null;
  themeColor: string;
  tier: AuditionPresetTier;
  priceCoins: number;
  unlocked: boolean;
  previewImageUrl: string;
  shopTab: 'characters' | 'outfits';
  outfitTint?: AuditionAvatarOutfitTint | null;
  isTeacherAsset?: boolean;
}

export interface ShopDisplayEntry {
  key: string;
  tab: AuditionShopTab;
  name: string;
  subtitle: string;
  previewImageUrl: string;
  themeColor: string;
  priceCoins: number;
  rarity: 'basic' | 'rare' | 'epic' | 'legendary';
  cameraFocus: AuditionShopCameraFocus;
  slotLabel: string;
  unlocked: boolean;
  owned: boolean;
  equipped: boolean;
  shopItem: AuditionShopItem | null;
  avatarOption: StudentAvatarOption | null;
}

interface Options {
  prefs: AuditionPreferences;
  teacherAvatars: AuditionAvatarAssetRecord[];
  shopState: StudentAuditionShopState;
  avatarSnapshots: Record<string, string>;
  phase: "summary" | "setup" | "playing";
  shopPreviewItemId: string | null;
  shopCategory: AuditionShopTab;
  selectedShopEntryKey: string | null;
  shopCameraFocusOverride: AuditionShopCameraFocus | null;
  setSelectedShopEntryKey: React.Dispatch<React.SetStateAction<string | null>>;
  setShopCameraFocusOverride: React.Dispatch<React.SetStateAction<AuditionShopCameraFocus | null>>;
  setShopOrbitYaw: React.Dispatch<React.SetStateAction<number>>;
  setShopZoomFactor: React.Dispatch<React.SetStateAction<number>>;
  setShopFeedback: React.Dispatch<React.SetStateAction<{ text: string; tone: "ok" | "err"; } | null>>;
  setShopLockHint: React.Dispatch<React.SetStateAction<string | null>>;
  setShopPreviewItemId: React.Dispatch<React.SetStateAction<string | null>>;
  setShopCategory: React.Dispatch<React.SetStateAction<AuditionShopTab>>;
  setShopOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShopDancePreview: React.Dispatch<React.SetStateAction<boolean>>;
  shopOpen: boolean;
  rivalProfile: { name: string; title: string; perfectProb: number; greatProb: number; coolProb: number; } | null;
  shopBusyItemId: string | null;
  setShopBusyItemId: React.Dispatch<React.SetStateAction<string | null>>;
  pin: string | undefined;
  setShopState: React.Dispatch<React.SetStateAction<StudentAuditionShopState>>;
}

export function useAuditionShop({ prefs, teacherAvatars, shopState, avatarSnapshots, phase, shopPreviewItemId, shopCategory,
  selectedShopEntryKey, shopCameraFocusOverride, setSelectedShopEntryKey,
  setShopCameraFocusOverride, setShopOrbitYaw, setShopZoomFactor, setShopFeedback,
  setShopLockHint, setShopPreviewItemId, setShopCategory, setShopOpen, setShopDancePreview,
  shopOpen, rivalProfile, shopBusyItemId, setShopBusyItemId, pin, setShopState }: Options) {
  const { selectedAvatarKey, battleMode, setSelectedAvatarKey } = prefs;
  const avatarCatalog = useMemo<StudentAvatarOption[]>(() => {
    const presetUrls = new Set(AUDITION_AVATAR_PRESETS.map((p) => p.modelUrl));
    const unlockedTeacherUrls = new Set(
      teacherAvatars
        .filter((a) => a.is_unlocked && a.model_url)
        .map((a) => a.model_url as string)
    );

    const builtins: StudentAvatarOption[] = AUDITION_AVATAR_PRESETS.map((preset) => {
      const ownedViaShop = shopState.ownedItemIds.includes(`avatar_${preset.id}`);
      const unlocked =
        preset.tier === 'basic' ||
        ownedViaShop ||
        unlockedTeacherUrls.has(preset.modelUrl);
      return {
        key: preset.id,
        name: preset.name,
        subtitle: preset.subtitle.replace(' (CC0)', ''),
        modelUrl: unlocked ? preset.modelUrl : null,
        themeColor: preset.themeColor,
        tier: preset.tier,
        priceCoins: preset.priceCoins,
        unlocked,
        previewImageUrl: preset.previewImageUrl,
        shopTab: preset.shopTab,
        outfitTint: preset.outfitTint ?? null,
      };
    });

    const extras: StudentAvatarOption[] = teacherAvatars
      .filter((av) => !av.model_url || !presetUrls.has(av.model_url))
      .map((av) => {
        const unlocked =
          av.tier === 'basic' ||
          shopState.ownedItemIds.includes(av.id) ||
          Boolean(av.is_unlocked && av.model_url);
        return {
          key: `teacher:${av.id}`,
          name: av.name,
          subtitle:
            av.subtitle ||
            (av.tier === 'basic' ? 'Đồ cơ bản lớp học' : 'Trang phục VIP · Mở bán tại Shop'),
          modelUrl: unlocked ? av.model_url : null,
          themeColor: av.theme_color || AUDITION_THEME.targetKey,
          tier: av.tier,
          priceCoins: av.price_coins,
          unlocked,
          previewImageUrl:
            av.model_url && avatarSnapshots[av.model_url]
              ? avatarSnapshots[av.model_url]
              : '',
          shopTab: 'characters',
          outfitTint: null,
          isTeacherAsset: true,
        };
      });

    return [...builtins, ...extras];
  }, [avatarSnapshots, shopState.ownedItemIds, teacherAvatars]);

  const activePlayerAvatar = useMemo<StudentAvatarOption>(
    () =>
      avatarCatalog.find((a) => a.key === selectedAvatarKey && a.unlocked && a.modelUrl) ??
      avatarCatalog.find((a) => a.unlocked && a.modelUrl) ?? {
        key: AUDITION_AVATAR_PRESETS[0].id,
        name: AUDITION_AVATAR_PRESETS[0].name,
        subtitle: AUDITION_AVATAR_PRESETS[0].subtitle,
        modelUrl: AUDITION_AVATAR_PRESETS[0].modelUrl,
        themeColor: AUDITION_AVATAR_PRESETS[0].themeColor,
        tier: AUDITION_AVATAR_PRESETS[0].tier,
        priceCoins: AUDITION_AVATAR_PRESETS[0].priceCoins,
        unlocked: true,
        previewImageUrl: AUDITION_AVATAR_PRESETS[0].previewImageUrl,
        shopTab: AUDITION_AVATAR_PRESETS[0].shopTab,
        outfitTint: AUDITION_AVATAR_PRESETS[0].outfitTint ?? null,
      },
    [avatarCatalog, selectedAvatarKey]
  );

  const previewShopItem = useMemo(
    () => (phase === 'setup' ? getAuditionShopItemById(shopPreviewItemId) : null),
    [phase, shopPreviewItemId]
  );

  const allShopEntries = useMemo<ShopDisplayEntry[]>(() => {
    const shibuDefault = avatarCatalog.find((a) => a.key === 'shibu') ?? null;
    const shibuCasual = avatarCatalog.find((a) => a.key === 'shibu_casual') ?? null;

    const characterEntries: ShopDisplayEntry[] = avatarCatalog
      .filter((a) => a.shopTab === 'characters')
      .map((preset) => {
        const shopItem = getAuditionShopItemById(`avatar_${preset.key}`);
        const equipped = activePlayerAvatar.key === preset.key && preset.unlocked;
        return {
          key: shopItem?.id ?? preset.key,
          tab: 'characters',
          name: preset.name,
          subtitle: preset.subtitle,
          previewImageUrl: preset.previewImageUrl,
          themeColor: preset.themeColor,
          priceCoins: preset.priceCoins,
          rarity: shopItem?.rarity ?? (preset.tier === 'basic' ? 'basic' : 'legendary'),
          cameraFocus: 'full',
          slotLabel: 'Nhân vật',
          unlocked: preset.unlocked,
          owned: preset.unlocked,
          equipped,
          shopItem,
          avatarOption: preset,
        };
      });

    const outfitEntries: ShopDisplayEntry[] = [
      ...(shibuDefault
        ? [
            {
              key: 'outfit_shibu_white',
              tab: 'outfits' as const,
              name: 'Bộ Áo Trắng Học Đường',
              subtitle: 'Trang phục mặc định · Miễn phí',
              previewImageUrl: shibuDefault.previewImageUrl,
              themeColor: shibuDefault.themeColor,
              priceCoins: 0,
              rarity: 'basic' as const,
              cameraFocus: 'full' as const,
              slotLabel: 'Trang phục',
              unlocked: true,
              owned: true,
              equipped: activePlayerAvatar.key === 'shibu',
              shopItem: null,
              avatarOption: shibuDefault,
            },
          ]
        : []),
      ...(shibuCasual
        ? [
            {
              key: 'outfit_shibu_casual',
              tab: 'outfits' as const,
              name: 'Bộ Xám Xanh Thường Ngày',
              subtitle: 'Tông xanh trầm thanh lịch · Miễn phí',
              previewImageUrl: shibuCasual.previewImageUrl,
              themeColor: shibuCasual.themeColor,
              priceCoins: 0,
              rarity: 'basic' as const,
              cameraFocus: 'full' as const,
              slotLabel: 'Trang phục',
              unlocked: true,
              owned: true,
              equipped: activePlayerAvatar.key === 'shibu_casual',
              shopItem: null,
              avatarOption: shibuCasual,
            },
          ]
        : []),
    ];

    const accessoryAndEffectEntries: ShopDisplayEntry[] = AUDITION_SHOP_CATALOG.filter(
      (i) => i.category === 'accessory'
    ).map((item) => {
      const owned = shopState.ownedItemIds.includes(item.id);
      const equipped = Boolean(
        item.accessorySlot && shopState.equippedAccessories[item.accessorySlot] === item.id
      );
      const slotLabel =
        item.accessorySlot === 'head'
          ? 'Đầu'
          : item.accessorySlot === 'back'
            ? 'Lưng'
            : item.accessorySlot === 'hand'
              ? 'Tay'
              : 'Hào quang';
      return {
        key: item.id,
        tab: item.shopTab,
        name: item.name,
        subtitle: item.subtitle,
        previewImageUrl: item.previewImageUrl,
        themeColor: item.themeColor,
        priceCoins: item.priceCoins,
        rarity: item.rarity,
        cameraFocus: item.cameraFocus,
        slotLabel,
        unlocked: owned,
        owned,
        equipped,
        shopItem: item,
        avatarOption: null,
      };
    });

    return [...characterEntries, ...outfitEntries, ...accessoryAndEffectEntries];
  }, [activePlayerAvatar.key, avatarCatalog, shopState.equippedAccessories, shopState.ownedItemIds]);

  const currentTabEntries = useMemo(
    () => allShopEntries.filter((e) => e.tab === shopCategory),
    [allShopEntries, shopCategory]
  );

  const selectedShopEntry = useMemo(
    () =>
      allShopEntries.find((e) => e.key === selectedShopEntryKey) ??
      currentTabEntries[0] ??
      allShopEntries[0] ??
      null,
    [allShopEntries, currentTabEntries, selectedShopEntryKey]
  );

  const activeShopCameraFocus: AuditionShopCameraFocus =
    shopCameraFocusOverride ??
    selectedShopEntry?.cameraFocus ??
    getShopCameraFocusForItem(previewShopItem);

  const handleSelectShopEntry = useCallback((entry: ShopDisplayEntry) => {
    setSelectedShopEntryKey(entry.key);
    setShopCameraFocusOverride(null);
    setShopOrbitYaw(0);
    setShopZoomFactor(1);
    setShopFeedback(null);
    setShopLockHint(null);
    if (entry.shopItem && !entry.owned) {
      setShopPreviewItemId(entry.shopItem.id);
    } else if (entry.avatarOption && !entry.unlocked) {
      setShopPreviewItemId(null);
      setShopLockHint(
        `"${entry.name}" là nhân vật lớp học (${entry.priceCoins.toLocaleString('vi-VN')} ★) — liên hệ Giáo viên để mở khóa!`
      );
    } else {
      setShopPreviewItemId(null);
    }
  }, []);

  const handleSwitchShopTab = useCallback(
    (nextTab: AuditionShopTab) => {
      setShopCategory(nextTab);
      setShopCameraFocusOverride(null);
      setShopOrbitYaw(0);
      setShopZoomFactor(1);
      setShopFeedback(null);
      setShopLockHint(null);
      const firstInTab = allShopEntries.find((e) => e.tab === nextTab) ?? null;
      setSelectedShopEntryKey(firstInTab?.key ?? null);
      if (firstInTab?.shopItem && !firstInTab.owned) {
        setShopPreviewItemId(firstInTab.shopItem.id);
      } else {
        setShopPreviewItemId(null);
      }
    },
    [allShopEntries]
  );

  const handleShopOrbitDelta = useCallback(
    (delta: { yawDelta?: number; zoomDelta?: number }) => {
      if (delta.yawDelta) {
        setShopOrbitYaw((y) => y + (delta.yawDelta as number));
      }
      if (delta.zoomDelta) {
        setShopZoomFactor((z) =>
          Math.max(0.65, Math.min(1.45, z + (delta.zoomDelta as number)))
        );
      }
    },
    []
  );

  const handleCloseShop = useCallback(() => {
    setShopOpen(false);
    setShopPreviewItemId(null);
    setShopOrbitYaw(0);
    setShopZoomFactor(1);
    setShopCameraFocusOverride(null);
    setShopDancePreview(false);
    setShopFeedback(null);
    setShopLockHint(null);
  }, []);

  useEffect(() => {
    if (phase !== 'setup' || !shopOpen) return;
    const onShopKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseShop();
      }
    };
    window.addEventListener('keydown', onShopKeyDown);
    return () => window.removeEventListener('keydown', onShopKeyDown);
  }, [handleCloseShop, phase, shopOpen]);

  const activePlayerAccessories = useMemo<AuditionShopItem[]>(
    () =>
      resolveEquippedShopAccessories({
        equipped: shopState.equippedAccessories,
        ownedItemIds: shopState.ownedItemIds,
        previewItemId: phase === 'setup' && shopOpen ? shopPreviewItemId : null,
      }),
    [phase, shopOpen, shopPreviewItemId, shopState.equippedAccessories, shopState.ownedItemIds]
  );

  const rivalAvatar = useMemo(
    () =>
      battleMode === 'solo' || !rivalProfile
        ? null
        : pickRivalAvatarPreset(activePlayerAvatar.key, battleMode),
    [activePlayerAvatar.key, battleMode, rivalProfile]
  );
  const previewAvatarOption =
    phase === 'setup' &&
    shopOpen &&
    (selectedShopEntry?.tab === 'characters' || selectedShopEntry?.tab === 'outfits') &&
    selectedShopEntry.avatarOption?.modelUrl
      ? selectedShopEntry.avatarOption
      : null;
  const activePlayerAvatarUrl =
    phase === 'setup' && shopOpen && previewShopItem?.category === 'avatar'
      ? previewShopItem.assetUrl
      : previewAvatarOption?.modelUrl ??
        activePlayerAvatar.modelUrl ??
        AUDITION_AVATAR_PRESETS[0].modelUrl;
  const activePlayerOutfitTint =
    phase === 'setup' && shopOpen && previewShopItem?.category === 'avatar'
      ? null
      : previewAvatarOption
        ? previewAvatarOption.outfitTint ?? null
        : activePlayerAvatar.outfitTint ?? null;
  const activeRivalAvatarUrl = rivalAvatar?.modelUrl ?? null;

  const handleBuyShopItem = useCallback(
    async (item: AuditionShopItem) => {
      if (shopBusyItemId) return;
      setShopFeedback(null);
      setShopBusyItemId(item.id);
      try {
        const res = await dataService.purchaseAuditionShopItem(item.id, pin);
        const nextAccessories =
          item.category === 'accessory' && item.accessorySlot
            ? { ...res.wallet.equippedAccessories, [item.accessorySlot]: item.id }
            : res.wallet.equippedAccessories;
        const nextAvatarId =
          item.category === 'avatar' ? item.id : res.wallet.equippedAvatarId;

        const equippedWallet = await dataService.equipAuditionShopItems(
          {
            equippedAvatarId: nextAvatarId,
            equippedAccessories: nextAccessories,
          },
          pin
        );
        setShopState(equippedWallet);
        if (item.category === 'avatar' && item.avatarPresetId) {
          setSelectedAvatarKey(item.avatarPresetId);
        }
        setShopPreviewItemId(null);
        setShopFeedback({
          text: res.alreadyOwned
            ? `Đã trang bị "${item.name}"!`
            : `Đã mua & trang bị "${item.name}" (-${res.pricePaid.toLocaleString('vi-VN')} ★)!`,
          tone: 'ok',
        });
      } catch (err) {
        setShopFeedback({
          text: err instanceof Error ? err.message : 'Không thể mua vật phẩm lúc này.',
          tone: 'err',
        });
      } finally {
        setShopBusyItemId(null);
      }
    },
    [pin, shopBusyItemId]
  );

  const handleEquipAvatarOption = useCallback(
    async (option: StudentAvatarOption, shopItem: AuditionShopItem | null) => {
      if (shopBusyItemId) return;
      if (!option.unlocked || !option.modelUrl) {
        setShopFeedback({
          text: `Bạn chưa mở khóa "${option.name}".`,
          tone: 'err',
        });
        return;
      }

      const prevKey = selectedAvatarKey;
      const busyKey = shopItem?.id ?? option.key;
      const nextAvatarId = shopItem
        ? shopItem.id
        : option.key === 'shibu'
          ? null
          : option.key;

      setShopFeedback(null);
      setShopBusyItemId(busyKey);
      setSelectedAvatarKey(option.key);
      try {
        const updated = await dataService.equipAuditionShopItems(
          {
            equippedAvatarId: nextAvatarId,
            equippedAccessories: shopState.equippedAccessories,
          },
          pin
        );
        setShopState(updated);
        setShopPreviewItemId(null);
        setShopFeedback({
          text: `Đã đổi sang "${option.name}"!`,
          tone: 'ok',
        });
      } catch (err) {
        setSelectedAvatarKey(prevKey);
        setShopFeedback({
          text: err instanceof Error ? err.message : 'Không thể đổi nhân vật lúc này.',
          tone: 'err',
        });
      } finally {
        setShopBusyItemId(null);
      }
    },
    [pin, selectedAvatarKey, shopBusyItemId, shopState.equippedAccessories]
  );

  const handleToggleEquipShopItem = useCallback(
    async (item: AuditionShopItem) => {
      if (shopBusyItemId) return;
      setShopFeedback(null);
      setShopBusyItemId(item.id);
      const prevKey = selectedAvatarKey;
      try {
        let nextAvatarId = shopState.equippedAvatarId;
        const nextAccessories = { ...shopState.equippedAccessories };

        if (item.category === 'avatar') {
          const isEquipped = activePlayerAvatar.key === item.avatarPresetId;
          nextAvatarId = isEquipped ? null : item.id;
          setSelectedAvatarKey(isEquipped ? AUDITION_AVATAR_PRESETS[0].id : item.avatarPresetId ?? AUDITION_AVATAR_PRESETS[0].id);
        } else if (item.accessorySlot) {
          const currentlyEquipped = shopState.equippedAccessories[item.accessorySlot] === item.id;
          nextAccessories[item.accessorySlot] = currentlyEquipped ? null : item.id;
        }

        const updated = await dataService.equipAuditionShopItems(
          {
            equippedAvatarId: nextAvatarId,
            equippedAccessories: nextAccessories,
          },
          pin
        );
        setShopState(updated);
        setShopPreviewItemId(null);
      } catch (err) {
        if (item.category === 'avatar') {
          setSelectedAvatarKey(prevKey);
        }
        setShopFeedback({
          text: err instanceof Error ? err.message : 'Không thể đổi trang bị lúc này.',
          tone: 'err',
        });
      } finally {
        setShopBusyItemId(null);
      }
    },
    [activePlayerAvatar.key, pin, selectedAvatarKey, shopBusyItemId, shopState.equippedAccessories, shopState.equippedAvatarId]
  );

  return { activePlayerAvatarUrl, activePlayerOutfitTint, activePlayerAccessories, activeRivalAvatarUrl,
    rivalAvatar, activeShopCameraFocus, handleShopOrbitDelta, handleCloseShop, allShopEntries,
    activePlayerAvatar, selectedShopEntry, handleSwitchShopTab, currentTabEntries,
    handleSelectShopEntry, previewShopItem, handleBuyShopItem, handleEquipAvatarOption,
    handleToggleEquipShopItem };
}
