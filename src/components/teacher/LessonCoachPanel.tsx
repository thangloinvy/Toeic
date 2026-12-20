import { useMemo } from 'react';
import { getTagLabel } from '../../constants/errorTaxonomy';
import type { AssignmentRecord, QuestionRecord, StudentTagAttemptRecord } from '../../types';
import { retests, retentionSummary, sevenDayWindow, type Retest } from '../../utils/coaching';
import { buildLessonAgenda, type BuildLessonAgendaInput } from '../../utils/lessonAgendaBuilder';

interface Props extends BuildLessonAgendaInput {
  attempts: StudentTagAttemptRecord[];
  assignments: AssignmentRecord[];
  questions: QuestionRecord[];
  onPrepare?: (row: Retest) => void;
}

const status = { passed: 'Đạt', waiting: 'Chờ thử', retry: 'Cần luyện lại', missed: 'Hết 7 ngày chưa thử' };
const date = (ms: number) => new Date(ms).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

export function LessonCoachPanel(props: Props) {
  const { studentId, errorBank, attempts, submissions, assignments, questions, onPrepare } = props;
  const now = Date.now();
  const start = sevenDayWindow(now);
  const questionById = useMemo(() => new Map(questions.map(q => [q.id, q])), [questions]);
  const checks = retests(studentId, errorBank, attempts, now, start - 7 * 86400000, questionById);
  const summary = retentionSummary(checks);
  const lesson = useMemo(() => buildLessonAgenda(props), [studentId, errorBank, submissions,
    props.submissionAnswers, props.interventionsMap, props.taughtMap, props.preset]);
  const minutes = lesson.preset.durationMinutes;
  const warmup = Math.round(minutes / 5);
  const independent = Math.round(minutes / 3);
  const completed = new Set(submissions?.filter(s => s.student_id === studentId).map(s => s.assignment_id));
  const assigned = new Set(assignments.filter(a => /^(TWIN|XFER)-/.test(a.code) &&
    a.status === 'published' && (a.student_id === studentId || a.assigned_student_ids?.includes(studentId)) &&
    !completed.has(a.id)).map(a => a.id));
  const scheduled = new Set<string>(questions.filter(q => assigned.has(q.assignment_id)).flatMap(q => q.target_tags ?? []));
  const recent = submissions?.filter(s => s.student_id === studentId && Date.parse(s.submitted_at) >= start) ?? [];
  const total = recent.reduce((n, s) => n + s.score_total, 0);
  const correct = recent.reduce((n, s) => n + s.score_correct, 0);
  const next = checks.find(c => c.outcome === 'retry') ?? checks.find(c => c.outcome === 'waiting');
  return <section className="rounded-2xl border border-[var(--atelier-border-indigo-soft)] bg-white p-4 space-y-3 text-sm text-slate-800">
    <div className="flex flex-wrap justify-between gap-2">
      <h2 className="font-bold text-[var(--atelier-ink)]">Gợi ý cho buổi tới</h2>
      <span className="text-xs">{total ? '7 ngày qua · ' + correct + '/' + total + ' câu đúng' : 'Chưa có bài thi trong 7 ngày qua'}</span>
    </div>
    <ol className="grid sm:grid-cols-3 gap-2 text-xs leading-5">
      <li className="bg-[var(--fc-study-selected)] rounded-xl p-3"><b>1 · Nhắc lại · {warmup} phút</b><br/>
        {next ? 'Yêu cầu giải thích quy tắc · ' + getTagLabel(next.tag) : 'Cho học viên giải thích cách chọn đáp án ở câu gần nhất.'}</li>
      <li className="bg-[var(--fc-study-selected)] rounded-xl p-3"><b>2 · Luyện có hướng dẫn · {minutes - warmup - independent} phút</b><br/>
        {lesson.items.slice(0,2).map(i => i.skillTagLabel + ' · ' + i.primaryReasonBadge).join(' / ') || 'Dùng bài ngắn để xác định điểm cần luyện.'}</li>
      <li className="bg-[var(--fc-study-selected)] rounded-xl p-3"><b>3 · Kiểm tra độc lập · {independent} phút</b><br/>
        Làm câu mới cùng kỹ năng, bấm giờ và hỏi lý do chọn đáp án.</li>
    </ol>
    <details>
      <summary className="cursor-pointer font-semibold text-[var(--fc-study-primary)]">
        Đã thử {summary.tested}/{summary.total} kỹ năng đã sửa trong 14 ngày · {summary.tested ? 'Đạt ' + summary.passed + '/' + summary.tested : 'Chưa có kết quả'} · {summary.pending} chưa thử
      </summary>
      <p className="text-xs my-3">Tính câu chưa gặp đầu tiên trong 7 ngày sau lần sửa gần nhất. Cần trả lời đúng, không đoán và trong giới hạn thời gian hoặc số lượt nghe.</p>
      {checks.map(row => <div key={row.tag} className="py-2 border-t flex flex-wrap gap-2 justify-between items-center">
        <div><b>{getTagLabel(row.tag)}</b> · {status[row.outcome]}
          <p className="text-xs text-slate-600">Sửa {date(row.corrected)} · {row.attempt ?
            'Thử ' + date(Date.parse(row.attempt.created_at)) + ' · ' + row.attempt.time_spent_seconds + ' giây' +
              (row.attempt.is_lucky_guess ? ' · Đoán' : !row.attempt.is_correct ? ' · Sai' : !row.attempt.cbt_passed ? ' · Vượt thời gian hoặc số lượt nghe' : '')
            : 'Hạn ' + date(row.deadline)}</p></div>
        {row.outcome !== 'passed' && (scheduled.has(row.tag) ? <span>Đã giao câu mới</span> :
          onPrepare && <button className="rounded-xl px-3 py-2 bg-[var(--fc-study-primary)] text-white font-bold text-xs"
            onClick={() => onPrepare(row)}>Soạn & hẹn câu mới</button>)}
      </div>)}
    </details>
  </section>;
}
