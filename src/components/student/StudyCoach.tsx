import { extractQuestionNumber } from '../../utils/questionGrouping';
import { useEffect, useState } from 'react';
import { dataService } from '../../services/dataService';
import { momentumService } from '../../services/modules/momentumService';
import { formatExamReviewTime, reviewAnswerText } from './examResultReview';
import { getTagLabel } from '../../constants/errorTaxonomy';
import type { ErrorBankRecord, StudentSubmissionResult, StudentTagMasteryRecord } from '../../types';
import { loadDailySessionProgress } from '../../utils/dailySessionPlanner';
import { getAttemptDateKey, getSpacingLockState } from '../../utils/transferMasteryEngine';

export function ExamDebrief({ result, studentId, pin }: {
  result: StudentSubmissionResult; studentId?: string; pin: string;
}) {
  const items = result.show_result_immediately
    ? result.review_items.filter(i => !reviewAnswerText(i) || !i.is_correct || i.is_lucky_guess)
    : [];
  const [showAll, setShowAll] = useState(false);
  const [reviews, setReviews] = useState<ErrorBankRecord[]>([]);
  useEffect(() => {
    if (!items.length || !studentId) return;
    let active = true;
    void dataService.getStudentWeaknessProfile(pin, { studentId }).then(profile => {
      if (active) setReviews(profile.error_items.filter(e => e.student_id === studentId));
    }).catch(() => { /* The hub can show the schedule once it is available. */ });
    return () => { active = false; };
  }, [studentId, pin, items.length, result.submission_id]);
  if (!items.length) return null;
  return <aside className="p-4 rounded-xl bg-fc-selected text-fc-pressed space-y-2 text-sm">
    <h2 className="font-bold">Điểm cần ôn</h2>
    <div id="exam-debrief-items" className="space-y-1">
    {(showAll ? items : items.slice(0, 3)).map(i => {
      const review = reviews.find(e => e.question_id === i.question_id);
      const lock = review && getSpacingLockState(review);
      return <details key={i.question_id}>
        <summary className="cursor-pointer py-1 font-semibold">
          Câu {extractQuestionNumber(i, i.order_index)} · {i.primary_tag ? getTagLabel(i.primary_tag) : 'Part ' + i.part}
          {!reviewAnswerText(i) ? ' · Bỏ trống' : i.is_correct ? ' · Đúng' : ' · Sai'}
          {i.is_lucky_guess && ' · Chưa chắc'}
          {lock && (lock.locked && lock.unlockAtIso
            ? ' · Ôn từ ' + formatExamReviewTime(lock.unlockAtIso)
            : ' · Đã mở ôn tập')}
        </summary>
        <p>{review?.teacher_note || i.explanation || i.evidence_sentence || i.auto_tag_reason ||
          'Tìm chi tiết chứng minh đáp án rồi giải thích bằng lời của em.'}</p>
      </details>;
    })}
    </div>
    {items.length > 3 && (
      <button type="button" className="min-h-11 font-semibold underline underline-offset-4" aria-controls="exam-debrief-items" aria-expanded={showAll}
        onClick={() => setShowAll(value => !value)}>
        {showAll ? 'Thu gọn' : `Xem tất cả ${items.length} câu`}
      </button>
    )}
    <p>Thử giải thích trước khi mở gợi ý. Xem lịch ôn của từng câu trong mục Hôm nay.</p>
  </aside>;
}

