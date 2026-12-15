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
import {
  isTestStudentAccount,
  type AssignmentTrack,
  type ClassMemberRecord,
  type ClassRecord,
  type QuestionIssueReportRecord,
  type StudentFeedbackNotificationRecord,
  type StudentRecord,
  type TeacherProfile,
  type TeacherTab,
} from '../../../types';
import type { UnifiedInboxItem } from '../../../utils/inboxClassifier';
import type { PendingStudentGroup } from '../../../utils/pendingGradingAuditor';
import {
  LucianAccountMenu,
  LucianAccountMenuItem,
  LucianElasticTabs,
  LucianMorphMenuItem,
  LucianMorphingMenu,
  LucianRichDropdown,
  LucianRichDropdownItem,
} from '../../ui/lucian';
import {
  TeacherPendingGradingBell,
  type UnseenFollowupQuestionBellItem,
} from './TeacherPendingGradingBell';

interface TeacherTopbarProps {
  teacher: TeacherProfile;
  isLiveSupabase: boolean;
  sidebarTheme?: 'light' | 'dark';
  onToggleSidebarTheme?: () => void;
  pendingGradingCount?: number;
  pendingGroupsByStudent?: PendingStudentGroup<UnifiedInboxItem>[];
  openIssueReports?: QuestionIssueReportRecord[];
  unseenFollowupQuestions?: UnseenFollowupQuestionBellItem[];
  pendingVocabCount?: number;
  openIssueCount?: number;
  onNavigateTab?: (tab: TeacherTab) => void;
  onSelectPendingItem?: (item: UnifiedInboxItem) => void;
  onQuickApprovePendingItem?: (item: UnifiedInboxItem) => Promise<void>;
  onOpenFollowupQuestion?: (receipt: StudentFeedbackNotificationRecord) => void;
  onMarkFollowupSeen?: (notificationId: string) => Promise<void> | void;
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
  onOpenStudentPortalLink: () => void;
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
  pendingGroupsByStudent = [],
  openIssueReports = [],
  unseenFollowupQuestions = [],
  pendingVocabCount = 0,
  openIssueCount: _openIssueCount = 0,
  onNavigateTab,
  onSelectPendingItem,
  onQuickApprovePendingItem,
  onOpenFollowupQuestion,
  onMarkFollowupSeen,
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
  onOpenStudentPortalLink,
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
    () => students.filter((s) => !isTestStudentAccount(s)).length,
    [students]
  );
  const activeClasses = useMemo(
    () => classes.filter((c) => !c.is_archived),
    [classes]
  );

  const memberCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    const validIds = new Set(
      students.filter((s) => !isTestStudentAccount(s)).map((s) => s.id)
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
    <header className="no-print sticky top-0 z-30 h-14 shrink-0 max-[359px]:h-auto">
      {/* Solid surface preserves fixed popovers and a legible sticky header. */}
      <div
        aria-hidden="true"
        className="atelier-shellbar atelier-brandbar atelier-brandbar--teacher pointer-events-none absolute inset-0"
      />

      <div className="relative z-10 h-full max-w-[1440px] mx-auto px-2 md:px-6 flex items-center justify-between gap-1 md:gap-2 max-[359px]:h-auto max-[359px]:flex-wrap max-[359px]:py-1">
        {/* Left: Mobile radial trigger + Class switcher + Track Switcher */}
        <div className="flex items-center gap-1 min-w-0 max-md:flex-1 max-[359px]:basis-full md:gap-2">
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              onOpenMobileSidebar({
                x: r.left + r.width / 2,
                y: r.top + r.height / 2,
              });
            }}
            className="lg:hidden inline-flex min-h-11 min-w-11 items-center justify-center md:min-h-0 md:min-w-0 p-1.5 rounded-lg text-[var(--ux-muted)] hover:bg-[var(--ux-hover)] hover:text-[var(--ux-ink)] shrink-0"
            aria-label="Mở menu điều hướng"
          >
            <Menu className="w-4 h-4" />
          </button>

          {/* Class Context Rich Dropdown (#413) */}
          <LucianRichDropdown
            align="left"
            label={<>
              <span className="sr-only md:not-sr-only md:block md:truncate">{`Lớp: ${classLabel}`}</span>
              <span aria-hidden="true" className="md:hidden">Lớp</span>
            </>}
            icon={Users}
            className="min-w-0 max-md:flex-1 shrink!"
            triggerClassName="min-w-0 max-md:min-h-11 max-md:px-2 max-md:[&_.lucian-rich-chevron]:hidden md:max-w-[185px]"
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

          {/* Compact Track Dropdown on md–wide (<1740px) so Topbar Announcement Pill never collides */}
          <div className="hidden md:inline-flex min-[1740px]:hidden shrink-0">
            <LucianRichDropdown
              align="left"
              label={`Hệ: ${TOPBAR_TRACKS.find((t) => t.id === activeTrackValue)?.label ?? 'Tất cả'}`}
              icon={Palette}
              triggerClassName="max-w-[165px]!"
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

          {/* Full Track Elastic Switcher (#416) at wide desktop (>= 1740px) */}
          <div className="hidden min-[1740px]:inline-flex shrink-0">
            <LucianElasticTabs
              size="sm"
              items={TOPBAR_TRACKS}
              value={activeTrackValue}
              onChange={(tr) => onSelectTrack(tr)}
            />
          </div>
        </div>

        {/* Right: Global Pending Bell + Vocab pill + Command Palette + Morphing Quick Create + Student Portal + AI Report + Account */}
        <div className="flex shrink-0 items-center gap-1 max-[359px]:w-full max-[359px]:justify-between md:gap-2">
          {onNavigateTab ? (
            <TeacherPendingGradingBell
              totalPendingCount={pendingGradingCount}
              groupedByStudent={pendingGroupsByStudent}
              openIssueReports={openIssueReports}
              unseenFollowupQuestions={unseenFollowupQuestions}
              onSelectInboxItem={(item) => {
                if (onSelectPendingItem) onSelectPendingItem(item);
                else onNavigateTab('submissions');
              }}
              onQuickApproveHomework={async (item) => {
                if (onQuickApprovePendingItem) {
                  await onQuickApprovePendingItem(item);
                }
              }}
              onOpenFollowupQuestion={onOpenFollowupQuestion}
              onMarkFollowupSeen={onMarkFollowupSeen}
              onOpenIssues={() => {
                if (onOpenIssuesTab) onOpenIssuesTab();
                else onNavigateTab('submissions');
              }}
              onOpenAllInbox={() => onNavigateTab('submissions')}
            />
          ) : null}

          {pendingVocabCount > 0 && onNavigateTab ? (
            <button
              type="button"
              onClick={() => onNavigateTab('vocab')}
              className="hidden 2xl:inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold whitespace-nowrap"
            >
              <span>Từ đề xuất · {pendingVocabCount}</span>
            </button>
          ) : null}

          {/* 1. Command Palette Trigger */}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Tìm nhanh"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 h-8 px-2.5 md:min-h-0 md:min-w-0 rounded-lg bg-[var(--ux-page)] border border-[var(--ux-border)] text-xs text-[var(--ux-muted)] hover:text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] transition-colors"
            title="Tìm nhanh học sinh, phòng học liệu & lệnh (⌘K / Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden min-[1210px]:inline font-medium">Tìm nhanh</span>
            <kbd className="hidden min-[1420px]:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-medium text-[var(--ux-muted)] bg-[var(--ux-card)] border border-[var(--ux-border)] rounded">
              ⌘K
            </kbd>
          </button>

          {/* 2. Lucian Morphing Quick Create Pill (#475) */}
          <div className="hidden md:block">
            <LucianMorphingMenu
              label="Tạo nhanh"
              align="right"
              items={quickCreateItems}
            />
          </div>

          {/* 3. Student Portal Rich Dropdown (#413) */}
          <LucianRichDropdown
            align="right"
            label={<span className="sr-only min-[1420px]:not-sr-only">Cổng Học sinh</span>}
            icon={GraduationCap}
            triggerClassName="max-md:min-h-11 max-md:min-w-11 max-md:justify-center max-md:px-0 max-md:[&_.lucian-rich-chevron]:hidden"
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
                id: 'open-student-hub',
                label: 'Mở link Học sinh',
                description: 'Mở Cổng Học sinh (/student) để kiểm tra bằng PIN Học sinh Test',
                icon: Eye,
                pastel: 'sky',
                onSelect: onOpenStudentPortalLink,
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
            aria-label="Báo cáo AI"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 h-8 px-3 md:min-h-0 md:min-w-0 rounded-lg bg-[var(--ux-accent)] hover:bg-[var(--ux-accent-hover)] text-white text-xs font-semibold shadow-xs transition-colors"
            title="Xuất báo cáo tiến độ từng học sinh gửi AI phân tích"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden min-[1210px]:inline">Báo cáo AI</span>
          </button>

          {/* 5. Lucian Account Menu (#408) */}
          <div className="max-md:[&_.lucian-avatar-btn]:min-h-11 max-md:[&_.lucian-avatar-btn]:min-w-11 max-md:[&_.lucian-avatar-btn]:justify-center max-md:[&_.lucian-avatar-btn]:p-0 max-md:[&_.lucian-avatar-btn>svg]:hidden">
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
      </div>
    </header>
  );
};
