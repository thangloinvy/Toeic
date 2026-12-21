import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Gamepad2,
  Target,
} from 'lucide-react';
import {
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabGameType,
} from '../../types';
import { aggregateTopMissedWords } from '../../utils/vocabGames';
import { TeacherAuditionAnalyticsPanel } from './TeacherAuditionAnalyticsPanel';

interface StudentSelfStudyReportProps {
  sessions: VocabGameSessionRecord[];
  vocabCards: VocabCardRecord[];
  studentId?: string | null;
}

const GAME_LABELS: Record<VocabGameType, string> = {
  word_search: 'Word Search',
  word_scramble: 'Xếp chữ (Word Scramble)',
  match: 'Ghép thẻ (Match)',
  gravity: 'Thiên thạch (Gravity)',
  audition: 'Audition 3D (Vocab Beat)',
};

export const StudentSelfStudyReport: React.FC<StudentSelfStudyReportProps> = ({
  sessions,
  vocabCards,
  studentId = null,
}) => {
  const [expanded, setExpanded] = useState(true);

  const topMissed = useMemo(
    () => aggregateTopMissedWords(sessions, vocabCards, 8),
    [sessions, vocabCards]
  );

  return (
    <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-[var(--fc-study-selected)]/50 hover:bg-[var(--fc-study-selected)]/80 transition-colors text-left"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Gamepad2 className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
          <span className="text-sm font-bold text-[var(--fc-ui-text)]">
            Hoạt động tự học &amp; Trò chơi của Học sinh
          </span>
          <span className="px-2 py-0.5 rounded-full bg-fc-selected text-[var(--fc-study-primary)] text-[11px] font-bold tabular-nums">
            {sessions.length} ván đã chơi
          </span>
          {topMissed.length > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-[11px] font-bold tabular-nums">
              {topMissed.length} từ hay nhầm
            </span>
          ) : null}
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-fc-muted" />
        ) : (
          <ChevronDown className="w-4 h-4 text-fc-muted" />
        )}
      </button>

      {expanded ? (
        <div className="p-4 border-t border-[var(--fc-ui-divider)] space-y-4">
          {sessions.length === 0 ? (
            <p className="text-xs text-fc-muted text-center py-3">
              Học sinh chưa có lượt chơi game từ vựng nào trên Cổng Học sinh (<code>/student</code>).
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Top từ hay gõ sai / ghép nhầm */}
              <div className="lg:col-span-5 p-3.5 rounded-xl bg-[var(--fc-study-error-bg)]/50 border border-[var(--fc-study-error)]/25 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--fc-study-error)]">
                  <AlertTriangle className="w-4 h-4 text-[var(--fc-study-error)] shrink-0" />
                  <span>Top từ học sinh hay gõ sai / ghép nhầm trong game</span>
                </div>

                {topMissed.length === 0 ? (
                  <p className="text-xs text-[var(--fc-study-success-ink)] font-medium">
                    Học sinh chưa mắc lỗi từ vựng nào trong các ván gần đây.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {topMissed.map((item) => (
                      <div
                        key={item.word}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[var(--fc-study-error)]/25 text-xs flex items-center gap-1.5 shadow-2xs"
                        title={
                          item.card
                            ? `Nghĩa TOEIC: ${item.card.toeic_meaning}`
                            : undefined
                        }
                      >
                        <span className="font-extrabold text-[var(--fc-ui-text)]">
                          {item.word}
                        </span>
                        {item.card?.toeic_meaning ? (
                          <span className="text-[11px] text-fc-muted max-w-[140px] truncate">
                            ({item.card.toeic_meaning})
                          </span>
                        ) : null}
                        <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-[10px] font-extrabold tabular-nums">
                          Sai {item.count}×
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-[var(--fc-study-error)]/80">
                  Gợi ý: Giáo viên nên ưu tiên hỏi lại các từ trên trong 5 phút kiểm tra miệng đầu buổi học tới.
                </p>
              </div>

              {/* Bảng lịch sử các ván game */}
              <div className="lg:col-span-7 border border-[var(--fc-ui-divider)] rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[var(--fc-study-workspace)] text-fc-muted border-b border-[var(--fc-ui-divider)]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Thời gian</th>
                        <th className="px-3 py-2 font-semibold">Trò chơi</th>
                        <th className="px-3 py-2 font-semibold">Điểm / Thời lượng</th>
                        <th className="px-3 py-2 font-semibold">Chính xác</th>
                        <th className="px-3 py-2 font-semibold">Từ nhầm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-fc-divider">
                      {sessions.slice(0, 10).map((gs) => (
                        <tr key={gs.id} className="hover:bg-[var(--fc-study-workspace)]/70">
                          <td className="px-3 py-2 text-fc-muted whitespace-nowrap tabular-nums">
                            {new Date(gs.played_at).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="px-3 py-2 font-bold text-fc-text whitespace-nowrap">
                            {GAME_LABELS[gs.game_type] ?? gs.game_type}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                            <span className="font-bold text-[var(--fc-study-primary)]">{gs.score} đ</span>
                            <span className="text-fc-muted mx-1">•</span>
                            <span className="inline-flex items-center gap-0.5 text-fc-muted">
                              <Clock className="w-3 h-3" />
                              {gs.duration_seconds}s
                            </span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                            {gs.accuracy !== null ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-semibold">
                                <Target className="w-3 h-3" />
                                {Math.round(gs.accuracy)}%
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2 text-[var(--fc-study-error)] font-medium max-w-[180px] truncate">
                            {gs.missed_words?.length > 0
                              ? gs.missed_words.join(', ')
                              : 'Không sai'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          <TeacherAuditionAnalyticsPanel fixedStudentId={studentId} compact />
        </div>
      ) : null}
    </div>
  );
};
