import { useEffect, useRef, useState } from 'react';
import { List, X } from 'lucide-react';
import { nextUnanswered, readingNavKey, type ReadingNavGroup, type ReadingNavRow } from './readingQuestionNavigator';
import './readingQuestionNavigator.css';

export function ReadingQuestionNavigator({ groups, current, onSelect }: {
  groups: ReadingNavGroup[];
  current: ReadingNavRow | undefined;
  onSelect: (row: ReadingNavRow) => void;
}) {
  const [groupId, setGroup] = useState<string>();
  const [pendingOnly, setPendingOnly] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (current) setGroup(current.activityId); }, [current?.activityId]);
  const group = groups.find(g => g.id === groupId) || groups[0];
  const rows = groups.flatMap(g => g.rows);
  const answered = rows.filter(row => row.answered).length;
  const next = nextUnanswered(rows, current);
  const select = (row: ReadingNavRow) => {
    dialogRef.current?.close('jump');
    onSelect(row);
  };
  const grid = (g: ReadingNavGroup) => {
    const visible = pendingOnly ? g.rows.filter(row => !row.answered) : g.rows;
    return visible.length ? <div className="reading-nav-grid">
      {visible.map(row => {
        const isCurrent = current && readingNavKey(row) === readingNavKey(current);
        return <button key={readingNavKey(row)} type="button" data-reading-nav-tile
          data-answered={row.answered || undefined} aria-current={isCurrent ? 'true' : undefined}
          aria-label={`${g.label}, ${row.label}, ${row.answered ? 'đã trả lời' : 'chưa trả lời'}`}
          onClick={() => select(row)}>{row.label}</button>;
      })}
    </div> : <p className="reading-nav-empty">Phần này đã trả lời hết.</p>;
  };
  const groupsBar = <div className="reading-nav-groups" aria-label="Các hoạt động">
    {groups.map(g => <button key={g.id} type="button" aria-pressed={g.id === group.id}
      onClick={() => setGroup(g.id)}>
      <span>{g.label}</span><span>{g.rows.filter(row => row.answered).length}/{g.rows.length}</span>
    </button>)}
  </div>;
  const nextButton = <button type="button" className="reading-nav-primary" disabled={!next}
    onClick={() => { if (next) select(next); }}>Đến câu chưa làm</button>;
  return <nav className="reading-nav" aria-label="Điều hướng câu hỏi">
    <div className="reading-nav-desktop">
      {groupsBar}
      {grid(group)}
      {nextButton}
    </div>
    <button ref={openRef} type="button" className="reading-nav-open"
      onClick={() => {
        if (!dialogRef.current || dialogRef.current.open) return;
        dialogRef.current.returnValue = '';
        dialogRef.current.showModal();
      }} aria-haspopup="dialog">
      <List aria-hidden="true" size={17} /> Danh sách câu <span>{answered}/{rows.length}</span>
    </button>
    <dialog className="reading-nav-dialog" ref={dialogRef} aria-label="Danh sách câu"
      onClose={() => { if (dialogRef.current?.returnValue !== 'jump') openRef.current?.focus(); }}>
      <div className="reading-nav-dialog-title">
        <strong>Danh sách câu</strong><span>{answered}/{rows.length}</span>
        <button type="button" aria-label="Đóng danh sách câu" onClick={() => dialogRef.current?.close('cancel')}>
          <X aria-hidden="true" size={18} />
        </button>
      </div>
      {groupsBar}
      {grid(group)}
      <label className="reading-nav-filter">
        <input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />
        Chỉ câu chưa làm
      </label>
      {nextButton}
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
