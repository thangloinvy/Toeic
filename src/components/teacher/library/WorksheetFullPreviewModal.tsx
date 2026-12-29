import { getTrueFalseReasonAnswerKey } from '../../../types/reading';
import { normalizeTrueFalseReasonsMap } from '../../../utils/listeningTrueFalseTemplate';
import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Monitor, Pencil, Smartphone, X } from 'lucide-react';
import type {
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingStudentActivityAnswer,
} from '../../../types';
import { ReadingActivityRenderer } from '../../reading/ReadingActivityRenderer';

interface WorksheetFullPreviewModalProps {
  open: boolean;
  onClose: () => void;
  book: ReadingBookRecord;
  sections: readonly ReadingSectionRecord[];
  activities: readonly ReadingActivityRecord[];
  onEditSection?: (sectionId: string) => void;
}

export const WorksheetFullPreviewModal: React.FC<WorksheetFullPreviewModalProps> = ({
  open,
  onClose,
  book,
  sections,
  activities,
  onEditSection,
}) => {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [showAnswers, setShowAnswers] = useState(false);
  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');
  const [sandboxAnswers, setSandboxAnswers] = useState<Record<string, ReadingStudentActivityAnswer>>({});

  const orderedSections = useMemo(
    () => [...sections].sort((a, b) => a.sort_order - b.sort_order),
    [sections]
  );
  const visibleSections = useMemo(
    () =>
      selectedSectionId === 'all'
        ? orderedSections
        : orderedSections.filter((s) => s.id === selectedSectionId),
    [orderedSections, selectedSectionId]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[var(--fc-ui-paper)]"
      role="dialog"
      aria-modal="true"
      aria-label={`Làm thử phiếu ${book.title} như học sinh`}
      data-testid="worksheet-full-preview-modal"
    >
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-study-primary)]">
            Làm thử như học sinh · không ghi điểm thật
          </p>
          <h2 className="truncate text-sm sm:text-base font-bold text-[var(--fc-ui-text)]">
            {book.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Desktop / Mobile switcher */}
          <div
            className="inline-flex rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] p-0.5"
            role="group"
            aria-label="Chế độ khung hình"
          >
            <button
              type="button"
              aria-pressed={viewport === 'desktop'}
              onClick={() => setViewport('desktop')}
              className={`inline-flex min-h-9 items-center gap-1 rounded-md px-2.5 text-xs font-semibold ${
                viewport === 'desktop'
                  ? 'bg-white text-[var(--fc-ui-text)] shadow-2xs'
                  : 'text-[var(--fc-ui-muted)]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Desktop</span>
            </button>
            <button
              type="button"
              aria-pressed={viewport === 'mobile'}
              onClick={() => setViewport('mobile')}
              className={`inline-flex min-h-9 items-center gap-1 rounded-md px-2.5 text-xs font-semibold ${
                viewport === 'mobile'
                  ? 'bg-white text-[var(--fc-ui-text)] shadow-2xs'
                  : 'text-[var(--fc-ui-muted)]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Mobile</span>
            </button>
          </div>

          <button
            type="button"
            aria-pressed={showAnswers}
            onClick={() => setShowAnswers((prev) => !prev)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
              showAnswers
                ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)]'
            }`}
          >
            {showAnswers ? (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{showAnswers ? 'Ẩn đáp án' : 'Hiện đáp án'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng xem trước"
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Đóng</span>
          </button>
        </div>
      </header>

      {/* Section filter strip */}
      <nav className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--fc-ui-divider)] bg-white px-4 py-2">
        <button
          type="button"
          aria-pressed={selectedSectionId === 'all'}
          onClick={() => setSelectedSectionId('all')}
          className={`min-h-8 shrink-0 rounded-full border px-3 text-xs font-semibold ${
            selectedSectionId === 'all'
              ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-primary)] text-white'
              : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)]'
          }`}
        >
          Tất cả ({orderedSections.length} phần)
        </button>
        {orderedSections.map((sec) => (
          <button
            key={sec.id}
            type="button"
            aria-pressed={selectedSectionId === sec.id}
            onClick={() => setSelectedSectionId(sec.id)}
            className={`min-h-8 shrink-0 rounded-full border px-3 text-xs font-semibold ${
              selectedSectionId === sec.id
                ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-primary)] text-white'
                : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)]'
            }`}
          >
            {sec.title}
          </button>
        ))}
      </nav>

      {/* Canvas */}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div
          className={`mx-auto space-y-6 transition-all ${
            viewport === 'mobile'
              ? 'max-w-[390px] rounded-[28px] border-2 border-[var(--fc-ui-divider)] bg-white p-4 shadow-xl'
              : 'max-w-3xl'
          }`}
        >
          {visibleSections.length === 0 ? (
            <p className="py-12 text-center text-sm text-[var(--fc-ui-muted)]">
              Phiếu chưa có phần bài tập nào.
            </p>
          ) : (
            visibleSections.map((sec, idx) => {
              const secActs = activities
                .filter((a) => a.section_id === sec.id)
                .sort((a, b) => a.sort_order - b.sort_order);
              return (
                <section
                  key={sec.id}
                  className="space-y-4 rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-5"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-[var(--fc-ui-divider)] pb-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-study-primary)]">
                        Phần {String(idx + 1).padStart(2, '0')}
                      </span>
                      <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                        {sec.title}
                      </h3>
                    </div>
                    {onEditSection ? (
                      <button
                        type="button"
                        onClick={() => {
                          onEditSection(sec.id);
                          onClose();
                        }}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)] hover:text-[var(--fc-study-primary)]"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sửa phần này</span>
                      </button>
                    ) : null}
                  </div>

                  {secActs.length === 0 ? (
                    <p className="text-xs italic text-[var(--fc-ui-muted)]">
                      Phần này chưa có câu hỏi nào.
                    </p>
                  ) : (
                    <div className="space-y-5">
                      {secActs.map((act) => (
                        <ReadingActivityRenderer
                          key={act.id}
                          activity={act}
                          mode={showAnswers ? 'preview' : 'taking'}
                          showAnswerPreview={showAnswers}
                          value={sandboxAnswers[act.id]}
                          trueFalseReasons={normalizeTrueFalseReasonsMap(sandboxAnswers[getTrueFalseReasonAnswerKey(act.id)])}
                          onTrueFalseReasonsChange={next => setSandboxAnswers(prev => ({
                            ...prev, [getTrueFalseReasonAnswerKey(act.id)]: next,
                          }))}
                          onChange={(next) =>
                            setSandboxAnswers((prev) => ({ ...prev, [act.id]: next }))
                          }
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
