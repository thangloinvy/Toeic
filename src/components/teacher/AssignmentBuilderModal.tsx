import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Eye,
  FileCode2,
  FlaskConical,
  FolderGit2,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  BASE64_MEDIA_BLOCK_MESSAGE,
  GitHubReleaseAsset,
  GitHubReleaseSummary,
  fetchGitHubReleaseAudioAssets,
  fetchGitHubReleasesList,
  getSavedAudioBaseUrl,
  isBlockedBase64MediaUrl,
  resolveAudioUrl,
  saveAudioBaseUrl,
} from '../../services/audioUrlService';
import {
  AnswerOption,
  AssignmentFolderRecord,
  AssignmentModuleType,
  AssignmentRecord,
  AssignmentTrack,
  AssignmentType,
  ClassMemberRecord,
  ClassRecord,
  DrillPresetConfig,
  ErrorBankRecord,
  ListeningMaskMode,
  MODULE_TYPE_LABELS,
  QuestionRecord,
  StudentRecord,
  TRACK_META,
  ToeicPart,
  getChoicesForPart,
  isTestStudentAccount,
} from '../../types';
import {
  DraftQuestionInput,
  EditableQuestionDraft,
  SAMPLE_ASSIGNMENT_TEXT,
  parseAssignmentBulkJson,
  parseAssignmentBulkText,
} from '../../utils/bulkParser';
import { ERROR_TAXONOMY, getTagLabel } from '../../constants/errorTaxonomy';
import { classifyQuestionTargetTags } from '../../utils/errorAutoTagger';
import type { ErrorTagId } from '../../types';
import { LISTENING_MASK_MODE_META } from '../../utils/listeningMaskPolicy';
import {
  getMaxConsecutiveOptionRun,
  matchAnswerKeysToQuestions,
  parseAnswerKeyString,
} from '../../utils/answerKeyMatcher';
import { Modal } from '../ui/Modal';
import { AssignmentPreviewPane } from './AssignmentPreviewPane';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const SmartBulkImportModal = lazyWithRetry(
  () =>
    import('../SmartBulkImportModal').then((m) => ({
      default: m.SmartBulkImportModal,
    })),
  'SmartBulkImportModal',
);
import {
  detectPartFromAudioFilename,
  extractAudioRangeNumbers,
} from '../../utils/toeicClassifier';
import {
  AudioMappingProposal,
  buildAudioMappingProposals,
} from '../../utils/audioMapping';
import { groupQuestionsForDisplay } from '../../utils/questionGrouping';
import {
  DUE_DATE_PRESETS,
  computeDueDateLocalValue,
} from '../../utils/dueDatePresets';
import { resolveTargetStudentsForAssignment } from '../../services/modules/classTrackService';

interface AssignmentBuilderModalProps {
  open: boolean;
  onClose: () => void;
  students: StudentRecord[];
  classes?: ClassRecord[];
  classMembers?: ClassMemberRecord[];
  folders?: AssignmentFolderRecord[];
  defaultFolderId?: string | null;
  defaultClassId?: string | null;
  defaultTrack?: AssignmentTrack | null;
  errorBank: ErrorBankRecord[];
  allQuestions?: QuestionRecord[];
  preselectedErrorIds?: string[];
  drillPreset?: DrillPresetConfig | null;
  editingAssignment?: AssignmentRecord | null;
  initialQuestions?: QuestionRecord[];
  initialViewMode?: 'edit' | 'preview';
  onCreate: (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => Promise<void>;
  onUpdate?: (
    assignmentId: string,
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: EditableQuestionDraft[]
  ) => Promise<void>;
  onSaveDraftAndPreview?: (code: string) => void;
}

const PARTS: ToeicPart[] = [1, 2, 3, 4, 5, 6, 7];

function randomCode(prefix: string): string {
  return `${prefix}-${Math.floor(100 + Math.random() * 900)}`;
}

function expandLabelsForAudioAsset(baseName: string): string[] {
  const range = extractAudioRangeNumbers(baseName);
  if (range) return range.map((n) => `Q${n}`);
  return [`${baseName} – Câu 1`, `${baseName} – Câu 2`, `${baseName} – Câu 3`];
}

interface Group3DraftItem {
  source_label: string;
  question_text: string;
  A: string;
  B: string;
  C: string;
  D: string;
  correct_option: AnswerOption | null;
  explanation: string;
}

function makeEmptyGroup3Items(): Group3DraftItem[] {
  return [
    { source_label: 'Q32', question_text: '', A: '', B: '', C: '', D: '', correct_option: null, explanation: '' },
    { source_label: 'Q33', question_text: '', A: '', B: '', C: '', D: '', correct_option: null, explanation: '' },
    { source_label: 'Q34', question_text: '', A: '', B: '', C: '', D: '', correct_option: null, explanation: '' },
  ];
}

function sortQuestionsByToeicPart<T extends { part: ToeicPart }>(items: T[]): T[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) =>
      a.item.part !== b.item.part ? a.item.part - b.item.part : a.idx - b.idx
    )
    .map(({ item }) => item);
}

