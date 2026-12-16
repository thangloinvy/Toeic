import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  FolderKanban,
  Inbox,
  Layers,
  Link2,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PenTool,
  Sun,
  Users,
  Zap,
} from 'lucide-react';
import type { TeacherProfile, TeacherTab } from '../../../types';
import {
  LucianCollapsibleSidebar,
  LucianExpandingRail,
  LucianRadialMobileMenu,
  LucianRailGroup,
} from '../../ui/lucian';

const BRAND_NAME_KEY = 'teacher_studio_brand_name_v1';
const DEFAULT_BRAND_NAME = 'Fluency Coach';

export interface SidebarNavItem {
  id: TeacherTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?:
    | 'unreadSubmissions'
    | 'pendingErrorTagReviewCount'
    | 'pendingVocabRequestsCount'
    | 'pendingReadingReviews';
}

export interface SidebarNavGroup {
  title: string;
  items: SidebarNavItem[];
}

export const SIDEBAR_NAV_GROUPS: SidebarNavGroup[] = [
  {
    title: 'HÔM NAY & CHẤM BÀI',
    items: [
      {
        id: 'submissions',
        label: 'Hộp thư & Chấm bài',
        icon: Inbox,
        badgeKey: 'unreadSubmissions',
      },
    ],
  },
  {
    title: 'LỚP HỌC & CHẨN ĐOÁN',
    items: [
      {
        id: 'classes',
        label: 'Lớp học & Học viên',
        icon: Users,
      },
      {
        id: 'error-bank',
        label: 'Kho Câu yếu',
        icon: FolderKanban,
        badgeKey: 'pendingErrorTagReviewCount',
      },
      {
        id: 'analytics',
        label: 'Phân tích & Lộ trình',
        icon: BarChart3,
      },
    ],
  },
  {
    title: 'KHO ĐỀ & TỪ VỰNG – ĐỌC',
    items: [
      {
        id: 'assignments',
        label: 'Giao bài & Kho đề',
        icon: Link2,
      },
      {
        id: 'reading',
        label: 'Đọc mở rộng',
        icon: BookOpen,
        badgeKey: 'pendingReadingReviews',
      },
      {
        id: 'vocab',
        label: 'Từ vựng SRS',
        icon: Layers,
        badgeKey: 'pendingVocabRequestsCount',
      },
    ],
  },
  {
    title: 'PHÒNG LUYỆN KỸ NĂNG',
    items: [
      {
        id: 'writing',
        label: 'IELTS Writing Studio',
        icon: PenTool,
      },
      {
        id: 'speaking',
        label: 'Speaking & Shadowing',
        icon: Mic,
      },
      {
        id: 'speed-reading',
        label: 'Đọc nhanh (Speed Lab)',
        icon: Zap,
      },
    ],
  },
];

export interface TeacherSidebarBadges {
  unreadSubmissions: number;
  pendingErrorTagReviewCount: number;
  pendingVocabRequestsCount: number;
  pendingReadingReviews: number;
}

