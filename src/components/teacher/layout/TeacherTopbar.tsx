import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Database,
  Download,
  Eye,
  GraduationCap,
  Link2,
  LogOut,
  Menu,
  Mic,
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
} from '../../../types';
import {
  LucianAccountMenu,
  LucianAccountMenuItem,
  LucianElasticTabs,
  LucianMorphMenuItem,
  LucianMorphingMenu,
} from '../../ui/lucian';

interface TeacherTopbarProps {
  teacher: TeacherProfile;
  isLiveSupabase: boolean;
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
  const [classMenuOpen, setClassMenuOpen] = useState(false);
  const [portalMenuOpen, setPortalMenuOpen] = useState(false);
  const classMenuRef = useRef<HTMLDivElement | null>(null);
  const portalMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!classMenuOpen && !portalMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        classMenuRef.current &&
        !classMenuRef.current.contains(e.target as Node)
      ) {
        setClassMenuOpen(false);
      }
      if (
        portalMenuRef.current &&
        !portalMenuRef.current.contains(e.target as Node)
      ) {
        setPortalMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setClassMenuOpen(false);
        setPortalMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [classMenuOpen, portalMenuOpen]);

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
    <header className="no-print sticky top-0 z-30 h-14 bg-[var(--ux-surface)]/95 backdrop-blur-md border-b border-[var(--ux-border)]">
      <div className="h-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Left: Mobile radial trigger + Class switcher + Track Elastic Switcher */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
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

          {/* Class Context Dropdown */}
          <div ref={classMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setClassMenuOpen((v) => !v);
                setPortalMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[var(--ux-card)] border border-[var(--ux-border)] text-xs text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] transition-colors max-w-[190px] sm:max-w-[230px]"
            >
              <span className="text-[var(--ux-muted)] font-medium hidden sm:inline">
                Lớp:
              </span>
              <span className="font-semibold text-[var(--ux-ink)] truncate">
                {classLabel}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--ux-muted)] shrink-0" />
            </button>

            {classMenuOpen ? (
              <div className="absolute left-0 top-full mt-1.5 z-50 w-64 bg-[var(--ux-card)] border border-[var(--ux-border)] rounded-xl shadow-lg p-1.5 text-xs">
                <div className="max-h-60 overflow-y-auto space-y-0.5 clean-scroll">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectClass('all');
                      setClassMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg transition-colors ${
                      selectedClassId === 'all'
                        ? 'bg-[var(--ux-accent-soft)] text-[var(--ux-accent)] font-semibold'
                        : 'text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium'
                    }`}
                  >
                    <span>Tất cả lớp ({realStudentsCount} HS)</span>
                    {selectedClassId === 'all' ? (
                      <Check className="w-3.5 h-3.5 text-[var(--ux-accent)]" />
                    ) : null}
                  </button>

                  {activeClasses.map((cls) => {
                    const count = memberCountByClass.get(cls.id) ?? 0;
                    const active = selectedClassId === cls.id;
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() => {
                          onSelectClass(cls.id);
                          setClassMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg transition-colors ${
                          active
                            ? 'bg-[var(--ux-accent-soft)] text-[var(--ux-accent)] font-semibold'
                            : 'text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium'
                        }`}
                      >
                        <span className="truncate flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                          <span className="truncate">{cls.name}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ux-muted)] shrink-0 tabular-nums">
                          <span>{count} HS</span>
                          {active ? (
                            <Check className="w-3.5 h-3.5 text-[var(--ux-accent)]" />
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-1.5 mt-1.5 border-t border-[var(--ux-border)]">
                  <button
                    type="button"
                    onClick={() => {
                      setClassMenuOpen(false);
                      onOpenClassManager();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[var(--ux-accent)] hover:bg-[var(--ux-accent-soft)] font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Quản lý / Tạo Lớp học mới</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Track Elastic Switcher (#416) */}
          <div className="hidden md:inline-flex">
            <LucianElasticTabs
              size="sm"
              items={TOPBAR_TRACKS}
              value={activeTrackValue}
              onChange={(tr) => onSelectTrack(tr)}
            />
          </div>
        </div>

        {/* Right: Command Palette + Morphing Quick Create + Student Portal + AI Report + Account */}
        <div className="flex items-center gap-2 shrink-0">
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

          {/* 3. Consolidated Student Portal Menu */}
          <div ref={portalMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setPortalMenuOpen((v) => !v);
                setClassMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[var(--ux-card)] border border-[var(--ux-border)] text-xs font-medium text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] transition-colors"
            >
              <GraduationCap className="w-3.5 h-3.5 text-[var(--ux-muted)]" />
              <span className="hidden xl:inline">Cổng Học sinh</span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--ux-muted)]" />
            </button>

            {portalMenuOpen ? (
              <div className="absolute right-0 top-full mt-1.5 z-50 w-72 bg-[var(--ux-card)] border border-[var(--ux-border)] rounded-xl shadow-lg p-1.5 text-xs">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ux-muted)] uppercase tracking-wider">
                  Kiểm tra &amp; Gửi học sinh
                </div>

                <button
                  type="button"
                  disabled={students.length === 0}
                  onClick={() => {
                    setPortalMenuOpen(false);
                    onCopyStudentPortalLink();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium disabled:opacity-40"
                >
                  <Copy className="w-3.5 h-3.5 text-[var(--ux-muted)]" />
                  <span>Copy Link Cổng Học sinh</span>
                </button>

                <button
                  type="button"
                  disabled={students.length === 0}
                  onClick={() => {
                    setPortalMenuOpen(false);
                    onPreviewStudentPortal();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium disabled:opacity-40"
                >
                  <Eye className="w-3.5 h-3.5 text-[var(--ux-muted)]" />
                  <span>Xem thử Cổng Học sinh (Zero-Write)</span>
                </button>

                <div className="my-1.5 border-t border-[var(--ux-border)]" />

                <div className="px-2.5 py-1 text-[11px] font-semibold text-[var(--ux-muted)] uppercase tracking-wider">
                  Học sinh Thử nghiệm
                </div>

                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={() => {
                    setPortalMenuOpen(false);
                    onQuickOpenDemoStudent();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] font-medium disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <UserCheck className="w-3.5 h-3.5 text-[var(--ux-accent)]" />
                    <span>
                      {demoBusy
                        ? 'Đang chuẩn bị...'
                        : demoStudent
                          ? 'Mở Học sinh Thử nghiệm'
                          : 'Tạo & Mở HS Thử nghiệm'}
                    </span>
                  </span>
                  {demoStudent ? (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--ux-surface-2)] text-[var(--ux-ink)] font-mono text-[10px] font-semibold">
                      PIN {demoStudent.pin_code}
                    </span>
                  ) : null}
                </button>

                {demoStudent ? (
                  <button
                    type="button"
                    disabled={demoBusy}
                    onClick={() => {
                      setPortalMenuOpen(false);
                      onQuickResetDemoStudent();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-rose-600 hover:bg-rose-50 font-medium disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset lịch sử HS Thử nghiệm</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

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
