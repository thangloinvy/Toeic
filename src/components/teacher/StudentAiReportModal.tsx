import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardCopy, Download, FileText, Sparkles } from 'lucide-react';
import {
  SpeakingSubmissionRecord,
  WorkspaceSnapshot,
  WritingSubmissionRecord,
} from '../../types';
import { writingService } from '../../services/modules/writingService';
import { speakingService } from '../../services/modules/speakingService';
import { aiCoachService } from '../../services/modules/aiCoachService';
import {
  AiProgressReportResult,
  AiReportManualInput,
  EMPTY_AI_REPORT_MANUAL,
  HomeworkStatus,
  buildStudentProgressReport,
} from '../../utils/aiProgressReport';
import { Modal } from '../ui/Modal';

interface StudentAiReportModalProps {
  open: boolean;
  onClose: () => void;
  workspace: WorkspaceSnapshot;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function downloadText(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const inputCls = 'w-full px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg';
const areaCls = 'w-full px-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg resize-y';

export const StudentAiReportModal: React.FC<StudentAiReportModalProps> = ({
  open,
  onClose,
  workspace,
  onNotify,
}) => {
  const [studentId, setStudentId] = useState('');
  const [manual, setManual] = useState<AiReportManualInput>(EMPTY_AI_REPORT_MANUAL);
  const [tab, setTab] = useState<'md' | 'json' | 'ai'>('md');
  const [aiDraftMarkdown, setAiDraftMarkdown] = useState('');
  const [aiDraftMeta, setAiDraftMeta] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [error, setError] = useState('');
  const [writingSubmissions, setWritingSubmissions] = useState<
    WritingSubmissionRecord[]
  >([]);
  const [speakingSubmissions, setSpeakingSubmissions] = useState<
    SpeakingSubmissionRecord[]
  >([]);

  const effectiveStudentId = studentId || workspace.students[0]?.id || '';

  useEffect(() => {
    if (!open || !effectiveStudentId) {
      setWritingSubmissions([]);
      setSpeakingSubmissions([]);
      return;
    }
    let active = true;
    writingService
      .fetchStudentWritingSubmissions(effectiveStudentId)
      .then((list) => {
        if (active) setWritingSubmissions(list);
      })
      .catch(() => {
        if (active) setWritingSubmissions([]);
      });
    speakingService
      .fetchStudentSpeakingSubmissions(effectiveStudentId)
      .then((list) => {
        if (active) setSpeakingSubmissions(list);
      })
      .catch(() => {
        if (active) setSpeakingSubmissions([]);
      });
    return () => {
      active = false;
    };
  }, [open, effectiveStudentId]);

  const report = useMemo<AiProgressReportResult | null>(() => {
    if (!open || !effectiveStudentId) return null;
    try {
      setError('');
      return buildStudentProgressReport(
        workspace,
        effectiveStudentId,
        manual,
        writingSubmissions,
        speakingSubmissions
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo báo cáo.');
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    workspace,
    effectiveStudentId,
    manual,
    writingSubmissions,
    speakingSubmissions,
  ]);

  const setField = <K extends keyof AiReportManualInput>(k: K, v: AiReportManualInput[K]) =>
    setManual((p) => ({ ...p, [k]: v }));

  const jsonText = report ? JSON.stringify(report.json, null, 2) : '';

  const copyMarkdown = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.markdown);
      onNotify('Đã copy báo cáo Markdown — dán thẳng vào ChatGPT/Gemini!', 'success');
    } catch {
      onNotify('Không copy được, hãy chọn văn bản và copy thủ công.', 'error');
    }
  };

  const generateAiReportInline = async () => {
    if (!report || aiGenerating) return;
    setAiGenerating(true);
    setAiDraftMarkdown('');
    setAiDraftMeta('');
    setTab('ai');
    setError('');
    const studentName =
      workspace.students.find((s) => s.id === effectiveStudentId)?.name ?? 'Học sinh';
    try {
      const res = await aiCoachService.synthesizeStudentProgressReport(
        {
          studentName,
          reportMarkdown: report.markdown,
          focusInstruction: manual.nextSessionRequests?.trim() || undefined,
        },
        {
          onDelta: (_delta, fullSoFar) => {
            setAiDraftMarkdown(fullSoFar);
          },
        }
      );
      if (res.data.coaching_markdown) {
        setAiDraftMarkdown(res.data.coaching_markdown);
      }
      setAiDraftMeta(`${res.meta.provider} · ${res.meta.model}`);
      onNotify('AI Co-Pilot đã tổng hợp xong nhận xét & giáo án buổi tới!', 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không gọi được AI Co-Pilot tổng hợp báo cáo.'
      );
    } finally {
      setAiGenerating(false);
    }
  };

  const copyAiSynthesis = async () => {
    if (!aiDraftMarkdown.trim()) return;
    try {
      await navigator.clipboard.writeText(aiDraftMarkdown);
      onNotify('Đã copy nhận xét AI Co-Pilot!', 'success');
    } catch {
      onNotify('Không copy được, hãy chọn văn bản và copy thủ công.', 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Xuất báo cáo tiến độ cho AI (theo từng học sinh)"
      subtitle="Tự tổng hợp từ bài nộp, Error Bank, từ vựng SRS, game và Extensive Reading — không kèm PIN/ID"
      maxWidthClass="max-w-6xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Form */}
        <div className="lg:col-span-2 space-y-3 max-h-[68vh] overflow-y-auto pr-1 clean-scroll">
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-fc-muted mb-1">Học sinh</label>
              <select
                value={effectiveStudentId}
                onChange={(e) => setStudentId(e.target.value)}
                className={inputCls}
              >
                {workspace.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-fc-muted mb-1">Sau buổi số</label>
              <input className={inputCls} value={manual.sessionNumber} onChange={(e) => setField('sessionNumber', e.target.value)} placeholder="VD: 12" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-fc-muted mb-1">Tổng số buổi</label>
              <input className={inputCls} value={manual.totalSessions} onChange={(e) => setField('totalSessions', e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-fc-muted mb-1">Thời lượng buổi tới (phút)</label>
              <input className={inputCls} value={manual.nextSessionMinutes} onChange={(e) => setField('nextSessionMinutes', e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-fc-muted mb-1">BTVN buổi trước</label>
              <select className={inputCls} value={manual.homeworkStatus} onChange={(e) => setField('homeworkStatus', e.target.value as HomeworkStatus)}>
                <option value="unknown">Chưa ghi nhận</option>
                <option value="done_100">Hoàn thành 100%</option>
                <option value="late">Trễ</option>
                <option value="not_done">Chưa làm</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-fc-muted mb-1">
                Chỉ tính dữ liệu từ ngày (để trống = toàn bộ lịch sử)
              </label>
              <input type="date" className={inputCls} value={manual.sinceDate} onChange={(e) => setField('sinceDate', e.target.value)} />
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--fc-ui-divider)] space-y-2">
            <div className="text-xs font-bold text-[var(--fc-ui-text)]">Quan sát định tính của GV (quan trọng nhất)</div>
            <textarea rows={2} className={areaCls} value={manual.studentSelfExplanation} onChange={(e) => setField('studentSelfExplanation', e.target.value)} placeholder="Lý do HS tự giải thích khi chọn sai..." />
            <textarea rows={2} className={areaCls} value={manual.listenReadGap} onChange={(e) => setField('listenReadGap', e.target.value)} placeholder="Lỗi nghe-nhìn (nhìn script biết, nghe không ra): có/không, từ nào..." />
            <textarea rows={2} className={areaCls} value={manual.energyNotes} onChange={(e) => setField('energyNotes', e.target.value)} placeholder="Điểm tụt năng lượng / tâm lý..." />
            <textarea rows={2} className={areaCls} value={manual.nextSessionRequests} onChange={(e) => setField('nextSessionRequests', e.target.value)} placeholder="Yêu cầu đặc biệt cho buổi tới (VD: Part 5 dưới 25s, thêm Part 3 đọc trước 8s)..." />
          </div>
        </div>

        {/* Preview */}
        <div className="lg:col-span-3 space-y-2.5 min-w-0">
          {error ? (
            <div className="p-2.5 rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] text-xs">{error}</div>
          ) : null}

          {report ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex bg-fc-workspace p-0.5 rounded-lg border border-[var(--fc-ui-divider)] text-xs">
                  <button type="button" onClick={() => setTab('md')} className={`px-3 py-1 rounded-md font-medium ${tab === 'md' ? 'bg-white shadow-xs text-[var(--fc-ui-text)]' : 'text-fc-muted'}`}>
                    <FileText className="w-3.5 h-3.5 inline mr-1" />
                    Markdown (dán nhanh)
                  </button>
                  <button type="button" onClick={() => setTab('json')} className={`px-3 py-1 rounded-md font-medium ${tab === 'json' ? 'bg-white shadow-xs text-[var(--fc-ui-text)]' : 'text-fc-muted'}`}>
                    JSON đầy đủ
                  </button>
                  <button type="button" onClick={() => setTab('ai')} className={`px-3 py-1 rounded-md font-medium ${tab === 'ai' ? 'bg-white shadow-xs text-[var(--fc-study-primary)] font-bold' : 'text-fc-muted'}`}>
                    <Sparkles className="w-3.5 h-3.5 inline mr-1" />
                    Nhận xét AI {aiGenerating ? '…' : ''}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-fc-muted">
                  <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] font-semibold text-[var(--fc-study-primary)]">
                    <Sparkles className="w-3 h-3 inline mr-1" />
                    {report.stats.wrongActive} câu còn sai ({report.stats.verified} đã duyệt)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                    {report.stats.vocabDue} từ quá hạn · {report.stats.gameSessions} lượt game
                  </span>
                </div>
              </div>

              {tab === 'ai' ? (
                <div className="p-4 rounded-xl bg-fc-rail text-fc-on-primary text-xs leading-relaxed overflow-auto max-h-[52vh] whitespace-pre-wrap break-words space-y-2">
                  {aiDraftMeta ? (
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-fc-selected-border">
                      AI Co-Pilot · {aiDraftMeta}
                    </div>
                  ) : null}
                  {aiDraftMarkdown ? (
                    <div>{aiDraftMarkdown}</div>
                  ) : aiGenerating ? (
                    <div className="text-fc-selected animate-pulse">
                      Đang phân tích dữ liệu đa kỹ năng và viết nhận xét trực tiếp...
                    </div>
                  ) : (
                    <div className="text-fc-muted">
                      Bấm nút &quot;Tạo nhận xét AI ngay trên web&quot; bên dưới để AI Co-Pilot đọc toàn bộ dữ liệu và tổng hợp nhận xét + giáo án buổi tới ngay tại đây.
                    </div>
                  )}
                </div>
              ) : (
                <pre className="p-3 rounded-xl bg-fc-rail text-fc-on-primary text-[11px] leading-relaxed overflow-auto max-h-[52vh] whitespace-pre-wrap break-words">
                  {tab === 'md' ? report.markdown : jsonText}
                </pre>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={() => void generateAiReportInline()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] rounded-lg hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiGenerating ? 'AI đang viết...' : 'Tạo nhận xét AI ngay trên web'}
                </button>
                {aiDraftMarkdown.trim() ? (
                  <button
                    type="button"
                    onClick={() => void copyAiSynthesis()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-fc-pressed bg-fc-selected border border-fc-selected-border rounded-lg hover:bg-fc-selected"
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    Copy Nhận xét AI
                  </button>
                ) : null}
                <button type="button" onClick={() => void copyMarkdown()} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] rounded-lg hover:bg-[var(--fc-study-hover)]">
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  Copy Markdown
                </button>
                <button type="button" onClick={() => { downloadText(report.markdown, `${report.fileBaseName}.md`, 'text/markdown'); onNotify('Đã tải file .md'); }} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-fc-text bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]">
                  <Download className="w-3.5 h-3.5 text-fc-primary" />
                  Tải .md
                </button>
                <button type="button" onClick={() => { downloadText(jsonText, `${report.fileBaseName}.json`, 'application/json'); onNotify('Đã tải file .json'); }} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-fc-text bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]">
                  <Download className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
                  Tải .json
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </Modal>
  );
};
