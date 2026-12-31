import type { ShopDisplayEntry, StudentAvatarOption } from './useAuditionShop';
import React from 'react';
import {
  ArrowLeft,
  Award,
  Coins,
  Focus,
  LogOut,
  Maximize2,
  Minimize2,
  Music2,
  RotateCcw,
  RotateCw,
  Settings,
  ShoppingBag,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { type AuditionDanceState } from '../../../../utils/vocabAuditionEngine';
import { type AuditionShopCameraFocus, type AuditionShopTab, type StudentAuditionShopState } from '../../../../utils/auditionShopCatalog';
import { AUDITION_THEME } from '../../../../utils/auditionThemeTokens';

interface AuditionLobbyStageProps {
  shopOpen: boolean;
  setLobbySlot: React.Dispatch<React.SetStateAction<HTMLDivElement | null>>;
  handleCloseShop: () => void;
  shopState: StudentAuditionShopState;
  bestScore: number | null | undefined;
  setShopOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShopFeedback: React.Dispatch<React.SetStateAction<{ text: string; tone: "ok" | "err"; } | null>>;
  setShopLockHint: React.Dispatch<React.SetStateAction<string | null>>;
  setShopOrbitYaw: React.Dispatch<React.SetStateAction<number>>;
  setShopZoomFactor: React.Dispatch<React.SetStateAction<number>>;
  setShopCameraFocusOverride: React.Dispatch<React.SetStateAction<AuditionShopCameraFocus | null>>;
  setShopDancePreview: React.Dispatch<React.SetStateAction<boolean>>;
  allShopEntries: ShopDisplayEntry[];
  shopCategory: AuditionShopTab;
  setSelectedShopEntryKey: React.Dispatch<React.SetStateAction<string | null>>;
  setShopPreviewItemId: React.Dispatch<React.SetStateAction<string | null>>;
  setShopCategory: React.Dispatch<React.SetStateAction<AuditionShopTab>>;
  activePlayerAvatar: StudentAvatarOption;
  setLobbySettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toggleFullscreen: () => void;
  isFullscreen: boolean;
  handleExitGame: () => void;
  activeShopCameraFocus: AuditionShopCameraFocus;
  handleShopOrbitDelta: (delta: { yawDelta?: number | undefined; zoomDelta?: number | undefined; }) => void;
  selectedShopEntry: ShopDisplayEntry;
  setAllowDanceOverride: React.Dispatch<React.SetStateAction<boolean>>;
  shopDancePreview: boolean;
  setLobbyPreviewState: React.Dispatch<React.SetStateAction<AuditionDanceState>>;
  lobbyPreviewState: AuditionDanceState;
  appReduceMotion: boolean;
  allowDanceOverride: boolean;
}

export function AuditionLobbyStage({ shopOpen, setLobbySlot, handleCloseShop, shopState, bestScore, setShopOpen, setShopFeedback,
  setShopLockHint, setShopOrbitYaw, setShopZoomFactor, setShopCameraFocusOverride,
  setShopDancePreview, allShopEntries, shopCategory, setSelectedShopEntryKey, setShopPreviewItemId,
  setShopCategory, activePlayerAvatar, setLobbySettingsOpen, toggleFullscreen, isFullscreen,
  handleExitGame, activeShopCameraFocus, handleShopOrbitDelta, selectedShopEntry,
  setAllowDanceOverride, shopDancePreview, setLobbyPreviewState, lobbyPreviewState, appReduceMotion,
  allowDanceOverride }: AuditionLobbyStageProps) {
  return (
    <div
      className={`bg-[var(--fc-audition-bg)] min-h-0 ${
        shopOpen
          ? 'sticky top-0 z-20 h-[270px] sm:h-[310px] md:static md:h-full'
          : 'relative h-[300px] sm:h-[360px] lg:h-full'
      }`}
    >
      <div ref={setLobbySlot} className="w-full h-full" data-audition-stage-slot="lobby" />

      {/* Top-Left Minimal Brand, Back Button (in Shop) & Star Balance */}
      <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          {shopOpen ? (
            <button
              type="button"
              data-audition-shop-stage-back="true"
              onClick={handleCloseShop}
              aria-label="Quay lại sảnh chính"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/88 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/25 text-xs font-extrabold text-white shadow-lg transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Sảnh chính</span>
            </button>
          ) : null}
          <div className="inline-flex items-center gap-2 rounded-2xl bg-[var(--fc-audition-bg)]/78 backdrop-blur-md border border-white/[0.09] px-3 py-1.5">
            <Music2 className="w-4 h-4 shrink-0" style={{ color: AUDITION_THEME.primary }} />
            <div className="leading-none">
              <div className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Fluency Coach
              </div>
              <div className="text-xs sm:text-sm font-black tracking-tight text-white">
                {shopOpen ? 'Phòng thử đồ' : 'Vocab Audition 3D'}
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-[var(--fc-audition-perfect)]/14 backdrop-blur-md border border-[var(--fc-audition-perfect)]/40 px-2.5 py-1.5 text-xs font-bold text-[var(--fc-audition-perfect)] inline-flex items-center gap-1 audition-num">
            <Coins className="w-3.5 h-3.5 text-[var(--fc-audition-perfect)]" />
            <span>{shopState.coinsBalance.toLocaleString('vi-VN')} ★</span>
          </div>
          {!shopOpen && bestScore != null && bestScore > 0 ? (
            <div className="hidden sm:inline-flex items-center gap-1 rounded-xl bg-[var(--fc-audition-bg)]/78 backdrop-blur-md border border-white/[0.09] px-2.5 py-1.5 text-xs font-bold text-[var(--fc-audition-perfect)] audition-num">
              <Award className="w-3.5 h-3.5 text-[var(--fc-audition-perfect)]" />
              <span>{bestScore.toLocaleString('vi-VN')} đ</span>
            </div>
          ) : null}
        </div>

        {/* Top-Right Action Strip */}
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            data-audition-shop-toggle="true"
            onClick={() => {
              if (shopOpen) {
                handleCloseShop();
                return;
              }
              setShopOpen(true);
              setShopFeedback(null);
              setShopLockHint(null);
              setShopOrbitYaw(0);
              setShopZoomFactor(1);
              setShopCameraFocusOverride(null);
              setShopDancePreview(false);
              const firstInTab =
                allShopEntries.find((e) => e.tab === shopCategory) ?? allShopEntries[0] ?? null;
              setSelectedShopEntryKey(firstInTab?.key ?? null);
              setShopPreviewItemId(
                firstInTab?.shopItem && !firstInTab.owned ? firstInTab.shopItem.id : null
              );
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-extrabold transition-colors backdrop-blur-md ${
              shopOpen
                ? 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] border-[var(--fc-audition-perfect)]'
                : 'bg-[var(--fc-audition-primary)]/22 hover:bg-[var(--fc-audition-primary)]/35 border-[var(--fc-audition-primary)]/45 text-[var(--fc-audition-primary-soft)]'
            }`}
          >
            {shopOpen ? (
              <>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Đóng Tủ đồ</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Tủ đồ &amp; Shop</span>
              </>
            )}
          </button>

          {!shopOpen ? (
            <button
              type="button"
              data-audition-character-shortcut="true"
              onClick={() => {
                setShopOpen(true);
                setShopCategory('characters');
                setShopFeedback(null);
                setShopLockHint(null);
                setShopOrbitYaw(0);
                setShopZoomFactor(1);
                setShopCameraFocusOverride(null);
                setShopDancePreview(false);
                const currentCharEntry =
                  allShopEntries.find(
                    (e) =>
                      e.tab === 'characters' &&
                      e.avatarOption?.key === activePlayerAvatar.key
                  ) ??
                  allShopEntries.find((e) => e.tab === 'characters') ??
                  null;
                setSelectedShopEntryKey(currentCharEntry?.key ?? null);
                setShopPreviewItemId(
                  currentCharEntry?.shopItem && !currentCharEntry.owned
                    ? currentCharEntry.shopItem.id
                    : null
                );
              }}
              aria-label="Đổi nhân vật"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/[0.10] text-xs font-bold text-slate-200 hover:text-white transition-colors"
            >
              <span className="truncate max-w-[110px] sm:max-w-[140px]">
                {activePlayerAvatar.name.split(' · ')[0]}
              </span>
            </button>
          ) : null}

          {!shopOpen ? (
            <button
              type="button"
              data-audition-lobby-settings-toggle="true"
              onClick={() => setLobbySettingsOpen(true)}
              aria-label="Cài đặt âm thanh & đồ họa"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/[0.10] text-xs font-bold text-slate-200 hover:text-white transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cài đặt</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/[0.10] text-xs font-bold text-slate-200 hover:text-white transition-colors"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Thu nhỏ</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Toàn màn hình</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExitGame}
            aria-label="Thoát về Kho Game"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-error)]/20 backdrop-blur-md border border-white/[0.10] hover:border-[var(--fc-audition-error)]/50 text-xs font-bold text-slate-200 hover:text-[var(--fc-audition-error-soft)] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Thoát</span>
          </button>
        </div>
      </div>

      {/* Bottom Bar: Turntable Rotate/Zoom Controls in Shop, Pose Pills in Lobby */}
      {shopOpen ? (
        <div
          data-audition-shop-controls="true"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1 rounded-2xl bg-[var(--fc-audition-bg)]/80 backdrop-blur-md border border-white/[0.09] px-2 py-1.5 max-w-[calc(100%-1.5rem)]"
        >
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--fc-audition-primary)]/22 border border-[var(--fc-audition-primary)]/40 text-xs font-bold text-[var(--fc-audition-primary-soft)]">
            {activeShopCameraFocus === 'head'
              ? 'Cận cảnh: Đầu'
              : activeShopCameraFocus === 'aura'
                ? 'Cận cảnh: Hào quang'
                : activeShopCameraFocus === 'back'
                  ? 'Cận cảnh: Lưng'
                  : activeShopCameraFocus === 'hand'
                    ? 'Cận cảnh: Tay'
                    : 'Toàn thân'}
          </span>
          <button
            type="button"
            onClick={() => handleShopOrbitDelta({ yawDelta: -Math.PI / 4 })}
            aria-label="Xoay trái"
            title="Xoay trái"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleShopOrbitDelta({ yawDelta: Math.PI / 4 })}
            aria-label="Xoay phải"
            title="Xoay phải"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleShopOrbitDelta({ zoomDelta: 0.14 })}
            aria-label="Thu nhỏ"
            title="Thu nhỏ"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleShopOrbitDelta({ zoomDelta: -0.14 })}
            aria-label="Phóng to"
            title="Phóng to"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const isFull = activeShopCameraFocus === 'full';
              setShopCameraFocusOverride(
                isFull ? (selectedShopEntry?.cameraFocus ?? 'head') : 'full'
              );
              setShopOrbitYaw(0);
              setShopZoomFactor(1);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-100 transition-colors"
          >
            <Focus className="w-3.5 h-3.5 text-[var(--fc-audition-key)]" />
            <span>{activeShopCameraFocus === 'full' ? 'Cận cảnh' : 'Toàn thân'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setShopDancePreview((v) => {
                const next = !v;
                if (next) setAllowDanceOverride(true);
                return next;
              })
            }
            className={`px-2 py-1 rounded-lg text-xs font-bold transition-colors ${
              shopDancePreview
                ? 'bg-[var(--fc-audition-primary)] text-white'
                : 'bg-white/10 hover:bg-white/15 text-slate-200'
            }`}
          >
            {shopDancePreview ? 'Đứng yên' : 'Nhảy thử'}
          </button>
        </div>
      ) : (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1 rounded-full bg-[var(--fc-audition-bg)]/80 backdrop-blur-md border border-white/[0.09] px-2 py-1 max-w-[calc(100%-1.5rem)]">
          {(
            [
              { id: 'groove', label: 'Groove' },
              { id: 'great', label: 'Great' },
              { id: 'perfect', label: 'Perfect' },
              { id: 'fever', label: 'Fever' },
              { id: 'miss', label: 'Miss' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setLobbyPreviewState(btn.id)}
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold transition-colors ${
                lobbyPreviewState === btn.id
                  ? 'bg-[var(--fc-audition-primary)] text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      )}

      {appReduceMotion && !allowDanceOverride ? (
        <button
          type="button"
          data-audition-enable-dance="true"
          onClick={() => setAllowDanceOverride(true)}
          className="absolute bottom-14 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1.5 rounded-full bg-[var(--fc-audition-bg)]/85 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-[var(--fc-audition-perfect)]/50 px-3 py-1 text-xs font-bold text-[var(--fc-audition-perfect)] transition-colors whitespace-nowrap"
        >
          <span>Đang tắt nhảy (Giảm chuyển động) · Bấm để nhân vật nhảy</span>
        </button>
      ) : null}
    </div>
  );
}
