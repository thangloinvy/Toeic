import React from 'react';
import {
  FolderKanban,
  Layers,
  Play,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  StudentRecord,
  TRACK_META,
  getClassColorOption,
} from '../../../types';

interface ClassTrackFilterBarProps {
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  selectedClassId: string | 'all';
  onSelectClass: (classId: string | 'all') => void;
  selectedTrack: AssignmentTrack | 'all';
  onSelectTrack: (track: AssignmentTrack | 'all') => void;
  onOpenClassManager: () => void;
  onQuickOpenDemoStudent: () => void;
  onQuickResetDemoStudent?: () => void;
  demoBusy?: boolean;
}

const TRACK_FILTERS: Array<{ id: AssignmentTrack | 'all'; label: string }> = [
  { id: 'all', label: 'Tất cả mục tiêu' },
  { id: 'toeic', label: 'TOEIC' },
  { id: 'ielts', label: 'IELTS' },
  { id: 'thptqg', label: 'THPT QG' },
  { id: 'communication', label: 'Giao tiếp' },
  { id: 'speed_reading', label: 'Đọc nhanh' },
];

export const ClassTrackFilterBar: React.FC<ClassTrackFilterBarProps> = ({
  classes,
  classMembers,
  students,
  selectedClassId,
  onSelectClass,
  selectedTrack,
  onSelectTrack,
  onOpenClassManager,
  onQuickOpenDemoStudent,
  onQuickResetDemoStudent,
  demoBusy = false,
}) => {
  const activeClasses = classes.filter((c) => !c.is_archived);
  const realStudentCount = students.filter((s) => !s.is_demo_account).length;
  const demoStudent = students.find((s) => s.is_demo_account);

  const memberCountByClass = new Map<string, number>();
  for (const m of classMembers) {
    const isDemo = students.some((s) => s.id === m.student_id && s.is_demo_account);
    if (!isDemo) {
      memberCountByClass.set(m.class_id, (memberCountByClass.get(m.class_id) ?? 0) + 1);
    }
  }

  return (
    <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5">
      <div className="max-w-[1400px] mx-auto flex flex-col gap-2">
        {/* Row 1: Classes + Manager + Demo Student quick action */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1">
              <Users className="w-3.5 h-3.5 text-indigo-600" />
              Lớp học:
            </span>
            <button
              type="button"
              onClick={() => onSelectClass('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                selectedClassId === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tất cả ({realStudentCount} HS)
            </button>

            {activeClasses.map((cls) => {
              const colorOpt = getClassColorOption(cls.color);
              const count = memberCountByClass.get(cls.id) ?? 0;
              const isSelected = selectedClassId === cls.id;
              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => onSelectClass(isSelected ? 'all' : cls.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : `${colorOpt.pillClass} hover:opacity-90`
                  }`}
                  title={cls.description || cls.name}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isSelected ? 'bg-white' : colorOpt.dotClass
                    }`}
                  />
                  <span>{cls.name}</span>
                  <span className="opacity-75 text-[11px]">({count})</span>
                </button>
              );
            })}

            {activeClasses.length === 0 && (
              <span className="text-xs text-slate-400 italic px-1">
                Chưa có lớp học — bấm "Quản lý Lớp" để tạo lớp TOEIC/IELTS/THPT QG.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenClassManager}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 transition-colors"
            >
              <FolderKanban className="w-3.5 h-3.5" />
              Quản lý Lớp ({activeClasses.length})
            </button>

            <div className="inline-flex items-center rounded-lg border border-violet-200 bg-violet-50 overflow-hidden">
              <button
                type="button"
                disabled={demoBusy}
                onClick={onQuickOpenDemoStudent}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-violet-800 hover:bg-violet-100 transition-colors disabled:opacity-50"
                title={
                  demoStudent
                    ? `Mở Cổng HS Thử nghiệm (PIN: ${demoStudent.pin_code})`
                    : 'Tạo & mở nhanh Tài khoản Học sinh Thử nghiệm trên Supabase thật'
                }
              >
                <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                <span>
                  {demoStudent
                    ? `HS Thử nghiệm (PIN: ${demoStudent.pin_code})`
                    : 'Tạo HS Thử nghiệm'}
                </span>
                <Play className="w-3 h-3" />
              </button>
              {demoStudent && onQuickResetDemoStudent && (
                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={onQuickResetDemoStudent}
                  className="px-2 py-1 border-l border-violet-200 text-violet-700 hover:bg-violet-100 transition-colors disabled:opacity-50"
                  title="Reset sạch bài nộp, lỗi & game của tài khoản Thử nghiệm"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Multi-track filter pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1">
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
            Mục tiêu:
          </span>
          {TRACK_FILTERS.map((f) => {
            const active = selectedTrack === f.id;
            const meta = f.id !== 'all' ? TRACK_META[f.id] : null;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectTrack(f.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-slate-800 text-white border-slate-800'
                    : meta
                    ? `${meta.badgeClass} hover:opacity-90`
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {meta && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-white' : meta.dotClass
                    }`}
                  />
                )}
                {f.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
