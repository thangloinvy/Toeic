import React, { useEffect, useMemo, useState } from 'react';
import {
  Database,
  Download,
  Eye,
  Plus,
  Sparkles,
  User,
  UserCheck,
} from 'lucide-react';
import { isTestStudentAccount, type StudentRecord, type TeacherTab } from '../../../types';
import { LucianCommandPalette } from '../../ui/lucian';
import { SIDEBAR_NAV_GROUPS } from './TeacherSidebar';

interface TeacherCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  students: StudentRecord[];
  onSelectTab: (tab: TeacherTab) => void;
  onSelectStudent: (studentId: string) => void;
  onOpenAiReport: () => void;
  onQuickOpenDemoStudent: () => void;
  onOpenStudentPortalLink: () => void;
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
  onOpenStudentPortalLink,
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
        id: 'act-open-student-hub',
        label: 'Mở link Học sinh (/student)',
        subtitle: 'Kiểm tra bằng PIN Học sinh Test',
        icon: Eye,
        onExecute: onOpenStudentPortalLink,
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
        label: isTestStudentAccount(stu) ? `${stu.name} [TEST]` : stu.name,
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
    onOpenStudentPortalLink,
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

  return (
    <LucianCommandPalette
      open={open}
      onClose={onClose}
      query={query}
      onQueryChange={setQuery}
      entries={filteredEntries}
      activeIndex={activeIndex}
      onActiveIndexChange={setActiveIndex}
      placeholder="Tìm nhanh học sinh, phòng học liệu (Writing, Speaking...) hoặc thao tác..."
    />
  );
};
