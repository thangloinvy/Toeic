import type { ShopDisplayEntry, StudentAvatarOption } from './useAuditionShop';
import React from 'react';
import { ArrowLeft, Check, Coins, Gamepad2, Lock, ShoppingBag } from 'lucide-react';
import { VocabStarsDailyBar } from '../../VocabStarsDailyBar';
import { type AuditionShopItem, type AuditionShopTab, type StudentAuditionShopState } from '../../../../utils/auditionShopCatalog';

interface AuditionShopPanelProps {
  handleCloseShop: () => void;
  shopState: StudentAuditionShopState;
  shopCategory: AuditionShopTab;
  handleSwitchShopTab: (nextTab: AuditionShopTab) => void;
  shopFeedback: { text: string; tone: "ok" | "err"; } | null;
  shopLockHint: string | null;
  currentTabEntries: ShopDisplayEntry[];
  selectedShopEntry: ShopDisplayEntry;
  handleSelectShopEntry: (entry: ShopDisplayEntry) => void;
  previewShopItem: AuditionShopItem | null;
  setShopPreviewItemId: React.Dispatch<React.SetStateAction<string | null>>;
  shopBusyItemId: string | null;
  handleBuyShopItem: (item: AuditionShopItem) => Promise<void>;
  setShopLockHint: React.Dispatch<React.SetStateAction<string | null>>;
  handleEquipAvatarOption: (option: StudentAvatarOption, shopItem: AuditionShopItem | null) => Promise<void>;
  handleToggleEquipShopItem: (item: AuditionShopItem) => Promise<void>;
  musicLoadFraction: number | null;
  handleStartGame: () => Promise<void>;
}

