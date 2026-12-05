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
  X,
  Zap,
} from 'lucide-react';
import type { TeacherProfile, TeacherTab } from '../../../types';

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
  mobileOpen: boolean;
  onCloseMobile: () => void;
  badges: TeacherSidebarBadges;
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
  mobileOpen,
  onCloseMobile,
  badges,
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

  const renderBadge = (item: SidebarNavItem, isCompact: boolean) => {
    if (!item.badgeKey) return null;
    const count = badges[item.badgeKey] ?? 0;
    if (count <= 0) return null;

    if (isCompact) {
      return (
        <span
          className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
            item.badgeKey === 'unreadSubmissions'
              ? 'bg-emerald-500'
              : item.badgeKey === 'pendingVocabRequestsCount'
                ? 'bg-rose-500'
                : 'bg-amber-500'
          }`}
        />
      );
    }

    const toneClass =
      item.badgeKey === 'unreadSubmissions'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
        : item.badgeKey === 'pendingVocabRequestsCount'
          ? 'bg-rose-50 text-rose-700 border-rose-200/80'
          : 'bg-amber-50 text-amber-800 border-amber-200/80';

    return (
      <span
        className={`ml-auto px-1.5 py-0.5 text-[10px] font-semibold rounded-full border tabular-nums ${toneClass}`}
      >
        {count}
      </span>
    );
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const isCollapsed = isMobileDrawer ? false : collapsed;

    return (
      <div className="flex flex-col h-full bg-white border-r border-slate-200/80 select-none">
        {/* Studio Brand Header */}
        <div
          className={`h-14 px-3 border-b border-slate-200/80 flex items-center ${
            isCollapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!isCollapsed ? (
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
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
                    if (e.key === 'Enter') commitBrandName();
                    if (e.key === 'Escape') {
                      setBrandDraft(brandName);
                      setEditingBrand(false);
                    }
                  }}
                  maxLength={36}
                  className="w-full px-1.5 py-0.5 text-xs font-semibold text-slate-900 bg-slate-50 border border-indigo-300 rounded focus:outline-none"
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
                  <span className="text-[13px] font-semibold text-slate-900 truncate tracking-tight">
                    {brandName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBrandDraft(brandName);
                      setEditingBrand(true);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-slate-700 transition-opacity"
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
              className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs hover:bg-indigo-700 transition-colors"
            >
              <span className="text-[11px] font-bold tracking-tight">EC</span>
            </button>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="Đóng menu"
            >
              <X className="w-4 h-4" />
            </button>
          ) : !isCollapsed ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Thu gọn Sidebar (⌘B / Ctrl+B)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
              aria-label="Thu gọn Sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5 clean-scroll">
          {isCollapsed && !isMobileDrawer ? (
            <div className="flex justify-center pb-1">
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Mở rộng Sidebar (⌘B / Ctrl+B)"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                aria-label="Mở rộng Sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          ) : null}

          {SIDEBAR_NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              {!isCollapsed ? (
                <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  {group.title}
                </div>
              ) : (
                <div className="mx-2 border-t border-slate-100 pt-1" />
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      if (isMobileDrawer) onCloseMobile();
                    }}
                    title={isCollapsed ? item.label : undefined}
                    className={`relative w-full flex items-center gap-2.5 rounded-lg text-[13px] transition-colors ${
                      isCollapsed ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2'
                    } ${
                      active
                        ? 'bg-indigo-50/80 text-indigo-600 font-semibold'
                        : 'text-slate-600 font-medium hover:bg-slate-100/80 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-indigo-600' : 'text-slate-400'
                      }`}
                    />
                    {!isCollapsed ? (
                      <>
                        <span className="truncate">{item.label}</span>
                        {renderBadge(item, false)}
                      </>
                    ) : (
                      renderBadge(item, true)
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer Teacher Profile + System Popover */}
        <div
          ref={accountWrapRef}
          className="relative p-2.5 border-t border-slate-200/80 bg-slate-50/50"
        >
          {accountMenuOpen ? (
            <div
              className={`absolute bottom-full mb-2 z-50 w-60 bg-white border border-slate-200/90 rounded-xl shadow-lg p-1.5 text-xs ${
                isCollapsed ? 'left-2' : 'left-2.5 right-2.5'
              }`}
            >
              <div className="px-2.5 py-2 border-b border-slate-100 mb-1">
                <div className="font-semibold text-slate-900 truncate">
                  {teacher.name}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {teacher.email}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onOpenSupabaseSettings();
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 font-medium"
              >
                <span className="inline-flex items-center gap-2">
                  <Database className="w-3.5 h-3.5 text-slate-500" />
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
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 font-medium"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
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
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 font-medium"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-500" />
                    <span>Nhập dữ liệu JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenResetDemo();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                    <span>Khôi phục dữ liệu mẫu</span>
                  </button>
                </>
              ) : null}

              <div className="px-2.5 py-1.5 mt-1 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
                <span>Phiên bản hệ thống</span>
                <span className="font-mono font-medium">v{__APP_VERSION__}</span>
              </div>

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
              isCollapsed
                ? `${teacher.name} (${isLiveSupabase ? 'Live' : 'Demo'})`
                : 'Tùy chọn tài khoản & hệ thống'
            }
            className={`w-full flex items-center gap-2.5 rounded-lg p-1.5 hover:bg-slate-200/60 transition-colors text-left ${
              isCollapsed ? 'justify-center' : ''
            }`}
          >
            <div className="relative w-8 h-8 rounded-lg bg-slate-200/80 text-slate-700 flex items-center justify-center text-xs font-semibold shrink-0">
              {getInitials(teacher.name)}
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white ${
                  isLiveSupabase ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
            </div>

            {!isCollapsed ? (
              <>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-800 truncate">
                    {teacher.name}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isLiveSupabase ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    <span>{isLiveSupabase ? 'Live' : 'Demo Sandbox'}</span>
                  </div>
                </div>
                <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </>
            ) : null}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sticky Collapsible Sidebar */}
      <aside
        className={`no-print hidden lg:block sticky top-0 h-screen shrink-0 transition-[width] duration-200 ease-out z-40 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileOpen ? (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
};
