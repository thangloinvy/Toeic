import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Flame, Users } from 'lucide-react';
import { isTestStudentAccount } from '../../../types';
import type {
  ErrorBankOverviewTotals,
  StudentPriorityLevel,
  StudentRosterRow,
} from '../../../utils/errorBankInsights';

interface ErrorBankOverviewProps {
  totals: ErrorBankOverviewTotals;
  roster: readonly StudentRosterRow[];
  multiHotspotCount: number;
  selectedStudentId: string | null;
  onSelectStudent: (studentId: string) => void;
  onOpenHotspots: () => void;
  scopeLabel?: string;
}

const COLLAPSED_COUNT = 8;

const LEVEL_STYLE: Record<
  StudentPriorityLevel,
  { dot: string; ring: string; label: string }
> = {
  urgent: { dot: 'bg-[var(--fc-study-error)]', ring: 'border-[#AF3047]/35', label: 'Cần xử lý gấp' },
  attention: { dot: 'bg-[var(--fc-study-pending)]', ring: 'border-[#85520A]/30', label: 'Cần theo dõi' },
  ok: { dot: 'bg-[var(--fc-study-success)]', ring: 'border-[var(--ux-line)]', label: 'Ổn định' },
};

const KpiCard: React.FC<{
  label: string;
  value: number | string;
  hint: string;
  tone: 'slate' | 'amber' | 'rose' | 'emerald';
  icon: React.ReactNode;
  onClick?: () => void;
}> = ({ label, value, hint, tone, icon, onClick }) => {
  const toneCls = {
    slate: 'bg-[var(--fc-study-workspace)] text-slate-700 border-[var(--atelier-rule)]',
    amber: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[#85520A]/25',
    rose: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[#AF3047]/25',
    emerald: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25',
  }[tone];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`text-left rounded-2xl border px-4 py-3 flex items-start gap-3 ${toneCls} ${
        onClick ? 'hover:shadow-sm transition-shadow cursor-pointer' : ''
      }`}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[11px] font-extrabold uppercase tracking-wide opacity-80">
          {label}
        </span>
        <span className="block text-2xl font-extrabold tabular-nums leading-tight">{value}</span>
        <span className="block text-[11px] font-medium opacity-80 leading-snug">{hint}</span>
      </span>
    </Tag>
  );
};

