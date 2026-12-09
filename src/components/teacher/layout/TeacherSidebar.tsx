import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ChevronUp,
  Database,
  Download,
  FolderKanban,
  Inbox,
  Layers,
  Link2,
  LogOut,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PenTool,
  RotateCcw,
  Upload,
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
const DEFAULT_BRAND_NAME = 'English Coach Studio';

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
    title: 'LỚP HỌC & VẬN HÀNH',
    items: [
      {
        id: 'classes',
        label: 'Lớp học & Học viên',
        icon: Users,
      },
      {
        id: 'submissions',
        label: 'Hộp thư & Chấm bài',
        icon: Inbox,
        badgeKey: 'unreadSubmissions',
      },
      {
        id: 'assignments',
        label: 'Giao bài & Kho đề',
        icon: Link2,
      },
    ],
  },
  {
    title: 'PHÒNG HỌC LIỆU (STUDIOS)',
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
    title: 'PHÂN TÍCH & CHẨN ĐOÁN',
    items: [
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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
  onExportJson,
  onImportJsonClick,
  onOpenResetDemo,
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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        accountWrapRef.current &&
        !accountWrapRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountMenuOpen]);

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
      className={`h-14 px-3 border-b flex items-center shrink-0 ${
        isLightRail ? 'border-[var(--ux-line)]' : 'border-white/10'
      } ${collapsed ? 'justify-center' : 'justify-between gap-2'}`}
    >
      {!collapsed ? (
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            style={{ background: 'var(--ux-grad)' }}
            className="w-7 h-7 rounded-lg text-white flex items-center justify-center shrink-0 shadow-xs"
          >
            <span className="text-[11px] font-bold tracking-tight">EC</span>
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
              <span
                className={`text-[13.5px] font-bold truncate tracking-tight ${
                  isLightRail ? 'text-[var(--ux-ink)]' : 'text-white'
                }`}
              >
                {brandName}
              </span>
              <button
                type="button"
                onClick={() => {
                  setBrandDraft(brandName);
                  setEditingBrand(true);
                }}
                className={`opacity-0 group-hover:opacity-100 p-0.5 transition-opacity ${
                  isLightRail
                    ? 'text-[var(--ux-ink-3)] hover:text-[var(--ux-ink)]'
                    : 'text-white/50 hover:text-white'
                }`}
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
          style={{ background: 'var(--ux-grad)' }}
          className="w-8 h-8 rounded-lg text-white flex items-center justify-center shadow-xs hover:opacity-90 transition-opacity"
        >
          <span className="text-[11px] font-bold tracking-tight">EC</span>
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
      ref={accountWrapRef}
      className={`relative px-2.5 pt-2.5 pb-4 border-t shrink-0 ${
        isLightRail
          ? 'border-[var(--ux-line)] bg-[var(--ux-surface-2)]/70'
          : 'border-white/10 bg-black/15'
      }`}
    >
      {accountMenuOpen ? (
        <div
          className={`absolute bottom-full mb-2 z-50 w-60 bg-[var(--ux-card)] border border-[var(--ux-border)] rounded-xl shadow-xl p-1.5 text-xs ${
            collapsed ? 'left-2' : 'left-2.5 right-2.5'
          }`}
        >
          <div className="px-2.5 py-2 border-b border-[var(--ux-border)] mb-1">
            <div className="font-semibold text-[var(--ux-ink)] truncate">
              {teacher.name}
            </div>
            <div className="text-[11px] text-[var(--ux-muted)] truncate">
              {teacher.email}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              onOpenSupabaseSettings();
            }}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium"
          >
            <span className="inline-flex items-center gap-2">
              <Database className="w-3.5 h-3.5 text-[var(--ux-muted)]" />
              <span>Cấu hình Supabase Live</span>
            </span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isLiveSupabase ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              onExportJson();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium"
          >
            <Download className="w-3.5 h-3.5 text-[var(--ux-muted)]" />
            <span>Xuất sao lưu JSON</span>
          </button>

          {!isLiveSupabase ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onImportJsonClick();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--ux-muted)]" />
                <span>Nhập dữ liệu JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onOpenResetDemo();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[var(--ux-muted)]" />
                <span>Khôi phục dữ liệu mẫu</span>
              </button>
            </>
          ) : null}

          <div className="px-2.5 py-1.5 mt-1 border-t border-[var(--ux-border)] text-[11px] text-[var(--ux-muted)] flex items-center justify-between">
            <span>Phiên bản hệ thống</span>
            <span className="font-mono font-medium">v{__APP_VERSION__}</span>
          </div>

          {onToggleSidebarTheme ? (
            <button
              type="button"
              onClick={() => {
                setAccountMenuOpen(false);
                onToggleSidebarTheme();
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 mt-0.5 rounded-lg text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium"
            >
              <span>
                {sidebarTheme === 'light'
                  ? 'Đổi Sidebar nền Tối (#040)'
                  : 'Đổi Sidebar nền Sáng (#417)'}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              onSignOut();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-2 mt-0.5 rounded-lg text-rose-600 hover:bg-rose-50 font-medium"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setAccountMenuOpen((v) => !v)}
        title={
          collapsed
            ? `${teacher.name} (${isLiveSupabase ? 'Live' : 'Demo'})`
            : 'Tùy chọn tài khoản & hệ thống'
        }
        className={`w-full flex items-center gap-2.5 rounded-xl p-1.5 transition-colors text-left ${
          isLightRail ? 'hover:bg-[var(--ux-surface-3)]/70' : 'hover:bg-white/10'
        } ${collapsed ? 'justify-center' : ''}`}
      >
        <div
          className={`relative w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0 ${
            isLightRail
              ? 'bg-[var(--ux-ink)] text-white'
              : 'bg-white/15 text-white'
          }`}
        >
          {getInitials(teacher.name)}
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ${
              isLightRail ? 'ring-white' : 'ring-[#231d38]'
            } ${isLiveSupabase ? 'bg-emerald-400' : 'bg-amber-400'}`}
          />
        </div>

        {!collapsed ? (
          <>
            <div className="min-w-0 flex-1">
              <div
                className={`text-xs font-semibold truncate ${
                  isLightRail ? 'text-[var(--ux-ink)]' : 'text-white'
                }`}
              >
                {teacher.name}
              </div>
              <div
                className={`text-[11px] flex items-center gap-1.5 ${
                  isLightRail ? 'text-[var(--ux-ink-2)]' : 'text-white/65'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isLiveSupabase ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span>{isLiveSupabase ? 'Live' : 'Demo Sandbox'}</span>
              </div>
            </div>
            <ChevronUp
              className={`w-3.5 h-3.5 shrink-0 ${
                isLightRail ? 'text-[var(--ux-ink-2)]' : 'text-white/55'
              }`}
            />
          </>
        ) : null}
      </button>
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
          className="no-print z-40"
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
