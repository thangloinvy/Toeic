import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCheck,
  FilterX,
  Flame,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  ALL_ERROR_TAG_IDS,
  ERROR_TAXONOMY,
  getTagLabel,
  normalizeLegacyTag,
} from '../../constants/errorTaxonomy';
import { dataService } from '../../services/dataService';
import {
  AnswerOption,
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  ErrorBankRecord,
  ErrorStatus,
  ErrorTag,
  getChoicesForPart,
  StudentRecord,
  StudentTrackId,
  ToeicPart,
  VocabCardRecord,
} from '../../types';
import { FilteredEmptyBanner } from './layout/FilteredEmptyBanner';
import { LucianPagination } from '../ui/lucian';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../vocab/QuickAddVocabModal';
import { ErrorTagBadgesAndActions } from './ErrorTagEditorPopover';
import { GradingQuestionOptionsPanel } from './GradingQuestionOptionsPanel';
import {
  AutoTagOutput,
  autoTagErrorQuestion,
  shouldAutoRefreshListeningDiagnosis,
} from '../../utils/errorAutoTagger';
import { resolveListeningScript } from '../../utils/listeningScriptParser';

interface TeacherErrorBankTabProps {
  errorBank: ErrorBankRecord[];
  students: StudentRecord[];
  classes?: ClassRecord[];
  classMembers?: ClassMemberRecord[];
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  onClearFilters?: () => void;
  vocabCards?: VocabCardRecord[];
  initialPartFilter?: ToeicPart | 'all';
  onSaveVocabCard?: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onAddErrorItem: (item: Omit<ErrorBankRecord, 'id' | 'created_at'>) => Promise<void>;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  onDeleteErrorItem: (id: string) => Promise<void>;
  onBuildDrillFromErrorIds: (ids: string[]) => void;
  onReloadWorkspace?: () => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const STATUS_BADGE: Record<ErrorStatus, { label: string; cls: string }> = {
  new: { label: 'Mới sai', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  reviewing: { label: 'Đang luyện lại', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  mastered: { label: 'Đã vượt qua', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export const TeacherErrorBankTab: React.FC<TeacherErrorBankTabProps> = ({
  errorBank,
  students,
  classes = [],
  classMembers = [],
  selectedClassId = 'all',
  selectedTrack = 'all',
  onClearFilters,
  vocabCards = [],
  initialPartFilter = 'all',
  onSaveVocabCard,
  onAddErrorItem,
  onUpdateErrorItem,
  onDeleteErrorItem,
  onBuildDrillFromErrorIds,
  onReloadWorkspace,
  onNotify,
}) => {
  const [quickVocabDraft, setQuickVocabDraft] = useState<
    (QuickAddVocabDraft & { studentId?: string }) | null
  >(null);
  const [search, setSearch] = useState('');
  const [partFilter, setPartFilter] = useState<ToeicPart | 'all'>(initialPartFilter);
  const [statusFilter, setStatusFilter] = useState<ErrorStatus | 'untagged' | 'all'>('all');
  const [verifyFilter, setVerifyFilter] = useState<
    'all' | 'pending_review' | 'low_confidence' | 'verified'
  >('all');
  const [tagFilter, setTagFilter] = useState<ErrorTag | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [scriptOverrides, setScriptOverrides] = useState<Record<string, string>>({});
  const autoSyncedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setPartFilter(initialPartFilter);
  }, [initialPartFilter]);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ErrorBankRecord | null>(null);

  // Manual quick-add form
  const [mStudentId, setMStudentId] = useState(students[0]?.id ?? '');
  const [mSource, setMSource] = useState('ETS 2022 – Test 2 – Q');
  const [mPart, setMPart] = useState<ToeicPart>(5);
  const [mQuestion, setMQuestion] = useState('');
  const [mOptions, setMOptions] = useState<Record<AnswerOption, string>>({
    A: '',
    B: '',
    C: '',
    D: '',
  });
  const [mCorrect, setMCorrect] = useState<AnswerOption>('A');
  const [mSelected, setMSelected] = useState<AnswerOption>('B');
  const [mTags, setMTags] = useState<ErrorTag[]>(['rc_p56_broken_trick']);
  const [mNote, setMNote] = useState('');

  const pendingReviewCount = useMemo(
    () => errorBank.filter((e) => !e.tag_verified).length,
    [errorBank]
  );
  const lowConfidenceCount = useMemo(
    () =>
      errorBank.filter(
        (e) =>
          !e.tag_verified &&
          ((e.error_tags ?? []).length === 0 || Number(e.auto_confidence ?? 0) < 0.65)
      ).length,
    [errorBank]
  );
  const highConfidenceUnverifiedIds = useMemo(
    () =>
      errorBank
        .filter(
          (e) =>
            !e.tag_verified &&
            (e.error_tags ?? []).length > 0 &&
            Number(e.auto_confidence ?? 0) >= 0.85
        )
        .map((e) => e.id),
    [errorBank]
  );

  const scopedStudentIdSet = useMemo(() => {
    if (selectedClassId === 'all' && selectedTrack === 'all') return null;
    const classSet =
      selectedClassId !== 'all'
        ? new Set(
            classMembers
              .filter((m) => m.class_id === selectedClassId)
              .map((m) => m.student_id)
          )
        : null;
    return new Set(
      students
        .filter((s) => {
          if (classSet && !classSet.has(s.id)) return false;
          if (
            selectedTrack !== 'all' &&
            selectedTrack !== 'speed_reading' &&
            !(s.active_tracks ?? ['toeic']).includes(
              selectedTrack as StudentTrackId
            )
          ) {
            return false;
          }
          return true;
        })
        .map((s) => s.id)
    );
  }, [students, classMembers, selectedClassId, selectedTrack]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return errorBank
      .filter((item) => {
        if (scopedStudentIdSet && !scopedStudentIdSet.has(item.student_id)) {
          return false;
        }
        if (partFilter !== 'all' && item.part !== partFilter) return false;
        if (statusFilter === 'untagged' && item.error_tags.length > 0) return false;
        if (
          statusFilter !== 'all' &&
          statusFilter !== 'untagged' &&
          item.status !== statusFilter
        ) {
          return false;
        }
        if (verifyFilter === 'pending_review' && item.tag_verified) return false;
        if (
          verifyFilter === 'low_confidence' &&
          (item.tag_verified ||
            ((item.error_tags ?? []).length > 0 &&
              Number(item.auto_confidence ?? 0) >= 0.65))
        ) {
          return false;
        }
        if (verifyFilter === 'verified' && !item.tag_verified) return false;

        if (tagFilter !== 'all') {
          const hasTag = (item.error_tags ?? []).some(
            (t) => normalizeLegacyTag(t, item.part) === tagFilter
          );
          if (!hasTag) return false;
        }
        if (q) {
          const hay = `${item.source_label} ${item.question_text} ${item.teacher_note} ${item.auto_tag_reason ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (verifyFilter === 'pending_review' || verifyFilter === 'low_confidence') {
          return Number(a.auto_confidence ?? 0) - Number(b.auto_confidence ?? 0);
        }
        return (b.updated_at || b.created_at).localeCompare(
          a.updated_at || a.created_at
        );
      });
  }, [errorBank, scopedStudentIdSet, search, partFilter, statusFilter, verifyFilter, tagFilter]);

  const ERROR_PAGE_SIZE = 20;
  const [errorPage, setErrorPage] = useState(1);
  const totalErrorPages = Math.max(
    1,
    Math.ceil(filtered.length / ERROR_PAGE_SIZE)
  );
  const safeErrorPage = Math.min(errorPage, totalErrorPages);
  const pagedErrors = useMemo(
    () =>
      filtered.slice(
        (safeErrorPage - 1) * ERROR_PAGE_SIZE,
        safeErrorPage * ERROR_PAGE_SIZE
      ),
    [filtered, safeErrorPage]
  );

  useEffect(() => {
    setErrorPage(1);
  }, [scopedStudentIdSet, search, partFilter, statusFilter, verifyFilter, tagFilter]);

  const refreshedListeningMap = useMemo(() => {
    const map = new Map<
      string,
      { resolvedScript: string; rawScript: string | null; diag: AutoTagOutput }
    >();
    for (const item of pagedErrors) {
      if (item.part > 4) continue;
      const rawScript =
        scriptOverrides[item.id] !== undefined
          ? scriptOverrides[item.id] || null
          : item.audio_script ?? null;
      const resolved = resolveListeningScript({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: rawScript,
        audio_url: item.audio_url,
        explanation: item.explanation,
        options: item.options,
      });

      if (
        !shouldAutoRefreshListeningDiagnosis(
          item.part,
          item.auto_tag_reason,
          item.diagnostic_evidence,
          resolved.script
        )
      ) {
        continue;
      }

      const diag = autoTagErrorQuestion({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: rawScript,
        audio_url: item.audio_url,
        options: item.options,
        correct_option: item.correct_option,
        explanation: item.explanation,
        evidence_sentence: item.evidence_sentence,
        source_label: item.source_label,
        selected_option: item.last_selected_option ?? item.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(item.last_is_lucky_guess),
        time_spent_seconds: item.last_time_spent_seconds ?? 0,
      });
      map.set(item.id, { resolvedScript: resolved.script, rawScript, diag });
    }
    return map;
  }, [pagedErrors, scriptOverrides]);

  useEffect(() => {
    for (const item of pagedErrors) {
      if (item.part > 4) continue;
      const refreshed = refreshedListeningMap.get(item.id);
      if (!refreshed) continue;

      const { diag, resolvedScript, rawScript } = refreshed;
      const changedReason = diag.auto_tag_reason !== (item.auto_tag_reason ?? '');
      const changedMode =
        (diag.diagnostic_evidence?.script_mode ?? null) !==
        (item.diagnostic_evidence?.script_mode ?? null);
      const improvedConfidence =
        diag.auto_confidence > (item.auto_confidence ?? 0);

      if (!changedReason && !changedMode && !improvedConfidence) continue;

      const syncKey = `${item.id}::${resolvedScript}::${diag.auto_tag_reason}`;
      if (autoSyncedIdsRef.current.has(syncKey)) continue;
      autoSyncedIdsRef.current.add(syncKey);

      const patch: Partial<ErrorBankRecord> = item.tag_verified
        ? {
            audio_script: rawScript,
            auto_tags: diag.error_tags,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: diag.diagnostic_evidence ?? null,
          }
        : {
            audio_script: rawScript,
            error_tags: diag.error_tags,
            auto_tags: diag.error_tags,
            primary_tag: diag.primary_tag,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: diag.diagnostic_evidence ?? null,
            sub_skill: diag.sub_skill,
          };
      void onUpdateErrorItem(item.id, patch).catch(() => undefined);
    }
  }, [pagedErrors, refreshedListeningMap, onUpdateErrorItem]);

  const handleSaveErrorQuickScript = async (
    item: ErrorBankRecord,
    nextScript: string
  ) => {
    const cleanScript = nextScript.trim();
    setScriptOverrides((prev) => ({ ...prev, [item.id]: cleanScript }));

    if (item.question_id) {
      await dataService.updateQuestionAudioScript(
        item.question_id,
        cleanScript || null
      );
    }

    const diag = autoTagErrorQuestion({
      part: item.part,
      group_id: item.group_id,
      question_text: item.question_text,
      passage_text: item.passage_text,
      audio_script: cleanScript || null,
      audio_url: item.audio_url,
      options: item.options,
      correct_option: item.correct_option,
      explanation: item.explanation,
      evidence_sentence: item.evidence_sentence,
      source_label: item.source_label,
      selected_option: item.last_selected_option ?? item.selected_option ?? null,
      is_correct: false,
      is_lucky_guess: Boolean(item.last_is_lucky_guess),
      time_spent_seconds: item.last_time_spent_seconds ?? 0,
    });

    const patch: Partial<ErrorBankRecord> = item.tag_verified
      ? {
          audio_script: cleanScript || null,
          auto_tags: diag.error_tags,
          auto_confidence: diag.auto_confidence,
          auto_tag_reason: diag.auto_tag_reason,
          diagnostic_evidence: diag.diagnostic_evidence ?? null,
        }
      : {
          audio_script: cleanScript || null,
          error_tags: diag.error_tags,
          auto_tags: diag.error_tags,
          primary_tag: diag.primary_tag,
          auto_confidence: diag.auto_confidence,
          auto_tag_reason: diag.auto_tag_reason,
          diagnostic_evidence: diag.diagnostic_evidence ?? null,
          sub_skill: diag.sub_skill,
        };

    await onUpdateErrorItem(item.id, patch);
    onNotify?.('Đã lưu Audio Script và phân tích lại lỗi câu này!');
  };

  const untaggedCount = errorBank.filter((e) => e.error_tags.length === 0).length;
  const selectedIdList = Object.entries(selectedIds)
    .filter(([, v]) => v)
    .map(([k]) => k);

  const handleVerifyItem = async (id: string) => {
    await dataService.verifyErrorBankItem(id, true);
    if (onReloadWorkspace) await onReloadWorkspace();
    onNotify?.('Đã xác nhận nhãn lỗi!');
  };

  const handleSaveItemTags = async (
    id: string,
    payload: {
      error_tags: ErrorTag[];
      primary_tag?: ErrorTag | null;
      teacher_note?: string;
    }
  ) => {
    await dataService.updateErrorBankTags(id, payload);
    if (onReloadWorkspace) await onReloadWorkspace();
    onNotify?.('Đã lưu và xác nhận nhãn lỗi giáo viên!');
  };

  const handleBulkVerifyHighConfidence = async () => {
    if (highConfidenceUnverifiedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const count = await dataService.bulkVerifyErrorBankItems(
        highConfidenceUnverifiedIds
      );
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(`Đã duyệt nhanh ${count} câu có độ tin cậy cao (≥85%)!`);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể duyệt hàng loạt.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBackfillAutoTags = async () => {
    setBulkBusy(true);
    try {
      const count = await dataService.backfillAutoTagsForStudent();
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(
        count > 0
          ? `Đã tự động gắn nhãn cho ${count} câu lỗi cũ.`
          : 'Tất cả câu lỗi hiện có đều đã được duyệt hoặc gắn nhãn đầy đủ.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tự động gắn nhãn câu cũ.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleReanalyzeListeningScript = async () => {
    setBulkBusy(true);
    try {
      const count = await dataService.reanalyzeListeningErrorsFromScript({
        includeLowConfidenceVerified: false,
      });
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(
        count > 0
          ? `Đã phân tích chuyên sâu ${count} câu Listening từ Audio Script.`
          : 'Không có câu lỗi Listening chưa duyệt nào cần phân tích lại.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể phân tích lại lỗi Listening.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mQuestion.trim()) return;
    await onAddErrorItem({
      student_id: mStudentId || students[0]?.id || 'stu-01',
      question_id: null,
      source_label: mSource.trim() || 'ETS Manual',
      part: mPart,
      question_text: mQuestion.trim(),
      passage_text: null,
      options: {
        A: mOptions.A.trim() || 'Option A',
        B: mOptions.B.trim() || 'Option B',
        C: mOptions.C.trim() || 'Option C',
        D: mPart === 2 ? '' : mOptions.D.trim() || 'Option D',
      },
      correct_option: mPart === 2 && mCorrect === 'D' ? 'A' : mCorrect,
      selected_option: mPart === 2 && mSelected === 'D' ? 'A' : mSelected,
      explanation: mNote.trim(),
      evidence_sentence: null,
      error_tags: mTags,
      teacher_note: mNote.trim(),
      status: 'new',
      consecutive_correct_count: 0,
      visual_chunks: [],
    });
    setAddModalOpen(false);
    setMQuestion('');
    setMNote('');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Kho Câu yếu (Error Bank)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tự động đồng bộ từ bài nộp học sinh ({errorBank.length} câu •{' '}
            <b className="text-blue-700">{untaggedCount} câu chờ gắn nhãn</b>)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIdList.length > 0 ? (
            <button
              type="button"
              onClick={() => onBuildDrillFromErrorIds(selectedIdList)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Tạo bài Weakness Drill ({selectedIdList.length} câu)</span>
            </button>
          ) : filtered.length > 0 ? (
            <button
              type="button"
              onClick={() => onBuildDrillFromErrorIds(filtered.map((f) => f.id))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Tạo Drill từ {filtered.length} câu đang lọc</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm câu yếu</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        {/* Verification Quick Filter Pills & Bulk Review Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `Tất cả (${errorBank.length})`],
                ['pending_review', `Chờ GV kiểm tra (${pendingReviewCount})`],
                ['low_confidence', `Tin cậy thấp (${lowConfidenceCount})`],
                ['verified', `Đã duyệt (${errorBank.length - pendingReviewCount})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setVerifyFilter(k)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                  verifyFilter === k
                    ? k === 'low_confidence'
                      ? 'bg-amber-500 text-slate-950 border-amber-500'
                      : k === 'pending_review'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {highConfidenceUnverifiedIds.length > 0 ? (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkVerifyHighConfidence()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>
                  Duyệt nhanh tin cậy cao (≥85%) · {highConfidenceUnverifiedIds.length}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleReanalyzeListeningScript()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Phân tích lại lỗi Listening bằng Script</span>
            </button>

            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBackfillAutoTags()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Tự động gắn nhãn câu cũ</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm nguồn đề, câu hỏi, ghi chú..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ErrorStatus | 'untagged' | 'all')}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="untagged">Chưa có nhãn ({untaggedCount})</option>
            <option value="new">Mới sai</option>
            <option value="reviewing">Đang luyện lại</option>
            <option value="mastered">Đã vượt qua</option>
          </select>

          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value as ErrorTag | 'all')}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">Tất cả nhãn lỗi</option>
            {ALL_ERROR_TAG_IDS.map((t) => (
              <option key={t} value={t}>
                {ERROR_TAXONOMY[t].label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setPartFilter('all')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                partFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              All
            </button>
            {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPartFilter(p)}
                className={`px-2 py-1.5 rounded-lg text-xs font-medium border ${
                  partFilter === p
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                P{p}
              </button>
            ))}
          </div>
        </div>

        {(search || partFilter !== 'all' || statusFilter !== 'all' || tagFilter !== 'all') ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPartFilter('all');
                setStatusFilter('all');
                setTagFilter('all');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <FilterX className="w-3.5 h-3.5" />
              <span>Xóa bộ lọc</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Error Bank List */}
      <HighlightVocabContainer
        enabled={Boolean(onSaveVocabCard)}
        onRequestQuickAdd={(draft) => setQuickVocabDraft(draft)}
        className="space-y-3"
      >
        {filtered.length === 0 && (selectedClassId !== 'all' || selectedTrack !== 'all') ? (
          <FilteredEmptyBanner
            selectedClassId={selectedClassId}
            selectedTrack={selectedTrack}
            classes={classes}
            entityLabel="câu lỗi"
            onResetFilters={onClearFilters}
          />
        ) : null}
        {pagedErrors.map((item) => {
          const st = STATUS_BADGE[item.status];
          const waitingTag = item.error_tags.length === 0;
          const stu = students.find((s) => s.id === item.student_id);

          return (
            <div
              key={item.id}
              data-vocab-source={item.source_label}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedIds[item.id])}
                    onChange={(e) =>
                      setSelectedIds((p) => ({ ...p, [item.id]: e.target.checked }))
                    }
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    title="Chọn câu này để tạo bài Weakness Drill"
                  />
                  <span className="px-2 py-0.5 text-xs font-bold bg-slate-900 text-white rounded">
                    Part {item.part}
                  </span>
                  <span className="text-xs font-semibold text-slate-800">{item.source_label}</span>
                  {stu ? (
                    <span className="text-xs text-slate-500">• HS: {stu.name}</span>
                  ) : null}
                  {waitingTag ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded-full">
                      <Sparkles className="w-3 h-3" /> Chờ gắn nhãn
                    </span>
                  ) : null}
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 tabular-nums">
                    Đúng liên tiếp: {item.consecutive_correct_count}/2
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={item.status}
                    onChange={(e) =>
                      void onUpdateErrorItem(item.id, { status: e.target.value as ErrorStatus })
                    }
                    className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${st.cls}`}
                  >
                    <option value="new">Mới sai</option>
                    <option value="reviewing">Đang luyện lại</option>
                    <option value="mastered">Đã vượt qua</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    title="Xóa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {(() => {
                const rawScript =
                  scriptOverrides[item.id] !== undefined
                    ? scriptOverrides[item.id] || null
                    : item.audio_script ?? null;
                const resolved =
                  item.part <= 4
                    ? resolveListeningScript({
                        part: item.part,
                        group_id: item.group_id,
                        question_text: item.question_text,
                        passage_text: item.passage_text,
                        audio_script: rawScript,
                        audio_url: item.audio_url,
                        explanation: item.explanation,
                        options: item.options,
                      })
                    : { script: '', source: 'none' as const };
                const refreshed = refreshedListeningMap.get(item.id)?.diag;
                const effectiveItem: ErrorBankRecord = refreshed
                  ? {
                      ...item,
                      audio_script: rawScript,
                      primary_tag: item.tag_verified
                        ? item.primary_tag
                        : refreshed.primary_tag,
                      error_tags: item.tag_verified
                        ? item.error_tags
                        : refreshed.error_tags,
                      auto_tags: refreshed.error_tags,
                      auto_confidence: refreshed.auto_confidence,
                      auto_tag_reason: refreshed.auto_tag_reason,
                      diagnostic_evidence: refreshed.diagnostic_evidence ?? null,
                    }
                  : { ...item, audio_script: rawScript };

                return (
                  <>
                    <GradingQuestionOptionsPanel
                      part={item.part}
                      questionText={item.question_text}
                      options={item.options}
                      correctOption={item.correct_option}
                      selectedOption={
                        item.last_selected_option ?? item.selected_option
                      }
                      isCorrect={false}
                      audioUrl={item.audio_url}
                      audioScript={rawScript}
                      resolvedScript={resolved.script}
                      passageText={item.passage_text}
                      explanation={item.explanation}
                      evidenceSentence={item.evidence_sentence}
                      diagnosticEvidence={effectiveItem.diagnostic_evidence}
                      primaryTag={effectiveItem.primary_tag}
                      autoTagReason={effectiveItem.auto_tag_reason}
                      showDiagnosisCallout={item.part <= 4}
                      canEditScript={item.part <= 4}
                      onSaveQuickScript={(nextScript) =>
                        handleSaveErrorQuickScript(item, nextScript)
                      }
                    />

                    <div className="pt-1">
                      <ErrorTagBadgesAndActions
                        item={effectiveItem}
                        onVerify={handleVerifyItem}
                        onSaveTags={handleSaveItemTags}
                      />
                    </div>
                  </>
                );
              })()}

              {item.teacher_note ? (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                  <b>Ghi chú GV:</b> {item.teacher_note}
                </p>
              ) : null}
            </div>
          );
        })}
      </HighlightVocabContainer>

      {totalErrorPages > 1 ? (
        <div className="flex justify-center pt-2">
          <LucianPagination
            currentPage={safeErrorPage}
            totalPages={totalErrorPages}
            onPageChange={setErrorPage}
          />
        </div>
      ) : null}

      {/* Add Manual Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Thêm câu yếu thủ công vào Error Bank"
      >
        <form onSubmit={handleSaveManual} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Học sinh</label>
              <select
                value={mStudentId}
                onChange={(e) => setMStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nguồn đề</label>
              <input
                type="text"
                value={mSource}
                onChange={(e) => setMSource(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Part</label>
            <div className="grid grid-cols-7 gap-1">
              {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setMPart(p)}
                  className={`py-1.5 text-xs font-bold rounded border ${
                    mPart === p ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200'
                  }`}
                >
                  P{p}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            required
            value={mQuestion}
            onChange={(e) => setMQuestion(e.target.value)}
            placeholder="Nội dung câu hỏi tiếng Anh *"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />

          <div className={`grid gap-2 ${mPart === 2 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}>
            {getChoicesForPart(mPart).map((opt) => (
              <input
                key={opt}
                type="text"
                value={mOptions[opt]}
                onChange={(e) => setMOptions((p) => ({ ...p, [opt]: e.target.value }))}
                placeholder={`Đáp án ${opt}`}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Đáp án đúng</label>
              <select
                value={mPart === 2 && mCorrect === 'D' ? 'A' : mCorrect}
                onChange={(e) => setMCorrect(e.target.value as AnswerOption)}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {getChoicesForPart(mPart).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">HS chọn</label>
              <select
                value={mPart === 2 && mSelected === 'D' ? 'A' : mSelected}
                onChange={(e) => setMSelected(e.target.value as AnswerOption)}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {getChoicesForPart(mPart).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nhãn lỗi</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_ERROR_TAG_IDS.slice(0, 14).map((t) => {
                const active = mTags.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setMTags((prev) =>
                        prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
                      )
                    }
                    className={`px-2.5 py-1 rounded-full text-xs border ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {getTagLabel(t)}
                  </button>
                );
              })}
            </div>
          </div>

          <input
            type="text"
            value={mNote}
            onChange={(e) => setMNote(e.target.value)}
            placeholder="Ghi chú quy tắc sửa..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              Lưu vào Error Bank
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa câu yếu?"
        message={
          deleteTarget
            ? `Bạn chắc chắn muốn xóa câu "${deleteTarget.source_label}" khỏi Error Bank?`
            : ''
        }
        confirmLabel="Xóa"
        onConfirm={() => {
          if (deleteTarget) void onDeleteErrorItem(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      {onSaveVocabCard ? (
        <QuickAddVocabModal
          open={Boolean(quickVocabDraft)}
          draft={quickVocabDraft}
          students={students}
          defaultStudentId={students[0]?.id}
          existingVocabCards={vocabCards}
          onClose={() => setQuickVocabDraft(null)}
          onSave={onSaveVocabCard}
        />
      ) : null}
    </div>
  );
};
