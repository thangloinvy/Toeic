import React, { useEffect, useMemo, useState } from 'react';
import {
  CornerDownLeft,
  Database,
  Download,
  Eye,
  Plus,
  Search,
  Sparkles,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import type { StudentRecord, TeacherTab } from '../../../types';
import { SIDEBAR_NAV_GROUPS } from './TeacherSidebar';

interface TeacherCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  students: StudentRecord[];
  onSelectTab: (tab: TeacherTab) => void;
  onSelectStudent: (studentId: string) => void;
  onOpenAiReport: () => void;
  onQuickOpenDemoStudent: () => void;
  onPreviewStudentPortal: () => void;
  onOpenClassManager: () => void;
  onOpenSupabaseSettings: () => void;
  onExportJson: () => void;
}

interface PaletteEntry {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  searchHaystack: string;
  onExecute: () => void;
}

function normalizeQueryText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export const TeacherCommandPalette: React.FC<TeacherCommandPaletteProps> = ({
  open,
  onClose,
  students,
  onSelectTab,
  onSelectStudent,
  onOpenAiReport,
  onQuickOpenDemoStudent,
  onPreviewStudentPortal,
  onOpenClassManager,
  onOpenSupabaseSettings,
  onExportJson,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const allEntries = useMemo<PaletteEntry[]>(() => {
    const entries: PaletteEntry[] = [];

    // 1. Navigation Tabs
    for (const grp of SIDEBAR_NAV_GROUPS) {
      for (const item of grp.items) {
        entries.push({
          id: `nav-${item.id}`,
          group: 'Phòng học liệu & Điều hướng',
          label: item.label,
          subtitle: grp.title,
          icon: item.icon,
          searchHaystack: normalizeQueryText(`${item.label} ${grp.title} ${item.id}`),
          onExecute: () => onSelectTab(item.id),
        });
      }
    }

    // 2. Quick Actions
    const quickActions: Array<Omit<PaletteEntry, 'group' | 'searchHaystack'>> = [
      {
        id: 'act-ai-report',
        label: 'Mở Báo cáo AI (Xuất tiến độ học sinh)',
        subtitle: 'Thao tác nhanh',
        icon: Sparkles,
        onExecute: onOpenAiReport,
      },
      {
        id: 'act-demo-stu',
        label: 'Mở Học sinh Thử nghiệm (Demo Account)',
        subtitle: 'Thao tác nhanh · Cổng Học sinh',
        icon: UserCheck,
        onExecute: onQuickOpenDemoStudent,
      },
      {
        id: 'act-preview-hub',
        label: 'Xem thử Cổng Học sinh (?mode=preview)',
        subtitle: 'Zero-Write',
        icon: Eye,
        onExecute: onPreviewStudentPortal,
      },
      {
        id: 'act-class-mgr',
        label: 'Quản lý / Tạo Lớp học mới',
        subtitle: 'Phân lớp & Đa mục tiêu',
        icon: Plus,
        onExecute: onOpenClassManager,
      },
      {
        id: 'act-supabase',
        label: 'Cấu hình Supabase Live & GitHub Releases',
        subtitle: 'Hệ thống',
        icon: Database,
        onExecute: onOpenSupabaseSettings,
      },
      {
        id: 'act-export-json',
        label: 'Xuất tệp sao lưu dữ liệu JSON',
        subtitle: 'Sao lưu hệ thống',
        icon: Download,
        onExecute: onExportJson,
      },
    ];

    for (const act of quickActions) {
      entries.push({
        ...act,
        group: 'Thao tác nhanh',
        searchHaystack: normalizeQueryText(`${act.label} ${act.subtitle ?? ''}`),
      });
    }

    // 3. Students
    for (const stu of students) {
      const total = (stu.current_listening ?? 0) + (stu.current_reading ?? 0);
      entries.push({
        id: `stu-${stu.id}`,
        group: 'Học sinh',
        label: stu.is_demo_account ? `${stu.name} (Demo)` : stu.name,
        subtitle: `PIN ${stu.pin_code} · TOEIC ${total} → ${stu.target_score}`,
        icon: User,
        searchHaystack: normalizeQueryText(
          `${stu.name} ${stu.pin_code} ${(stu.active_tracks ?? []).join(' ')}`
        ),
        onExecute: () => onSelectStudent(stu.id),
      });
    }

    return entries;
  }, [
    students,
    onSelectTab,
    onSelectStudent,
    onOpenAiReport,
    onQuickOpenDemoStudent,
    onPreviewStudentPortal,
    onOpenClassManager,
    onOpenSupabaseSettings,
    onExportJson,
  ]);

  const filteredEntries = useMemo(() => {
    const q = normalizeQueryText(query);
    if (!q) {
      return allEntries.slice(0, 14);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return allEntries
      .filter((entry) => tokens.every((tok) => entry.searchHaystack.includes(tok)))
      .slice(0, 18);
  }, [allEntries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((idx) =>
          filteredEntries.length > 0 ? (idx + 1) % filteredEntries.length : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((idx) =>
          filteredEntries.length > 0
            ? (idx - 1 + filteredEntries.length) % filteredEntries.length
            : 0
        );
      } else if (e.key === 'Enter' && filteredEntries[activeIndex]) {
        e.preventDefault();
        filteredEntries[activeIndex].onExecute();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filteredEntries, activeIndex, onClose]);

  if (!open) return null;

  const grouped = new Map<string, Array<{ entry: PaletteEntry; flatIdx: number }>>();
  filteredEntries.forEach((entry, flatIdx) => {
    const list = grouped.get(entry.group) ?? [];
    list.push({ entry, flatIdx });
    grouped.set(entry.group, list);
  });

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-xl bg-white border border-slate-200/90 rounded-2xl shadow-2xl overflow-hidden">
        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-4 h-12 border-b border-slate-200/80">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhanh học sinh, phòng học liệu (Writing, Speaking...) hoặc thao tác..."
            className="w-full text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Đóng tìm nhanh"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-3 clean-scroll">
          {filteredEntries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Không tìm thấy học sinh hay chức năng nào khớp "{query}".
            </div>
          ) : (
            Array.from(grouped.entries()).map(([groupName, rows]) => (
              <div key={groupName} className="space-y-0.5">
                <div className="px-2.5 py-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  {groupName}
                </div>
                {rows.map(({ entry, flatIdx }) => {
                  const Icon = entry.icon;
                  const active = flatIdx === activeIndex;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() => {
                        entry.onExecute();
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                        active
                          ? 'bg-indigo-50/90 text-indigo-700'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-indigo-600' : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium truncate">
                            {entry.label}
                          </div>
                          {entry.subtitle ? (
                            <div className="text-[11px] text-slate-400 truncate">
                              {entry.subtitle}
                            </div>
                          ) : null}
                        </div>
                      </div>
                      {active ? (
                        <CornerDownLeft className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
          <span>↑↓ di chuyển · Enter chọn · Esc đóng</span>
          <span className="font-mono">⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
};
