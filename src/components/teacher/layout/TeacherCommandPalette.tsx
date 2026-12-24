import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  Database,
  Download,
  Eye,
  FileText,
  Plus,
  Send,
  Sparkles,
  User,
  UserCheck,
} from 'lucide-react';
import {
  CONTENT_SOURCE_KIND_META,
  DISTRIBUTION_STATUS_META,
  isTestStudentAccount,
  type StudentRecord,
  type TeacherTab,
  type WorkspaceSnapshot,
} from '../../../types';
import {
  buildUnifiedLibraryItems,
  formatDistributionAudience,
} from '../../../utils/contentLibrary';
import { FcCommandPalette } from '../../ui/patterns';
import { SIDEBAR_NAV_GROUPS } from './TeacherSidebar';

type PaletteScope = 'all' | 'library' | 'distributions' | 'students' | 'commands';

interface TeacherCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  students: StudentRecord[];
  workspace?: WorkspaceSnapshot | null;
  onSelectTab: (tab: TeacherTab) => void;
  onSelectStudent: (studentId: string) => void;
  onOpenWorksheet?: (worksheetId: string) => void;
  onOpenAssignmentBankItem?: (assignmentId: string) => void;
  onOpenDistributions?: () => void;
  onOpenAiReport: () => void;
  onQuickOpenDemoStudent: () => void;
  onOpenStudentPortalLink: () => void;
  onOpenClassManager: () => void;
  onOpenSupabaseSettings: () => void;
  onExportJson: () => void;
}

