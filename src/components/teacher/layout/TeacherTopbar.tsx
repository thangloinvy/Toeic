import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Eye,
  GraduationCap,
  Menu,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type {
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  StudentRecord,
} from '../../../types';

interface TeacherTopbarProps {
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  selectedClassId: string | 'all';
  onSelectClass: (id: string | 'all') => void;
  selectedTrack: AssignmentTrack | 'all';
  onSelectTrack: (track: AssignmentTrack | 'all') => void;
  onOpenClassManager: () => void;
  onOpenMobileSidebar: () => void;
  onOpenCommandPalette: () => void;
  onCopyStudentPortalLink: () => void;
  onPreviewStudentPortal: () => void;
  demoStudent: StudentRecord | null;
  demoBusy: boolean;
  onQuickOpenDemoStudent: () => void;
  onQuickResetDemoStudent: () => void;
  onOpenAiReport: () => void;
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
  onCopyStudentPortalLink,
  onPreviewStudentPortal,
  demoStudent,
  demoBusy,
  onQuickOpenDemoStudent,
  onQuickResetDemoStudent,
  onOpenAiReport,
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

  return (
    <header className="no-print sticky top-0 z-30 h-14 bg-white/90 backdrop-blur border-b border-slate-200/80">
      <div className="h-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Left: Mobile drawer trigger + Class switcher + Track Segmented Control */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0"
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
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white border border-slate-200/90 text-xs text-slate-700 hover:bg-slate-50/80 hover:border-slate-300 transition-colors max-w-[200px] sm:max-w-[240px]"
            >
              <span className="text-slate-400 font-medium hidden sm:inline">
                Lớp:
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {classLabel}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {classMenuOpen ? (
              <div className="absolute left-0 top-full mt-1.5 z-50 w-64 bg-white border border-slate-200/90 rounded-xl shadow-lg p-1.5 text-xs">
                <div className="max-h-60 overflow-y-auto space-y-0.5 clean-scroll">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectClass('all');
                      setClassMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg transition-colors ${
                      selectedClassId === 'all'
                        ? 'bg-indigo-50/70 text-indigo-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100/80 font-medium'
                    }`}
                  >
                    <span>Tất cả lớp ({realStudentsCount} HS)</span>
                    {selectedClassId === 'all' ? (
                      <Check className="w-3.5 h-3.5 text-indigo-600" />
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
                            ? 'bg-indigo-50/70 text-indigo-700 font-semibold'
                            : 'text-slate-700 hover:bg-slate-100/80 font-medium'
                        }`}
                      >
                        <span className="truncate flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                          <span className="truncate">{cls.name}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 shrink-0 tabular-nums">
                          <span>{count} HS</span>
                          {active ? (
                            <Check className="w-3.5 h-3.5 text-indigo-600" />
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-1.5 mt-1.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setClassMenuOpen(false);
                      onOpenClassManager();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-indigo-600 hover:bg-indigo-50 font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Quản lý / Tạo Lớp học mới</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Direct Quick Create Class Trigger */}
          <button
            type="button"
            onClick={onOpenClassManager}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-white border border-slate-200/90 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 transition-colors shrink-0"
            title="Mở trình tạo nhanh / quản lý Lớp học"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tạo Lớp</span>
          </button>

          {/* Track Segmented Control */}
          <div className="hidden md:inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/60">
            {TOPBAR_TRACKS.map((tr) => {
              const active = activeTrackValue === tr.id;
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => onSelectTrack(tr.id)}
                  className={`px-2.5 py-1 rounded-md text-xs transition-all whitespace-nowrap ${
                    active
                      ? 'bg-white shadow-xs text-slate-900 font-medium'
                      : 'text-slate-600 hover:text-slate-900 font-normal'
                  }`}
                >
                  {tr.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: 3 Minimalist Action Clusters */}
        <div className="flex items-center gap-2 shrink-0">
          {/* 1. Command Palette Trigger */}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-2 h-8 px-2.5 rounded-lg bg-slate-50/90 border border-slate-200/90 text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-100/80 transition-colors"
            title="Tìm nhanh học sinh, phòng học liệu & lệnh (⌘K / Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden sm:inline font-medium">Tìm nhanh</span>
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-medium text-slate-400 bg-white border border-slate-200 rounded">
              ⌘K
            </kbd>
          </button>

          {/* 2. Consolidated Student Portal Menu */}
          <div ref={portalMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setPortalMenuOpen((v) => !v);
                setClassMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white border border-slate-200/90 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors"
            >
              <GraduationCap className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Cổng Học sinh</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {portalMenuOpen ? (
              <div className="absolute right-0 top-full mt-1.5 z-50 w-72 bg-white border border-slate-200/90 rounded-xl shadow-lg p-1.5 text-xs">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Kiểm tra & Gửi học sinh
                </div>

                <button
                  type="button"
                  disabled={students.length === 0}
                  onClick={() => {
                    setPortalMenuOpen(false);
                    onCopyStudentPortalLink();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100/80 font-medium disabled:opacity-40"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  <span>Copy Link Cổng Học sinh</span>
                </button>

                <button
                  type="button"
                  disabled={students.length === 0}
                  onClick={() => {
                    setPortalMenuOpen(false);
                    onPreviewStudentPortal();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100/80 font-medium disabled:opacity-40"
                >
                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                  <span>Xem thử Cổng Học sinh (Zero-Write)</span>
                </button>

                <div className="my-1.5 border-t border-slate-100" />

                <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Học sinh Thử nghiệm
                </div>

                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={() => {
                    setPortalMenuOpen(false);
                    onQuickOpenDemoStudent();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100/80 font-medium disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      {demoBusy
                        ? 'Đang chuẩn bị...'
                        : demoStudent
                          ? 'Mở Học sinh Thử nghiệm'
                          : 'Tạo & Mở HS Thử nghiệm'}
                    </span>
                  </span>
                  {demoStudent ? (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-semibold">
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

          {/* 3. Primary AI Report CTA */}
          <button
            type="button"
            onClick={onOpenAiReport}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors"
            title="Xuất báo cáo tiến độ từng học sinh gửi AI phân tích"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Báo cáo AI</span>
          </button>
        </div>
      </div>
    </header>
  );
};
