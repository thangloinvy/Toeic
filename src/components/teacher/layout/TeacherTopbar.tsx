import React, { useMemo } from 'react';
import {
  Copy,
  Database,
  Download,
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
  FcAccountMenu,
  FcAccountMenuItem,
  FcElasticTabs,
  FcMorphMenuItem,
  FcMorphingMenu,
  FcRichDropdown,
  FcRichDropdownItem,
} from '../../ui/patterns';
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
  bellDetails?: React.ComponentProps<typeof TeacherPendingGradingBell>["bellDetails"];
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
  sidebarTheme: _sidebarTheme = 'light',
  onToggleSidebarTheme: _onToggleSidebarTheme,
  pendingGradingCount = 0,
  pendingGroupsByStudent = [],
  bellDetails,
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

  const quickCreateItems: FcMorphMenuItem[] = [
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
    {
      id: 'ai-report',
      label: 'Báo cáo AI học viên',
      subtitle: 'Xuất phân tích tiến độ cá nhân',
      icon: Sparkles,
      onSelect: onOpenAiReport,
    },
  ];

  const teacherAccountItems: FcAccountMenuItem[] = [
    {
      id: 'open-student-hub',
      label: 'Mở Cổng Học sinh',
      subtitle: 'Kiểm tra giao diện bằng PIN Học sinh Test',
      icon: GraduationCap,
      onClick: onOpenStudentPortalLink,
    },
    {
      id: 'copy-hub-link',
      label: 'Copy Link Cổng Học sinh',
      subtitle: students.length > 0 ? 'Gửi link để học viên nhập mã PIN' : 'Chưa có học viên',
      icon: Copy,
      onClick: onCopyStudentPortalLink,
    },
    {
      id: 'demo-student',
      label: demoBusy
        ? 'Đang chuẩn bị...'
        : demoStudent
          ? `Mở HS Thử nghiệm (PIN ${demoStudent.pin_code})`
          : 'Tạo & Mở HS Thử nghiệm',
      subtitle: 'Tách biệt hoàn toàn dữ liệu lớp thật',
      icon: UserCheck,
      onClick: onQuickOpenDemoStudent,
    },
    ...(demoStudent
      ? [
          {
            id: 'reset-demo-student',
            label: 'Reset lịch sử HS Thử nghiệm',
            icon: RotateCcw,
            tone: 'danger' as const,
            onClick: onQuickResetDemoStudent,
          },
        ]
      : []),
    {
      id: 'ai-report-menu',
      label: 'Báo cáo AI học viên',
      subtitle: 'Tổng hợp tiến độ & lỗi sai cá nhân',
      icon: Sparkles,
      onClick: onOpenAiReport,
    },
    {
      id: 'supabase',
      label: 'Cấu hình kết nối dữ liệu',
      subtitle: isLiveSupabase ? 'Đang kết nối Cloud' : 'Đang dùng Demo Sandbox',
      icon: Database,
      dividerBefore: true,
      onClick: onOpenSupabaseSettings,
    },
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
        className="fc-shellbar fc-brandbar fc-brandbar--teacher pointer-events-none absolute inset-0"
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
            className="lg:hidden inline-flex min-h-11 min-w-11 items-center justify-center p-1.5 rounded-lg text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] hover:text-[var(--fc-ui-text)] shrink-0"
            aria-label="Mở menu điều hướng"
          >
            <Menu className="w-4 h-4" />
          </button>

          {/* Class Context Rich Dropdown (#413) */}
          <FcRichDropdown
            align="left"
            label={<>
              <span className="sr-only md:not-sr-only md:block md:truncate">{`Lớp: ${classLabel}`}</span>
              <span aria-hidden="true" className="md:hidden">Lớp</span>
            </>}
            icon={Users}
            className="min-w-0 max-md:flex-1 shrink!"
            triggerClassName="min-w-0 max-md:min-h-11 max-md:px-2.5 max-md:[&_.fc-rich-chevron]:hidden md:max-w-[240px]"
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
              ...activeClasses.map((cls): FcRichDropdownItem => ({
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
            <FcRichDropdown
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
            <FcElasticTabs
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
              bellDetails={bellDetails}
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
              className="hidden 2xl:inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)]/90 border border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)] text-xs font-bold whitespace-nowrap shadow-2xs transition-colors"
            >
              <span className="size-1.5 rounded-full bg-[var(--fc-study-pending)]" aria-hidden="true" />
              <span>Từ đề xuất · {pendingVocabCount}</span>
            </button>
          ) : null}

          {/* 1. Command Palette Trigger */}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Tìm nhanh"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 px-3 rounded-xl bg-[var(--fc-ui-paper)] border border-[var(--fc-ui-divider)] text-xs text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] hover:border-[var(--fc-study-control)] shadow-2xs transition-all"
            title="Tìm nhanh học sinh, phòng học liệu & lệnh (⌘K / Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden min-[1210px]:inline font-medium">Tìm nhanh</span>
            <kbd className="hidden min-[1320px]:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--fc-ui-muted)] bg-white border border-[var(--fc-ui-divider)] rounded-md shadow-2xs">
              ⌘K
            </kbd>
          </button>

          {/* 2. Fluency Coach Morphing Quick Create Pill (#475) */}
          <div className="hidden md:block">
            <FcMorphingMenu
              label="Tạo nhanh"
              align="right"
              items={quickCreateItems}
            />
          </div>

          {/* 3. Fluency Coach Account Menu (#408) — also houses Student Portal & AI Report actions */}
          <div className="max-md:[&_.fc-avatar-btn]:min-h-11 max-md:[&_.fc-avatar-btn]:min-w-11 max-md:[&_.fc-avatar-btn]:justify-center max-md:[&_.fc-avatar-btn]:p-0 max-md:[&_.fc-avatar-btn>svg]:hidden">
          <FcAccountMenu
            name={teacher.name}
            subtitle={isLiveSupabase ? 'Supabase Live' : 'Demo Sandbox'}
            online={isLiveSupabase}
            compactTrigger
            headerSlot={
              <div className="text-[11px] text-[var(--fc-ui-muted)] truncate">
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