interface PaletteEntry {
  id: string;
  scope: Exclude<PaletteScope, 'all'>;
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
  workspace,
  onSelectTab,
  onSelectStudent,
  onOpenWorksheet,
  onOpenAssignmentBankItem,
  onOpenDistributions,
  onOpenAiReport,
  onQuickOpenDemoStudent,
  onOpenStudentPortalLink,
  onOpenClassManager,
  onOpenSupabaseSettings,
  onExportJson,
}) => {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<PaletteScope>('all');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setScope('all');
      setActiveIndex(0);
    }
  }, [open]);

  const allEntries = useMemo<PaletteEntry[]>(() => {
    const entries: PaletteEntry[] = [];

    // 1. Unified Library Items ("Kho bài gốc" — Đề CBT, Phiếu bài tập, Sách đọc)
    if (workspace) {
      const libraryItems = buildUnifiedLibraryItems(workspace);
      for (const item of libraryItems) {
        const tagPreview = item.parsedTags
          .slice(0, 3)
          .map((t) => `#${t.label}`)
          .join(' ');
        const Icon =
          item.kind === 'assignment'
            ? FileText
            : item.kind === 'worksheet'
              ? ClipboardList
              : BookOpen;
        entries.push({
          id: `lib-${item.key}`,
          scope: 'library',
          group: 'Kho bài gốc (Đề · Phiếu · Sách)',
          label: item.title,
          subtitle: [
            CONTENT_SOURCE_KIND_META[item.kind].shortLabel,
            item.folderPath,
            item.activeDistributionCount > 0 ? `${item.activeDistributionCount} đợt giao` : null,
            tagPreview || null,
          ]
            .filter(Boolean)
            .join(' · '),
          icon: Icon,
          searchHaystack: item.searchHaystack,
          onExecute: () => {
            if (item.kind === 'assignment') {
              if (onOpenAssignmentBankItem) onOpenAssignmentBankItem(item.id);
              else onSelectTab('assignments');
            } else if (item.kind === 'worksheet') {
              if (onOpenWorksheet) onOpenWorksheet(item.id);
              else onSelectTab('assignments');
            } else {
              onSelectTab('reading');
            }
          },
        });
      }

      // 2. Delivery Waves ("Lượt giao bài")
      const classes = workspace.classes ?? [];
      const itemMap = new Map(libraryItems.map((it) => [it.key, it]));
      for (const dist of workspace.contentDistributions ?? []) {
        const src = itemMap.get(`${dist.source_kind}:${dist.source_id}`);
        const audience = formatDistributionAudience(dist, classes, students);
        entries.push({
          id: `dist-${dist.id}`,
          scope: 'distributions',
          group: 'Lượt giao bài',
          label: dist.label,
          subtitle: [
            DISTRIBUTION_STATUS_META[dist.status].label,
            src?.title ?? '',
            audience,
          ]
            .filter(Boolean)
            .join(' · '),
          icon: Send,
          searchHaystack: normalizeQueryText(
            `${dist.label} ${dist.notes ?? ''} ${src?.title ?? ''} ${src?.folderPath ?? ''} ${audience} ${(src?.parsedTags ?? []).map((t) => t.value).join(' ')}`
          ),
          onExecute: () => {
            if (onOpenDistributions) onOpenDistributions();
            else onSelectTab('assignments');
          },
        });
      }
    }

    // 3. Navigation Tabs
    for (const grp of SIDEBAR_NAV_GROUPS) {
      for (const item of grp.items) {
        entries.push({
          id: `nav-${item.id}`,
          scope: 'commands',
          group: 'Phòng học liệu & Điều hướng',
          label: item.label,
          subtitle: grp.title,
          icon: item.icon,
          searchHaystack: normalizeQueryText(`${item.label} ${grp.title} ${item.id}`),
          onExecute: () => onSelectTab(item.id),
        });
      }
    }

    // 4. Quick Actions
    const quickActions: Array<Omit<PaletteEntry, 'group' | 'scope' | 'searchHaystack'>> = [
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
        scope: 'commands',
        group: 'Thao tác nhanh',
        searchHaystack: normalizeQueryText(`${act.label} ${act.subtitle ?? ''}`),
      });
    }

    // 5. Students
    for (const stu of students) {
      const total = (stu.current_listening ?? 0) + (stu.current_reading ?? 0);
      entries.push({
        id: `stu-${stu.id}`,
        scope: 'students',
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
    workspace,
    onSelectTab,
    onSelectStudent,
    onOpenWorksheet,
    onOpenAssignmentBankItem,
    onOpenDistributions,
    onOpenAiReport,
    onQuickOpenDemoStudent,
    onOpenStudentPortalLink,
    onOpenClassManager,
    onOpenSupabaseSettings,
    onExportJson,
  ]);

  const filteredEntries = useMemo(() => {
    const scopedEntries =
      scope === 'all' ? allEntries : allEntries.filter((e) => e.scope === scope);
    const q = normalizeQueryText(query);
    if (!q) {
      return scopedEntries.slice(0, 16);
    }
    const tokens = q.split(/\s+/).filter(Boolean).map((t) => (t.startsWith('#') ? t.slice(1) : t)).filter(Boolean);
    return scopedEntries
      .filter((entry) => tokens.every((tok) => entry.searchHaystack.includes(tok)))
      .slice(0, 22);
  }, [allEntries, query, scope]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, scope]);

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

  const scopeTabs: Array<{ id: PaletteScope; label: string }> = [
    { id: 'all', label: 'Tất cả' },
    { id: 'library', label: 'Kho bài gốc' },
    { id: 'distributions', label: 'Lượt giao' },
    { id: 'students', label: 'Học sinh' },
    { id: 'commands', label: 'Lệnh' },
  ];

  return (
    <FcCommandPalette
      open={open}
      onClose={onClose}
      query={query}
      onQueryChange={setQuery}
      entries={filteredEntries}
      activeIndex={activeIndex}
      onActiveIndexChange={setActiveIndex}
      placeholder="Tìm đề, phiếu, thư mục, #tag (VD: listening b1), lượt giao hoặc học sinh..."
      headerSlot={
        <div
          className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/55"
          role="tablist"
          aria-label="Phạm vi tìm kiếm nhanh"
        >
          {scopeTabs.map((tab) => {
            const active = scope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setScope(tab.id)}
                className={`min-h-8 rounded-full border px-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-primary)] text-white'
                    : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      }
    />
  );
};
