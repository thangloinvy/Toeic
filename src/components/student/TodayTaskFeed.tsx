import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDownWideNarrow, Search, X } from 'lucide-react';
import { matchesSearch, normalizeSearchText } from '../../utils/listSearch';
import type { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import { COCKPIT_KIND_META, type AssignmentFilter } from './studentHubHelpers';
import { TodayTaskSwitcher } from './TodayTaskSwitcher';
import { StudentListSearch } from './StudentListSearch';

type Order = 'priority' | 'due' | 'title';
type Groups = Record<AssignmentFilter, UnifiedStudentTask[]>;

interface Props {
  groups: Groups;
  value: AssignmentFilter;
  onChange: (filter: AssignmentFilter) => void;
  trackFilters: (reset: () => void) => ReactNode;
  progress: ReactNode;
  children: (filter: AssignmentFilter, preview: boolean, tasks: UnifiedStudentTask[], searching: boolean) => ReactNode;
}

function deadline(task: UnifiedStudentTask) {
  const timestamp = task.dueAt ? Date.parse(task.dueAt) : NaN;
  return Number.isFinite(timestamp) ? timestamp : Number.MAX_SAFE_INTEGER;
}

function findTasks(groups: Groups, query: string, order: Order): Groups {
  if (!query && order === 'priority') return groups;
  const collator = order === 'title' ? new Intl.Collator('vi', { numeric: true }) : null;
  function select(tasks: UnifiedStudentTask[]) {
    const matches = tasks.filter(t => matchesSearch(query, t.title, t.subtitle, t.rawCode,
      t.examCode, t.teacherNote, t.track, COCKPIT_KIND_META[t.kind].label));
    if (order === 'due') matches.sort((a, b) => deadline(a) - deadline(b));
    if (collator) matches.sort((a, b) => collator.compare(a.title, b.title));
    return matches;
  }
  return { todo: select(groups.todo), redo: select(groups.redo), completed: select(groups.completed) };
}

export function TodayTaskFeed({ groups, value, onChange, trackFilters, progress, children }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<Order>('priority');
  const [chosen, setChosen] = useState<AssignmentFilter>();
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const term = normalizeSearchText(query);
  const results = useMemo(() => findTasks(groups, term, order), [groups, term, order]);
  // Searching can reveal a different tab without changing the student's saved tab.
  const firstMatch = (['todo', 'redo', 'completed'] as const).find(id => results[id].length);
  const active = term ? chosen ?? (results[value].length ? value : firstMatch ?? value) : value;

  function search(text: string) {
    setQuery(text);
    setChosen(undefined);
    setExpanded(false);
  }

  function close() {
    setOpen(false);
    setOrder('priority');
    search('');
    toggle.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <div className="today-feed-heading" onKeyDown={event => {
        if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) close();
      }}>
        <h2 id="student-today-feed-title" tabIndex={-1}>Bài tập của em</h2>
        {(open || groups.todo.length + groups.redo.length + groups.completed.length > 0) && (
          <button type="button" ref={toggle} aria-label={open ? 'Đóng' : 'Tìm bài'} aria-expanded={open} aria-controls={open ? 'today-finder' : undefined}
            className="today-find-toggle inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold"
            onClick={() => open ? close() : setOpen(true)}>
            {open ? <X size={17} aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
            {open ? 'Đóng tìm kiếm' : 'Tìm bài'}
          </button>
        )}
        {open && (
          <div id="today-finder" role="search" aria-label="Tìm và sắp xếp bài tập"
            className="mb-3 mt-1 flex w-full min-w-0 flex-wrap gap-2">
            <StudentListSearch label="Tìm bài tập" placeholder="Tên bài hoặc mã đề" autoFocus
              value={query} onChange={search} />
            <label className="today-find-order flex min-h-11 items-center gap-1.5 rounded-xl pl-3 pr-2">
              <ArrowDownWideNarrow size={16} aria-hidden="true" />
              <span className="text-sm">Sắp xếp</span>
              <select aria-label="Sắp xếp bài tập" value={order} className="min-h-11 bg-transparent text-sm font-semibold"
                onChange={event => { setOrder(event.target.value as Order); setExpanded(false); }}>
                <option value="priority">Ưu tiên</option>
                <option value="due">Hạn sớm nhất</option>
                <option value="title">Tên bài A–Z</option>
              </select>
            </label>
          </div>
        )}
      </div>
      {progress}
      <TodayTaskSwitcher groups={results} value={active} trackFilters={trackFilters(() => search(query))}
        onChange={next => {
          setExpanded(false);
          if (term) setChosen(next);
          else onChange(next);
        }}>
        {(filter, preview) => {
          const tasks = results[filter];
          const showAll = expanded && !preview;
          return (
            <>
              {children(filter, preview, showAll ? tasks : tasks.slice(0, 4), !!term)}
              {tasks.length > 4 && (
                <div className="mt-3 flex justify-center">
                  <button type="button" data-testid={preview ? undefined : 'today-tasks-toggle'}
                    onClick={() => setExpanded(v => !v)} aria-expanded={showAll}
                    className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-fc-divider bg-white px-5 text-sm font-semibold text-fc-primary hover:bg-fc-selected">
                    {showAll ? 'Thu gọn' : `Xem tất cả (${tasks.length})`}
                  </button>
                </div>
              )}
            </>
          );
        }}
      </TodayTaskSwitcher>
    </>
  );
}
