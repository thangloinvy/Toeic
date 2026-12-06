import React, { useMemo } from 'react';
import {
  Copy,
  Database,
  Download,
  Eye,
  GraduationCap,
  Link2,
  LogOut,
  Menu,
  Mic,
  Palette,
  PenTool,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Stethoscope,
  Upload,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import type {
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  StudentRecord,
  TeacherProfile,
  TeacherTab,
} from '../../../types';
import {
  LucianAccountMenu,
  LucianAccountMenuItem,
  LucianAnnouncementItem,
  LucianAnnouncementPill,
  LucianElasticTabs,
  LucianMorphMenuItem,
  LucianMorphingMenu,
  LucianRichDropdown,
  LucianRichDropdownItem,
} from '../../ui/lucian';

interface TeacherTopbarProps {
  teacher: TeacherProfile;
  isLiveSupabase: boolean;
  sidebarTheme?: 'light' | 'dark';
  onToggleSidebarTheme?: () => void;
  pendingGradingCount?: number;
  pendingVocabCount?: number;
  openIssueCount?: number;
  onNavigateTab?: (tab: TeacherTab) => void;
  onOpenIssuesTab?: () => void;
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  selectedClassId: string | 'all';
  onSelectClass: (id: string | 'all') => void;
  selectedTrack: AssignmentTrack | 'all';
  onSelectTrack: (track: AssignmentTrack | 'all') => void;
  onOpenClassManager: () => void;
  onOpenMobileSidebar: (origin?: { x: number; y: number }) => void;
  onOpenCommandPalette: () => void;
  onQuickCreateTab: (
    target: 'assignments' | 'writing' | 'clinic' | 'speaking' | 'speed-reading'
  ) => void;
  onCopyStudentPortalLink: () => void;
  onPreviewStudentPortal: () => void;
  demoStudent: StudentRecord | null;
  demoBusy: boolean;
  onQuickOpenDemoStudent: () => void;
  onQuickResetDemoStudent: () => void;
  onOpenAiReport: () => void;
  onOpenSupabaseSettings: () => void;
  onExportJson: () => void;
  onImportJsonClick: () => void;
  onOpenResetDemo: () => void;
  onSignOut: () => void;
}

const TOPBAR_TRACKS: Array<{
  id: Exclude<AssignmentTrack, 'speed_reading'> | 'all';
  label: string;
}> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'ielts', label: 'IELTS' },
  { id: 'thptqg', label: 'THPT QG' },
  { id: 'toeic', label: 'TOEIC' },
  { id: 'communication', label: 'Giao tiếp' },
];

