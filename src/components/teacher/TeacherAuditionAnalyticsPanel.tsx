import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Clock,
  Layers,
  Music2,
  Target,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import type { StudentRecord, TeacherAuditionAnalyticsPayload } from '../../types';
import { formatTimingOffsetLabel } from '../../utils/auditionSmartDirector';
import { AUDITION_CHUNK_LABELS } from '../../utils/auditionWordChunks';

interface TeacherAuditionAnalyticsPanelProps {
  students?: StudentRecord[];
  fixedStudentId?: string | null;
  compact?: boolean;
}

const BUCKET_BADGE: Record<string, { label: string; className: string }> = {
  urgent: {
    label: 'Cần ôn gấp',
    className: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[#AF3047]/25',
  },
  weak: {
    label: 'Còn yếu',
    className: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[#85520A]/25',
  },
  mastered: {
    label: 'Vừa thuộc',
    className: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25',
  },
};

export const TeacherAuditionAnalyticsPanel: React.FC<
  TeacherAuditionAnalyticsPanelProps
> = ({ students = [], fixedStudentId = null, compact = false }) => {
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    fixedStudentId ?? ''
  );
  const [data, setData] = useState<TeacherAuditionAnalyticsPayload>({
    sessions: [],
    weak_words: [],
    chunk_stats: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (fixedStudentId !== null) {
      setSelectedStudentId(fixedStudentId);
    }
  }, [fixedStudentId]);

  const effectiveStudentId = fixedStudentId ?? (selectedStudentId || null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void dataService
      .getTeacherStudentAuditionAnalytics(effectiveStudentId, 30)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch(() => {
        if (!active) return;
        setData({ sessions: [], weak_words: [], chunk_stats: [] });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [effectiveStudentId]);

  const completedSessions = data.sessions.filter((s) => s.is_completed !== false);
  const avgScore =
    completedSessions.length > 0
      ? Math.round(
          completedSessions.reduce((sum, s) => sum + s.score, 0) /
            completedSessions.length
        )
      : 0;
  const withAcc = completedSessions.filter((s) => s.accuracy != null);
  const avgAcc =
    withAcc.length > 0
      ? Math.round(
          withAcc.reduce((sum, s) => sum + Number(s.accuracy ?? 0), 0) /
            withAcc.length
        )
      : null;

  const urgentAndWeakWords = data.weak_words
    .filter(
      (w) =>
        w.last_bucket !== 'mastered' ||
        w.miss_count > 0 ||
        w.bad_count > 0 ||
        w.wrong_key_count > 0
    )
    .slice(0, compact ? 8 : 14);

  if (loading) {
    return (
      <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-5 text-xs text-slate-500 text-center">
        Đang tải thống kê chuyên sâu Audition 3D...
      </div>
    );
  }

  return (
    <div
      data-testid="teacher-audition-analytics"
      className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--fc-ui-text)]">
            <BarChart3 className="w-4 h-4 text-pink-600" />
            <span>Thống kê chuyên sâu Audition 3D</span>
          </div>
          <p className="text-[11px] text-slate-500">
            Theo dõi tỷ lệ thuộc từ, phím gõ nhầm, sai lệch nhịp và cụm chữ yếu qua từng bài hát.
          </p>
        </div>

        {fixedStudentId === null && students.length > 0 ? (
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            aria-label="Lọc thống kê Audition theo học sinh"
            className="px-3 py-1.5 text-xs font-semibold bg-white border border-[var(--fc-ui-divider)] rounded-lg text-slate-700"
          >
            <option value="">Tất cả học sinh ({students.length})</option>
            {students.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.pin_code})
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {data.sessions.length === 0 && data.weak_words.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 py-8 px-4 text-center space-y-1.5">
          <Music2 className="w-6 h-6 text-slate-400 mx-auto" />
          <div className="text-xs font-bold text-slate-700">
            Chưa có dữ liệu trận nhảy Audition 3D
          </div>
          <p className="text-[11px] text-slate-500 max-w-md mx-auto">
            Khi học sinh chơi Audition 3D trên Cổng Học sinh, bảng từ yếu, lỗi theo cụm chữ (tiền tố / gốc từ / hậu tố / âm tiết) và tiến bộ từng bài sẽ hiển thị tại đây.
          </p>
        </div>
      ) : (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] p-3">
              <div className="text-[10.5px] font-bold text-[var(--fc-study-primary)]">Tổng ván Audition</div>
              <div className="text-lg font-black text-[var(--fc-ui-text)] tabular-nums mt-0.5">
                {data.sessions.length}{' '}
                <span className="text-[11px] font-semibold text-[var(--fc-study-primary)]">
                  ({completedSessions.length} trọn bài)
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-[var(--fc-study-pending-bg)]/70 border border-[#85520A]/25 p-3">
              <div className="text-[10.5px] font-bold text-[var(--fc-study-pending)] inline-flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />
                Điểm TB trọn bài
              </div>
              <div className="text-lg font-black text-[var(--fc-study-pending)] tabular-nums mt-0.5">
                {avgScore.toLocaleString('vi-VN')}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--fc-study-success-bg)]/70 border border-[#168260]/25 p-3">
              <div className="text-[10.5px] font-bold text-[var(--fc-study-success-ink)] inline-flex items-center gap-1">
                <Target className="w-3.5 h-3.5" />
                Độ chính xác TB
              </div>
              <div className="text-lg font-black text-[var(--fc-study-success-ink)] tabular-nums mt-0.5">
                {avgAcc !== null ? `${avgAcc}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--fc-study-error-bg)]/70 border border-[#AF3047]/25 p-3">
              <div className="text-[10.5px] font-bold text-[var(--fc-study-error)] inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                Từ cần chú ý
              </div>
              <div className="text-lg font-black text-[var(--fc-study-error)] tabular-nums mt-0.5">
                {urgentAndWeakWords.length} từ
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Chunk error breakdown */}
            <div className="lg:col-span-5 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <Layers className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                <span>Phân tích lỗi theo loại cụm từ vựng</span>
              </div>
              {data.chunk_stats.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Chưa đủ dữ liệu cụm chữ (Tiền tố / Gốc từ / Hậu tố / Âm tiết).
                </p>
              ) : (
                <div className="space-y-2">
                  {data.chunk_stats.map((cs) => {
                    const errRate =
                      cs.attempts > 0 ? Math.round((cs.errors / cs.attempts) * 100) : 0;
                    const accRate = Math.max(0, 100 - errRate);
                    return (
                      <div key={cs.kind} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-800">
                            {AUDITION_CHUNK_LABELS[cs.kind] ?? cs.kind}
                          </span>
                          <span className="text-slate-600 tabular-nums">
                            Đúng {accRate}% · {cs.errors}/{cs.attempts} lượt lỗi
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              accRate >= 80
                                ? 'bg-[var(--fc-study-success)]'
                                : accRate >= 60
                                  ? 'bg-[var(--fc-study-pending)]'
                                  : 'bg-[var(--fc-study-error)]'
                            }`}
                            style={{ width: `${accRate}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Weak words detail */}
            <div className="lg:col-span-7 rounded-xl border border-[var(--fc-ui-divider)] overflow-hidden">
              <div className="bg-[var(--fc-study-workspace)] px-3.5 py-2.5 border-b border-[var(--fc-ui-divider)] text-xs font-extrabold text-slate-800">
                Top từ học sinh còn yếu trong Audition 3D
              </div>
              {urgentAndWeakWords.length === 0 ? (
                <div className="p-4 text-xs text-[var(--fc-study-success-ink)] font-medium">
                  Học sinh chưa có từ yếu nào trong các trận Audition gần đây.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-60">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[var(--fc-study-workspace)]/70 text-slate-500 border-b border-[var(--fc-ui-divider)]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Từ</th>
                        {!fixedStudentId ? (
                          <th className="px-3 py-2 font-semibold">Học sinh</th>
                        ) : null}
                        <th className="px-3 py-2 font-semibold">Mức độ</th>
                        <th className="px-3 py-2 font-semibold">Phím gõ nhầm</th>
                        <th className="px-3 py-2 font-semibold">Nhịp TB</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {urgentAndWeakWords.map((w) => {
                        const badge = BUCKET_BADGE[w.last_bucket] ?? BUCKET_BADGE.weak;
                        return (
                          <tr key={`${w.student_id ?? 's'}-${w.word_key}`}>
                            <td className="px-3 py-2 font-extrabold text-[var(--fc-ui-text)]">
                              {w.word}
                              <span className="ml-1.5 text-[10.5px] font-semibold text-slate-500 tabular-nums">
                                ({w.clean_hits}/{w.total_attempts})
                              </span>
                            </td>
                            {!fixedStudentId ? (
                              <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                                {w.student_name || 'Học sinh'}
                              </td>
                            ) : null}
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[var(--fc-study-error)] font-mono text-[11px]">
                              {w.wrong_keys && w.wrong_keys.length > 0
                                ? w.wrong_keys.join(', ')
                                : w.wrong_key_count > 0
                                  ? `${w.wrong_key_count} phím sai`
                                  : '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-600 whitespace-nowrap tabular-nums">
                              {formatTimingOffsetLabel(w.avg_timing_offset_ms)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Recent Audition sessions */}
          {data.sessions.length > 0 ? (
            <div className="rounded-xl border border-[var(--fc-ui-divider)] overflow-hidden">
              <div className="bg-[var(--fc-study-workspace)] px-3.5 py-2 border-b border-[var(--fc-ui-divider)] text-xs font-extrabold text-slate-800">
                Lịch sử các ván Audition 3D gần đây
              </div>
              <div className="overflow-x-auto max-h-56">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[var(--fc-study-workspace)]/70 text-slate-500 border-b border-[var(--fc-ui-divider)]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Thời gian</th>
                      {!fixedStudentId ? (
                        <th className="px-3 py-2 font-semibold">Học sinh</th>
                      ) : null}
                      <th className="px-3 py-2 font-semibold">Bài hát</th>
                      <th className="px-3 py-2 font-semibold">Trạng thái</th>
                      <th className="px-3 py-2 font-semibold">Điểm / Thời lượng</th>
                      <th className="px-3 py-2 font-semibold">Chính xác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.sessions.slice(0, compact ? 6 : 15).map((gs) => {
                      const completed = gs.is_completed !== false;
                      const mins = Math.floor(gs.duration_seconds / 60);
                      const secs = gs.duration_seconds % 60;
                      const durStr = mins > 0 ? `${mins}p ${secs}s` : `${secs}s`;
                      return (
                        <tr key={gs.id} className="hover:bg-[var(--fc-study-workspace)]/70">
                          <td className="px-3 py-2 text-slate-500 whitespace-nowrap tabular-nums">
                            {new Date(gs.played_at).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          {!fixedStudentId ? (
                            <td className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">
                              {gs.student_name || 'Học sinh'}
                            </td>
                          ) : null}
                          <td className="px-3 py-2 font-bold text-slate-800">
                            {gs.audition_summary?.track_title || 'Audition 3D'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                completed
                                  ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25'
                                  : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[#85520A]/25'
                              }`}
                            >
                              {completed ? 'Trọn bài' : 'Thoát giữa bài'}
                            </span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                            <span className="font-bold text-[var(--fc-study-primary)]">
                              {gs.score.toLocaleString('vi-VN')} đ
                            </span>
                            <span className="text-slate-400 mx-1">•</span>
                            <span className="inline-flex items-center gap-0.5 text-slate-600">
                              <Clock className="w-3 h-3" />
                              {durStr}
                            </span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                            {gs.accuracy != null ? `${Math.round(gs.accuracy)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
};
