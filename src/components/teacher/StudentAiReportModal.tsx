import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardCopy, Download, FileText, Sparkles } from 'lucide-react';
import {
  SpeakingSubmissionRecord,
  WorkspaceSnapshot,
  WritingSubmissionRecord,
} from '../../types';
import { writingService } from '../../services/modules/writingService';
import { speakingService } from '../../services/modules/speakingService';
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

const inputCls = 'w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg';
const areaCls = 'w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg resize-y';

export const StudentAiReportModal: React.FC<StudentAiReportModalProps> = ({
  open,
  onClose,
  workspace,
  onNotify,
}) => {
  const [studentId, setStudentId] = useState('');
  const [manual, setManual] = useState<AiReportManualInput>(EMPTY_AI_REPORT_MANUAL);
  const [tab, setTab] = useState<'md' | 'json'>('md');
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
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Học sinh</label>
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
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sau buổi số</label>
              <input className={inputCls} value={manual.sessionNumber} onChange={(e) => setField('sessionNumber', e.target.value)} placeholder="VD: 12" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tổng số buổi</label>
              <input className={inputCls} value={manual.totalSessions} onChange={(e) => setField('totalSessions', e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Thời lượng buổi tới (phút)</label>
              <input className={inputCls} value={manual.nextSessionMinutes} onChange={(e) => setField('nextSessionMinutes', e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">BTVN buổi trước</label>
              <select className={inputCls} value={manual.homeworkStatus} onChange={(e) => setField('homeworkStatus', e.target.value as HomeworkStatus)}>
                <option value="unknown">Chưa ghi nhận</option>
                <option value="done_100">Hoàn thành 100%</option>
                <option value="late">Trễ</option>
                <option value="not_done">Chưa làm</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Chỉ tính dữ liệu từ ngày (để trống = toàn bộ lịch sử)
              </label>
              <input type="date" className={inputCls} value={manual.sinceDate} onChange={(e) => setField('sinceDate', e.target.value)} />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-2">
            <div className="text-xs font-bold text-indigo-900">Quan sát định tính của GV (quan trọng nhất)</div>
            <textarea rows={2} className={areaCls} value={manual.studentSelfExplanation} onChange={(e) => setField('studentSelfExplanation', e.target.value)} placeholder="Lý do HS tự giải thích khi chọn sai..." />
            <textarea rows={2} className={areaCls} value={manual.listenReadGap} onChange={(e) => setField('listenReadGap', e.target.value)} placeholder="Lỗi nghe-nhìn (nhìn script biết, nghe không ra): có/không, từ nào..." />
            <textarea rows={2} className={areaCls} value={manual.energyNotes} onChange={(e) => setField('energyNotes', e.target.value)} placeholder="Điểm tụt năng lượng / tâm lý..." />
            <textarea rows={2} className={areaCls} value={manual.nextSessionRequests} onChange={(e) => setField('nextSessionRequests', e.target.value)} placeholder="Yêu cầu đặc biệt cho buổi tới (VD: Part 5 dưới 25s, thêm Part 3 đọc trước 8s)..." />
          </div>
        </div>

        {/* Preview */}
        <div className="lg:col-span-3 space-y-2.5 min-w-0">
          {error ? (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">{error}</div>
          ) : null}

          {report ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                  <button type="button" onClick={() => setTab('md')} className={`px-3 py-1 rounded-md font-medium ${tab === 'md' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'}`}>
                    <FileText className="w-3.5 h-3.5 inline mr-1" />
                    Markdown (dán nhanh)
                  </button>
                  <button type="button" onClick={() => setTab('json')} className={`px-3 py-1 rounded-md font-medium ${tab === 'json' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'}`}>
                    JSON đầy đủ
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 font-semibold text-indigo-800">
                    <Sparkles className="w-3 h-3 inline mr-1" />
                    {report.stats.wrongActive} câu còn sai ({report.stats.verified} đã duyệt)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200">
                    {report.stats.vocabDue} từ quá hạn · {report.stats.gameSessions} lượt game
                  </span>
                </div>
              </div>

              <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] leading-relaxed overflow-auto max-h-[52vh] whitespace-pre-wrap break-words">
                {tab === 'md' ? report.markdown : jsonText}
              </pre>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button type="button" onClick={() => void copyMarkdown()} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700">
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  Copy Markdown
                </button>
                <button type="button" onClick={() => { downloadText(report.markdown, `${report.fileBaseName}.md`, 'text/markdown'); onNotify('Đã tải file .md'); }} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50">
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  Tải .md
                </button>
                <button type="button" onClick={() => { downloadText(jsonText, `${report.fileBaseName}.json`, 'application/json'); onNotify('Đã tải file .json'); }} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50">
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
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