interface TeacherSidebarProps {
  teacher: TeacherProfile;
  activeTab: TeacherTab;
  onSelectTab: (tab: TeacherTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  sidebarTheme?: 'light' | 'dark';
  onToggleSidebarTheme?: () => void;
  mobileOpen: boolean;
  mobileOrigin?: { x: number; y: number } | null;
  onCloseMobile: () => void;
  badges: TeacherSidebarBadges;
  badgeTooltips?: Partial<Record<keyof TeacherSidebarBadges, string>>;
  isLiveSupabase: boolean;
  onOpenSupabaseSettings: () => void;
  onExportJson: () => void;
  onImportJsonClick: () => void;
  onOpenResetDemo: () => void;
  onSignOut: () => void;
}

export const TeacherSidebar: React.FC<TeacherSidebarProps> = ({
  teacher,
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  sidebarTheme = 'light',
  onToggleSidebarTheme,
  mobileOpen,
  mobileOrigin = null,
  onCloseMobile,
  badges,
  badgeTooltips,
  isLiveSupabase,
  onOpenSupabaseSettings,
  onExportJson: _onExportJson,
  onImportJsonClick: _onImportJsonClick,
  onOpenResetDemo: _onOpenResetDemo,
  onSignOut,
}) => {
  const [brandName, setBrandName] = useState<string>(() => {
    try {
      return localStorage.getItem(BRAND_NAME_KEY)?.trim() || DEFAULT_BRAND_NAME;
    } catch {
      return DEFAULT_BRAND_NAME;
    }
  });
  const [editingBrand, setEditingBrand] = useState(false);
  const [brandDraft, setBrandDraft] = useState(brandName);

  const commitBrandName = () => {
    const clean = brandDraft.trim() || DEFAULT_BRAND_NAME;
    setBrandName(clean);
    setBrandDraft(clean);
    setEditingBrand(false);
    try {
      localStorage.setItem(BRAND_NAME_KEY, clean);
    } catch {
      // ignore storage errors
    }
  };

  const railGroups: LucianRailGroup<TeacherTab>[] = SIDEBAR_NAV_GROUPS.map(
    (grp) => ({
      title: grp.title,
      items: grp.items.map((item) => {
        const badgeCount = item.badgeKey ? badges[item.badgeKey] ?? 0 : 0;
        const badgeTone: 'mint' | 'danger' | 'warn' | undefined =
          item.badgeKey === 'unreadSubmissions'
            ? 'danger'
            : item.badgeKey === 'pendingReadingReviews'
              ? 'mint'
              : item.badgeKey
                ? 'warn'
                : undefined;
        return {
          id: item.id,
          label: item.label,
          icon: item.icon,
          badge: badgeCount > 0 ? badgeCount : undefined,
          badgeTone,
          tooltip: item.badgeKey ? badgeTooltips?.[item.badgeKey] : undefined,
        };
      }),
    })
  );

  const isLightRail = sidebarTheme === 'light';

  const railHeaderSlot = (
    <div
      className={`atelier-sidebar-head h-14 px-3 border-b flex items-center shrink-0 ${
        isLightRail ? 'border-[var(--ux-line)]' : 'border-white/10'
      } ${collapsed ? 'justify-center' : 'justify-between gap-2'}`}
    >
      {!collapsed ? (
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className="atelier-sidebar-mark w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
          >
            <span className="text-[11px] font-bold tracking-tight">FC</span>
          </div>
          {editingBrand ? (
            <input
              type="text"
              autoFocus
              value={brandDraft}
              onChange={(e) => setBrandDraft(e.target.value)}
              onBlur={commitBrandName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (e.nativeEvent.isComposing || e.keyCode === 229) {
                    return;
                  }
                  commitBrandName();
                }
                if (e.key === 'Escape') {
                  setBrandDraft(brandName);
                  setEditingBrand(false);
                }
              }}
              maxLength={36}
              className="w-full px-1.5 py-0.5 text-xs font-semibold text-slate-900 bg-white border border-indigo-300 rounded focus:outline-none"
            />
          ) : (
            <div
              className="group flex items-center gap-1 min-w-0 flex-1 cursor-pointer"
              onDoubleClick={() => {
                setBrandDraft(brandName);
                setEditingBrand(true);
              }}
              title="Nhấp đúp hoặc bấm biểu tượng bút để đổi tên thương hiệu"
            >
              <div className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-bold tracking-tight">{brandName}</span>
                <span aria-hidden="true" className="atelier-sidebar-secondary block">Fluency Coach</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBrandDraft(brandName);
                  setEditingBrand(true);
                }}
                className="atelier-sidebar-edit opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-0.5 transition-opacity"
                aria-label="Đổi tên Studio"
              >
                <Pencil className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggleCollapse}
          title={`${brandName} — Mở rộng Sidebar (⌘B)`}
          className="atelier-sidebar-mark w-8 h-8 rounded-lg flex items-center justify-center hover:opacity-90 transition-opacity"
        >
          <span className="text-[11px] font-bold tracking-tight">FC</span>
        </button>
      )}

      {!collapsed && !isLightRail ? (
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Thu gọn Sidebar (⌘B / Ctrl+B)"
          className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          aria-label="Thu gọn Sidebar"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      ) : !isLightRail ? (
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Mở rộng Sidebar (⌘B / Ctrl+B)"
          className="sr-only"
          aria-label="Mở rộng Sidebar"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
      ) : null}
    </div>
  );

  const railFooterSlot = (
    <div
      className={`px-2.5 pt-2.5 pb-3 border-t shrink-0 ${
        isLightRail
          ? 'border-[var(--ux-line)] bg-[var(--ux-surface-2)]/70'
          : 'border-white/10 bg-black/15'
      }`}
    >
      <div
        className={`flex items-center ${
          collapsed ? 'justify-center' : 'justify-between gap-2 px-1.5'
        }`}
      >
        {!collapsed ? (
          <div className="min-w-0 flex items-center gap-1.5 text-[11px]">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isLiveSupabase ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span
              className={`truncate font-semibold ${
                isLightRail ? 'text-[var(--ux-ink-2)]' : 'text-white/80'
              }`}
            >
              {isLiveSupabase ? 'Supabase Live' : 'Demo Sandbox'} · v{__APP_VERSION__}
            </span>
          </div>
        ) : null}
        {onToggleSidebarTheme ? (
          <button
            type="button"
            onClick={onToggleSidebarTheme}
            title={
              sidebarTheme === 'light'
                ? 'Chuyển Sidebar nền Tối'
                : 'Chuyển Sidebar nền Sáng'
            }
            aria-label={
              sidebarTheme === 'light'
                ? 'Chuyển Sidebar nền Tối'
                : 'Chuyển Sidebar nền Sáng'
            }
            className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg transition-colors ${
              isLightRail
                ? 'text-[var(--ux-ink-2)] hover:text-[var(--ux-ink)] hover:bg-[var(--ux-surface-3)]/80'
                : 'text-white/75 hover:text-white hover:bg-white/10'
            }`}
          >
            {sidebarTheme === 'light' ? (
              <Moon className="w-4 h-4" />
            ) : (
              <Sun className="w-4 h-4" />
            )}
          </button>
        ) : null}
      </div>
    </div>
  );

  const mobileFooterSlot = (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="min-w-0">
        <div className="font-bold text-white truncate">{teacher.name}</div>
        <div className="text-[11px] text-white/65 truncate">{teacher.email}</div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenSupabaseSettings();
          }}
          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold"
        >
          Supabase
        </button>
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onSignOut();
          }}
          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 font-semibold"
        >
          Đăng xuất
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar (#417 Light Collapsible mặc định, có tùy chọn đổi sang #040 Tối) */}
      {isLightRail ? (
        <LucianCollapsibleSidebar
          groups={railGroups}
          activeId={activeTab}
          onSelect={onSelectTab}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          headerSlot={railHeaderSlot}
          footerSlot={railFooterSlot}
          className="atelier-sidebar-light no-print z-40"
        />
      ) : (
        <LucianExpandingRail
          groups={railGroups}
          activeId={activeTab}
          onSelect={onSelectTab}
          collapsed={collapsed}
          headerSlot={railHeaderSlot}
          footerSlot={railFooterSlot}
          className="no-print z-40"
        />
      )}

      {/* Mobile / Tablet Lucian Radial Full-Screen Overlay (#045) */}
      <LucianRadialMobileMenu
        open={mobileOpen}
        onClose={onCloseMobile}
        groups={railGroups}
        activeId={activeTab}
        onSelect={onSelectTab}
        originCoords={mobileOrigin}
        brandTitle={brandName}
        footerSlot={mobileFooterSlot}
      />
    </>
  );
};
