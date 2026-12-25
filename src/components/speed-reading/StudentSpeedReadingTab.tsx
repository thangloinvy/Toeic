import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Zap,
} from 'lucide-react';
import {
  SPEED_READING_MODE_META,
  SpeedReadingAttemptContext,
  SpeedReadingTaskRecord,
  StudentSpeedReadingHubPayload,
  TRACK_META,
} from '../../types';
import { speedReadingService } from '../../services/modules/speedReadingService';
import { getActiveSequence } from '../../utils/speedReadingEngine';
import { groupSpeedReadingTasks, getSpeedReadingTaskStatus } from '../../utils/studentSpeedReadingTasks';
import { SpeedReadingPlayer } from './SpeedReadingPlayer';
import { SpeedReadingProgressChart } from './SpeedReadingProgressChart';
import './studentSpeedReadingJourney.css';

interface StudentSpeedReadingTabProps {
  student: { id: string; name: string };
  pin: string;
  initialTaskId?: string | null;
  onInitialTaskConsumed?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const StudentSpeedReadingTab: React.FC<StudentSpeedReadingTabProps> = ({
  student,
  pin,
  initialTaskId = null,
  onInitialTaskConsumed,
  onNotify,
}) => {
  const [payload, setPayload] = useState<StudentSpeedReadingHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [activeTask, setActiveTask] = useState<{
    task: SpeedReadingTaskRecord;
    context: SpeedReadingAttemptContext;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    speedReadingService
      .getStudentSpeedReadingHub(pin, {
        studentId: student.id,
      })
      .then((res) => {
        if (active) setPayload(res);
      })
      .catch((err) => {
        const msg =
          err instanceof Error ? err.message : 'Không thể tải Trạm Đọc nhanh.';
        if (active) setLoadError(msg);
        onNotify?.(msg, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pin, student.id, reloadTick]);

  const { assignedTasks, selfPracticeTasks } = useMemo(() => groupSpeedReadingTasks(payload), [payload]);

  useEffect(() => {
    if (!initialTaskId || !payload) return;
    const hwMatch = assignedTasks.find((t) => t.id === initialTaskId);
    if (hwMatch) {
      setActiveTask({ task: hwMatch, context: 'homework' });
      onInitialTaskConsumed?.();
      return;
    }
    const selfMatch = selfPracticeTasks.find((t) => t.id === initialTaskId);
    if (selfMatch) {
      setActiveTask({ task: selfMatch, context: 'self_practice' });
      onInitialTaskConsumed?.();
    }
  }, [initialTaskId, payload, assignedTasks, selfPracticeTasks, onInitialTaskConsumed]);

  if (activeTask) {
    return (
      <SpeedReadingPlayer
        task={activeTask.task}
        studentId={student.id}
        studentName={student.name}
        pinCode={pin}
        attemptContext={activeTask.context}
        onExit={() => setActiveTask(null)}
        onAttemptSaved={(attempt) => {
          setPayload((prev) =>
            prev ? { ...prev, attempts: [...prev.attempts, attempt] } : prev
          );
        }}
        onNotify={onNotify}
      />
    );
  }

  if (loading) {
    return (
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-[var(--fc-ui-muted)]">
        Đang mở Trạm Luyện Đọc Nhanh...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white border border-[var(--fc-study-error)]/30 rounded-2xl p-8 text-center space-y-3">
        <div className="text-sm font-bold text-[var(--fc-study-error)]">
          Chưa tải được danh sách bài Đọc nhanh
        </div>
        <p className="text-xs text-[var(--fc-study-error)] max-w-md mx-auto">{loadError}</p>
        <button
          type="button"
          onClick={() => setReloadTick((t) => t + 1)}
          className="fc-press-btn inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[var(--fc-study-error)] hover:opacity-90 text-white text-xs font-bold"
        >
          Thử lại
        </button>
      </div>
    );
  }

  const attempts = payload?.attempts ?? [];

  const entries = [...assignedTasks.map(task => ({task, context:'homework' as const})), ...selfPracticeTasks.map(task => ({task, context:'self_practice' as const}))];
  const featured = entries.find(({task}) => task.id === selectedTaskId)
    ?? entries.find(({task, context}) => !getSpeedReadingTaskStatus(attempts, task.id, context).submitted)
    ?? entries[0];
  const validWpm = (a: typeof attempts[number]) => { const measured = Number(a.wpm_score); const pacer = Number(a.pacer_max_wpm); return Number.isFinite(measured) && measured > 0 ? measured : Number.isFinite(pacer) && pacer > 0 ? pacer : 0; };
  const recent = attempts.filter(attempt => !attempt.is_suspicious_wpm && validWpm(attempt) > 0)
    .sort((a,b) => b.created_at.localeCompare(a.created_at));
  const latest = recent[0];
  const latestWpm = latest ? validWpm(latest) : null;
  const maxWpm = Math.max(1, ...recent.slice(0,5).map(a => validWpm(a)));
  const completed = assignedTasks.filter(task => getSpeedReadingTaskStatus(attempts, task.id, 'homework').submitted).length;
  const orbits = [[249.64,230.713,75.64,'imgQuDo'],[212.77,304.465,38.77,'imgQuDo1'],[158.87,412.257,-15.13,'imgQuDo2'],[88.9,552.198,-85.1,'imgQuDo3'],[130.5,5.673,108.74,'imgQuDo4'],[179.2,8.51,46.8,'imgQuDo5'],[448.21,11.347,60.51,'imgQuDo6'],[477.52,5.673,188.16,'imgQuDo4'],[223.64,8.51,252.93,'imgQuDo5'],[540.87,11.347,281.77,'imgQuDo6'],[394.78,6.619,336.14,'imgQuDo7'],[104.5,4.728,240.64,'imgQuDo8'],[583.89,6.619,83.68,'imgQuDo7']] as const;

  return (
    <div className="space-y-6">
      <section className="space-y-4" aria-labelledby="student-speed-reading-title">
        <div className="flex items-center gap-2">
          <Zap className="h-5 w-5 text-[var(--fc-study-primary)]" aria-hidden="true" />
          <h2
            id="student-speed-reading-title"
            className="text-xl font-semibold text-[var(--fc-ui-text)]"
            style={{ fontFamily: 'var(--fc-font-display)' }}
          >
            Đọc nhanh
          </h2>
        </div>

        <button type="button" className="fc-button sr-journey-history" onClick={() => document.getElementById('speed-reading-history')?.scrollIntoView({block:'start'})}>Lịch sử đọc</button>
        {featured ? <div className="sr-journey" data-testid="speed-reading-journey">
          <div className="sr-journey-feature">
            <div className="sr-journey-art">
              {orbits.map(([left,size,top,asset],index) => <img key={index} alt="" aria-hidden="true" src={`/reading-design/${asset}.svg`} style={{left:`${left/730*100}%`,top:`${top/382*100}%`,width:`${size/730*100}%`}} />)}
              <span className="sr-journey-clock"><img src="/reading-design/imgIconClock.svg" width="26" height="26" alt=""/></span>
              <div className="sr-journey-metric">
                <strong>{latestWpm ?? '—'}</strong><span>{latestWpm === null ? 'Chưa có lượt đọc hợp lệ' : 'TỪ MỖI PHÚT'}</span>
                {latest && latest.comprehension_total > 0 && <span className="sr-journey-accuracy">{latest.comprehension_pct}% hiểu bài</span>}
                {recent.length > 0 && <div className="sr-journey-bars" aria-hidden="true">{recent.slice(0,5).reverse().map(attempt => <span key={attempt.id} style={{height:`${Math.max(8,validWpm(attempt)/maxWpm*100)}%`}}/>)}</div>}
              </div>
            </div>
            <div className="sr-journey-feature-meta"><h3>{featured.task.title}</h3><span>{featured.task.cefr_level} · {featured.task.word_count} từ</span></div>
            {assignedTasks.length > 0 && <div className="sr-journey-progress"><progress value={completed} max={assignedTasks.length}/><span>{completed}/{assignedTasks.length} bài đã nộp</span></div>}
            {featured.task.topic && <p className="text-sm text-[var(--fc-study-muted)]">{featured.task.topic}</p>}
            <div className="flex flex-wrap gap-2 text-xs text-[var(--fc-study-muted)]">{getActiveSequence(featured.task.enabled_modes).map(m => <span key={m} className="fc-badge">{SPEED_READING_MODE_META[m].shortLabel}</span>)}</div>
            <div className="sr-journey-footer"><p>{latest ? 'Kết quả lượt đọc gần nhất không tính lượt bị đánh dấu bất thường. Giữ độ chính xác khi tăng tốc.' : 'Hãy bắt đầu một bài để ghi lại kết quả đọc của em.'}</p><button type="button" className="fc-button min-h-[48px] px-5" data-variant="primary" onClick={() => setActiveTask(featured)}>{getSpeedReadingTaskStatus(attempts,featured.task.id,featured.context).actionLabel}</button></div>
          </div>
          <aside className="sr-journey-list"><h3>Bài đọc của em <img alt="" src="/reading-design/imgIconList.svg" width="21" height="21"/></h3>
            {([['homework','Bài giáo viên giao'],['self_practice','Tự luyện thêm']] as const).map(([context,label]) => {
              const list=entries.filter(entry => entry.context===context);
              return list.length > 0 && <section key={context} aria-label={label}><h4>{label}</h4><ol>{list.map(({task},index) => {
                const status=getSpeedReadingTaskStatus(attempts,task.id,context);
                const track=TRACK_META[task.track] ?? TRACK_META.general;
                const selected=featured.task.id===task.id && featured.context===context;
                return <li key={task.id}><button type="button" aria-pressed={selected} className="sr-journey-task" onClick={() => setSelectedTaskId(task.id)}><span className="sr-journey-num">{String(index+1).padStart(2,'0')}</span><span><strong>{task.title}</strong><small>{task.cefr_level} · {task.word_count} từ · {status.submitted?'Đã nộp':track.label}</small>{task.due_at && context==='homework' && <small>Hạn: {new Date(task.due_at).toLocaleDateString('vi-VN')}</small>}{status.bestWpm>0&&<small>Kỷ lục: {status.bestWpm} WPM</small>}</span><img alt="" src={`/reading-design/${selected?'imgIconArrowRight':'imgIconArrowRight1'}.svg`} width="20" height="20"/></button></li>;
              })}</ol></section>;
            })}
          </aside>
        </div> : <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-6 text-center text-sm text-[var(--fc-ui-muted)]"><BookOpen aria-hidden size={18}/> Chưa có bài Đọc nhanh.</div>}
      </section>

      <div id="speed-reading-history" className="scroll-mt-20"><SpeedReadingProgressChart attempts={attempts} /></div>
    </div>
  );
};