export function StudyCoach({ studentId, errors, mastery, focus, current, target, dateKey }: {
  studentId: string; errors: ErrorBankRecord[]; mastery: StudentTagMasteryRecord[];
  focus?: string; current: number; target?: number; dateKey: string;
}) {
  const [cloudStreak, setCloudStreak] = useState<number | null>(null);
  const [cloudActiveDates, setCloudActiveDates] = useState<string[]>([]);

  useEffect(() => {
    if (!studentId) return;
    let mounted = true;
    void momentumService
      .getStudentDailySessionHistory(studentId, 14)
      .then((res) => {
        if (!mounted) return;
        setCloudStreak(res.streak_days);
        setCloudActiveDates(
          res.sessions
            .filter((s) => s.completed_today_total > 0 || s.is_all_clear)
            .map((s) => s.date_key)
        );
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [studentId, dateKey]);

  const days = Array.from({ length: 7 }, (_, i) =>
    getAttemptDateKey(new Date(Date.parse(dateKey + 'T12:00:00+07:00') - (6 - i) * 86400000).toISOString()));
  const cloudDateSet = new Set(cloudActiveDates);
  const active = days.filter(day => {
    if (cloudDateSet.has(day)) return true;
    const p = loadDailySessionProgress(studentId, day);
    return p.completedVocabCardIds.length + p.completedErrorIds.length + p.completedStage2TaskIds.length + p.completedStage3Ids.length > 0;
  });
  const effectiveStreak = Math.max(cloudStreak ?? 0, active.length);
  const earned = mastery.filter(m => m.status === 'mastered' && m.unseen_distinct_days >= 2);
  const unlocked = earned.filter(m => m.mastered_at && days.includes(getAttemptDateKey(m.mastered_at)));
  const toReview = errors.filter(e => e.status !== 'resolved' && e.status !== 'mastered')
    .map(e => ({ e, lock: getSpacingLockState(e) })).sort((a,b) => a.lock.remainingMs - b.lock.remainingMs);
  const next = toReview[0];
  const milestone = target && current > 0 && current < target ? Math.min(target, current + 50) : null;
  return <details className="rounded-2xl border border-fc-divider bg-white px-4 py-3 text-sm text-fc-text">
    <summary className="cursor-pointer font-semibold">
      {effectiveStreak >= 3 ? '🏅 Giữ nhịp' : 'Nhịp ôn'} · {active.length}/7 ngày
      {cloudStreak !== null && cloudStreak > 0 ? ` · Chuỗi ${cloudStreak} ngày (Cloud)` : ''}
      {earned.length > 0 && ' · ' + earned.length + ' kỹ năng vững'}
      {unlocked.length > 0 && ' (+' + unlocked.length + ' tuần này)'}
      {next && <span className="block pt-1 text-xs text-fc-hover">Ôn Part {next.e.part} · {next.lock.locked ?
        'Mở lúc ' + new Date(next.lock.unlockAtIso!).toLocaleString('vi-VN') : 'Đã mở'}</span>}
    </summary>
    <div className="pt-3 space-y-2 text-xs leading-5 max-h-80 overflow-auto">
      <p>Ôn ít nhất 3 ngày trong tuần để nhận huy hiệu Giữ nhịp (đồng bộ đa thiết bị trên Cloud).</p>
      <p>{milestone ? 'Mốc TOEIC tiếp theo ' + milestone + ' · ' : ''}
        {focus ? 'Tập trung vào ' + focus : 'Làm bài ngắn để tìm kỹ năng cần ưu tiên.'}
        {' '}Sửa lỗi cũ, sau đó thử câu mới ở ít nhất 2 ngày khác nhau để kiểm tra khả năng ghi nhớ.</p>
      {unlocked.map(m => <p className="text-fc-success-ink" key={m.tag_id}>✓ {getTagLabel(m.tag_id)} · {m.unseen_distinct_days} ngày luyện câu mới</p>)}
      {toReview.map(({ e, lock }) => <div className="border-t pt-2" key={e.id}>
        <b>Part {e.part} · {e.primary_tag ? getTagLabel(e.primary_tag) : e.source_label}</b>
        {' · '}{lock.locked ? new Date(lock.unlockAtIso!).toLocaleString('vi-VN') : 'Có thể ôn ngay'}
        <p>{e.teacher_note || e.auto_tag_reason || e.sub_skill || 'Tự giải thích quy tắc trước khi làm lại.'}</p>
      </div>)}
    </div>
  </details>;
}