export const AssignmentBuilderModal: React.FC<AssignmentBuilderModalProps> = ({
  open,
  onClose,
  students,
  classes = [],
  classMembers = [],
  folders = [],
  defaultFolderId = null,
  defaultClassId = null,
  defaultTrack = null,
  errorBank,
  allQuestions = [],
  preselectedErrorIds,
  drillPreset = null,
  editingAssignment,
  initialQuestions,
  initialViewMode = 'edit',
  onCreate,
  onUpdate,
  onSaveDraftAndPreview,
}) => {
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<AssignmentType>('micro_homework');
  const [studentId, setStudentId] = useState<string>(students[0]?.id ?? '');
  const [targetClassIds, setTargetClassIds] = useState<string[]>([]);
  const [assignedStudentIds, setAssignedStudentIds] = useState<string[]>([]);
  const [track, setTrack] = useState<AssignmentTrack>('toeic');
  const [moduleType, setModuleType] = useState<AssignmentModuleType>('standard_exam');
  const [dueAtLocal, setDueAtLocal] = useState<string>('');
  const [folderId, setFolderId] = useState<string>(defaultFolderId ?? '');
  const [timeLimit, setTimeLimit] = useState(15);
  const [showResultImmediately, setShowResultImmediately] = useState(true);
  const [maxAudioReplays, setMaxAudioReplays] = useState<number | null>(null);
  const [preReadSeconds, setPreReadSeconds] = useState<number | null>(null);
  const [listeningMaskMode, setListeningMaskMode] =
    useState<ListeningMaskMode>('exam_standard');
  const [allowStudentToggleMask, setAllowStudentToggleMask] = useState<boolean>(true);

  const [questions, setQuestions] = useState<EditableQuestionDraft[]>([]);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [editingQuestionIdx, setEditingQuestionIdx] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<EditableQuestionDraft | null>(null);

  const [sourceMode, setSourceMode] = useState<'error_bank' | 'manual' | 'group3' | 'bulk'>('error_bank');
  const [smartImportOpen, setSmartImportOpen] = useState(false);
  const [selectedEbIds, setSelectedEbIds] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Group 3 questions (Part 3 / Part 4 shared audio & optional graphic)
  const [grpPart, setGrpPart] = useState<3 | 4>(3);
  const [grpAudio, setGrpAudio] = useState('');
  const [grpAudioScript, setGrpAudioScript] = useState('');
  const [grpPassage, setGrpPassage] = useState('');
  const [grpItems, setGrpItems] = useState<Group3DraftItem[]>(() => makeEmptyGroup3Items());

  // Manual question form
  const [mPart, setMPart] = useState<ToeicPart>(5);
  const [mSource, setMSource] = useState('ETS 2022 – Test 2 – Q');
  const [mPassage, setMPassage] = useState('');
  const [mAudioScript, setMAudioScript] = useState('');
  const [mAudio, setMAudio] = useState('');
  const [mQuestion, setMQuestion] = useState('');
  const [mA, setMA] = useState('');
  const [mB, setMB] = useState('');
  const [mC, setMC] = useState('');
  const [mD, setMD] = useState('');
  const [mCorrect, setMCorrect] = useState<AnswerOption | null>(null);
  const [mExpl, setMExpl] = useState('');
  const [mEvidence, setMEvidence] = useState('');

  // Bulk import state
  const [bulkFormat, setBulkFormat] = useState<'text' | 'json'>('text');
  const [bulkRaw, setBulkRaw] = useState('');
  const [bulkDefaultPart, setBulkDefaultPart] = useState<ToeicPart | 'auto'>('auto');
  const [bulkMessage, setBulkMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [quickKeyInput, setQuickKeyInput] = useState('');
  const [quickKeyMessage, setQuickKeyMessage] = useState<string | null>(null);

  // GitHub Releases Audio Importer state
  const [ghReleaseInput, setGhReleaseInput] = useState(() => getSavedAudioBaseUrl());
  const [ghFetching, setGhFetching] = useState(false);
  const [ghReleasesList, setGhReleasesList] = useState<GitHubReleaseSummary[]>([]);
  const [ghSelectedTag, setGhSelectedTag] = useState<string>('');
  const [ghAssetFilter, setGhAssetFilter] = useState<string>('');
  const [ghAssets, setGhAssets] = useState<GitHubReleaseAsset[]>([]);
  const [ghStatusMsg, setGhStatusMsg] = useState('');
  const [ghTargetPart, setGhTargetPart] = useState<'auto' | 1 | 2 | 3 | 4>('auto');
  const [audioMappingProposals, setAudioMappingProposals] =
    useState<AudioMappingProposal[] | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const previewAudioElRef = React.useRef<HTMLAudioElement | null>(null);
  const previewStopTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setBulkMessage(null);
    setBulkRaw('');
    setGhStatusMsg('');
    setGhAssets([]);
    setGhReleaseInput(getSavedAudioBaseUrl());
    setGhAssets([]);
    setGhStatusMsg('');
    setEditingQuestionIdx(null);
    setEditingDraft(null);
    setViewMode(initialViewMode);
    setGrpAudio('');
    setGrpAudioScript('');
    setGrpPassage('');
    setGrpItems(makeEmptyGroup3Items());

    if (editingAssignment) {
      setTitle(editingAssignment.title);
      setCode(editingAssignment.code);
      setType(editingAssignment.type);
      setStudentId(editingAssignment.student_id ?? '');
      setTargetClassIds(editingAssignment.target_class_ids ?? []);
      setAssignedStudentIds(
        editingAssignment.assigned_student_ids &&
          editingAssignment.assigned_student_ids.length > 0
          ? editingAssignment.assigned_student_ids
          : editingAssignment.student_id
            ? [editingAssignment.student_id]
            : []
      );
      setTrack(editingAssignment.track ?? 'toeic');
      setModuleType(editingAssignment.module_type ?? 'standard_exam');
      setDueAtLocal(
        editingAssignment.due_at
          ? new Date(editingAssignment.due_at).toISOString().slice(0, 16)
          : ''
      );
      setFolderId(editingAssignment.folder_id ?? '');
      setTimeLimit(editingAssignment.time_limit_minutes);
      setShowResultImmediately(editingAssignment.show_result_immediately);
      setMaxAudioReplays(editingAssignment.max_audio_replays ?? null);
      setPreReadSeconds(editingAssignment.pre_read_seconds ?? null);
      setListeningMaskMode(editingAssignment.listening_mask_mode ?? 'exam_standard');
      setAllowStudentToggleMask(editingAssignment.allow_student_toggle_mask ?? true);
      const sorted = (initialQuestions ?? []).toSorted(
        (a, b) => a.order_index - b.order_index
      );
      setQuestions(
        sorted.map((q) => ({
          id: q.id,
          part: q.part,
          group_id: q.group_id ?? null,
          source_label: q.source_label,
          passage_text: q.passage_text ?? null,
          audio_script: q.audio_script ?? null,
          audio_url: q.audio_url ?? null,
          question_text: q.question_text,
          options: { ...q.options },
          correct_option: q.correct_option,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
          question_format: q.question_format,
          accepted_answers: q.accepted_answers,
          word_limit_rule: q.word_limit_rule ?? null,
          shared_options_pool: q.shared_options_pool ?? null,
          skill_section: q.skill_section ?? null,
        }))
      );
      setSelectedEbIds({});
      setSourceMode('bulk');
      return;
    }

    const effectivePreIds =
      drillPreset && drillPreset.errorBankIds.length > 0
        ? drillPreset.errorBankIds
        : preselectedErrorIds;

    const pickedFromErrorBank =
      effectivePreIds && effectivePreIds.length > 0
        ? errorBank.filter((eb) => new Set(effectivePreIds).has(eb.id))
        : [];
    const presetAssignedIds =
      drillPreset?.assignedStudentIds && drillPreset.assignedStudentIds.length > 0
        ? Array.from(new Set(drillPreset.assignedStudentIds.filter(Boolean)))
        : drillPreset?.studentId
          ? [drillPreset.studentId]
          : pickedFromErrorBank.length > 0
            ? Array.from(
                new Set(pickedFromErrorBank.map((eb) => eb.student_id).filter(Boolean))
              )
            : [];
    const shouldLockToStudents =
      Boolean(drillPreset?.lockToAssignedStudents) || presetAssignedIds.length > 0;

    setStudentId(
      presetAssignedIds[0] || drillPreset?.studentId || students[0]?.id || ''
    );
    setTargetClassIds(
      shouldLockToStudents ? [] : defaultClassId ? [defaultClassId] : []
    );
    setAssignedStudentIds(
      presetAssignedIds.length > 0
        ? presetAssignedIds
        : !defaultClassId && students[0]?.id
          ? [students[0].id]
          : []
    );
    setTrack(
      drillPreset?.track && drillPreset.track !== 'speed_reading'
        ? drillPreset.track
        : defaultTrack && defaultTrack !== 'speed_reading'
          ? defaultTrack
          : 'toeic'
    );
    setModuleType('standard_exam');
    setDueAtLocal('');
    setGhAssetFilter('');

    if (effectivePreIds && effectivePreIds.length > 0) {
      const idSet = new Set(effectivePreIds);
      const picked = errorBank.filter((eb) => idSet.has(eb.id));
      const qById = new Map(allQuestions.map((q) => [q.id, q]));
      setTitle(
        drillPreset?.title || `Weakness Drill (${picked.length} câu yếu)`
      );
      setCode(randomCode('DRILL'));
      setType('weakness_drill');
      setTimeLimit(
        drillPreset?.timeLimitMinutes ?? Math.max(10, picked.length * 2)
      );
      setMaxAudioReplays(null);
      setListeningMaskMode('exam_standard');
      setAllowStudentToggleMask(true);
      setPreReadSeconds(
        drillPreset?.preReadSeconds ??
          (drillPreset?.primaryTag === 'p34_missed_opening' ||
          drillPreset?.primaryTag === 'p34_weak_prereading'
            ? 10
            : null)
      );
      setFolderId(defaultFolderId ?? '');
      setQuestions(
        picked.map((eb) => {
          const origQ = eb.question_id ? qById.get(eb.question_id) : undefined;
          return {
            part: origQ?.part ?? eb.part,
            group_id: origQ?.group_id ?? eb.group_id ?? null,
            source_label: origQ?.source_label || eb.source_label,
            passage_text: origQ?.passage_text ?? eb.passage_text ?? null,
            audio_script: origQ?.audio_script ?? eb.audio_script ?? null,
            audio_url: origQ?.audio_url ?? eb.audio_url ?? null,
            question_text: origQ?.question_text || eb.question_text,
            options: origQ?.options ?? eb.options,
            correct_option: origQ?.correct_option ?? eb.correct_option,
            explanation: origQ?.explanation || eb.explanation || eb.teacher_note,
            evidence_sentence:
              origQ?.evidence_sentence ?? eb.evidence_sentence ?? null,
          };
        })
      );
      setSourceMode('error_bank');
    } else {
      setTitle('Micro-Homework TOEIC 15 phút');
      setCode(randomCode('HW'));
      setType('micro_homework');
      setTimeLimit(15);
      setMaxAudioReplays(null);
      setListeningMaskMode('exam_standard');
      setAllowStudentToggleMask(true);
      setPreReadSeconds(null);
      setFolderId(defaultFolderId ?? '');
      setQuestions([]);
      setSelectedEbIds({});
      setSourceMode('error_bank');
    }
  }, [
    open,
    editingAssignment,
    initialQuestions,
    initialViewMode,
    preselectedErrorIds,
    drillPreset,
    defaultFolderId,
    defaultClassId,
    defaultTrack,
    students,
    errorBank,
  ]);

  const handleAddFromErrorBank = () => {
    const picked = errorBank.filter((eb) => selectedEbIds[eb.id]);
    if (picked.length === 0) return;
    const mapped: DraftQuestionInput[] = picked.map((eb) => ({
      part: eb.part,
      source_label: eb.source_label,
      passage_text: eb.passage_text ?? null,
      audio_url: null,
      question_text: eb.question_text,
      options: eb.options,
      correct_option: eb.correct_option,
      explanation: eb.explanation || eb.teacher_note,
      evidence_sentence: eb.evidence_sentence ?? null,
    }));
    setQuestions((prev) => sortQuestionsByToeicPart([...prev, ...mapped]));
    setSelectedEbIds({});
  };

  const handleAddManualQuestion = () => {
    if (!mQuestion.trim()) {
      setFormError('Vui lòng nhập nội dung câu hỏi trước khi thêm.');
      return;
    }
    if (!mCorrect) {
      setFormError('Vui lòng chọn đáp án đúng (A/B/C/D) cho câu hỏi trước khi thêm.');
      return;
    }
    setFormError('');
    setQuestions((prev) =>
      sortQuestionsByToeicPart([
        ...prev,
        {
          part: mPart,
          source_label: mSource.trim() || `ETS Q${prev.length + 1}`,
          passage_text: mPassage.trim() || null,
          audio_script: mPart <= 4 ? mAudioScript.trim() || null : null,
          audio_url: resolveAudioUrl(mAudio.trim() || null, ghReleaseInput || undefined),
          question_text: mQuestion.trim(),
          options: {
            A: mA.trim() || 'Option A',
            B: mB.trim() || 'Option B',
            C: mC.trim() || 'Option C',
            D: mPart === 2 ? '' : mD.trim() || 'Option D',
          },
          correct_option: mPart === 2 && mCorrect === 'D' ? 'A' : mCorrect,
          correct_option_missing: false,
          explanation: mExpl.trim(),
          evidence_sentence: mEvidence.trim() || null,
        },
      ])
    );
    setMQuestion('');
    setMA('');
    setMB('');
    setMC('');
    setMD('');
    setMCorrect(null);
    // Giữ nguyên audio khi đang nhập nối tiếp các câu Part 3/4 chung đoạn nghe
    if (mPart !== 3 && mPart !== 4) {
      setMAudio('');
      setMAudioScript('');
    }
    setMExpl('');
    setMEvidence('');
  };

  const handleAddGroup3Questions = () => {
    const filled = grpItems.filter((item) => item.question_text.trim().length > 0);
    if (filled.length === 0) {
      setFormError('Vui lòng nhập ít nhất 1 câu hỏi trong cụm 3 câu trước khi thêm.');
      return;
    }
    const missingAnsIdx = grpItems.findIndex(
      (item) => item.question_text.trim().length > 0 && !item.correct_option
    );
    if (missingAnsIdx !== -1) {
      setFormError(
        `Câu ${missingAnsIdx + 1}/3 trong cụm chưa chọn đáp án đúng (A/B/C/D). Vui lòng chọn trước khi thêm.`
      );
      return;
    }
    setFormError('');
    const sharedGroupId = `grp-${Date.now().toString(36)}`;
    const sharedAudioUrl = resolveAudioUrl(
      grpAudio.trim() || null,
      ghReleaseInput.trim() || undefined
    );
    const sharedPassage = grpPassage.trim() || null;
    const sharedAudioScript = grpAudioScript.trim() || null;

    const toAdd: EditableQuestionDraft[] = grpItems.map((item, idx) => ({
      part: grpPart,
      group_id: sharedGroupId,
      source_label: item.source_label.trim() || `Part ${grpPart} – Câu ${idx + 1}`,
      passage_text: sharedPassage,
      audio_script: sharedAudioScript,
      audio_url: sharedAudioUrl,
      question_text:
        item.question_text.trim() || `[Listening Part ${grpPart}] Câu hỏi #${idx + 1}`,
      options: {
        A: item.A.trim() || 'Option A',
        B: item.B.trim() || 'Option B',
        C: item.C.trim() || 'Option C',
        D: item.D.trim() || 'Option D',
      },
      correct_option: item.correct_option ?? '',
      correct_option_missing: !item.correct_option?.trim(),
      explanation: item.explanation.trim(),
      evidence_sentence: null,
    }));

    setQuestions((prev) => sortQuestionsByToeicPart([...prev, ...toAdd]));
    setGrpAudio('');
    setGrpAudioScript('');
    setGrpPassage('');
    setGrpItems(makeEmptyGroup3Items());
  };

  const bulkPreview = useMemo(() => {
    if (!bulkRaw.trim()) return null;
    const opts = {
      defaultPart: bulkDefaultPart,
      defaultAudioBaseUrl: ghReleaseInput.trim() || undefined,
    };
    return bulkFormat === 'text'
      ? parseAssignmentBulkText(bulkRaw, opts)
      : parseAssignmentBulkJson(bulkRaw, opts);
  }, [bulkRaw, bulkFormat, bulkDefaultPart, ghReleaseInput]);

  const handleAddBulkQuestions = () => {
    if (!bulkRaw.trim()) {
      setBulkMessage({
        type: 'error',
        text: 'Vui lòng dán nội dung câu hỏi hoặc bấm "Chèn mẫu" trước.',
      });
      return;
    }
    const opts = {
      defaultPart: bulkDefaultPart,
      defaultAudioBaseUrl: ghReleaseInput.trim() || undefined,
    };
    const res =
      bulkFormat === 'text'
        ? parseAssignmentBulkText(bulkRaw, opts)
        : parseAssignmentBulkJson(bulkRaw, opts);

    if (res.valid.length === 0) {
      setBulkMessage({
        type: 'error',
        text:
          res.errors[0] ||
          'Không nhận diện được câu hỏi hợp lệ. Kiểm tra có đủ các đáp án A, B, C, D và dòng Đáp án đúng.',
      });
      return;
    }

    setFormError('');
    setQuestions((prev) => sortQuestionsByToeicPart([...prev, ...res.valid]));
    setBulkRaw('');
    const missingAnsCount = res.valid.filter((q) => q.correct_option_missing).length;
    if (missingAnsCount > 0) {
      setBulkMessage({
        type: 'error',
        text: `Đã thêm ${res.valid.length} câu, nhưng có ${missingAnsCount} câu CHƯA NHẬN DIỆN ĐƯỢC ĐÁP ÁN ĐÚNG (khung đỏ bên dưới). Vui lòng chọn A/B/C/D cho các câu đó trước khi lưu đề.`,
      });
    } else if (res.errors.length > 0) {
      setBulkMessage({
        type: 'success',
        text: `Đã thêm ${res.valid.length} câu vào đề (${res.errors.length} đoạn lỗi bị bỏ qua: ${res.errors[0]}).`,
      });
    } else {
      setBulkMessage({
        type: 'success',
        text: `Đã phân tích và thêm ${res.valid.length} câu vào danh sách đề.`,
      });
    }
  };

  const handleFetchGitHubReleasesList = async () => {
    if (!ghReleaseInput.trim()) {
      setFormError('Hãy nhập link GitHub Repo hoặc Release (VD: https://github.com/user/repo).');
      return;
    }
    setFormError('');
    setGhStatusMsg('');
    setGhFetching(true);
    try {
      const releases = await fetchGitHubReleasesList(ghReleaseInput);
      setGhReleasesList(releases);
      if (releases.length === 0) {
        setGhStatusMsg('Không tìm thấy Release public nào trên Repo này.');
      } else {
        const first = releases[0];
        setGhSelectedTag(first.tagName);
        setGhAssets(first.assets);
        const savedBase = saveAudioBaseUrl(first.downloadBaseUrl);
        setGhReleaseInput(savedBase);
        setGhStatusMsg(
          `Đã tải ${releases.length} Release tags (đang chọn "${first.tagName}" · ${first.assets.length} file audio).`
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Lỗi đọc danh sách Release từ GitHub.');
    } finally {
      setGhFetching(false);
    }
  };

  const handleSelectGitHubReleaseTag = (tagName: string) => {
    setGhSelectedTag(tagName);
    const rel = ghReleasesList.find((r) => r.tagName === tagName);
    if (!rel) return;
    const savedBase = saveAudioBaseUrl(rel.downloadBaseUrl);
    setGhReleaseInput(savedBase);
    setGhAssets(rel.assets);
    setGhStatusMsg(
      `Đã chuyển sang tag "${rel.tagName}" (${rel.assets.length} file audio).`
    );
  };

  const filteredGhAssets = useMemo(() => {
    const q = ghAssetFilter.trim().toLowerCase();
    if (!q) return ghAssets;
    return ghAssets.filter((a) => a.name.toLowerCase().includes(q));
  }, [ghAssets, ghAssetFilter]);

  const handleFetchGitHubRelease = async () => {
    if (!ghReleaseInput.trim()) {
      setFormError('Hãy nhập link GitHub Release (VD: https://github.com/user/repo/releases/tag/v1).');
      return;
    }
    setFormError('');
    setGhStatusMsg('');
    setGhFetching(true);
    try {
      const res = await fetchGitHubReleaseAudioAssets(ghReleaseInput);
      const savedBase = saveAudioBaseUrl(res.downloadBaseUrl);
      setGhReleaseInput(savedBase);
      setGhAssets(res.assets);
      if (res.assets.length === 0) {
        setGhStatusMsg(`Release "${res.tagName}" chưa có file audio (.mp3/.wav/.m4a) nào.`);
      } else {
        setGhStatusMsg(
          `Đã tìm thấy ${res.assets.length} file audio trong Release "${res.tagName}". Bấm "Gắn vào câu Part 1–4" để áp dụng tự động.`
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Lỗi đọc GitHub Release.');
    } finally {
      setGhFetching(false);
    }
  };

  const stopPreviewAudio3s = () => {
    if (previewStopTimerRef.current) {
      window.clearTimeout(previewStopTimerRef.current);
      previewStopTimerRef.current = null;
    }
    if (previewAudioElRef.current) {
      previewAudioElRef.current.pause();
      previewAudioElRef.current.currentTime = 0;
    }
    setPreviewAudioUrl(null);
  };

  const handleTogglePreviewAudio3s = (url: string) => {
    if (previewAudioUrl === url) {
      stopPreviewAudio3s();
      return;
    }
    stopPreviewAudio3s();
    setPreviewAudioUrl(url);
    window.requestAnimationFrame(() => {
      const el = previewAudioElRef.current;
      if (!el) return;
      el.src = url;
      el.currentTime = 0;
      void el.play().catch(() => undefined);
      previewStopTimerRef.current = window.setTimeout(() => {
        stopPreviewAudio3s();
      }, 3200);
    });
  };

  const handleApplyGitHubAssetsToQuestions = () => {
    if (ghAssets.length === 0) return;

    // Khi đã có câu hỏi trong đề: BẮT BUỘC dùng Strict Number Matching + mở Bảng xem trước khớp Audio
    if (questions.length > 0) {
      const proposals = buildAudioMappingProposals(questions, ghAssets);
      if (proposals.length === 0) {
        setGhStatusMsg('Đề hiện tại chưa có câu hỏi Listening (Part 1–4) nào để gắn Audio.');
        return;
      }
      setAudioMappingProposals(proposals);
      return;
    }

    let createdCount = 0;
    setQuestions((prev) => {
      const next = [...prev];
      ghAssets.forEach((asset, aIdx) => {
        const base = asset.name.replace(/\.[^.]+$/, '');
        const resolvedPart =
          ghTargetPart === 'auto'
            ? ((detectPartFromAudioFilename(asset.name) ?? 2) as 1 | 2 | 3 | 4)
            : ghTargetPart;

        if (resolvedPart === 3 || resolvedPart === 4) {
          const labels = expandLabelsForAudioAsset(base);
          const autoGroupId = `grp-${aIdx}-${Date.now().toString(36)}`;
          labels.forEach((label) => {
            next.push({
              part: resolvedPart,
              group_id: autoGroupId,
              source_label: label,
              passage_text: null,
              audio_url: asset.downloadUrl,
              question_text: `[Listening Part ${resolvedPart} • ${label}] Nhập nội dung câu hỏi cho audio "${base}" (hoặc dán Text Part ${resolvedPart} trước khi gắn MP3):`,
              options: {
                A: 'Option A',
                B: 'Option B',
                C: 'Option C',
                D: 'Option D',
              },
              correct_option: '',
              correct_option_missing: true,
              explanation: '',
              evidence_sentence: null,
            });
            createdCount += 1;
          });
        } else {
          next.push({
            part: resolvedPart,
            source_label: base,
            passage_text: null,
            audio_url: asset.downloadUrl,
            question_text: `[Listening Part ${resolvedPart}] Nghe audio "${base}" và chọn đáp án đúng:`,
            options: {
              A: 'Option A',
              B: 'Option B',
              C: 'Option C',
              D: resolvedPart === 2 ? '' : 'Option D',
            },
            correct_option: '',
            correct_option_missing: true,
            explanation: '',
            evidence_sentence: null,
          });
          createdCount += 1;
        }
      });
      return sortQuestionsByToeicPart(next);
    });

    if (createdCount > 0 && (ghTargetPart === 3 || ghTargetPart === 4 || ghTargetPart === 'auto')) {
      setGhStatusMsg(
        `Đã tạo ${createdCount} câu Listening từ GitHub Releases (tự nhận diện Part từ tên file; các file Part 3/4 tự tách 3 câu chung 1 audio và xếp theo Part 1→7).`
      );
    } else if (createdCount > 0) {
      setGhStatusMsg(
        `Đã tự động tạo ${createdCount} câu Listening từ GitHub Releases và xếp theo thứ tự Part 1→7.`
      );
    }
  };

  const handleConfirmAudioMapping = () => {
    if (!audioMappingProposals) return;
    stopPreviewAudio3s();
    let appliedCount = 0;
    const unmatchedCount = audioMappingProposals.filter(
      (p) => !p.selectedAssetUrl
    ).length;

    setQuestions((prev) => {
      const next = [...prev];
      for (const p of audioMappingProposals) {
        if (!next[p.questionIdx]) continue;
        if (p.selectedAssetUrl) {
          next[p.questionIdx] = {
            ...next[p.questionIdx],
            audio_url: p.selectedAssetUrl,
          };
          appliedCount += 1;
        } else {
          next[p.questionIdx] = {
            ...next[p.questionIdx],
            audio_url: null,
          };
        }
      }
      return next;
    });

    setGhStatusMsg(
      unmatchedCount > 0
        ? `Đã xác nhận gắn Audio cho ${appliedCount} câu Listening (${unmatchedCount} câu chưa khớp được giữ trống).`
        : `Đã xác nhận gắn Audio chính xác cho toàn bộ ${appliedCount} câu Listening!`
    );
    setAudioMappingProposals(null);
  };

  const handleOpenQuestionEditor = (idx: number) => {
    const q = questions[idx];
    if (!q) return;
    setEditingQuestionIdx(idx);
    setEditingDraft({
      ...q,
      options: { ...q.options },
    });
    setViewMode('edit');
  };

  const handleSaveEditedQuestion = () => {
    if (editingQuestionIdx === null || !editingDraft) return;
    if (!editingDraft.question_text.trim()) {
      setFormError('Nội dung câu hỏi đang sửa không được để trống.');
      return;
    }
    setFormError('');
    setQuestions((prev) =>
      sortQuestionsByToeicPart(
        prev.map((q, i) =>
          i === editingQuestionIdx
            ? {
                ...editingDraft,
                source_label: editingDraft.source_label.trim() || `ETS Q${i + 1}`,
                question_text: editingDraft.question_text.trim(),
                passage_text: editingDraft.passage_text?.trim() || null,
                audio_script:
                  editingDraft.part <= 4
                    ? editingDraft.audio_script?.trim() || null
                    : null,
                audio_url: resolveAudioUrl(
                  editingDraft.audio_url?.trim() || null,
                  ghReleaseInput || undefined
                ),
                options: {
                  ...editingDraft.options,
                  D: editingDraft.part === 2 ? '' : editingDraft.options.D,
                },
                correct_option:
                  editingDraft.part === 2 && editingDraft.correct_option === 'D'
                    ? 'A'
                    : editingDraft.correct_option,
                correct_option_missing: false,
                explanation: editingDraft.explanation.trim(),
                evidence_sentence: editingDraft.evidence_sentence?.trim() || null,
                target_tags:
                  editingDraft.target_tags && editingDraft.target_tags.length > 0
                    ? editingDraft.target_tags
                    : classifyQuestionTargetTags({
                        id: editingDraft.id ?? `q-${i}`,
                        part: editingDraft.part,
                        group_id: editingDraft.group_id ?? null,
                        question_text: editingDraft.question_text,
                        passage_text: editingDraft.passage_text ?? null,
                        audio_script: editingDraft.audio_script ?? null,
                        audio_url: editingDraft.audio_url ?? null,
                        options: editingDraft.options,
                        correct_option: editingDraft.correct_option,
                        explanation: editingDraft.explanation,
                        evidence_sentence: editingDraft.evidence_sentence ?? null,
                        target_tags: editingDraft.target_tags,
                      }),
              }
            : q
        )
      )
    );
    setEditingQuestionIdx(null);
    setEditingDraft(null);
  };

  const handleUpdateGroupAudioUrl = (indices: number[], rawUrl: string | null) => {
    const resolved = rawUrl
      ? resolveAudioUrl(rawUrl, ghReleaseInput.trim() || undefined)
      : null;
    const indexSet = new Set(indices);
    setQuestions((prev) => {
      const existingGroupId =
        indices.map((i) => prev[i]?.group_id).find(Boolean) ??
        `grp-${Date.now().toString(36)}`;
      return prev.map((q, idx) =>
        indexSet.has(idx)
          ? {
              ...q,
              audio_url: resolved,
              group_id: existingGroupId,
            }
          : q
      );
    });
  };

  const handleUploadGroupAudioFile = async (_indices: number[], _file: File) => {
    setFormError(BASE64_MEDIA_BLOCK_MESSAGE);
  };

  const handleUploadSingleQuestionAudio = async (
    _file: File,
    _setter: (url: string) => void
  ) => {
    setFormError(BASE64_MEDIA_BLOCK_MESSAGE);
  };

  const handleQuickPickCorrectOption = (idx: number, opt: AnswerOption) => {
    setFormError('');
    setQuestions((prev) =>
      prev.map((q, i) =>
        i === idx
          ? {
              ...q,
              correct_option: q.part === 2 && opt === 'D' ? 'A' : opt,
              correct_option_missing: false,
            }
          : q
      )
    );
  };

  const handleMoveQuestion = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
    setEditingQuestionIdx(null);
    setEditingDraft(null);
  };

  const isQuestionMissingAnswer = (q: EditableQuestionDraft): boolean => {
    if (q.correct_option_missing) return true;
    const hasAccepted = Array.isArray(q.accepted_answers) && q.accepted_answers.length > 0;
    const cur = String(q.correct_option ?? '').trim().toUpperCase();
    if (hasAccepted) return false;
    if (!cur) return true;
    if (q.part === 2 && !['A', 'B', 'C'].includes(cur)) return true;
    return !['A', 'B', 'C', 'D'].includes(cur);
  };

  const preflightStats = useMemo(() => {
    const missingAnswerCount = questions.filter((q) => isQuestionMissingAnswer(q)).length;
    const consecutiveARun = getMaxConsecutiveOptionRun(questions, 'A');
    const invalidAudioCount = questions.filter((q) => {
      if (q.part < 1 || q.part > 4) return false;
      const url = q.audio_url?.trim() ?? '';
      if (!url) return true;
      if (isBlockedBase64MediaUrl(url)) return true;
      return !(
        url.startsWith('http://') ||
        url.startsWith('https://') ||
        url.startsWith('tts://')
      );
    }).length;
    return {
      total: questions.length,
      missingAnswerCount,
      consecutiveARun,
      invalidAudioCount,
      hasIssues: missingAnswerCount > 0 || invalidAudioCount > 0,
    };
  }, [questions]);

  const handleApplyQuickAnswerKeys = () => {
    const parsed = parseAnswerKeyString(quickKeyInput);
    if (parsed.mode === 'empty') {
      setQuickKeyMessage('Chưa nhận diện được đáp án hợp lệ (VD: 1.A 7.B 22.C hoặc Q7: B hoặc B C A).');
      return;
    }
    const matched = matchAnswerKeysToQuestions(questions, parsed);
    if (matched.matchedCount === 0) {
      setQuickKeyMessage(
        'Không có câu nào khớp số câu/mã câu trong bảng vừa dán. Hãy kiểm tra lại số thứ tự câu (VD: 7.B hoặc 2022-T1-Q7: B).'
      );
      return;
    }
    setFormError('');
    setQuestions((prev) =>
      prev.map((q, idx) => {
        const opt = matched.matchedIndices.get(idx);
        if (!opt) return q;
        return {
          ...q,
          correct_option: opt,
          correct_option_missing: false,
        };
      })
    );
    setQuickKeyMessage(
      `✓ Đã khớp và cập nhật đáp án cho ${matched.matchedCount}/${questions.length} câu (${
        matched.mode === 'numbered' ? 'khớp chính xác theo số/mã câu gốc' : 'khớp tuần tự'
      }).`
    );
    setQuickKeyInput('');
  };

  const handleSaveAssignmentSubmit = async (options?: { openPreviewAfter?: boolean }) => {
    if (!title.trim() || !code.trim()) {
      setFormError('Vui lòng nhập tiêu đề và mã bài tập.');
      return;
    }
    if (questions.length === 0) {
      setFormError('Bài tập cần ít nhất 1 câu hỏi.');
      return;
    }
    const missingAnsCount = questions.filter((q) => isQuestionMissingAnswer(q)).length;
    if (missingAnsCount > 0) {
      setViewMode('edit');
      setFormError(
        `Bị chặn phát hành: Có ${missingAnsCount} câu hỏi chưa có đáp án chuẩn (đánh dấu viền đỏ "⚠ Chưa chọn đáp án đúng" bên dưới). Vui lòng chọn đáp án A/B/C/D trước khi lưu!`
      );
      return;
    }
    const hasBase64Media = questions.some((q) => isBlockedBase64MediaUrl(q.audio_url));
    if (hasBase64Media) {
      setViewMode('edit');
      setFormError(BASE64_MEDIA_BLOCK_MESSAGE);
      return;
    }
    setSaving(true);
    setFormError('');
    const normalizedCode = code.trim().toUpperCase();
    const effectiveStudentId =
      targetClassIds.length === 0 && assignedStudentIds.length === 1
        ? assignedStudentIds[0]
        : targetClassIds.length === 0 && assignedStudentIds.length === 0
          ? studentId || null
          : null;
    const payload = {
      code: normalizedCode,
      title: title.trim(),
      type,
      status: options?.openPreviewAfter
        ? ('draft' as const)
        : editingAssignment?.status ?? ('draft' as const),
      folder_id: folderId || null,
      track,
      module_type: moduleType,
      target_class_ids: targetClassIds,
      assigned_student_ids: assignedStudentIds,
      due_at: dueAtLocal ? new Date(dueAtLocal).toISOString() : null,
      time_limit_minutes: Math.max(1, Number(timeLimit) || 15),
      show_result_immediately: showResultImmediately,
      max_audio_replays: maxAudioReplays,
      pre_read_seconds: preReadSeconds,
      listening_mask_mode: listeningMaskMode,
      allow_student_toggle_mask: allowStudentToggleMask,
      student_id: effectiveStudentId,
    };
    try {
      if (editingAssignment && onUpdate) {
        await onUpdate(editingAssignment.id, payload, questions);
      } else {
        await onCreate(payload, questions);
      }
      onClose();
      if (options?.openPreviewAfter) {
        onSaveDraftAndPreview?.(normalizedCode);
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : editingAssignment
          ? 'Không thể lưu chỉnh sửa bài tập.'
          : 'Không thể tạo bài tập.'
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedStudentName =
    students.find((s) => s.id === studentId)?.name ?? 'Tất cả';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingAssignment
          ? `Chỉnh sửa bài tập (${editingAssignment.code})`
          : 'Tạo bài tập & Sinh Link gửi học sinh'
      }
      subtitle={
        viewMode === 'preview'
          ? 'Xem trước toàn bộ nội dung đề thi, audio nghe thử và đáp án trước khi lưu'
          : 'Chọn câu từ Kho Câu yếu, dán Text/JSON, chỉnh sửa từng câu và xem trước trước khi lưu'
      }
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Top Mode Switcher: Edit vs Preview */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
                viewMode === 'edit'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Pencil className="w-3.5 h-3.5 text-blue-600" />
              <span>1. Soạn & Chỉnh sửa đề</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
                viewMode === 'preview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Eye className="w-3.5 h-3.5 text-emerald-600" />
              <span>2. Xem trước đề ({questions.length} câu)</span>
            </button>
          </div>

          <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-full tabular-nums">
            Tổng câu trong đề: {questions.length} câu
          </span>
        </div>

        {formError ? (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
            {formError}
          </div>
        ) : null}

        {viewMode === 'preview' ? (
          <AssignmentPreviewPane
            title={title}
            code={code}
            type={type}
            timeLimit={Math.max(1, Number(timeLimit) || 15)}
            studentName={selectedStudentName}
            showResultImmediately={showResultImmediately}
            questions={questions}
            onEditQuestion={handleOpenQuestionEditor}
            onBackToEdit={() => setViewMode('edit')}
          />
        ) : (
          <div className="space-y-5">

        {/* Assignment Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1">Tên bài tập *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Mã Link *</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 text-sm font-mono font-bold bg-white border border-slate-200 rounded-lg uppercase"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">Loại bài</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AssignmentType)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="micro_homework">Micro-Homework 15p</option>
              <option value="weakness_drill">Weakness Drill</option>
              <option value="mini_test">Mini Test</option>
              <option value="full_test">Full Test</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Phút làm bài</label>
            <input
              type="number"
              min={1}
              max={180}
              value={timeLimit}
              onChange={(e) => setTimeLimit(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Hệ đào tạo &amp; Phân hệ bài tập
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={track}
                onChange={(e) => setTrack(e.target.value as AssignmentTrack)}
                className="w-full px-2 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
              >
                {(['toeic', 'ielts', 'thptqg', 'communication', 'speed_reading'] as AssignmentTrack[]).map(
                  (tr) => (
                    <option key={tr} value={tr}>
                      {TRACK_META[tr].label}
                    </option>
                  )
                )}
              </select>
              <select
                value={moduleType}
                onChange={(e) => setModuleType(e.target.value as AssignmentModuleType)}
                className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                {(Object.keys(MODULE_TYPE_LABELS) as AssignmentModuleType[]).map((mt) => (
                  <option key={mt} value={mt}>
                    {MODULE_TYPE_LABELS[mt]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Hạn nộp (Due Date)
            </label>
            <input
              type="datetime-local"
              value={dueAtLocal}
              onChange={(e) => setDueAtLocal(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {DUE_DATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDueAtLocal(computeDueDateLocalValue(preset.id))}
                  className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-indigo-50 text-[10px] font-semibold text-slate-600 hover:text-indigo-700 border border-slate-200/80 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Giới hạn nghe lại Audio
            </label>
            <select
              value={maxAudioReplays === null ? 'unlimited' : String(maxAudioReplays)}
              onChange={(e) => {
                const v = e.target.value;
                setMaxAudioReplays(v === 'unlimited' ? null : Number(v));
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="unlimited">Không giới hạn (bắt buộc bấm Nghe lại)</option>
              <option value="0">Chỉ nghe 1 lần duy nhất (0 lần nghe lại)</option>
              <option value="1">Tối đa 1 lần nghe lại</option>
              <option value="2">Tối đa 2 lần nghe lại</option>
              <option value="3">Tối đa 3 lần nghe lại</option>
            </select>
          </div>

          {/* Multi-Class & Multi-Student Targeting */}
          <div className="sm:col-span-12 p-3 bg-white border border-slate-200 rounded-lg space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Đối tượng nhận bài (Giao 1-click theo Lớp và/hoặc từng Học sinh)
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-700 tabular-nums">
                  Sẽ giao cho{' '}
                  {
                    resolveTargetStudentsForAssignment(
                      {
                        student_id:
                          assignedStudentIds.length === 1
                            ? assignedStudentIds[0]
                            : targetClassIds.length === 0 &&
                                assignedStudentIds.length === 0
                              ? studentId || null
                              : null,
                        target_class_ids: targetClassIds,
                        assigned_student_ids: assignedStudentIds,
                      },
                      students,
                      classMembers,
                      { includeDemoAccounts: false }
                    ).length
                  }{' '}
                  học sinh
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                Để trống tất cả nếu muốn giao chung cho mọi học sinh
              </span>
            </div>

            {classes.filter((c) => !c.is_archived).length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 mr-1">Lớp học:</span>
                {classes
                  .filter((c) => !c.is_archived)
                  .map((cls) => {
                    const checked = targetClassIds.includes(cls.id);
                    const memberCount = classMembers.filter((m) => m.class_id === cls.id).length;
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() =>
                          setTargetClassIds((prev) =>
                            checked ? prev.filter((id) => id !== cls.id) : [...prev, cls.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                          checked
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {cls.name} ({memberCount})
                      </button>
                    );
                  })}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600 mr-1">Học sinh lẻ:</span>
              {students.map((s) => {
                const checked = assignedStudentIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      const next = checked
                        ? assignedStudentIds.filter((id) => id !== s.id)
                        : [...assignedStudentIds, s.id];
                      setAssignedStudentIds(next);
                      setStudentId(next[0] ?? '');
                    }}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                      checked
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {checked ? '✓ ' : ''}
                    {s.name}
                    {isTestStudentAccount(s) ? ' [TEST]' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-12 flex items-center">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showResultImmediately}
                onChange={(e) => setShowResultImmediately(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600"
              />
              <span className="text-xs font-medium text-slate-700">
                Hiện đáp án &amp; giải thích ngay sau nộp
              </span>
            </label>
          </div>

          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Thư mục lưu trữ
            </label>
            <select
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="">Chưa phân loại</option>
              {folders
                .filter((f) => !f.parent_id)
                .map((parent) => {
                  const children = folders.filter((c) => c.parent_id === parent.id);
                  return (
                    <React.Fragment key={parent.id}>
                      <option value={parent.id}>{parent.name}</option>
                      {children.map((child) => (
                        <option key={child.id} value={child.id}>
                          &nbsp;&nbsp;↳ {child.name}
                        </option>
                      ))}
                    </React.Fragment>
                  );
                })}
            </select>
          </div>

          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Hẹn giờ đọc trước &amp; Che câu hỏi (Part 3–4)
            </label>
            <select
              value={preReadSeconds === null ? 'off' : String(preReadSeconds)}
              onChange={(e) => {
                const v = e.target.value;
                setPreReadSeconds(v === 'off' ? null : Number(v));
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="off">Tắt (Mặc định)</option>
              <option value="8">8 giây (Siêu nhanh)</option>
              <option value="12">12 giây (Tiêu chuẩn Part 3–4)</option>
              <option value="20">20 giây</option>
              <option value="25">25 giây</option>
            </select>
          </div>

          <div className="sm:col-span-12 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                <Eye className="w-3.5 h-3.5 text-indigo-600" />
                <span>👁 Chế độ hiển thị Đề &amp; Phương án bài Nghe</span>
              </label>
              <span className="text-[11px] font-semibold text-indigo-700">
                Nút chọn (A)–(D) luôn hiển thị để học sinh bấm ngay khi nghe
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {(['off', 'exam_standard', 'stem_only'] as ListeningMaskMode[]).map(
                (modeKey) => {
                  const meta = LISTENING_MASK_MODE_META[modeKey];
                  const active = listeningMaskMode === modeKey;
                  return (
                    <button
                      key={modeKey}
                      type="button"
                      onClick={() => setListeningMaskMode(modeKey)}
                      className={`text-left rounded-xl border p-2.5 transition-all ${
                        active
                          ? 'bg-white border-indigo-500 ring-2 ring-indigo-500/20 text-indigo-950'
                          : 'bg-white/70 border-slate-200 text-slate-700 hover:border-indigo-300'
                      }`}
                    >
                      <div className="text-xs font-bold">{meta.shortLabel}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {meta.description}
                      </div>
                    </button>
                  );
                }
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={allowStudentToggleMask}
                onChange={(e) => setAllowStudentToggleMask(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span>
                Cho phép học sinh tự bấm Bật/Tắt xem chữ câu hỏi khi đang luyện (👁 Hiện chữ câu hỏi ↔ 🙈 Che chữ)
              </span>
            </label>
          </div>
        </div>

        {/* Question Source Tabs */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setSourceMode('error_bank')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  sourceMode === 'error_bank'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                <span>Chọn từ Kho Câu yếu ({errorBank.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('bulk')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  sourceMode === 'bulk'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Dán hàng loạt Text / JSON</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('manual')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  sourceMode === 'manual'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Plus className="w-3.5 h-3.5 text-slate-600" />
                <span>Nhập tay từng câu</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('group3')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  sourceMode === 'group3'
                    ? 'bg-white text-blue-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>Cụm 3 câu (P3/P4)</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSmartImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-2xs"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>+ Nhập hàng loạt (Text / MD / JSON)</span>
              </button>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-full tabular-nums">
                Đã đưa vào đề: {questions.length} câu
              </span>
            </div>
          </div>

          {sourceMode === 'error_bank' ? (
            <div className="border border-slate-200 rounded-xl p-3 space-y-2.5 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Chọn các câu yếu chưa vượt qua để đưa vào bài luyện tập:
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      errorBank
                        .filter((eb) => eb.status !== 'mastered')
                        .forEach((eb) => {
                          next[eb.id] = true;
                        });
                      setSelectedEbIds(next);
                    }}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Chọn tất cả chưa vượt qua
                  </button>
                  <button
                    type="button"
                    disabled={Object.values(selectedEbIds).every((v) => !v)}
                    onClick={handleAddFromErrorBank}
                    className="px-3 py-1 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40"
                  >
                    + Thêm vào đề
                  </button>
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto clean-scroll divide-y divide-slate-100 border border-slate-100 rounded-lg">
                {errorBank.map((eb) => (
                  <label
                    key={eb.id}
                    className="flex items-start gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedEbIds[eb.id])}
                      onChange={(e) =>
                        setSelectedEbIds((p) => ({ ...p, [eb.id]: e.target.checked }))
                      }
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-slate-800 mr-1.5">[P{eb.part}]</span>
                      <span className="font-semibold text-slate-700 mr-1.5">
                        {eb.source_label}:
                      </span>
                      <span className="text-slate-600">{eb.question_text}</span>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {sourceMode === 'bulk' ? (
            <div className="border border-slate-200 rounded-xl p-3 space-y-2.5 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkFormat('text');
                      setBulkMessage(null);
                    }}
                    className={`px-2.5 py-1 text-xs rounded-md font-medium ${
                      bulkFormat === 'text' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    Text (tự nhiên hoặc ---)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkFormat('json');
                      setBulkMessage(null);
                    }}
                    className={`px-2.5 py-1 text-xs rounded-md font-medium ${
                      bulkFormat === 'json' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    JSON
                  </button>
                  <div className="flex items-center gap-1.5 pl-1">
                    <span className="text-[11px] text-slate-500">Part mặc định:</span>
                    <select
                      aria-label="Part mặc định cho văn bản dán hàng loạt"
                      value={bulkDefaultPart}
                      onChange={(e) => {
                        const v = e.target.value;
                        setBulkDefaultPart(v === 'auto' ? 'auto' : (Number(v) as ToeicPart));
                      }}
                      className="px-2 py-1 text-xs font-semibold border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                    >
                      <option value="auto">Tự động (Chuẩn ETS)</option>
                      {PARTS.map((p) => (
                        <option key={p} value={p}>
                          Part {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMessage(null);
                    setBulkRaw(
                      bulkFormat === 'text'
                        ? SAMPLE_ASSIGNMENT_TEXT
                        : JSON.stringify(
                            [
                              {
                                part: 5,
                                source_label: 'ETS 2022 – Test 3 – Q105',
                                question_text:
                                  'The committee reached a _____ decision after reviewing all proposals.',
                                options: {
                                  A: 'unanimous',
                                  B: 'unanimously',
                                  C: 'unanimity',
                                  D: 'unite',
                                },
                                correct_option: 'A',
                                explanation: 'Trước danh từ "decision" cần tính từ "unanimous".',
                              },
                            ],
                            null,
                            2
                          )
                    );
                  }}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  Chèn mẫu
                </button>
              </div>
              <textarea
                rows={6}
                value={bulkRaw}
                onChange={(e) => {
                  setBulkRaw(e.target.value);
                  if (bulkMessage) setBulkMessage(null);
                }}
                placeholder="Dán câu hỏi TOEIC tự nhiên (101. ... (A) ... (B) ... Đáp án: B) hoặc dạng chuẩn Part:/Q:/A:/Correct:, hoặc JSON..."
                className="w-full p-2.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />

              {bulkPreview ? (
                <div className="text-[11px] space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold ${
                        bulkPreview.valid.length > 0
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      Nhận diện sẵn sàng: {bulkPreview.valid.length} câu
                    </span>
                    {bulkPreview.errors.length > 0 ? (
                      <span className="text-rose-600 font-medium">
                        {bulkPreview.errors[0]}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {bulkMessage ? (
                <div
                  className={`px-3 py-2 rounded-lg text-xs border flex flex-wrap items-center justify-between gap-2 ${
                    bulkMessage.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  <span>{bulkMessage.text}</span>
                  {bulkMessage.type === 'success' && questions.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setViewMode('preview')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-white text-emerald-800 border border-emerald-300 rounded-md hover:bg-emerald-100"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Xem trước đề ngay</span>
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  Hỗ trợ cả format `101. ... (A) ... (B) ... Answer: B` và dạng `---`
                </span>
                <button
                  type="button"
                  onClick={handleAddBulkQuestions}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 shrink-0"
                >
                  Phân tích & Thêm vào đề
                </button>
              </div>
            </div>
          ) : null}

          {sourceMode === 'manual' ? (
            <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-white">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Part</label>
                  <div className="grid grid-cols-7 gap-1">
                    {PARTS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setMPart(p);
                          if (p === 2 && mCorrect === 'D') setMCorrect('A');
                        }}
                        className={`py-1.5 text-xs font-bold rounded border ${
                          mPart === p
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        P{p}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Nguồn câu (VD: ETS 2022 – T2 – Q110)
                  </label>
                  <input
                    type="text"
                    value={mSource}
                    onChange={(e) => setMSource(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {mPart >= 6 ? (
                <textarea
                  rows={2}
                  value={mPassage}
                  onChange={(e) => setMPassage(e.target.value)}
                  placeholder="Đoạn văn Part 6/7..."
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              ) : null}

              {mPart <= 4 ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={mAudio}
                      onChange={(e) => setMAudio(e.target.value)}
                      placeholder="Tên file (VD: q15.mp3), link GitHub Release đầy đủ, hoặc tts://..."
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Tải MP3</span>
                      <input
                        type="file"
                        accept="audio/*,.mp3,.wav,.m4a,.ogg"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void handleUploadSingleQuestionAudio(f, setMAudio);
                            e.target.value = '';
                          }
                        }}
                      />
                    </label>
                    {ghAssets.length > 0 ? (
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) setMAudio(e.target.value);
                        }}
                        className="px-2.5 py-1.5 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-medium"
                      >
                        <option value="">Chọn nhanh từ Release ({ghAssets.length})</option>
                        {ghAssets.map((a) => (
                          <option key={a.downloadUrl} value={a.downloadUrl}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-indigo-800">
                        Audio Script (dùng để chẩn đoán tự động lỗi Listening)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setMAudioScript(
                            mPart === 2
                              ? 'Q: Where can I get a new filing cabinet?\n(A) The cabins are in the woods.\n(B) Those tiles are new.\n(C) All furniture requests must be approved first.'
                              : mPart === 1
                                ? '(A) A man is walking along the street.\n(B) A man is working at a desk.\n(C) Some chairs are being stacked.\n(D) Papers are scattered on the floor.'
                                : 'W-Br: I need to reserve the conference room for Friday.\nM-Au: Originally yes, but the projector is being repaired, so let us move it to Thursday instead.'
                          )
                        }
                        className="text-[10px] font-semibold text-indigo-600 hover:underline"
                      >
                        Chèn mẫu chuẩn Part {mPart}
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={mAudioScript}
                      onChange={(e) => setMAudioScript(e.target.value)}
                      placeholder={
                        mPart === 2
                          ? 'Định dạng chuẩn 95%+: Q: ... (A) ... (B) ... (C) ...'
                          : mPart === 3
                            ? 'Định dạng chuẩn 95%+: W-Br: ... / M-Au: ... (dán 1 lần cho cả cụm 3 câu)'
                            : mPart === 1
                              ? 'Định dạng chuẩn: (A) ... (B) ... (C) ... (D) ...'
                              : 'Dán toàn bộ bài nói (Audio Script) Part 4...'
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-indigo-200 bg-indigo-50/30 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                  </div>
                </div>
              ) : null}

              <input
                type="text"
                value={mQuestion}
                onChange={(e) => setMQuestion(e.target.value)}
                placeholder="Nội dung câu hỏi tiếng Anh *"
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />

              <div className={`grid gap-2 ${mPart === 2 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}>
                {([
                  ['A', mA, setMA],
                  ['B', mB, setMB],
                  ['C', mC, setMC],
                  ...(mPart === 2 ? [] : ([['D', mD, setMD]] as const)),
                ] as const).map(([l, v, setter]) => (
                  <input
                    key={l}
                    type="text"
                    value={v}
                    onChange={(e) => setter(e.target.value)}
                    placeholder={`Đáp án ${l}`}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-600">Đáp án đúng:</span>
                  {getChoicesForPart(mPart).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setMCorrect(c)}
                      className={`w-7 h-7 text-xs font-bold rounded border ${
                        mCorrect === c
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={mExpl}
                  onChange={(e) => setMExpl(e.target.value)}
                  placeholder="Giải thích ngắn gọn..."
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAddManualQuestion}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm câu này vào đề</span>
                </button>
              </div>
            </div>
          ) : null}

          {sourceMode === 'group3' ? (
            <div className="border border-blue-200 rounded-xl p-3.5 space-y-3 bg-blue-50/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-blue-950">
                  Thêm cụm 3 câu dùng chung 1 Audio (hiển thị cả 3 câu cùng lúc cho học sinh)
                </div>
                <div className="flex items-center gap-1.5">
                  {([3, 4] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setGrpPart(p)}
                      className={`px-3 py-1 text-xs font-bold rounded-lg border ${
                        grpPart === p
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      Part {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">
                    1 Audio MP3 chung cho cả 3 câu *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={grpAudio}
                      onChange={(e) => {
                        const val = e.target.value;
                        setGrpAudio(val);
                        const range = extractAudioRangeNumbers(val.replace(/\.[^.]+$/, ''));
                        if (range && range.length >= 3) {
                          setGrpItems((prev) =>
                            prev.map((it, idx) => ({
                              ...it,
                              source_label: `Q${range[idx] ?? idx + 1}`,
                            }))
                          );
                        }
                      }}
                      placeholder="VD: 2022-T1-32-34.mp3, link GitHub Release, hoặc tts://..."
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Tải MP3</span>
                      <input
                        type="file"
                        accept="audio/*,.mp3,.wav,.m4a,.ogg"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const range = extractAudioRangeNumbers(f.name.replace(/\.[^.]+$/, ''));
                            if (range && range.length >= 3) {
                              setGrpItems((prev) =>
                                prev.map((it, idx) => ({
                                  ...it,
                                  source_label: `Q${range[idx] ?? idx + 1}`,
                                }))
                              );
                            }
                            void handleUploadSingleQuestionAudio(f, setGrpAudio);
                            e.target.value = '';
                          }
                        }}
                      />
                    </label>
                    {ghAssets.length > 0 ? (
                      <select
                        value=""
                        onChange={(e) => {
                          const url = e.target.value;
                          if (!url) return;
                          setGrpAudio(url);
                          const matchedAsset = ghAssets.find((a) => a.downloadUrl === url);
                          const range = matchedAsset
                            ? extractAudioRangeNumbers(matchedAsset.name.replace(/\.[^.]+$/, ''))
                            : null;
                          if (range && range.length >= 3) {
                            setGrpItems((prev) =>
                              prev.map((it, idx) => ({
                                ...it,
                                source_label: `Q${range[idx] ?? idx + 1}`,
                              }))
                            );
                          }
                        }}
                        className="px-2 py-1.5 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-medium"
                      >
                        <option value="">Chọn từ Release</option>
                        {ghAssets.map((a) => (
                          <option key={a.downloadUrl} value={a.downloadUrl}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-semibold text-indigo-800">
                      Audio Script chung cho cả cụm 3 câu (Part {grpPart})
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setGrpAudioScript(
                          grpPart === 3
                            ? 'W-Br: ...\nM-Au: ...\nW-Br: ...'
                            : 'Good morning, everyone. Today I would like to announce...'
                        )
                      }
                      className="text-[10px] font-semibold text-indigo-600 hover:underline"
                    >
                      Chèn mẫu chuẩn
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={grpAudioScript}
                    onChange={(e) => setGrpAudioScript(e.target.value)}
                    placeholder={
                      grpPart === 3
                        ? 'Dán hội thoại 1 lần cho cả 3 câu (chuẩn ETS: W-Br: ... / M-Au: ...)'
                        : 'Dán bài nói Part 4 1 lần cho cả cụm 3 câu...'
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-indigo-50/30 border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">
                    Bảng biểu / Nội dung Graphic đính kèm chung (nếu có)
                  </label>
                  <textarea
                    rows={1}
                    value={grpPassage}
                    onChange={(e) => setGrpPassage(e.target.value)}
                    placeholder="Dán nội dung bảng biểu / lịch trình cho câu Look at the graphic..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-2.5 max-h-80 overflow-y-auto clean-scroll pr-1">
                {grpItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-white border border-slate-200 rounded-xl space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-slate-900 text-white rounded">
                          Câu {idx + 1}/3
                        </span>
                        <input
                          type="text"
                          value={item.source_label}
                          onChange={(e) =>
                            setGrpItems((prev) =>
                              prev.map((g, i) =>
                                i === idx ? { ...g, source_label: e.target.value } : g
                              )
                            )
                          }
                          placeholder={`Mã câu (VD: Q${32 + idx})`}
                          className="w-28 px-2 py-1 text-xs font-semibold border border-slate-200 rounded"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-slate-500 mr-1">Đúng:</span>
                        {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setGrpItems((prev) =>
                                prev.map((g, i) =>
                                  i === idx ? { ...g, correct_option: opt } : g
                                )
                              )
                            }
                            className={`w-6 h-6 text-[11px] font-bold rounded border ${
                              item.correct_option === opt
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={item.question_text}
                      onChange={(e) =>
                        setGrpItems((prev) =>
                          prev.map((g, i) =>
                            i === idx ? { ...g, question_text: e.target.value } : g
                          )
                        )
                      }
                      placeholder={`Nội dung câu hỏi ${idx + 1} (VD: Where does the conversation take place?)`}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                        <input
                          key={opt}
                          type="text"
                          value={item[opt]}
                          onChange={(e) =>
                            setGrpItems((prev) =>
                              prev.map((g, i) => (i === idx ? { ...g, [opt]: e.target.value } : g))
                            )
                          }
                          placeholder={`Đáp án ${opt}`}
                          className="px-2 py-1 text-xs border border-slate-200 rounded-lg"
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAddGroup3Questions}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm cụm 3 câu vào đề</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* GitHub Releases Audio Batch Importer Bar */}
        <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-emerald-950 inline-flex items-center gap-1.5">
              <FolderGit2 className="w-4 h-4 text-emerald-700" />
              <span>Nhập nhanh hàng loạt file MP3 từ GitHub Releases</span>
            </div>
            <span className="text-[11px] text-emerald-800">
              Không cần thẻ tín dụng • Tự động đọc danh sách file .mp3 từ Release Public
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={ghReleaseInput}
              onChange={(e) => setGhReleaseInput(e.target.value)}
              placeholder="Dán link GitHub Release (VD: https://github.com/user/toeic-clips/releases/tag/ets22-t1)"
              className="flex-1 min-w-[240px] px-3 py-1.5 text-xs bg-white border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="button"
              disabled={ghFetching}
              onClick={() => void handleFetchGitHubReleasesList()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-900 bg-white border border-indigo-300 rounded-lg hover:bg-indigo-50 disabled:opacity-50"
              title="Tải tất cả các Release tag để chọn kho audio TOEIC / IELTS / Speaking"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Tải tất cả Release tags</span>
            </button>
            <button
              type="button"
              disabled={ghFetching}
              onClick={() => void handleFetchGitHubRelease()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${ghFetching ? 'animate-spin' : ''}`} />
              <span>{ghFetching ? 'Đang lấy file...' : 'Lấy MP3 từ link này'}</span>
            </button>
          </div>

          {ghReleasesList.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={ghSelectedTag}
                onChange={(e) => handleSelectGitHubReleaseTag(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-emerald-300 rounded-lg text-emerald-950"
              >
                {ghReleasesList.map((rel) => (
                  <option key={rel.tagName} value={rel.tagName}>
                    Tag: {rel.tagName} ({rel.assets.length} file audio)
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={ghAssetFilter}
                onChange={(e) => setGhAssetFilter(e.target.value)}
                placeholder="Lọc tên file (VD: part2, ielts, speaking)..."
                className="px-2.5 py-1.5 text-xs bg-white border border-emerald-200 rounded-lg w-56"
              />
            </div>
          ) : null}

          {ghStatusMsg ? (
            <div className="text-xs text-emerald-900 font-medium">{ghStatusMsg}</div>
          ) : null}

          {ghAssets.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/70">
              <div className="flex flex-wrap items-center gap-1 max-w-xl">
                {filteredGhAssets.slice(0, 6).map((a) => (
                  <span
                    key={a.downloadUrl}
                    className="px-2 py-0.5 text-[11px] bg-white border border-emerald-200 rounded text-emerald-800 font-mono"
                  >
                    {a.name}
                  </span>
                ))}
                {filteredGhAssets.length > 6 ? (
                  <span className="text-[11px] text-emerald-700 font-medium">
                    +{filteredGhAssets.length - 6} file nữa
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={ghTargetPart}
                  onChange={(e) => {
                    const v = e.target.value;
                    setGhTargetPart(v === 'auto' ? 'auto' : (Number(v) as 1 | 2 | 3 | 4));
                  }}
                  className="px-2 py-1 text-xs bg-white border border-emerald-300 rounded-lg font-medium"
                >
                  <option value="auto">Tự động theo tên file (ETS)</option>
                  <option value={1}>Part 1</option>
                  <option value={2}>Part 2</option>
                  <option value={3}>Part 3</option>
                  <option value={4}>Part 4</option>
                </select>
                <button
                  type="button"
                  onClick={handleApplyGitHubAssetsToQuestions}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                >
                  Gắn vào câu Part 1–4 ({ghAssets.length})
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Selected Questions List & Inline Question Editor */}
        {questions.length > 0 ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Danh sách câu hỏi trong đề ({questions.length} câu • Tự xếp Part 1→7):
              </span>
              <div className="flex items-center gap-2">
                {questions.some((q, i) => i > 0 && q.part < questions[i - 1].part) ? (
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => sortQuestionsByToeicPart(prev))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>Xếp theo Part (1→7)</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Xem trước đề đầy đủ</span>
                </button>
              </div>
            </div>

            {editingQuestionIdx !== null && editingDraft ? (
              <div className="p-3.5 rounded-xl border-2 border-blue-300 bg-blue-50/40 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900">
                    Đang sửa câu #{editingQuestionIdx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQuestionIdx(null);
                      setEditingDraft(null);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-700"
                  >
                    Đóng
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Part
                    </label>
                    <select
                      value={editingDraft.part}
                      onChange={(e) =>
                        setEditingDraft((d) =>
                          d ? { ...d, part: Number(e.target.value) as ToeicPart } : d
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      {PARTS.map((p) => (
                        <option key={p} value={p}>
                          Part {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Nguồn câu
                    </label>
                    <input
                      type="text"
                      value={editingDraft.source_label}
                      onChange={(e) =>
                        setEditingDraft((d) =>
                          d ? { ...d, source_label: e.target.value } : d
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                {editingDraft.part >= 6 ? (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Đoạn văn (Part {editingDraft.part})
                    </label>
                    <textarea
                      rows={3}
                      value={editingDraft.passage_text ?? ''}
                      onChange={(e) =>
                        setEditingDraft((d) =>
                          d ? { ...d, passage_text: e.target.value } : d
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                ) : null}

                {editingDraft.part <= 4 ? (
                  <div className="space-y-2 p-2.5 bg-white border border-slate-200 rounded-lg">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
                        <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                        <span>Audio riêng cho câu #{editingQuestionIdx + 1}</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <label className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>Tải file từ máy</span>
                          <input
                            type="file"
                            accept="audio/*,.mp3,.wav,.m4a,.ogg"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                void handleUploadSingleQuestionAudio(f, (url) =>
                                  setEditingDraft((d) => (d ? { ...d, audio_url: url } : d))
                                );
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                        {editingDraft.audio_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingDraft((d) => (d ? { ...d, audio_url: '' } : d))
                            }
                            className="px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100"
                          >
                            Gỡ Audio
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={editingDraft.audio_url ?? ''}
                      onChange={(e) =>
                        setEditingDraft((d) =>
                          d ? { ...d, audio_url: e.target.value } : d
                        )
                      }
                      placeholder="https://github.com/.../q15.mp3 hoặc tải file từ máy..."
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    {editingDraft.audio_url && !editingDraft.audio_url.startsWith('tts://') ? (
                      <audio
                        controls
                        preload="metadata"
                        src={editingDraft.audio_url}
                        className="w-full h-8"
                      />
                    ) : null}
                    <div className="pt-1 space-y-1">
                      <label className="block text-[11px] font-semibold text-indigo-800">
                        Audio Script (Part {editingDraft.part})
                      </label>
                      <textarea
                        rows={3}
                        value={editingDraft.audio_script ?? ''}
                        onChange={(e) =>
                          setEditingDraft((d) =>
                            d ? { ...d, audio_script: e.target.value } : d
                          )
                        }
                        placeholder={
                          editingDraft.part === 2
                            ? 'Q: ... (A) ... (B) ... (C) ...'
                            : editingDraft.part === 3
                              ? 'W-Br: ... / M-Au: ...'
                              : 'Dán Audio Script của câu Listening...'
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-indigo-50/30 border border-indigo-200 rounded-lg"
                      />
                    </div>
                  </div>
                ) : null}

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Nội dung câu hỏi
                  </label>
                  <textarea
                    rows={2}
                    value={editingDraft.question_text}
                    onChange={(e) =>
                      setEditingDraft((d) =>
                        d ? { ...d, question_text: e.target.value } : d
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>

                <div className={`grid grid-cols-1 gap-2 ${editingDraft.part === 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                  {getChoicesForPart(editingDraft.part).map((c) => (
                    <div key={c} className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-700 w-4">{c}.</span>
                      <input
                        type="text"
                        value={editingDraft.options[c]}
                        onChange={(e) =>
                          setEditingDraft((d) =>
                            d
                              ? {
                                  ...d,
                                  options: { ...d.options, [c]: e.target.value },
                                }
                              : d
                          )
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-slate-600">Đáp án đúng:</span>
                    {getChoicesForPart(editingDraft.part).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() =>
                          setEditingDraft((d) => (d ? { ...d, correct_option: c } : d))
                        }
                        className={`w-7 h-7 text-xs font-bold rounded border ${
                          editingDraft.correct_option === c
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={editingDraft.explanation}
                    onChange={(e) =>
                      setEditingDraft((d) =>
                        d ? { ...d, explanation: e.target.value } : d
                      )
                    }
                    placeholder="Giải thích..."
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="space-y-1.5 bg-slate-50/70 p-2.5 rounded-lg border border-slate-200/80">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Nhãn kỹ năng mục tiêu (Transfer Mastery):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const autoTags = classifyQuestionTargetTags({
                          id: editingDraft.id ?? 'draft-q',
                          part: editingDraft.part,
                          group_id: editingDraft.group_id ?? null,
                          question_text: editingDraft.question_text,
                          passage_text: editingDraft.passage_text ?? null,
                          audio_script: editingDraft.audio_script ?? null,
                          audio_url: editingDraft.audio_url ?? null,
                          options: editingDraft.options,
                          correct_option: editingDraft.correct_option,
                          explanation: editingDraft.explanation,
                          evidence_sentence: editingDraft.evidence_sentence ?? null,
                          target_tags: undefined,
                        });
                        setEditingDraft((d) => (d ? { ...d, target_tags: autoTags } : d));
                      }}
                      className="text-[11px] font-bold text-indigo-700 hover:underline"
                    >
                      Tự phân loại lại
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(editingDraft.target_tags ?? []).map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-200"
                      >
                        <span>{getTagLabel(t)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingDraft((d) =>
                              d
                                ? {
                                    ...d,
                                    target_tags: (d.target_tags ?? []).filter((x) => x !== t),
                                  }
                                : d
                            )
                          }
                          className="text-indigo-700 hover:text-rose-700 font-extrabold"
                          title="Gỡ nhãn"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <select
                      value=""
                      onChange={(e) => {
                        const val = e.target.value as ErrorTagId;
                        if (!val) return;
                        setEditingDraft((d) => {
                          if (!d) return d;
                          const cur = d.target_tags ?? [];
                          if (cur.includes(val) || cur.length >= 3) return d;
                          return { ...d, target_tags: [...cur, val] };
                        });
                      }}
                      className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md"
                    >
                      <option value="">+ Thêm nhãn kỹ năng...</option>
                      {Object.values(ERROR_TAXONOMY)
                        .filter((meta) => meta.dimension !== 'behavior_signal')
                        .map((meta) => (
                          <option key={meta.id} value={meta.id}>
                            {meta.label}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQuestionIdx(null);
                      setEditingDraft(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Hủy sửa câu
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEditedQuestion}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Lưu câu #{editingQuestionIdx + 1}</span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* Quản lý Audio chung theo Nhóm câu hỏi (Part 3–4) */}
            {(() => {
              const listeningGroups = groupQuestionsForDisplay(questions).filter(
                (u) => u.kind === 'group'
              );
              if (listeningGroups.length === 0) return null;
              return (
                <div className="p-3 rounded-xl bg-blue-50/40 border border-blue-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-950 inline-flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Quản lý Audio chung theo Nhóm ({listeningGroups.length} nhóm Part 3–4)</span>
                    </span>
                    <span className="text-[11px] text-blue-700">
                      Thay đổi sẽ tự cập nhật cho toàn bộ các câu trong nhóm
                    </span>
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto clean-scroll pr-1">
                    {listeningGroups.map((unit) => {
                      const rangeLabel =
                        unit.startNumber === unit.endNumber
                          ? `Câu ${unit.startNumber}`
                          : `Câu ${unit.startNumber}–${unit.endNumber}`;
                      return (
                        <div
                          key={`grp-mgr-${unit.indices[0]}`}
                          className="p-2.5 bg-white border border-blue-200/80 rounded-lg space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              PART {unit.part} · {rangeLabel}{' '}
                              <span className="font-normal text-slate-500">
                                ({unit.questions.length} câu dùng chung)
                              </span>
                            </span>
                            <div className="flex items-center gap-1.5">
                              <label className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer">
                                <Upload className="w-3 h-3" />
                                <span>{unit.sharedAudioUrl ? 'Thay MP3 từ máy' : 'Tải MP3 từ máy'}</span>
                                <input
                                  type="file"
                                  accept="audio/*,.mp3,.wav,.m4a,.ogg"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) {
                                      void handleUploadGroupAudioFile(unit.indices, f);
                                      e.target.value = '';
                                    }
                                  }}
                                />
                              </label>
                              {ghAssets.length > 0 ? (
                                <select
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      handleUpdateGroupAudioUrl(unit.indices, e.target.value);
                                    }
                                  }}
                                  className="px-2 py-1 text-[11px] bg-emerald-50 border border-emerald-200 text-emerald-800 rounded font-medium"
                                >
                                  <option value="">Chọn từ Release</option>
                                  {ghAssets.map((a) => (
                                    <option key={a.downloadUrl} value={a.downloadUrl}>
                                      {a.name}
                                    </option>
                                  ))}
                                </select>
                              ) : null}
                              {unit.sharedAudioUrl ? (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateGroupAudioUrl(unit.indices, null)}
                                  className="px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100"
                                >
                                  Gỡ Audio
                                </button>
                              ) : null}
                            </div>
                          </div>

                          <input
                            type="text"
                            value={unit.sharedAudioUrl ?? ''}
                            onChange={(e) =>
                              handleUpdateGroupAudioUrl(unit.indices, e.target.value || null)
                            }
                            placeholder="Dán link MP3 dùng chung cho cả cụm hoặc tải từ máy..."
                            className="w-full px-2.5 py-1 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded"
                          />

                          {unit.sharedAudioUrl && !unit.sharedAudioUrl.startsWith('tts://') ? (
                            <audio
                              controls
                              preload="metadata"
                              src={unit.sharedAudioUrl}
                              className="w-full h-8"
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Thanh cảnh báo nếu có >= 4 câu liên tiếp mang đáp án A + Ô Dán nhanh Bảng đáp án */}
            {questions.length > 0 ? (
              <div className="space-y-2">
                {preflightStats.consecutiveARun >= 4 ? (
                  <div className="px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <b>Cảnh báo nghi vấn mặc định (A):</b> Bài đang có{' '}
                      <b>{preflightStats.consecutiveARun}</b> câu liên tiếp cùng đáp án <b>(A)</b>.
                      Vui lòng kiểm tra lại hoặc dán Bảng đáp án chuẩn bên dưới để hệ thống khớp
                      theo đúng số câu (Q7, Q22...).
                    </div>
                  </div>
                ) : null}

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={quickKeyInput}
                      onChange={(e) => {
                        setQuickKeyInput(e.target.value);
                        if (quickKeyMessage) setQuickKeyMessage(null);
                      }}
                      placeholder="Dán nhanh Bảng đáp án theo số câu (VD: 1.A 7.B 22.C hoặc Q7: B hoặc B C A...)"
                      className="flex-1 min-w-[240px] px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                    <button
                      type="button"
                      disabled={!quickKeyInput.trim()}
                      onClick={handleApplyQuickAnswerKeys}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 rounded-lg transition-colors shrink-0"
                    >
                      Khớp đáp án vào đề
                    </button>
                  </div>
                  {quickKeyMessage ? (
                    <div className="text-[11px] font-semibold text-indigo-800">{quickKeyMessage}</div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="max-h-56 overflow-y-auto clean-scroll divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {questions.map((q, idx) => {
                const isMissingAns = isQuestionMissingAnswer(q);
                return (
                <div
                  key={q.id ?? `${q.source_label}-${idx}`}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs ${
                    isMissingAns
                      ? 'bg-rose-50 border-l-4 border-l-rose-500'
                      : editingQuestionIdx === idx
                        ? 'bg-blue-50/70'
                        : 'bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="truncate">
                      <b>#{idx + 1} [P{q.part}]</b> {q.source_label} — {q.question_text}{' '}
                      {isMissingAns ? (
                        <b className="text-rose-700">⚠ Chưa chọn đáp án đúng</b>
                      ) : (
                        <>
                          (Đúng: <b className="text-emerald-700">{q.correct_option}</b>)
                        </>
                      )}
                    </span>
                    {q.audio_url ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded shrink-0">
                        Audio ✓
                      </span>
                    ) : q.part <= 4 ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 rounded shrink-0">
                        Chưa có Audio
                      </span>
                    ) : null}
                    {(q.target_tags && q.target_tags.length > 0
                      ? q.target_tags
                      : classifyQuestionTargetTags({
                          id: q.id ?? `q-${idx}`,
                          part: q.part,
                          group_id: q.group_id ?? null,
                          question_text: q.question_text,
                          passage_text: q.passage_text ?? null,
                          audio_script: q.audio_script ?? null,
                          audio_url: q.audio_url ?? null,
                          options: q.options,
                          correct_option: q.correct_option,
                          explanation: q.explanation,
                          evidence_sentence: q.evidence_sentence ?? null,
                          target_tags: q.target_tags,
                        })
                    )
                      .slice(0, 2)
                      .map((t) => (
                        <span
                          key={t}
                          className="px-1.5 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded shrink-0"
                        >
                          {getTagLabel(t)}
                        </span>
                      ))}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isMissingAns ? (
                      <div className="flex items-center gap-0.5 mr-1">
                        <span className="text-[10px] font-bold text-rose-700 mr-0.5">Chọn:</span>
                        {getChoicesForPart(q.part).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => handleQuickPickCorrectOption(idx, opt)}
                            className="w-5 h-5 text-[10px] font-bold rounded border border-rose-300 bg-white text-rose-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-600"
                            title={`Chọn đáp án ${opt}`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveQuestion(idx, -1)}
                      className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      title="Đưa lên"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === questions.length - 1}
                      onClick={() => handleMoveQuestion(idx, 1)}
                      className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      title="Đưa xuống"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenQuestionEditor(idx)}
                      className="p-1 text-slate-500 hover:text-blue-600"
                      title="Sửa câu này"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuestions((prev) => prev.filter((_, i) => i !== idx));
                        setEditingQuestionIdx(null);
                        setEditingDraft(null);
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      title="Bỏ câu này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        ) : null}
          </div>
        )}

        {/* Pre-flight Checklist nhanh trước khi lưu */}
        {questions.length > 0 ? (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              preflightStats.hasIssues
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {preflightStats.hasIssues ? (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>
                Pre-flight Checklist: <b>{preflightStats.total}</b> câu hỏi
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
              {preflightStats.missingAnswerCount > 0 ? (
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                  Thiếu đáp án đúng: {preflightStats.missingAnswerCount} câu
                </span>
              ) : (
                <span className="text-emerald-700">✓ Đủ đáp án</span>
              )}
              {preflightStats.invalidAudioCount > 0 ? (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                  Listening thiếu/lỗi link Audio: {preflightStats.invalidAudioCount} câu
                </span>
              ) : (
                <span className="text-emerald-700">✓ Audio hợp lệ</span>
              )}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div>
            {viewMode === 'edit' ? (
              <button
                type="button"
                disabled={questions.length === 0}
                onClick={() => setViewMode('preview')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-40"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Xem trước đề ({questions.length} câu)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Quay lại chỉnh sửa</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Hủy
            </button>
            {onSaveDraftAndPreview ? (
              <button
                type="button"
                disabled={saving || questions.length === 0}
                onClick={() => void handleSaveAssignmentSubmit({ openPreviewAfter: true })}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded-lg hover:bg-amber-200 disabled:opacity-40"
              >
                <FlaskConical className="w-4 h-4" />
                <span>Lưu nháp &amp; Mở link Học sinh</span>
              </button>
            ) : null}
            <button
              type="button"
              disabled={saving || questions.length === 0 || preflightStats.missingAnswerCount > 0}
              onClick={() => void handleSaveAssignmentSubmit()}
              title={
                preflightStats.missingAnswerCount > 0
                  ? `Cần chọn đáp án đúng cho ${preflightStats.missingAnswerCount} câu hỏi trước khi lưu/phát hành`
                  : undefined
              }
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40"
            >
              <Check className="w-4 h-4" />
              <span>
                {saving
                  ? editingAssignment
                    ? 'Đang lưu...'
                    : 'Đang tạo...'
                  : editingAssignment
                  ? 'Lưu thay đổi'
                  : 'Lưu Bản nháp'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Audio Mapping Preview Modal (Strict Number Matching) */}
      <Modal
        open={Boolean(audioMappingProposals)}
        onClose={() => {
          stopPreviewAudio3s();
          setAudioMappingProposals(null);
        }}
        title="Bảng Xem Trước Khớp Audio Theo Số Câu Gốc"
        subtitle="Kiểm tra kỹ từng file Audio khớp với đúng số câu TOEIC trước khi áp dụng (không khớp theo thứ tự mảng)"
        maxWidthClass="max-w-3xl"
      >
        {audioMappingProposals ? (
          <div className="space-y-4">
            <audio ref={previewAudioElRef} className="hidden" />
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-[380px] overflow-y-auto clean-scroll">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5">Câu hỏi</th>
                    <th className="px-3 py-2.5">File Audio sẽ gắn</th>
                    <th className="px-3 py-2.5">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audioMappingProposals.map((p, idx) => {
                    const isMatched = Boolean(p.selectedAssetUrl);
                    return (
                      <tr
                        key={p.questionIdx}
                        className={isMatched ? 'bg-white' : 'bg-amber-50/40'}
                      >
                        <td className="px-3 py-2.5 font-medium text-slate-800">
                          <div>
                            Câu {p.questionNumberKey ?? p.questionIdx + 1} · Part {p.part}
                          </div>
                          <div className="text-[11px] text-slate-400">{p.sourceLabel}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={p.selectedAssetUrl ?? ''}
                              onChange={(e) => {
                                const url = e.target.value || null;
                                const found = ghAssets.find((a) => a.downloadUrl === url);
                                setAudioMappingProposals((prev) =>
                                  prev
                                    ? prev.map((row, rIdx) =>
                                        rIdx === idx
                                          ? {
                                              ...row,
                                              selectedAssetUrl: url,
                                              selectedAssetName: found?.name ?? null,
                                              status: url ? 'matched' : 'unmatched',
                                              statusNote: url
                                                ? found
                                                  ? 'Đã chọn thủ công'
                                                  : 'Khớp chính xác'
                                                : `Chưa tìm thấy file khớp cho Câu ${row.questionNumberKey ?? row.questionIdx + 1}`,
                                            }
                                          : row
                                      )
                                    : prev
                                );
                              }}
                              className="flex-1 px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                            >
                              <option value="">-- Để trống (Không gắn) --</option>
                              {ghAssets.map((a) => (
                                <option key={a.downloadUrl} value={a.downloadUrl}>
                                  {a.name}
                                </option>
                              ))}
                            </select>
                            {p.selectedAssetUrl ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleTogglePreviewAudio3s(p.selectedAssetUrl!)
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border shrink-0 ${
                                  previewAudioUrl === p.selectedAssetUrl
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                }`}
                                title="Nghe thử 3 giây"
                              >
                                {previewAudioUrl === p.selectedAssetUrl ? (
                                  <>
                                    <Pause className="w-3 h-3" />
                                    <span>Dừng</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3" />
                                    <span>3s</span>
                                  </>
                                )}
                              </button>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              p.status === 'matched' && isMatched
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : isMatched
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {p.statusNote}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  stopPreviewAudio3s();
                  setAudioMappingProposals(null);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmAudioMapping}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Xác nhận gắn Audio</span>
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
      {smartImportOpen ? (
        <Suspense fallback={null}>
          <SmartBulkImportModal
            open={smartImportOpen}
            onClose={() => setSmartImportOpen(false)}
            domain="toeic"
            defaultTrack={track}
            defaultAudioBaseUrl={ghReleaseInput.trim() || undefined}
            onImportedToeic={(importedQuestions, mode) => {
              setFormError('');
              setQuestions((prev) => {
                const combined =
                  mode === 'replace' ? [...importedQuestions] : [...prev, ...importedQuestions];
                return track === 'ielts' || track === 'thptqg'
                  ? combined
                  : sortQuestionsByToeicPart(combined);
              });
            }}
          />
        </Suspense>
      ) : null}
    </Modal>
  );
};
