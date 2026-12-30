import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, List, X } from 'lucide-react';
import { QuestionMapTile, type QuestionMapItemStatus } from '../ui/QuestionMap';
import { nextNeedsFix, nextUnanswered, readingNavKey, reviewProgress, type ReadingPoints, type ReadingNavGroup, type ReadingNavRow } from './readingQuestionNavModel';
import './readingQuestionNavigator.css';

export function ReadingQuestionNavigator({ groups, current, onSelect, points, reviewMode = false }: {
  groups: ReadingNavGroup[];
  current: ReadingNavRow | undefined;
  onSelect: (row: ReadingNavRow) => void;
  reviewMode?: boolean;
  points?: ReadingPoints;
}) {
  const [pendingOnly, setPendingOnly] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const group = groups.find(g => g.id === current?.activityId) ?? groups[0];
  const rail = useRef<HTMLDivElement>(null);
  const currentKey = current && readingNavKey(current);
  const [overflow, setOverflow] = useState({ left: false, right: false });
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
      setOverflow(old => old.left === left && old.right === right ? old : { left, right });
    };
    const reveal = () => {
      const active = el.querySelector<HTMLElement>('[aria-current]');
      if (active) {
        const start = active.offsetLeft;
        const end = start + active.offsetWidth;
        if (start < el.scrollLeft) el.scrollLeft = start;
        else if (end > el.scrollLeft + el.clientWidth) el.scrollLeft = end - el.clientWidth;
      }
      update();
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(el.parentElement!);
    el.addEventListener('scroll', update);
    reveal();
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [currentKey, group?.rows.length]);
  if (!group) return null;

  const rows = groups.flatMap(g => g.rows);
  const answered = rows.filter(row => row.answered).length;
  const next = reviewMode ? nextNeedsFix(rows, current) : nextUnanswered(rows, current);
  const hasPending = rows.some(row => row.reviewStatus === 'pending');
  const needsFixCount = rows.filter(row => row.reviewStatus === 'needs_fix').length;
  const groupProgress = (g: ReadingNavGroup) =>
    reviewMode
      ? reviewProgress(g)
      : `${g.rows.filter(row => row.answered).length}/${g.rows.length}`;
  const page = (direction: number) => {
    const el = rail.current;
    if (el) el.scrollLeft += direction * el.clientWidth;
  };
  const select = (row: ReadingNavRow) => {
    if (dialogRef.current?.open) dialogRef.current.close('jump');
    onSelect(row);
  };
  const currentGroupIdx = Math.max(0, group.rows.findIndex(row => readingNavKey(row) === currentKey));
  const groupLen = group.rows.length;
  const mobileWindowStart = Math.max(0, Math.min(currentGroupIdx - 1, groupLen - 3));
  const mobileWindowEnd = Math.min(groupLen - 1, mobileWindowStart + 2);
  const statusLabelFor = (row: ReadingNavRow) => {
    if (row.reviewStatus === 'correct') return groups.find(g => g.id === row.activityId)?.manual ? 'đã chấm' : 'đúng';
    if (row.reviewStatus === 'needs_fix') return 'cần sửa';
    if (row.reviewStatus === 'pending') return 'chờ nhận xét';
    return row.unscored ? 'không tính điểm' : 'đã nộp';
  };
  const tile = (g: ReadingNavGroup, row: ReadingNavRow, idx?: number) => {
    const active = readingNavKey(row) === currentKey;
    const inMobileWindow = idx === undefined ? true : idx >= mobileWindowStart && idx <= mobileWindowEnd;
    const ariaLabel = reviewMode
      ? groups.length === 1
        ? `Câu ${row.label}, ${statusLabelFor(row)}`
        : `${g.label}, Câu ${row.label}, ${statusLabelFor(row)}`
      : `${g.label}, ${row.label}, ${row.answered ? 'đã trả lời' : 'chưa trả lời'}`;
    const tileStatus: QuestionMapItemStatus = reviewMode
      ? (row.reviewStatus ?? 'neutral')
      : row.answered
        ? 'answered'
        : 'unanswered';
    return (
      <QuestionMapTile
        key={readingNavKey(row)}
        variant={reviewMode ? 'review' : 'practice'}
        item={{
          key: readingNavKey(row),
          label: row.label,
          status: tileStatus,
          current: active,
          ariaLabel,
        }}
        ariaCurrentValue="true"
        onSelect={() => select(row)}
        dataAttributes={{
          'data-reading-nav-tile': true,
          'data-mobile-window': inMobileWindow || undefined,
          'data-answered': (!reviewMode && row.answered) || undefined,
          'data-review-status': reviewMode ? row.reviewStatus : undefined,
        }}
      />
    );
  };

  return <nav className="reading-nav reading-question-map" aria-label="Điều hướng câu hỏi">
    <div className="reading-nav-toolbar">
      <button ref={openRef} type="button" className="reading-nav-open" aria-haspopup="dialog"
        title={`${group.label} · Xem tất cả hoạt động và câu hỏi`}
        aria-label={`Danh sách câu · ${group.label}, ${groupProgress(group)}`}
        onClick={() => {
          const dialog = dialogRef.current;
          if (!dialog || dialog.open) return;
          setPendingOnly(false);
          dialog.returnValue = '';
          dialog.showModal();
        }}>
        <List aria-hidden size={16} />
        <span>{group.label}</span>
        {groups.length > 1 && <small>{groupProgress(group)}</small>}
        <ChevronDown aria-hidden size={14} />
      </button>
      <div className="reading-nav-strip">
        {(overflow.left || overflow.right) && <button type="button" disabled={!overflow.left} className="reading-nav-pan" aria-label="Xem các câu trước"
          onClick={() => page(-1)}><ChevronLeft size={16} aria-hidden /></button>}
        <div ref={rail} className="reading-nav-nearby">
          {group.rows.map((row, idx) => tile(group, row, idx))}
        </div>
        {(overflow.left || overflow.right) && <button type="button" disabled={!overflow.right} className="reading-nav-pan" aria-label="Xem các câu sau"
          onClick={() => page(1)}><ChevronRight size={16} aria-hidden /></button>}
      </div>
      {(!reviewMode || needsFixCount > 0 || (!hasPending && !groups.some(g => g.manual) && rows.some(row => row.reviewStatus === 'correct'))) && (
        <button type="button" className="reading-nav-next" disabled={!next}
          aria-label={reviewMode ? (next ? 'Đến câu cần sửa' : 'Đã đúng hết') : (next ? 'Đến câu chưa làm' : 'Đã làm hết')}
          onClick={() => { if (next) select(next); }}>
          {reviewMode
            ? next
              ? <>Câu cần sửa <ArrowRight size={16} aria-hidden /></>
              : <><Check size={16} aria-hidden /> Đã đúng hết</>
            : next
              ? <>Chưa làm <ArrowRight size={16} aria-hidden /></>
              : <><Check size={16} aria-hidden /> Đã làm hết</>}
        </button>
      )}
    </div>
    <dialog className="reading-nav-dialog" ref={dialogRef} aria-label="Danh sách câu"
      onClose={() => { if (dialogRef.current?.returnValue !== 'jump') openRef.current?.focus(); }}>
      <div className="reading-nav-dialog-title">
        <strong>Danh sách câu</strong><span>{reviewMode ? (points ? `${points.score}/${points.total} điểm` : hasPending ? 'Chờ nhận xét' : 'Đã nộp') : `${answered}/${rows.length}`}</span>
        <button type="button" aria-label="Đóng danh sách câu" onClick={() => dialogRef.current?.close('cancel')}>
          <X aria-hidden size={18} />
        </button>
      </div>
      <label className="reading-nav-filter">
        <input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />
        {reviewMode ? 'Chỉ câu cần sửa' : 'Chỉ câu chưa làm'}
      </label>
      <div className="reading-nav-list">
        {groups.map(g => {
          const visible = pendingOnly
            ? g.rows.filter(row => reviewMode ? row.reviewStatus === 'needs_fix' : !row.answered)
            : g.rows;
          if (!visible.length) return null;
          return <section key={g.id}>
            <h4>{g.label}<span>{groupProgress(g)}</span></h4>
            <div className="reading-nav-grid">{visible.map(row => tile(g, row))}</div>
          </section>;
        })}
        {pendingOnly && !next && <p>{reviewMode ? 'Không còn câu cần sửa.' : 'Em đã trả lời tất cả các câu.'}</p>}
      </div>
      <button type="button" className="reading-nav-primary" disabled={!next}
        onClick={() => { if (next) select(next); }}>{reviewMode ? 'Đến câu cần sửa' : 'Đến câu chưa làm'}</button>
    </dialog>
  </nav>;
}

export function ReadingQuestionSteps({ rows, current, onSelect }: {
  rows: ReadingNavRow[];
  current: ReadingNavRow | undefined;
  onSelect: (row: ReadingNavRow) => void;
}) {
  const index = current ? rows.findIndex(row => readingNavKey(row) === readingNavKey(current)) : -1;
  return <div className="reading-nav reading-nav-steps" aria-label="Chuyển câu hỏi">
    <button type="button" disabled={index <= 0} onClick={() => onSelect(rows[index - 1])}>Quay lại</button>
    <button type="button" disabled={index >= rows.length - 1}
      onClick={() => onSelect(rows[Math.max(0, index + 1)])}>Tiếp theo</button>
  </div>;
}
