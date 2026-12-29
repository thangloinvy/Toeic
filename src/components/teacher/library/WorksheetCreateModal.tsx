import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ClipboardPaste,
  Copy,
  FileUp,
  Folder,
  Loader2,
  PenLine,
  Sparkles,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import { copyTextToClipboard } from '../../../utils/studentAssignmentLinks';
import type { ReadingBookRecord, WorkspaceSnapshot } from '../../../types';
import { flattenFolderTree } from '../../../utils/assignmentFolderTree';
import { isWorksheetBook } from '../../../utils/classWorksheet';
import { resolveWorksheetTitle } from '../../../utils/worksheetDeliveryModel';
import {
  WORKSHEET_MARKDOWN_TEMPLATES,
  buildParsedDraftDiagnostics,
} from '../../../utils/worksheetMarkdownTemplates';
import type { ParsedReadingBookDraft } from '../../../utils/readingBulkParser';

export type WorksheetCreateMethod = 'direct' | 'paste' | 'document' | 'template';

interface WorksheetCreateModalProps {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  workspace: WorkspaceSnapshot;
  defaultFolderId?: string | null;
  onCreated: (bookId: string, savedBook: ReadingBookRecord) => Promise<void> | void;
  onOpenDocumentImport?: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const WorksheetCreateModal: React.FC<WorksheetCreateModalProps> = ({
  open,
  onClose,
  teacherId,
  workspace,
  defaultFolderId = null,
  onCreated,
  onOpenDocumentImport,
  onNotify,
}) => {
  const [method, setMethod] = useState<WorksheetCreateMethod | null>(null);
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [folderId, setFolderId] = useState<string>(defaultFolderId ?? '');
  const [rawContent, setRawContent] = useState('');
  const [parsedDraft, setParsedDraft] = useState<ParsedReadingBookDraft | null>(null);
  const [showAdvancedPaste, setShowAdvancedPaste] = useState(false);
  const [copiedTplId, setCopiedTplId] = useState<string | null>(null);
  const [templateBookId, setTemplateBookId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const diagnostics = useMemo(
    () => (parsedDraft ? buildParsedDraftDiagnostics(parsedDraft) : null),
    [parsedDraft]
  );

  const allFolderNodes = useMemo(
    () => flattenFolderTree(workspace.folders ?? []).allNodes,
    [workspace.folders]
  );

  const templateBooks = useMemo(
    () => (workspace.readingBooks ?? []).filter((b) => isWorksheetBook(b)),
    [workspace.readingBooks]
  );

  const resetAll = () => {
    setMethod(null);
    setTitle('');
    setTitleTouched(false);
    setFolderId(defaultFolderId ?? '');
    setRawContent('');
    setParsedDraft(null);
    setShowAdvancedPaste(false);
    setTemplateBookId('');
    setError('');
    setBusy(false);
  };

  const handleClose = () => {
    if (busy) return;
    resetAll();
    onClose();
  };

  const handlePickMethod = (next: WorksheetCreateMethod) => {
    setError('');
    if (next === 'document' && onOpenDocumentImport) {
      resetAll();
      onClose();
      onOpenDocumentImport();
      return;
    }
    setMethod(next);
  };

  const handleCreateDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || 'Phiếu bài tập mới';
    setBusy(true);
    setError('');
    try {
      const created = await dataService.upsertReadingBook(teacherId, {
        title: cleanTitle,
        level: null,
        description: null,
        cover_url: null,
        status: 'draft',
        content_kind: 'worksheet',
        folder_id: folderId || null,
        show_answers_after_submit: true,
        assigned_student_ids: [],
      });
      await dataService.upsertReadingSection({
        book_id: created.id,
        category: 'chapter_check',
        title: 'Part 1',
        sort_order: 1,
        is_unlocked: true,
        content_markdown: null,
      });
      onNotify(`Đã tạo phiếu "${created.title}" trong kho bài gốc.`, 'success');
      resetAll();
      await onCreated(created.id, created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo phiếu bài tập.');
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzePaste = async () => {
    if (!rawContent.trim()) {
      setError('Vui lòng dán nội dung câu hỏi trước khi phân tích.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { parseReadingBulkInput } = await import('../../../utils/readingBulkParser');
      const parsed = parseReadingBulkInput(rawContent, {
        contentKind: 'worksheet',
        fallbackTitle: titleTouched && title.trim() ? title.trim() : undefined,
      });
      if (!parsed.sections.length || !parsed.sections.some((s) => s.activities.length)) {
        throw new Error(
          'Chưa nhận diện được câu hỏi. Hãy thử thêm tiêu đề phần hoặc đánh số 1., 2., 3...'
        );
      }
      // Preserve custom title typed manually by the teacher!
      const resolvedTitle = resolveWorksheetTitle({
        customTitle: title,
        titleTouched,
        parsedTitle: parsed.title,
        sourceText: rawContent,
        fallback: 'Phiếu bài tập mới',
      });
      setTitle(resolvedTitle);
      setParsedDraft({ ...parsed, title: resolvedTitle });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể phân tích nội dung.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveParsed = async () => {
    if (!parsedDraft) return;
    const finalTitle = resolveWorksheetTitle({
      customTitle: title,
      titleTouched: true,
      parsedTitle: parsedDraft.title,
      sourceText: rawContent,
      fallback: 'Phiếu bài tập mới',
    });
    setBusy(true);
    setError('');
    try {
      const res = await dataService.importReadingBookBulk(
        teacherId,
        { ...parsedDraft, title: finalTitle },
        null,
        { contentKind: 'worksheet' }
      );
      if (folderId) {
        await dataService.moveReadingBookToFolder(res.book.id, folderId).catch(() => {});
      }
      onNotify(`Đã lưu phiếu "${res.book.title}" vào kho bài gốc.`, 'success');
      resetAll();
      await onCreated(res.book.id, res.book);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu phiếu bài tập.');
    } finally {
      setBusy(false);
    }
  };

  const handleCloneTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const src = templateBooks.find((b) => b.id === templateBookId);
    if (!src) {
      setError('Vui lòng chọn một phiếu mẫu.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const srcSections = (workspace.readingSections ?? [])
        .filter((s) => s.book_id === src.id)
        .sort((a, b) => a.sort_order - b.sort_order);
      const created = await dataService.upsertReadingBook(teacherId, {
        title: title.trim() || `${src.title} (Bản sao)`,
        level: src.level ?? null,
        description: src.description ?? null,
        cover_url: src.cover_url ?? null,
        status: 'draft',
        content_kind: 'worksheet',
        folder_id: folderId || src.folder_id || null,
        tags: src.tags ?? [],
        show_answers_after_submit: src.show_answers_after_submit ?? true,
        assigned_student_ids: [],
      });

      for (const sec of srcSections) {
        const newSec = await dataService.upsertReadingSection({
          book_id: created.id,
          category: sec.category,
          title: sec.title,
          sort_order: sec.sort_order,
          is_unlocked: sec.is_unlocked,
          content_markdown: sec.content_markdown ?? null,
          audio_url: sec.audio_url ?? null,
          audio_start_sec: sec.audio_start_sec ?? null,
          audio_end_sec: sec.audio_end_sec ?? null,
        });
        const secActs = (workspace.readingActivities ?? [])
          .filter((a) => a.section_id === sec.id)
          .sort((a, b) => a.sort_order - b.sort_order);
        for (const act of secActs) {
          await dataService.upsertReadingActivity({
            section_id: newSec.id,
            sort_order: act.sort_order,
            title: act.title ?? null,
            instruction: act.instruction,
            activity_type: act.activity_type,
            grading_mode: act.grading_mode,
            payload: act.payload,
            answer_key: act.answer_key,
            item_explanations: act.item_explanations,
            possible_answers: act.possible_answers ?? null,
            teacher_reference: act.teacher_reference ?? null,
            allow_student_reference: act.allow_student_reference,
          });
        }
      }
      onNotify(`Đã tạo bản sao phiếu "${created.title}".`, 'success');
      resetAll();
      await onCreated(created.id, created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể sao chép từ mẫu.');
    } finally {
      setBusy(false);
    }
  };

  const methodCards: Array<{
    id: WorksheetCreateMethod;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'direct',
      title: 'Soạn trực tiếp',
      desc: 'Tạo từng câu hỏi bằng giao diện, không cần biết Markdown hay JSON.',
      icon: PenLine,
    },
    {
      id: 'paste',
      title: 'Dán nội dung',
      desc: 'Dán văn bản từ Word, ChatGPT hoặc Markdown — không cần chọn lớp trước.',
      icon: ClipboardPaste,
    },
    {
      id: 'document',
      title: 'Nhập tài liệu',
      desc: 'Trích xuất nhanh từ PDF, Word hoặc hình ảnh bài tập.',
      icon: FileUp,
    },
    {
      id: 'template',
      title: 'Dùng mẫu có sẵn',
      desc: 'Sao chép nhanh từ một phiếu cũ hoặc template trong kho bài.',
      icon: Copy,
    },
  ];

  const renderFolderSelect = () =>
    allFolderNodes.length > 0 ? (
      <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
        Thư mục trong kho (tùy chọn)
        <span className="mt-1 flex items-center gap-2 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 min-h-[42px]">
          <Folder className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" aria-hidden="true" />
          <select
            value={folderId}
            onChange={(e) => setFolderId(e.target.value)}
            className="flex-1 bg-transparent text-sm text-[var(--fc-ui-text)] focus:outline-none"
          >
            <option value="">Chưa phân loại</option>
            {allFolderNodes.map(({ folder, depth }) => (
              <option key={folder.id} value={folder.id}>
                {'\u00A0\u00A0'.repeat(depth)}
                {depth ? '↳ ' : ''}
                {folder.name}
              </option>
            ))}
          </select>
        </span>
      </label>
    ) : null;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        method === null
          ? 'Tạo phiếu bài tập mới'
          : method === 'direct'
            ? 'Soạn phiếu trực tiếp'
            : method === 'paste'
              ? 'Dán nội dung phiếu bài tập'
              : 'Tạo từ mẫu có sẵn'
      }
      maxWidthClass="max-w-2xl"
    >
      {method === null ? (
        <div className="space-y-4">
          <p className="text-sm text-[var(--fc-ui-muted)]">
            Lưu thẳng vào <strong>Kho bài gốc</strong> trước — chọn lớp và học viên giao bài sau.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {methodCards.map(({ id, title: cardTitle, desc, icon: Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`worksheet-method-${id}`}
                onClick={() => handlePickMethod(id)}
                className="group flex flex-col items-start gap-2 rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 text-left transition-all hover:border-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]/45"
              >
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] group-hover:bg-[var(--fc-study-primary)] group-hover:text-white transition-colors">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">{cardTitle}</h3>
                  <p className="text-xs text-[var(--fc-ui-muted)] leading-relaxed">{desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMethod(null);
              setError('');
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Chọn phương thức khác</span>
          </button>

          {method === 'direct' ? (
            <form onSubmit={(e) => void handleCreateDirect(e)} className="space-y-3.5">
              <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                Tên phiếu bài tập
                <input
                  type="text"
                  autoFocus
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleTouched(true);
                  }}
                  placeholder="VD: My favourite season"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-normal text-[var(--fc-ui-text)]"
                />
              </label>
              {renderFolderSelect()}
              <p className="text-xs text-[var(--fc-ui-muted)]">
                Hệ thống sẽ tạo sẵn <strong>Part 1</strong> và mở ngay giao diện soạn đề liền mạch.
              </p>
              {error ? (
                <p role="alert" className="text-xs font-semibold text-[var(--fc-study-error)]">
                  {error}
                </p>
              ) : null}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClose}
                  className="min-h-[44px] rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-4 text-sm font-semibold text-[var(--fc-ui-text)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  data-testid="worksheet-create-direct-submit"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-55"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
                  <span>Tạo và bắt đầu soạn</span>
                </button>
              </div>
            </form>
          ) : null}

          {method === 'paste' ? (
            <div className="space-y-3.5">
              <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                Tên phiếu bài tập (tùy chọn — giữ nguyên khi phân tích lại)
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleTouched(Boolean(e.target.value.trim()));
                  }}
                  placeholder="Để trống để hệ thống tự gợi ý từ dòng đầu tiên..."
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-normal text-[var(--fc-ui-text)]"
                />
              </label>

              <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                Dán văn bản bài tập
                <textarea
                  value={rawContent}
                  onChange={(e) => {
                    setRawContent(e.target.value);
                    setParsedDraft(null);
                    setError('');
                  }}
                  placeholder={'## Exercise 1\n[type: true_false]\n\n1. Money is important. (T)\n2. Money grows on trees. (F)'}
                  className="mt-1 min-h-40 w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3 font-mono text-xs sm:text-sm font-normal leading-relaxed text-[var(--fc-ui-text)]"
                />
              </label>

              {/* Thư viện template Markdown */}
              <div className="space-y-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                    Thư viện mẫu Markdown (chèn hoặc sao chép)
                  </span>
                  <span className="text-[11px] text-[var(--fc-ui-muted)]">
                    Hỗ trợ <code>[type: ...]</code>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WORKSHEET_MARKDOWN_TEMPLATES.map((tpl) => {
                    const isCopied = copiedTplId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className="inline-flex items-center overflow-hidden rounded-full border border-[var(--fc-ui-divider)] bg-white text-xs"
                        title={tpl.shortDesc}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setRawContent((prev) =>
                              prev.trim() ? `${prev.trimEnd()}\n\n${tpl.snippet}` : tpl.snippet
                            );
                            setParsedDraft(null);
                            setError('');
                          }}
                          className="min-h-8 px-2.5 font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)] hover:text-[var(--fc-study-primary)]"
                        >
                          + {tpl.label}
                        </button>
                        <button
                          type="button"
                          aria-label={`Sao chép mẫu ${tpl.label}`}
                          title="Sao chép mẫu Markdown"
                          onClick={() => {
                            void copyTextToClipboard(tpl.snippet).then(() => {
                              setCopiedTplId(tpl.id);
                              window.setTimeout(() => {
                                setCopiedTplId((cur) => (cur === tpl.id ? null : cur));
                              }, 1500);
                              onNotify(`Đã chép mẫu "${tpl.label}".`, 'info');
                            });
                          }}
                          className="inline-flex min-h-8 items-center border-l border-[var(--fc-ui-divider)] px-2 text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] hover:text-[var(--fc-ui-text)]"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-[var(--fc-study-success)]" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <details
                open={showAdvancedPaste}
                onToggle={(e) => setShowAdvancedPaste((e.target as HTMLDetailsElement).open)}
                className="text-xs text-[var(--fc-ui-muted)]"
              >
                <summary className="cursor-pointer font-semibold text-[var(--fc-study-primary)]">
                  Chế độ nâng cao (cú pháp [type: ...] / JSON)
                </summary>
                <p className="mt-1 leading-relaxed">
                  Khai báo dạng bài trực tiếp bằng <code>[type: true_false]</code>, <code>[type: true_false_correction]</code>, <code>[type: multiple_choice]</code>, <code>[type: fill_word_bank]</code>, <code>[type: matching]</code>, <code>[type: ordering]</code>, <code>[type: multi_select]</code>, <code>[type: short_answer]</code>. Tự nhận diện <code>True/False</code>, <code>True or False</code>, <code>T/F</code>, <code>Đúng/Sai</code>, <code>(T)/(F)</code>, <code>(Đúng)/(Sai)</code> và <code>Answer: A</code>.
                </p>
              </details>

              {parsedDraft && diagnostics ? (
                <div
                  className="rounded-xl border border-[var(--fc-study-selected-border)] bg-white p-3.5 space-y-2.5 text-xs"
                  data-testid="worksheet-parse-preview"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-bold text-[var(--fc-study-success-ink)]">
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        Đã nhận diện · {diagnostics.totalSections} phần · {diagnostics.totalQuestions} câu · {diagnostics.totalAnswers} đáp án
                      </span>
                    </div>
                    {diagnostics.totalMissingAnswers > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-pending)] tabular-nums">
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        Thiếu {diagnostics.totalMissingAnswers} đáp án
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-success-ink)]">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Đủ đáp án
                      </span>
                    )}
                  </div>

                  <p className="text-[var(--fc-ui-text)]">
                    Tên phiếu: <strong>{title || parsedDraft.title}</strong>
                  </p>

                  <ul className="space-y-1.5">
                    {diagnostics.activities.map((item) => (
                      <li
                        key={item.tempId}
                        className="rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/45 px-2.5 py-2 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-bold text-[var(--fc-ui-text)] truncate">
                              {item.sectionTitle}
                            </span>
                            <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[10px] font-bold text-[var(--fc-study-primary)]">
                              {item.typeLabel}
                            </span>
                          </div>
                          <span className="font-semibold text-[var(--fc-ui-muted)] tabular-nums shrink-0">
                            {item.questionCount} câu ·{' '}
                            {item.isManual
                              ? 'GV chấm'
                              : `${item.answerCount}/${item.questionCount} đáp án`}
                          </span>
                        </div>
                        {item.warnings.map((w, idx) => (
                          <p
                            key={idx}
                            className="flex items-start gap-1 text-[11px] text-[var(--fc-study-pending)]"
                          >
                            <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" aria-hidden="true" />
                            <span>{w}</span>
                          </p>
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {renderFolderSelect()}

              {error ? (
                <p role="alert" className="text-xs font-semibold text-[var(--fc-study-error)]">
                  {error}
                </p>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClose}
                  className="min-h-[44px] rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-4 text-sm font-semibold text-[var(--fc-ui-text)]"
                >
                  Hủy
                </button>
                {parsedDraft ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAnalyzePaste()}
                    className="min-h-[44px] rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)]"
                  >
                    Phân tích lại
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busy || !rawContent.trim()}
                  data-testid="worksheet-create-paste-submit"
                  onClick={() => void (parsedDraft ? handleSaveParsed() : handleAnalyzePaste())}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-55"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
                  <span>{parsedDraft ? 'Lưu phiếu & mở soạn' : 'Phân tích nội dung'}</span>
                </button>
              </div>
            </div>
          ) : null}

          {method === 'template' ? (
            <form onSubmit={(e) => void handleCloneTemplate(e)} className="space-y-3.5">
              {templateBooks.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/50 p-4 text-center text-sm text-[var(--fc-ui-muted)]">
                  Chưa có phiếu bài tập mẫu nào. Hãy tạo phiếu đầu tiên bằng cách <strong>Soạn trực tiếp</strong> hoặc <strong>Dán nội dung</strong>.
                </p>
              ) : (
                <>
                  <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                    Chọn phiếu mẫu
                    <select
                      value={templateBookId}
                      onChange={(e) => {
                        setTemplateBookId(e.target.value);
                        const chosen = templateBooks.find((b) => b.id === e.target.value);
                        if (chosen && !titleTouched) {
                          setTitle(`${chosen.title} (Bản sao)`);
                        }
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-sm font-normal text-[var(--fc-ui-text)]"
                    >
                      <option value="">Chọn một phiếu...</option>
                      {templateBooks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-[var(--fc-ui-text)]">
                    Tên phiếu mới
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        setTitleTouched(Boolean(e.target.value.trim()));
                      }}
                      placeholder="Nhập tên phiếu mới..."
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-normal text-[var(--fc-ui-text)]"
                    />
                  </label>
                  {renderFolderSelect()}
                </>
              )}

              {error ? (
                <p role="alert" className="text-xs font-semibold text-[var(--fc-study-error)]">
                  {error}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClose}
                  className="min-h-[44px] rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-4 text-sm font-semibold text-[var(--fc-ui-text)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy || !templateBookId}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-55"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
                  <span>Tạo bản sao &amp; mở soạn</span>
                </button>
              </div>
            </form>
          ) : null}
        </div>
      )}
    </Modal>
  );
};
