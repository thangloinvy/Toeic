import React from 'react';
import {
  CheckCircle2,
  Disc3,
  Layers,
  Music2,
  Repeat,
  Sparkles,
} from 'lucide-react';
import type { AuditionDanceCatalogReport } from '../../utils/auditionDanceReport';

interface TeacherAuditionDanceReportProps {
  report: AuditionDanceCatalogReport;
}

const SOURCE_BADGE: Record<
  'builtin_local' | 'github_release' | 'teacher_custom',
  string
> = {
  builtin_local: 'bg-slate-100 text-slate-700 border-[var(--fc-ui-divider)]',
  github_release: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25',
  teacher_custom: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[#85520A]/25',
};

const SLOT_HEADER_ACCENT: Record<string, string> = {
  idle: 'bg-slate-100 text-slate-700 border-[var(--fc-ui-divider)]',
  groove: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]',
  great: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  perfect: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[#85520A]/25',
  fever: 'bg-pink-50 text-pink-700 border-pink-200',
  miss: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[#AF3047]/25',
};

export const TeacherAuditionDanceReport: React.FC<TeacherAuditionDanceReportProps> = ({
  report,
}) => {
  const { totals, slots, arcGuide, songUsages } = report;

  return (
    <div data-audition-dance-report="true" className="space-y-4">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Tổng điệu đang áp dụng</span>
          </div>
          <div className="text-2xl font-black text-[var(--fc-ui-text)] tabular-nums mt-1">
            {totals.totalActiveMoves} điệu
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
            {totals.builtInCoreCount} cơ bản + {totals.githubReleaseCount} GitHub Release
            {totals.teacherCustomCount > 0 ? ` + ${totals.teacherCustomCount} GV` : ''}
          </div>
        </div>

        <div className="bg-[var(--fc-study-success-bg)]/80 border border-[#168260]/25 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold text-[var(--fc-study-success-ink)] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
            <span>Trạng thái áp dụng</span>
          </div>
          <div className="text-base sm:text-lg font-black text-[var(--fc-study-success-ink)] mt-1">
            Đang chạy trên Sân khấu 3D
          </div>
          <div className="text-[11px] text-[var(--fc-study-success-ink)] mt-0.5">
            Tải qua proxy chống CORS &amp; nối vòng lặp mượt C1
          </div>
        </div>

        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-indigo-500" />
            <span>Độ phủ trạng thái</span>
          </div>
          <div className="text-2xl font-black text-[var(--fc-ui-text)] tabular-nums mt-1">
            {totals.coveredSlotCount}/6 slot
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            Idle · Groove · Great · Perfect · Fever · Miss
          </div>
        </div>

        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Music2 className="w-3.5 h-3.5 text-pink-500" />
            <span>Số bài hát áp dụng</span>
          </div>
          <div className="text-2xl font-black text-[var(--fc-ui-text)] tabular-nums mt-1">
            {totals.totalSongsCount} bài
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
            {totals.teacherSongsCount} nhạc lớp + {totals.builtInSongsCount} nhạc sẵn
          </div>
        </div>
      </div>

      {/* Section 1: Dance Inventory by 6 Slots */}
      <section
        data-audition-dance-inventory="true"
        className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-[var(--fc-ui-text)] flex items-center gap-2">
              <Disc3 className="w-4 h-4 text-[var(--fc-study-primary)]" />
              <span>Báo cáo danh mục tất cả điệu nhảy đang hoạt động</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Bao gồm 6 điệu cơ bản nội bộ và 8 điệu mở rộng mới trên GitHub Release (<code className="text-[11px]">audition-dances-v1</code>).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
            <span className="px-2 py-0.5 rounded-full border bg-slate-100 text-slate-700 border-[var(--fc-ui-divider)]">
              Cơ bản nội bộ
            </span>
            <span className="px-2 py-0.5 rounded-full border bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25">
              GitHub Release (mới)
            </span>
            <span className="px-2 py-0.5 rounded-full border bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[#85520A]/25">
              GV tải lên (ghi đè)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {slots.map((slotReport) => (
            <div
              key={slotReport.slot}
              className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${SLOT_HEADER_ACCENT[slotReport.slot] ?? SLOT_HEADER_ACCENT.idle}`}
                    >
                      {slotReport.label}
                    </span>
                    {slotReport.overriddenByTeacher ? (
                      <span className="px-1.5 py-0.5 rounded-md bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[10px] font-bold">
                        Đang ghi đè bởi GV
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">{slotReport.triggerRule}</p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white border border-[var(--fc-ui-divider)] text-[11px] font-black text-slate-800 tabular-nums shrink-0">
                  {slotReport.activeMoves.length} điệu
                </span>
              </div>

              <div className="space-y-1.5">
                {slotReport.activeMoves.map((move) => (
                  <div
                    key={move.id}
                    className="rounded-lg bg-white border border-[var(--fc-ui-divider)] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                          {move.name}
                        </span>
                        <span className="text-[10.5px] font-mono text-slate-400">
                          {move.filename}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{move.styleNote}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${SOURCE_BADGE[move.source]}`}
                    >
                      {move.sourceLabel}
                    </span>
                  </div>
                ))}

                {slotReport.shadowedMoves.length > 0 ? (
                  <div className="text-[10.5px] text-slate-500 italic px-1">
                    Đang tạm ẩn {slotReport.shadowedMoves.length} điệu mặc định:{' '}
                    {slotReport.shadowedMoves.map((m) => m.name).join(', ')}.
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: 6-Arc Song Choreography Guide */}
      <section
        data-audition-arc-guide="true"
        className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
      >
        <div>
          <h4 className="text-sm font-extrabold text-[var(--fc-ui-text)] flex items-center gap-2">
            <Repeat className="w-4 h-4 text-pink-600" />
            <span>Cách các bài hát tự động phối hợp &amp; xoay vòng điệu nhảy (6 giai đoạn)</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Đạo diễn vũ đạo tự động điều phối bài nhảy theo tiến độ nhạc, chuỗi Combo và tương tác đối thủ.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {arcGuide.map((arc) => (
            <div
              key={arc.phase}
              className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">{arc.title}</span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-[10px] font-bold tabular-nums whitespace-nowrap">
                  {arc.windowLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{arc.behaviorSummary}</p>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {arc.featuredMoves.map((moveName) => (
                  <span
                    key={moveName}
                    className="px-1.5 py-0.5 rounded bg-white border border-[var(--fc-ui-divider)] text-[10px] font-bold text-slate-700"
                  >
                    {moveName}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] px-3.5 py-2.5 text-xs text-[var(--fc-ui-text)] leading-relaxed">
          <b>Chống lặp động tác &amp; chuyển mượt:</b> Mỗi lượt gõ liên tiếp (dù học sinh liên tục đạt{' '}
          <b>PERFECT</b> hoặc <b>FEVER</b>) hệ thống vẫn tự xoay vòng sang biến thể khác thay vì lặp lại 1 điệu. Khi đấu đối kháng, hai nhân vật tự <b>đồng bộ Unison</b> trong Điệp khúc (Combo ≥ 3 / Fever) và Kết màn, chuyển điệu bằng <b>crossFade 0.32–0.56s</b> không bị giật khung hình.
        </div>
      </section>

      {/* Section 3: Per-Song Dance Usage Table */}
      <section
        data-audition-song-dance-table="true"
        className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl overflow-hidden shadow-xs"
      >
        <div className="px-4 sm:px-5 py-3 bg-[var(--fc-study-workspace)] border-b border-[var(--fc-ui-divider)] flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-extrabold text-[var(--fc-ui-text)]">
            Mức độ áp dụng điệu nhảy theo từng bài hát ({songUsages.length} bài)
          </h4>
          <span className="text-[11px] text-slate-500">
            Tốc độ nhảy tự co giãn theo BPM thực của bài hát
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[var(--fc-study-workspace)]/70 text-slate-500 border-b border-[var(--fc-ui-divider)]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Bài hát &amp; Nguồn</th>
                <th className="px-3 py-2.5 font-semibold">BPM &amp; Tốc độ nhảy</th>
                <th className="px-3 py-2.5 font-semibold">Số điệu xoay vòng</th>
                <th className="px-4 py-2.5 font-semibold">Điệu nổi bật (Chorus / Finish Move)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {songUsages.map((row) => (
                <tr key={row.id} className="hover:bg-[var(--fc-study-workspace)]/70">
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-[var(--fc-ui-text)]">{row.title}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          row.sourceType === 'teacher'
                            ? 'bg-pink-50 text-pink-700 border-pink-200'
                            : 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                        }`}
                      >
                        {row.sourceType === 'teacher' ? 'Nhạc lớp' : 'Có sẵn'}
                      </span>
                      {!row.isActive ? (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-[var(--fc-ui-divider)]">
                          Đang ẩn
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <div className="font-extrabold text-slate-800 tabular-nums">
                      {row.bpm} BPM · ×{row.danceTimeScaleNormal.toFixed(2)}
                    </div>
                    <div className="text-[10.5px] text-slate-500">{row.tempoBandLabel}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-extrabold text-[var(--fc-study-primary)] tabular-nums">
                      {row.activeMoveCount} điệu
                    </div>
                    <div className="text-[10.5px] text-slate-500">{row.rotationSummary}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {row.featuredMoves.map((name) => (
                        <span
                          key={name}
                          className="px-1.5 py-0.5 rounded bg-slate-100 border border-[var(--fc-ui-divider)] text-[10px] font-bold text-slate-700"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