export const ErrorBankOverview: React.FC<ErrorBankOverviewProps> = ({
  totals,
  roster,
  multiHotspotCount,
  selectedStudentId,
  onSelectStudent,
  onOpenHotspots,
  scopeLabel,
}) => {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? roster : roster.slice(0, COLLAPSED_COUNT);
  const hiddenCount = Math.max(0, roster.length - visible.length);

  return (
    <section
      data-testid="error-bank-overview"
      className="space-y-3"
      aria-label="Tổng quan Kho Câu yếu"
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiCard
          label="Còn tồn đọng"
          value={totals.active}
          hint={`${totals.studentsWithIssues}/${totals.studentCount} học viên cần ôn${
            totals.untaught > 0 ? ` · ${totals.untaught} câu chưa giảng` : ''
          }`}
          tone="amber"
          icon={<AlertTriangle className="w-5 h-5" />}
        />
        <KpiCard
          label="Tái phát"
          value={totals.relapsed}
          hint={totals.relapsed > 0 ? 'Đã làm đúng nhưng sai lại — ưu tiên vá' : 'Chưa có câu tái phát'}
          tone={totals.relapsed > 0 ? 'rose' : 'slate'}
          icon={<Flame className="w-5 h-5" />}
        />
        <KpiCard
          label="Điểm nóng chung"
          value={multiHotspotCount}
          hint={
            multiHotspotCount > 0
              ? 'Câu từ 2 bạn trở lên cùng sai · bấm để xem'
              : 'Chưa có câu nhiều bạn cùng sai'
          }
          tone={multiHotspotCount > 0 ? 'rose' : 'slate'}
          icon={<Users className="w-5 h-5" />}
          onClick={multiHotspotCount > 0 ? onOpenHotspots : undefined}
        />
        <KpiCard
          label="Đã làm chủ"
          value={totals.mastered}
          hint="Làm đúng liên tiếp đủ ngưỡng đã chọn"
          tone="emerald"
          icon={<CheckCircle2 className="w-5 h-5" />}
        />
      </div>

      {roster.length > 0 ? (
        <div className="bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-3 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[var(--ux-accent)]" />
              <span>
                Học viên cần chú ý trước{scopeLabel ? ` · ${scopeLabel}` : ''}
              </span>
            </h2>
            <span className="text-[11px] text-slate-500 font-medium">
              Xếp theo mức ưu tiên (tái phát, chưa giảng, số câu tồn)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {visible.map((row) => {
              const style = LEVEL_STYLE[row.level];
              const isSel = row.student.id === selectedStudentId;
              const total = Math.max(row.active, 1);
              return (
                <button
                  key={row.student.id}
                  type="button"
                  onClick={() => onSelectStudent(row.student.id)}
                  aria-pressed={isSel}
                  title={`${style.label} · bấm để mở hồ sơ câu yếu của ${row.student.name}`}
                  className={`text-left rounded-xl border p-3 space-y-2 transition-all ${
                    isSel
                      ? 'border-[var(--ux-accent)] bg-[var(--fc-study-selected)]/70 ring-2 ring-[var(--ux-accent)]/25'
                      : `bg-white hover:border-[var(--ux-accent)]/60 ${style.ring}`
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} aria-hidden="true" />
                      <span className="text-sm font-extrabold text-[var(--atelier-ink)] truncate">
                        {row.student.name}
                      </span>
                      {isTestStudentAccount(row.student) ? (
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 border border-violet-300 text-[10px] font-extrabold">
                          TEST
                        </span>
                      ) : null}
                    </span>
                    <span className="text-lg font-extrabold tabular-nums text-[var(--atelier-ink)] shrink-0">
                      {row.active}
                      <span className="text-[10px] font-bold text-slate-500 ml-0.5">câu</span>
                    </span>
                  </div>

                  <div
                    className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                    role="img"
                    aria-label={`${row.newest} mới sai, ${row.reviewing} đang ôn, ${row.relapsed} tái phát`}
                  >
                    {row.active > 0 ? (
                      <>
                        <span className="bg-rose-400" style={{ width: `${(row.newest / total) * 100}%` }} />
                        <span className="bg-amber-400" style={{ width: `${(row.reviewing / total) * 100}%` }} />
                        <span className="bg-rose-700" style={{ width: `${(row.relapsed / total) * 100}%` }} />
                      </>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1 text-[10.5px] font-bold">
                    {row.relapsed > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[#AF3047]/35">
                        {row.relapsed} tái phát
                      </span>
                    ) : null}
                    {row.untaught > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[#85520A]/25">
                        {row.untaught} chưa giảng
                      </span>
                    ) : null}
                    {row.hotspotCount > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-orange-50 text-orange-900 border border-orange-200">
                        {row.hotspotCount} điểm nóng chung
                      </span>
                    ) : null}
                    {row.blankCount > 0 ? (
                      <span
                        className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-[var(--atelier-rule)]"
                        title="Số câu chưa ghi nhận được đáp án học sinh đã chọn (bỏ trống / hết giờ / dữ liệu cũ)"
                      >
                        {row.blankCount} bỏ trống
                      </span>
                    ) : null}
                    {row.active === 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[#168260]/25">
                        Không còn câu tồn
                      </span>
                    ) : null}
                  </div>

                  <div className="text-[11px] text-slate-600 leading-snug min-h-[2.1em]">
                    {row.topWeakness ? (
                      <>
                        <span className="font-bold text-slate-700">Yếu nhất: </span>
                        Part {row.topWeakness.part} · {row.topWeakness.label}
                        <span className="text-slate-500"> ({row.topWeakness.count} câu)</span>
                      </>
                    ) : (
                      <span className="text-slate-400">Chưa có dữ liệu kỹ năng yếu</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {roster.length > COLLAPSED_COUNT ? (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--ux-accent)] hover:underline"
            >
              {showAll ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Thu gọn danh sách</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Xem thêm {hiddenCount} học viên</span>
                </>
              )}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};
