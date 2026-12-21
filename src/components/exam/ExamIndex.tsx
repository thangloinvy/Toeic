import { Flag, LayoutGrid, ListChecks, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StudentQuestionPayload } from '../../types';
import type { AssignmentTrack } from '../../types/classTrack';
import { shouldReduceMotion } from '../../utils/studentDisplayPrefs';
import { QuestionMapTile } from '../ui/QuestionMap';
import {
  buildExamIndexSummary,
  type ExamIndexFilter,
  type ExamIndexItem,
} from './examIndexModel';

interface Props {
  questions: StudentQuestionPayload[];
  answered: number;
  current: number;
  flags: Record<string, boolean>;
  isDone: (question: StudentQuestionPayload) => boolean;
  onJump: (index: number) => void;
  onReview: () => void;
  track?: AssignmentTrack;
  examTitle?: string;
  timeSummary?: string;
}

function getItemAriaLabel(item: ExamIndexItem): string {
  return `Câu ${item.number}, ${item.done ? 'đã làm' : 'chưa làm'}${item.flagged ? ', chưa chắc' : ''}`;
}

export function ExamIndex({
  questions,
  answered,
  current,
  flags,
  isDone,
  onJump,
  onReview,
  track,
  examTitle,
  timeSummary,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filter, setFilter] = useState<ExamIndexFilter>('all');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const drawerBodyRef = useRef<HTMLDivElement>(null);
  const inlineStripRef = useRef<HTMLDivElement>(null);

  const summary = useMemo(
    () =>
      buildExamIndexSummary(questions, {
        current,
        flags,
        isDone,
        filter,
        track,
      }),
    [questions, current, flags, isDone, filter, track]
  );

  const currentPart = questions[current]?.part;
  const currentPartGroup =
    summary.partGroups.find((g) => g.part === currentPart) ?? summary.partGroups[0];
  const inlineItems = currentPartGroup?.items ?? summary.allItems;

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus({ preventScroll: true });
    });
  }, []);

  // Keep active question tile visible inside the desktop inline strip.
  useEffect(() => {
    if (drawerOpen) return;
    const strip = inlineStripRef.current;
    const active = strip?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!strip || !active || !strip.clientWidth) return;
    const start = active.offsetLeft;
    const end = start + active.offsetWidth;
    if (start < strip.scrollLeft) strip.scrollLeft = Math.max(0, start - 6);
    else if (end > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = end - strip.clientWidth + 6;
    }
  }, [current, drawerOpen]);

  // Manage drawer focus, Escape key, and scrolling to the current question.
  useEffect(() => {
    if (!drawerOpen) return;
    const focusTimer = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
      const body = drawerBodyRef.current;
      const active = body?.querySelector<HTMLElement>('[aria-current="step"]');
      if (body && active) {
        active.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [drawerOpen, closeDrawer]);

  const handleSelectTile = (index: number) => {
    setDrawerOpen(false);
    onJump(index);
  };

  const handleJumpToPart = (part: number) => {
    const body = drawerBodyRef.current;
    if (!body) return;
    const target = body.querySelector<HTMLElement>(`#exam-drawer-part-${part}`);
    if (!target) return;
    target.scrollIntoView({
      behavior: shouldReduceMotion() ? 'instant' : 'smooth',
      block: 'start',
    });
  };

  const flagged = summary.counts.flagged;
  const partAnchorGroups = summary.filteredPartGroups.length > 0 && filter === 'all'
    ? summary.partGroups
    : summary.filteredPartGroups;

  return (
    <>
      <aside className="exercise-index" aria-label="Tiến độ làm bài">
        <div className="exercise-index-bar">
          <div className="exercise-progress">
            <button
              ref={triggerRef}
              type="button"
              className="exercise-index-trigger"
              data-testid="exam-index-trigger"
              aria-expanded={drawerOpen}
              aria-haspopup="dialog"
              aria-controls="exam-question-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              <LayoutGrid size={18} aria-hidden="true" />
              <span>Danh sách câu</span>
            </button>
            <div className="exercise-progress-meta">
              <h2>Tiến độ</h2>
              <strong aria-label={`Đã làm ${answered}/${questions.length} câu`}>
                Đã làm {answered}/{questions.length}
                <span className="exercise-progress-unit"> câu</span>
              </strong>
              <progress value={answered} max={questions.length} aria-label="Số câu đã làm" />
            </div>
          </div>

          {!drawerOpen && (
            <div
              ref={inlineStripRef}
              className="exercise-map-inline"
              aria-label={currentPartGroup ? `Câu hỏi ${currentPartGroup.shortLabel}` : 'Các câu hỏi'}
            >
              {inlineItems.map((item) => (
                <QuestionMapTile
                  key={item.question.id}
                  variant="exam"
                  item={{
                    key: item.question.id,
                    label: String(item.number),
                    status: item.flagged ? 'flagged' : item.done ? 'answered' : 'unanswered',
                    flagged: item.flagged,
                    current: item.current,
                    ariaLabel: getItemAriaLabel(item),
                  }}
                  ariaCurrentValue="step"
                  onSelect={() => onJump(item.index)}
                  dataAttributes={{
                    'data-done': item.done,
                    'data-flag': item.flagged,
                  }}
                />
              ))}
            </div>
          )}

          <div className="exercise-index-tools">
            {flagged > 0 && (
              <p>
                <Flag size={15} aria-hidden="true" />
                <span>{flagged} đánh dấu</span>
              </p>
            )}
            <button type="button" onClick={onReview} aria-label="Kiểm tra trước khi nộp">
              <ListChecks size={18} aria-hidden="true" />
              <span className="exercise-review-short">Kiểm tra</span>
            </button>
          </div>
        </div>
      </aside>

      {drawerOpen && (
        <div className="exam-drawer-layer" role="presentation">
          <div
            className="exam-drawer-backdrop"
            aria-hidden="true"
            onClick={closeDrawer}
          />
          <div
            id="exam-question-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Danh sách câu hỏi"
            data-testid="exam-index-drawer"
            className="exam-drawer-panel"
          >
            <div className="exam-drawer-header">
              <div className="exam-drawer-title-group">
                <h2>Danh sách câu hỏi</h2>
                <p>
                  {examTitle ? `${examTitle} · ` : ''}
                  Đã làm {answered}/{questions.length} câu
                  {timeSummary ? ` · ${timeSummary}` : ''}
                </p>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                className="exam-drawer-close"
                aria-label="Đóng danh sách câu"
                onClick={closeDrawer}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div
              className="exam-drawer-filters"
              data-testid="exam-index-filters"
              role="group"
              aria-label="Lọc danh sách câu"
            >
              <button
                type="button"
                data-filter="all"
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
              >
                Tất cả ({summary.counts.total})
              </button>
              <button
                type="button"
                data-filter="unanswered"
                aria-pressed={filter === 'unanswered'}
                onClick={() => setFilter('unanswered')}
              >
                Chưa làm ({summary.counts.unanswered})
              </button>
              <button
                type="button"
                data-filter="flagged"
                aria-pressed={filter === 'flagged'}
                onClick={() => setFilter('flagged')}
              >
                Đánh dấu ({summary.counts.flagged})
              </button>
            </div>

            {partAnchorGroups.length > 1 && (
              <nav className="exam-drawer-parts-nav" aria-label="Chuyển nhanh tới Part">
                {partAnchorGroups.map((g) => (
                  <button
                    key={g.part}
                    type="button"
                    aria-current={g.part === currentPart ? 'true' : undefined}
                    onClick={() => handleJumpToPart(g.part)}
                  >
                    {g.shortLabel}
                  </button>
                ))}
              </nav>
            )}

            <div ref={drawerBodyRef} id="exam-question-map" className="exam-drawer-body">
              {summary.filteredPartGroups.length === 0 ? (
                <div className="exam-drawer-empty">
                  <p>
                    {filter === 'unanswered'
                      ? 'Em đã trả lời tất cả các câu hỏi.'
                      : 'Chưa có câu nào được đánh dấu.'}
                  </p>
                  <button type="button" onClick={() => setFilter('all')}>
                    Xem tất cả câu
                  </button>
                </div>
              ) : (
                summary.filteredPartGroups.map((group) => (
                  <section
                    key={group.part}
                    id={`exam-drawer-part-${group.part}`}
                    data-testid={`exam-part-group-${group.part}`}
                    className="exam-drawer-part"
                  >
                    <div className="exam-drawer-part-head">
                      <h3>{group.label}</h3>
                      <span>
                        {group.answeredCount}/{group.totalCount}
                        {group.flaggedCount > 0 ? ` · ${group.flaggedCount} đánh dấu` : ''}
                      </span>
                    </div>
                    <div className="exam-drawer-grid">
                      {group.items.map((item) => (
                        <QuestionMapTile
                          key={item.question.id}
                          variant="exam"
                          item={{
                            key: item.question.id,
                            label: String(item.number),
                            status: item.flagged ? 'flagged' : item.done ? 'answered' : 'unanswered',
                            flagged: item.flagged,
                            current: item.current,
                            ariaLabel: getItemAriaLabel(item),
                          }}
                          ariaCurrentValue="step"
                          onSelect={() => handleSelectTile(item.index)}
                          dataAttributes={{
                            'data-done': item.done,
                            'data-flag': item.flagged,
                          }}
                        />
                      ))}
                    </div>
                  </section>
                ))
              )}
            </div>

            <div className="exam-drawer-footer">
              <div className="exam-drawer-legend" aria-hidden="true">
                <span><i className="is-current" />Đang làm</span>
                <span><i className="is-done" />Đã làm</span>
                <span><i className="is-blank" />Chưa làm</span>
                <span><i className="is-flag" />Đánh dấu</span>
              </div>
              <button
                type="button"
                className="exam-drawer-review-btn"
                onClick={() => {
                  setDrawerOpen(false);
                  onReview();
                }}
              >
                <ListChecks size={18} aria-hidden="true" />
                <span>Kiểm tra trước khi nộp</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