export function AuditionShopPanel({ handleCloseShop, shopState, shopCategory, handleSwitchShopTab, shopFeedback, shopLockHint,
  currentTabEntries, selectedShopEntry, handleSelectShopEntry, previewShopItem, setShopPreviewItemId,
  shopBusyItemId, handleBuyShopItem, setShopLockHint, handleEquipAvatarOption,
  handleToggleEquipShopItem, musicLoadFraction, handleStartGame }: AuditionShopPanelProps) {
  return (
    <div
      data-audition-shop-panel="true"
      className="flex flex-col flex-1 min-h-0"
    >
      <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 pt-3 pb-2 border-b border-white/[0.08]">
        <h3 className="text-sm font-black text-white flex items-center gap-1.5">
          <ShoppingBag className="w-4 h-4 text-[var(--fc-audition-perfect)]" />
          <span>Tủ đồ &amp; Cửa hàng</span>
        </h3>
        <button
          type="button"
          data-audition-shop-back="true"
          onClick={handleCloseShop}
          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-extrabold text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay lại sảnh chính</span>
        </button>
      </div>

      {/* 4 Category Tabs: Nhân vật / Trang phục / Phụ kiện / Hiệu ứng */}
      <div className="shrink-0 px-3 pt-2.5 space-y-2">
        <VocabStarsDailyBar state={shopState} theme="dark" compact />
        <div
          data-audition-shop-tabs="true"
          className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-1"
        >
          {(
            [
              { id: 'characters', label: 'Nhân vật' },
              { id: 'outfits', label: 'Trang phục' },
              { id: 'accessories', label: 'Phụ kiện' },
              { id: 'effects', label: 'Hiệu ứng' },
            ] as const
          ).map((tab) => {
            const activeTab = shopCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSwitchShopTab(tab.id)}
                className={`py-1.5 px-1 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap ${
                  activeTab
                    ? 'bg-[var(--fc-audition-primary)] text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Visual 2-Column Preview Card Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2">
        {shopFeedback ? (
          <div
            className={`rounded-xl px-3 py-1.5 text-xs font-bold border ${
              shopFeedback.tone === 'ok'
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                : 'bg-[var(--fc-audition-error)]/15 border-[var(--fc-audition-error)]/45 text-[var(--fc-audition-error-soft)]'
            }`}
          >
            {shopFeedback.text}
          </div>
        ) : null}

        {shopLockHint ? (
          <div className="rounded-xl px-3 py-1.5 text-xs font-bold border bg-[var(--fc-audition-perfect)]/14 border-[var(--fc-audition-perfect)]/40 text-[var(--fc-audition-perfect-soft)]">
            {shopLockHint}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          {currentTabEntries.map((entry) => {
            const isSelected = selectedShopEntry?.key === entry.key;
            const canAfford = shopState.coinsBalance >= entry.priceCoins;
            const rarityBorder =
              entry.rarity === 'legendary'
                ? 'from-[var(--fc-audition-primary)]/25 via-transparent to-[var(--fc-audition-perfect)]/15'
                : entry.rarity === 'epic'
                  ? 'from-[var(--fc-audition-primary)]/20 via-transparent to-[var(--fc-audition-key)]/15'
                  : 'from-[var(--fc-audition-surface-2)] via-transparent to-[var(--fc-audition-primary)]/10';
            return (
              <button
                key={entry.key}
                type="button"
                onClick={() => handleSelectShopEntry(entry)}
                data-shop-card-selected={isSelected ? 'true' : 'false'}
                className={`group text-left rounded-2xl border overflow-hidden transition-all flex flex-col ${
                  isSelected
                    ? 'border-[var(--fc-audition-primary)] ring-1 ring-[var(--fc-audition-primary)]/60 bg-[var(--fc-audition-primary)]/14'
                    : entry.equipped
                      ? 'border-emerald-400/50 bg-emerald-500/10 hover:border-emerald-300'
                      : 'border-white/[0.08] bg-[var(--fc-audition-surface-2)]/55 hover:border-white/25'
                }`}
              >
                <div className={`relative h-32 sm:h-36 w-full overflow-hidden bg-[var(--fc-audition-bg)] bg-gradient-to-b ${rarityBorder}`}>
                  {entry.previewImageUrl ? (
                    <img
                      src={entry.previewImageUrl}
                      alt={entry.name}
                      loading="lazy"
                      className="w-full h-full object-contain object-center p-1 transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div
                      data-audition-avatar-monogram="true"
                      className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-2 text-center"
                      style={{
                        background: `radial-gradient(circle at 50% 42%, ${entry.themeColor}38, transparent 70%)`,
                      }}
                    >
                      <div
                        className="w-14 h-14 rounded-2xl border-2 flex items-center justify-center text-2xl font-black text-white shadow-lg"
                        style={{
                          borderColor: entry.themeColor,
                          backgroundColor: `${entry.themeColor}24`,
                        }}
                      >
                        {entry.name.trim().charAt(0).toUpperCase() || '?'}
                      </div>
                      <span className="text-xs font-bold text-slate-200">
                        {entry.unlocked ? 'Bấm để xem 3D' : 'Mẫu 3D riêng'}
                      </span>
                    </div>
                  )}
                  {entry.avatarOption?.isTeacherAsset && entry.previewImageUrl ? (
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-[var(--fc-audition-bg)]/85 border border-white/15 text-xs font-bold text-slate-200">
                      Xem 3D
                    </span>
                  ) : null}
                  <span
                    className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md text-xs font-black uppercase tracking-wide ${
                      entry.equipped
                        ? 'bg-emerald-400 text-[var(--fc-audition-bg)]'
                        : entry.owned
                          ? entry.priceCoins === 0
                            ? 'bg-[var(--fc-audition-key)]/90 text-[var(--fc-audition-bg)]'
                            : 'bg-[var(--fc-audition-primary)] text-white'
                          : entry.rarity === 'legendary'
                            ? 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)]'
                            : 'bg-[var(--fc-audition-bg)]/80 text-[var(--fc-audition-perfect)] border border-white/[0.10]'
                    }`}
                  >
                    {entry.equipped
                      ? 'Đang dùng'
                      : entry.owned
                        ? entry.priceCoins === 0
                          ? 'Miễn phí'
                          : 'Đã có'
                        : entry.rarity === 'legendary'
                          ? 'VIP'
                          : entry.slotLabel}
                  </span>
                </div>
                <div className="p-2 space-y-0.5">
                  <div className="text-xs font-extrabold text-white truncate">
                    {entry.name}
                  </div>
                  <div className="text-xs font-bold truncate audition-num">
                    {entry.equipped ? (
                      <span className="text-emerald-300 inline-flex items-center gap-0.5">
                        <Check className="w-3 h-3" /> Đang trang bị
                      </span>
                    ) : entry.owned ? (
                      <span className="text-slate-300">
                        {entry.priceCoins === 0 ? 'Sẵn sàng dùng' : 'Đã sở hữu'}
                      </span>
                    ) : (
                      <span className={canAfford ? 'text-[var(--fc-audition-perfect)]' : 'text-[var(--fc-audition-error)]'}>
                        {entry.priceCoins.toLocaleString('vi-VN')} ★
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pinned Selected-Item Footer: THE ONLY Highlighted Buy / Equip CTA */}
      <div
        data-audition-selected-footer="true"
        className="shrink-0 border-t border-white/[0.08] bg-[var(--fc-audition-bg)]/90 p-3 space-y-2"
      >
        {selectedShopEntry ? (
          <div className="flex items-center gap-2.5">
            {selectedShopEntry.previewImageUrl ? (
              <img
                src={selectedShopEntry.previewImageUrl}
                alt={selectedShopEntry.name}
                className="w-12 h-12 rounded-xl object-contain bg-[var(--fc-audition-bg)] border border-white/[0.12] shrink-0"
              />
            ) : (
              <div
                className="w-12 h-12 rounded-xl border-2 flex items-center justify-center text-lg font-black text-white shrink-0"
                style={{
                  borderColor: selectedShopEntry.themeColor,
                  backgroundColor: `${selectedShopEntry.themeColor}28`,
                }}
              >
                {selectedShopEntry.name.trim().charAt(0).toUpperCase() || '?'}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-black text-white truncate">
                {selectedShopEntry.name}
              </div>
              <div className="text-xs text-slate-300 truncate">
                {selectedShopEntry.subtitle}
              </div>
            </div>
            {previewShopItem && selectedShopEntry.shopItem?.id === previewShopItem.id && !selectedShopEntry.owned ? (
              <button
                type="button"
                onClick={() => setShopPreviewItemId(null)}
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200 shrink-0"
              >
                Bỏ thử
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          {selectedShopEntry ? (
            !selectedShopEntry.owned && selectedShopEntry.shopItem ? (
              (() => {
                const targetItem = selectedShopEntry.shopItem;
                const canAfford = shopState.coinsBalance >= targetItem.priceCoins;
                const shortfall = Math.max(0, targetItem.priceCoins - shopState.coinsBalance);
                const busy = shopBusyItemId === targetItem.id;
                return (
                  <button
                    type="button"
                    data-audition-selected-buy="true"
                    disabled={!canAfford || busy}
                    onClick={() => void handleBuyShopItem(targetItem)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-black audition-num transition-all disabled:opacity-55 ${
                      canAfford
                        ? 'bg-[var(--fc-audition-perfect)] hover:bg-[var(--fc-audition-perfect-soft)] text-[var(--fc-audition-bg)]'
                        : 'bg-[var(--fc-audition-surface-2)] border border-white/[0.10] text-slate-300'
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span className="truncate">
                      {busy
                        ? 'Đang mua...'
                        : canAfford
                          ? `Mua & Đeo · ${targetItem.priceCoins.toLocaleString('vi-VN')} ★`
                          : `Cần thêm ${shortfall.toLocaleString('vi-VN')} ★ (${targetItem.priceCoins.toLocaleString('vi-VN')} ★)`}
                    </span>
                  </button>
                );
              })()
            ) : !selectedShopEntry.unlocked ? (
              <button
                type="button"
                data-audition-selected-buy="true"
                disabled
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[var(--fc-audition-perfect)]/14 border border-[var(--fc-audition-perfect)]/35 text-xs font-bold text-[var(--fc-audition-perfect-soft)] opacity-85"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Khóa · Liên hệ Giáo viên</span>
              </button>
            ) : (
              <button
                type="button"
                data-audition-selected-buy="true"
                disabled={Boolean(
                  shopBusyItemId &&
                    (shopBusyItemId === selectedShopEntry.shopItem?.id ||
                      shopBusyItemId === selectedShopEntry.avatarOption?.key)
                )}
                onClick={() => {
                  setShopLockHint(null);
                  setShopPreviewItemId(null);
                  if (selectedShopEntry.avatarOption) {
                    if (selectedShopEntry.equipped) return;
                    void handleEquipAvatarOption(
                      selectedShopEntry.avatarOption,
                      selectedShopEntry.shopItem
                    );
                  } else if (selectedShopEntry.shopItem) {
                    void handleToggleEquipShopItem(selectedShopEntry.shopItem);
                  }
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-black transition-all disabled:opacity-65 ${
                  selectedShopEntry.equipped && selectedShopEntry.shopItem?.category !== 'accessory'
                    ? 'bg-emerald-400/18 border border-emerald-400/45 text-emerald-200'
                    : selectedShopEntry.equipped
                      ? 'bg-[var(--fc-audition-surface-2)] hover:bg-[var(--fc-audition-surface-hover)] text-white border border-white/[0.12]'
                      : 'bg-[var(--fc-audition-key)] hover:bg-[var(--fc-audition-key)] text-[var(--fc-audition-bg)]'
                }`}
              >
                {shopBusyItemId &&
                (shopBusyItemId === selectedShopEntry.shopItem?.id ||
                  shopBusyItemId === selectedShopEntry.avatarOption?.key)
                  ? 'Đang đổi...'
                  : selectedShopEntry.equipped && selectedShopEntry.shopItem?.category !== 'accessory'
                    ? 'Đang mặc ✓'
                    : selectedShopEntry.equipped
                      ? 'Tháo ra'
                      : selectedShopEntry.tab === 'characters'
                        ? 'Chọn nhân vật'
                        : selectedShopEntry.tab === 'outfits'
                          ? 'Mặc bộ này'
                          : 'Đeo ngay'}
              </button>
            )
          ) : null}

          <button
            type="button"
            data-audition-play-now="true"
            disabled={musicLoadFraction !== null}
            onClick={() => void handleStartGame()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--fc-audition-primary)] hover:bg-[var(--fc-audition-primary-deep)] text-white text-xs font-black transition-colors shrink-0 disabled:opacity-70"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span className="audition-num">
              {musicLoadFraction !== null ? `${Math.round(musicLoadFraction * 100)}%` : 'CHƠI NGAY'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