export const TeacherTopbar: React.FC<TeacherTopbarProps> = ({
  teacher,
  isLiveSupabase,
  sidebarTheme = 'light',
  onToggleSidebarTheme,
  pendingGradingCount = 0,
  pendingVocabCount = 0,
  openIssueCount = 0,
  onNavigateTab,
  onOpenIssuesTab,
  classes,
  classMembers,
  students,
  selectedClassId,
  onSelectClass,
  selectedTrack,
  onSelectTrack,
  onOpenClassManager,
  onOpenMobileSidebar,
  onOpenCommandPalette,
  onQuickCreateTab,
  onCopyStudentPortalLink,
  onPreviewStudentPortal,
  demoStudent,
  demoBusy,
  onQuickOpenDemoStudent,
  onQuickResetDemoStudent,
  onOpenAiReport,
  onOpenSupabaseSettings,
  onExportJson,
  onImportJsonClick,
  onOpenResetDemo,
  onSignOut,
}) => {
  const realStudentsCount = useMemo(
    () => students.filter((s) => !s.is_demo_account).length,
    [students]
  );
  const activeClasses = useMemo(
    () => classes.filter((c) => !c.is_archived),
    [classes]
  );

  const memberCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    const validIds = new Set(
      students.filter((s) => !s.is_demo_account).map((s) => s.id)
    );
    for (const m of classMembers) {
      if (!validIds.has(m.student_id)) continue;
      map.set(m.class_id, (map.get(m.class_id) ?? 0) + 1);
    }
    return map;
  }, [classMembers, students]);

  const activeClassObj = useMemo(
    () =>
      selectedClassId !== 'all'
        ? activeClasses.find((c) => c.id === selectedClassId) ?? null
        : null,
    [activeClasses, selectedClassId]
  );

  const classLabel = activeClassObj
    ? `${activeClassObj.name} (${memberCountByClass.get(activeClassObj.id) ?? 0})`
    : `Tất cả (${realStudentsCount} HS)`;

  const activeTrackValue =
    selectedTrack === 'speed_reading' ? 'all' : selectedTrack;

  const quickCreateItems: LucianMorphMenuItem[] = [
    {
      id: 'new-class',
      label: 'Tạo Lớp học',
      subtitle: 'Thêm lớp mới & gán học viên',
      icon: Users,
      onSelect: onOpenClassManager,
    },
    {
      id: 'new-assignment',
      label: 'Tạo Đề / Bài tập',
      subtitle: 'TOEIC, IELTS hoặc THPT QG',
      icon: Link2,
      onSelect: () => onQuickCreateTab('assignments'),
    },
    {
      id: 'new-writing',
      label: 'Giao bài Writing',
      subtitle: 'Khóa Paste & AI Anti-Cheat',
      icon: PenTool,
      onSelect: () => onQuickCreateTab('writing'),
    },
    {
      id: 'new-clinic',
      label: 'Tạo Phòng khám Cấu trúc',
      subtitle: 'Luyện câu 4 chặng có bắt bẫy',
      icon: Stethoscope,
      onSelect: () => onQuickCreateTab('clinic'),
    },
    {
      id: 'new-speaking',
      label: 'Giao bài Speaking',
      subtitle: 'Shadowing & Chấm mốc giây',
      icon: Mic,
      onSelect: () => onQuickCreateTab('speaking'),
    },
    {
      id: 'new-speed-reading',
      label: 'Giao bài Đọc nhanh',
      subtitle: 'Pacer WPM & Quét từ khóa',
      icon: Zap,
      onSelect: () => onQuickCreateTab('speed-reading'),
    },
  ];

  const teacherAccountItems: LucianAccountMenuItem[] = [
    {
      id: 'supabase',
      label: 'Cấu hình Supabase Live',
      subtitle: isLiveSupabase ? 'Đang kết nối Cloud' : 'Đang dùng Demo Sandbox',
      icon: Database,
      onClick: onOpenSupabaseSettings,
    },
    ...(onToggleSidebarTheme
      ? [
          {
            id: 'toggle-sidebar-theme',
            label:
              sidebarTheme === 'light'
                ? 'Đổi Sidebar nền Tối (#040)'
                : 'Đổi Sidebar nền Sáng (#417)',
            subtitle: 'Chuyển nhanh phong cách thanh bên',
            icon: Palette,
            onClick: onToggleSidebarTheme,
          },
        ]
      : []),
    {
      id: 'export-json',
      label: 'Xuất sao lưu JSON',
      icon: Download,
      onClick: onExportJson,
    },
    ...(!isLiveSupabase
      ? [
          {
            id: 'import-json',
            label: 'Nhập dữ liệu JSON',
            icon: Upload,
            onClick: onImportJsonClick,
          },
          {
            id: 'reset-demo',
            label: 'Khôi phục dữ liệu mẫu',
            icon: RotateCcw,
            onClick: onOpenResetDemo,
          },
        ]
      : []),
    {
      id: 'signout',
      label: 'Đăng xuất',
      icon: LogOut,
      tone: 'danger',
      dividerBefore: true,
      onClick: onSignOut,
    },
  ];

  return (
    <header className="no-print sticky top-0 z-30 h-14 shrink-0">
      {/* Separated blur surface so fixed/absolute children are never trapped by backdrop-filter */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[var(--ux-surface)]/95 backdrop-blur-md border-b border-[var(--ux-border)]"
      />

      <div className="relative z-10 h-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-2 flex-nowrap">
        {/* Left: Mobile radial trigger + Class switcher + Track Switcher */}
        <div className="flex items-center gap-2 min-w-0 shrink">
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              onOpenMobileSidebar({
                x: r.left + r.width / 2,
                y: r.top + r.height / 2,
              });
            }}
            className="lg:hidden p-1.5 rounded-lg text-[var(--ux-muted)] hover:bg-[var(--ux-hover)] hover:text-[var(--ux-ink)] shrink-0"
            aria-label="Mở menu điều hướng"
          >
            <Menu className="w-4 h-4" />
          </button>

          {/* Class Context Rich Dropdown (#413) */}
          <LucianRichDropdown
            align="left"
            label={`Lớp: ${classLabel}`}
            icon={Users}
            triggerClassName="max-w-[170px] sm:max-w-[210px]"
            items={[
              {
                id: 'cls-all',
                label: 'Tất cả lớp',
                description: `Hiển thị toàn bộ ${realStudentsCount} học viên`,
                badge: `${realStudentsCount} HS`,
                icon: Users,
                pastel: 'violet',
                active: selectedClassId === 'all',
                onSelect: () => onSelectClass('all'),
              },
              ...activeClasses.map((cls): LucianRichDropdownItem => ({
                id: cls.id,
                label: cls.name,
                description: cls.description || 'Lớp học đang hoạt động',
                badge: `${memberCountByClass.get(cls.id) ?? 0} HS`,
                icon: Users,
                pastel: 'mint',
                active: selectedClassId === cls.id,
                onSelect: () => onSelectClass(cls.id),
              })),
              {
                id: 'manage-classes',
                label: 'Quản lý / Tạo Lớp học mới',
                description: 'Thêm lớp, sắp xếp học viên & mã màu',
                icon: Plus,
                pastel: 'sky',
                dividerBefore: true,
                onSelect: onOpenClassManager,
              },
            ]}
          />

          {/* Compact Track Dropdown on md–xl (<1536px) so Topbar Announcement Pill never collides */}
          <div className="hidden md:inline-flex 2xl:hidden shrink-0">
            <LucianRichDropdown
              align="left"
              label={`Hệ: ${TOPBAR_TRACKS.find((t) => t.id === activeTrackValue)?.label ?? 'Tất cả'}`}
              icon={Palette}
              items={TOPBAR_TRACKS.map((tr) => ({
                id: `tr-${tr.id}`,
                label: tr.label,
                icon: Palette,
                pastel: 'amber',
                active: activeTrackValue === tr.id,
                onSelect: () => onSelectTrack(tr.id),
              }))}
            />
          </div>

          {/* Full Track Elastic Switcher (#416) on 2xl+ (>= 1536px) */}
          <div className="hidden 2xl:inline-flex shrink-0">
            <LucianElasticTabs
              size="sm"
              items={TOPBAR_TRACKS}
              value={activeTrackValue}
              onChange={(tr) => onSelectTrack(tr)}
            />
          </div>
        </div>

        {/* Right: Announcement + Command Palette + Morphing Quick Create + Student Portal + AI Report + Account */}
        <div className="flex items-center gap-2 shrink-0">
          {(pendingGradingCount > 0 || pendingVocabCount > 0 || openIssueCount > 0) &&
          onNavigateTab ? (
            <>
              {/* Compact non-truncating badge button on xl (1280px–1535px) so text never squeezes to h... */}
              <button
                type="button"
                onClick={() => {
                  if (pendingGradingCount > 0) onNavigateTab('submissions');
                  else if (openIssueCount > 0) {
                    if (onOpenIssuesTab) onOpenIssuesTab();
                    else onNavigateTab('submissions');
                  } else {
                    onNavigateTab('vocab');
                  }
                }}
                className={`hidden xl:inline-flex 2xl:hidden items-center gap-1.5 h-8 px-2.5 rounded-full border text-xs font-semibold whitespace-nowrap transition-colors ${
                  pendingGradingCount > 0
                    ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                }`}
                title="Mở nhanh danh sách chờ xử lý"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">
                  {pendingGradingCount > 0
                    ? `Chờ chấm · ${pendingGradingCount}`
                    : openIssueCount > 0
                    ? `Báo lỗi · ${openIssueCount}`
                    : `Từ chờ duyệt · ${pendingVocabCount}`}
                </span>
              </button>

              {/* Full rotating announcement pill on 2xl+ (>=1536px) */}
              <div className="hidden 2xl:block max-w-[340px]">
                <LucianAnnouncementPill
                  items={[
                    ...(pendingGradingCount > 0
                      ? [
                          {
                            id: 'pending-grade',
                            tag: 'Chờ chấm',
                            text: `${pendingGradingCount} bài cần chấm / duyệt`,
                            actionLabel: 'Chấm',
                            tone: 'danger' as const,
                            onAction: () => onNavigateTab('submissions'),
                          },
                        ]
                      : []),
                    ...(openIssueCount > 0
                      ? [
                          {
                            id: 'open-issues',
                            tag: 'Báo lỗi đề',
                            text: `${openIssueCount} phản hồi HS cần kiểm tra`,
                            actionLabel: 'Xem',
                            tone: 'warn' as const,
                            onAction: () => {
                              if (onOpenIssuesTab) onOpenIssuesTab();
                              else onNavigateTab('submissions');
                            },
                          },
                        ]
                      : []),
                    ...(pendingVocabCount > 0
                      ? [
                          {
                            id: 'pending-vocab',
                            tag: 'Từ đề xuất',
                            text: `${pendingVocabCount} từ HS chờ duyệt`,
                            actionLabel: 'Duyệt',
                            tone: 'warn' as const,
                            onAction: () => onNavigateTab('vocab'),
                          },
                        ]
                      : []),
                  ] as LucianAnnouncementItem[]}
                />
              </div>
            </>
          ) : null}

          {/* 1. Command Palette Trigger */}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-2 h-8 px-2.5 rounded-lg bg-[var(--ux-page)] border border-[var(--ux-border)] text-xs text-[var(--ux-muted)] hover:text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] transition-colors"
            title="Tìm nhanh học sinh, phòng học liệu & lệnh (⌘K / Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden lg:inline font-medium">Tìm nhanh</span>
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-medium text-[var(--ux-muted)] bg-[var(--ux-card)] border border-[var(--ux-border)] rounded">
              ⌘K
            </kbd>
          </button>

          {/* 2. Lucian Morphing Quick Create Pill (#475) */}
          <div className="hidden sm:block">
            <LucianMorphingMenu
              label="Tạo nhanh"
              align="right"
              items={quickCreateItems}
            />
          </div>

          {/* 3. Student Portal Rich Dropdown (#413) */}
          <LucianRichDropdown
            align="right"
            label={<span className="hidden xl:inline">Cổng Học sinh</span>}
            icon={GraduationCap}
            items={[
              {
                id: 'copy-hub-link',
                label: 'Copy Link Cổng Học sinh',
                description: 'Gửi link chung để học viên nhập mã PIN',
                icon: Copy,
                pastel: 'violet',
                disabled: students.length === 0,
                onSelect: onCopyStudentPortalLink,
              },
              {
                id: 'preview-hub',
                label: 'Xem thử Cổng Học sinh (Zero-Write)',
                description: 'Trải nghiệm giao diện HS không lưu dữ liệu',
                icon: Eye,
                pastel: 'sky',
                disabled: students.length === 0,
                onSelect: onPreviewStudentPortal,
              },
              {
                id: 'demo-student',
                label: demoBusy
                  ? 'Đang chuẩn bị...'
                  : demoStudent
                    ? 'Mở Học sinh Thử nghiệm'
                    : 'Tạo & Mở HS Thử nghiệm',
                description: demoStudent
                  ? `Mã đăng nhập thử nhanh`
                  : 'Tạo 1 tài khoản thử tách biệt dữ liệu thật',
                badge: demoStudent ? `PIN ${demoStudent.pin_code}` : undefined,
                icon: UserCheck,
                pastel: 'mint',
                dividerBefore: true,
                disabled: demoBusy,
                onSelect: onQuickOpenDemoStudent,
              },
              ...(demoStudent
                ? [
                    {
                      id: 'reset-demo-student',
                      label: 'Reset lịch sử HS Thử nghiệm',
                      description: 'Xóa sạch bài nộp thử để test lại từ đầu',
                      icon: RotateCcw,
                      tone: 'danger' as const,
                      disabled: demoBusy,
                      onSelect: onQuickResetDemoStudent,
                    },
                  ]
                : []),
            ]}
          />

          {/* 4. Primary AI Report CTA */}
          <button
            type="button"
            onClick={onOpenAiReport}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--ux-accent)] hover:bg-[var(--ux-accent-hover)] text-white text-xs font-semibold shadow-xs transition-colors"
            title="Xuất báo cáo tiến độ từng học sinh gửi AI phân tích"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Báo cáo AI</span>
          </button>

          {/* 5. Lucian Account Menu (#408) */}
          <LucianAccountMenu
            name={teacher.name}
            subtitle={isLiveSupabase ? 'Supabase Live' : 'Demo Sandbox'}
            online={isLiveSupabase}
            compactTrigger
            headerSlot={
              <div className="text-[11px] text-[var(--ux-muted)] truncate">
                {teacher.email} · v{__APP_VERSION__}
              </div>
            }
            items={teacherAccountItems}
          />
        </div>
      </div>
    </header>
  );
};
