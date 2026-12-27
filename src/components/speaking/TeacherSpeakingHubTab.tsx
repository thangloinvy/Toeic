import { QuickParaphraseButton } from '../paraphrase/QuickParaphraseExtractorDrawer';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  FileAudio2,
  FilePlus2,
  Layers,
  Mic,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react';
import {
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  PROGRESS_STATUS_META,
  SPEAKING_NOTE_CATEGORY_META,
  SPEAKING_SOURCE_TYPE_LABELS,
  SPEAKING_TASK_MODE_LABELS,
  SpeakingNoteCategory,
  SpeakingPromptsPayload,
  SpeakingRubricScores,
  SpeakingSubmissionRecord,
  SpeakingTaskMode,
  SpeakingTaskRecord,
  SpeakingTaskStatus,
  SpeakingTimestampNote,
  SpeakingTrack,
  StudentRecord,
  isTestStudentAccount,
} from '../../types';
import {
  UpsertSpeakingTaskInput,
  speakingService,
} from '../../services/modules/speakingService';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import {
  BASE64_SPEAKING_BLOCK_MESSAGE,
  buildSpeakingZaloFeedbackMessage,
  computeIeltsSpeakingOverallBand,
  detectSpeakingSourceType,
  isBlockedSpeakingUrl,
  roundToHalfBand,
} from '../../utils/speakingMediaResolver';
import { GitHubAudioAssetPicker } from './GitHubAudioAssetPicker';
import { TimestampedAudioReviewer } from './TimestampedAudioReviewer';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { CopyStudentLinkButton } from '../teacher/shared/CopyStudentLinkButton';

interface TeacherSpeakingHubTabProps {
  teacherId: string;
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  initialSubmissionId?: string | null;
  onInitialSubmissionConsumed?: () => void;
  onGradingChanged?: () => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type SpeakingSubTab = 'grading' | 'tasks' | 'class_matrix';

export const TeacherSpeakingHubTab: React.FC<TeacherSpeakingHubTabProps> = ({
  teacherId,
  classes,
  classMembers,
  students,
  selectedClassId = 'all',
  selectedTrack = 'all',
  initialSubmissionId,
  onInitialSubmissionConsumed,
  onGradingChanged,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<SpeakingSubTab>('grading');
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<SpeakingTaskRecord[]>([]);
  const [submissions, setSubmissions] = useState<SpeakingSubmissionRecord[]>([]);

  // Inbox state
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'submitted_pending' | 'needs_redo' | 'completed'
  >('all');
  const [inboxQuery, setInboxQuery] = useState('');
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [activeAttemptNum, setActiveAttemptNum] = useState<number>(1);

  useEffect(() => {
    if (!initialSubmissionId) return;
    setSubTab('grading');
    setSelectedSubId(initialSubmissionId);
    onInitialSubmissionConsumed?.();
  }, [initialSubmissionId, onInitialSubmissionConsumed]);

  // Grading working copy
  const [draftNotes, setDraftNotes] = useState<SpeakingTimestampNote[]>([]);
  const localDrafts=useRef(new Map<string,{notes:SpeakingTimestampNote[],scores:SpeakingRubricScores,mode:'ielts'|'comm',feedback:string,upgrade:string,attempt:number}>());
  const hydratedDraftKey=useRef<string|null>(null);
  const [rubricScores, setRubricScores] = useState<SpeakingRubricScores>({});
  const [rubricMode, setRubricMode] = useState<'ielts' | 'comm'>('ielts');
  const [teacherFeedback, setTeacherFeedback] = useState('');
  const [modelUpgrade, setModelUpgrade] = useState('');
  const [savingGrade, setSavingGrade] = useState(false);
  const [pushingNoteId, setPushingNoteId] = useState<string | null>(null);

  // Class matrix task selector
  const [matrixTaskId, setMatrixTaskId] = useState<string>('');

  // Quick Zalo / External Link Attach Modal
  const [zaloModalOpen, setZaloModalOpen] = useState(false);
  const [zTaskId, setZTaskId] = useState('');
  const [zStudentId, setZStudentId] = useState('');
  const [zInputMode, setZInputMode] = useState<'github' | 'external'>('github');
  const [zUrl, setZUrl] = useState('');
  const [zScorePct, setZScorePct] = useState('');
  const [zScreenshotUrl, setZScreenshotUrl] = useState('');
  const [zStudentNote, setZStudentNote] = useState('');
  const [savingZalo, setSavingZalo] = useState(false);

  // Task Create/Edit Modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [tTitle, setTTitle] = useState('');
  const [tTrack, setTTrack] = useState<SpeakingTrack>('ielts');
  const [tMode, setTMode] = useState<SpeakingTaskMode>('ielts_part2');
  const [tStatus, setTStatus] = useState<SpeakingTaskStatus>('published');
  const [tTopic, setTTopic] = useState('');
  const [tCuePointsText, setTCuePointsText] = useState('');
  const [tQuestionsText, setTQuestionsText] = useState('');
  const [tPrepSec, setTPrepSec] = useState(60);
  const [tSpeakSec, setTSpeakSec] = useState(120);
  const [tModelAudioUrl, setTModelAudioUrl] = useState('');
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [tRefScript, setTRefScript] = useState('');
  const [tExternalUrl, setTExternalUrl] = useState('');
  const [tShowScriptBefore, setTShowScriptBefore] = useState(true);
  const [tVocabText, setTVocabText] = useState('');
  const [tTargetClasses, setTTargetClasses] = useState<string[]>([]);
  const [tDueAt, setTDueAt] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [deleteTaskTarget, setDeleteTaskTarget] =
    useState<SpeakingTaskRecord | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const data = await speakingService.fetchTeacherSpeakingWorkspace(teacherId);
      setTasks(data.tasks);
      setSubmissions(data.submissions);
      setMatrixTaskId((curr) => curr || data.tasks[0]?.id || '');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không tải được dữ liệu Speaking.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [teacherId, onNotify]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const studentMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const classStudentSet = useMemo(() => {
    if (selectedClassId === 'all') return null;
    return new Set(
      classMembers
        .filter((m) => m.class_id === selectedClassId)
        .map((m) => m.student_id)
    );
  }, [classMembers, selectedClassId]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        t.track !== selectedTrack
      ) {
        return false;
      }
      if (
        selectedClassId !== 'all' &&
        t.target_class_ids.length > 0 &&
        !t.target_class_ids.includes(selectedClassId)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, selectedClassId, selectedTrack]);

  const filteredSubmissions = useMemo(() => {
    const q = inboxQuery.trim().toLowerCase();
    return submissions.filter((s) => {
      const task = taskMap.get(s.task_id);
      const stu = studentMap.get(s.student_id);
      if (classStudentSet && !classStudentSet.has(s.student_id)) return false;
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        task &&
        task.track !== selectedTrack
      ) {
        return false;
      }
      if (statusFilter !== 'all' && s.workflow_status !== statusFilter) return false;
      if (q) {
        const hay = `${stu?.name ?? ''} ${task?.title ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    submissions,
    taskMap,
    studentMap,
    classStudentSet,
    selectedTrack,
    statusFilter,
    inboxQuery,
  ]);

  const activeSub = useMemo(
    () =>
      filteredSubmissions.find((s) => s.id === selectedSubId) ??
      submissions.find((s) => s.id === selectedSubId && (!classStudentSet || classStudentSet.has(s.student_id)) && (selectedTrack === 'all' || taskMap.get(s.task_id)?.track === selectedTrack)) ??
      filteredSubmissions[0] ??
      null,
    [filteredSubmissions, submissions, selectedSubId,classStudentSet,selectedTrack,taskMap]
  );

  const activeTask = activeSub ? taskMap.get(activeSub.task_id) ?? null : null;
  const activeStudent = activeSub ? studentMap.get(activeSub.student_id) ?? null : null;

  const draftKey=activeSub?`${activeSub.id}:${activeSub.updated_at}`:null;
  useEffect(()=>{if(draftKey && hydratedDraftKey.current===draftKey)localDrafts.current.set(draftKey,{notes:draftNotes,scores:rubricScores,mode:rubricMode,feedback:teacherFeedback,upgrade:modelUpgrade,attempt:activeAttemptNum});},[draftKey,draftNotes,rubricScores,rubricMode,teacherFeedback,modelUpgrade,activeAttemptNum]);
  // Hydrate the exact submission revision, preserving unsubmitted teacher notes in this session.
  useEffect(() => {
    hydratedDraftKey.current=draftKey;
    if (!activeSub || !draftKey) return;
    const cached=localDrafts.current.get(draftKey);
    if(cached){setDraftNotes(cached.notes);setRubricScores(cached.scores);setRubricMode(cached.mode);setTeacherFeedback(cached.feedback);setModelUpgrade(cached.upgrade);setActiveAttemptNum(cached.attempt);return;}
    setDraftNotes(activeSub.timestamp_notes ?? []);
    const attempts = activeSub.attempts ?? [];
    setActiveAttemptNum(
      attempts.length > 0 ? attempts[attempts.length - 1].attempt_number : 1
    );

    const task = taskMap.get(activeSub.task_id);
    const isIeltsTask =
      task?.task_mode === 'ielts_part1' ||
      task?.task_mode === 'ielts_part2' ||
      task?.task_mode === 'ielts_part3' ||
      task?.track === 'ielts';
    const sc = activeSub.rubric_scores ?? {};
    const hasCommScores =
      typeof sc.clarity === 'number' ||
      typeof sc.shadowing_match_pct === 'number';
    setRubricMode(hasCommScores && !isIeltsTask ? 'comm' : isIeltsTask ? 'ielts' : 'comm');
    setRubricScores({
      fluency_coherence: sc.fluency_coherence ?? 6.0,
      lexical_resource: sc.lexical_resource ?? 6.0,
      grammar_accuracy: sc.grammar_accuracy ?? 6.0,
      pronunciation: sc.pronunciation ?? 6.0,
      overall_band:
        sc.overall_band ??
        computeIeltsSpeakingOverallBand({
          fluency_coherence: sc.fluency_coherence ?? 6.0,
          lexical_resource: sc.lexical_resource ?? 6.0,
          grammar_accuracy: sc.grammar_accuracy ?? 6.0,
          pronunciation: sc.pronunciation ?? 6.0,
        }),
      clarity: sc.clarity ?? 8,
      intonation_linking: sc.intonation_linking ?? 8,
      natural_reflex: sc.natural_reflex ?? 8,
      shadowing_match_pct:
        sc.shadowing_match_pct ??
        attempts[attempts.length - 1]?.external_score_pct ??
        undefined,
    });
    setTeacherFeedback(activeSub.teacher_overall_feedback ?? '');
    setModelUpgrade(activeSub.model_answer_upgrade ?? '');
  }, [activeSub?.id, activeSub?.updated_at, taskMap]);

  const currentAttempt = useMemo(() => {
    if (!activeSub) return null;
    const list = activeSub.attempts ?? [];
    return (
      list.find((a) => a.attempt_number === activeAttemptNum) ??
      list[list.length - 1] ??
      null
    );
  }, [activeSub, activeAttemptNum]);

  const handleIeltsCriterionChange = (
    key: 'fluency_coherence' | 'lexical_resource' | 'grammar_accuracy' | 'pronunciation',
    val: number
  ) => {
    const clean = roundToHalfBand(Math.max(0, Math.min(9, val)));
    setRubricScores((prev) => {
      const next = { ...prev, [key]: clean };
      next.overall_band = computeIeltsSpeakingOverallBand(next);
      return next;
    });
  };

  const handleSaveGrade = async (outcome: 'completed' | 'needs_redo') => {
    if (!activeSub) return;
    setSavingGrade(true);
    try {
      const cleanScores: SpeakingRubricScores =
        rubricMode === 'ielts'
          ? {
              fluency_coherence: rubricScores.fluency_coherence,
              lexical_resource: rubricScores.lexical_resource,
              grammar_accuracy: rubricScores.grammar_accuracy,
              pronunciation: rubricScores.pronunciation,
              overall_band: rubricScores.overall_band,
            }
          : {
              clarity: rubricScores.clarity,
              intonation_linking: rubricScores.intonation_linking,
              natural_reflex: rubricScores.natural_reflex,
              shadowing_match_pct: rubricScores.shadowing_match_pct,
            };

      const updated = await speakingService.saveTeacherSpeakingGrading({
        submissionId: activeSub.id,
        timestampNotes: draftNotes,
        rubricScores: cleanScores,
        teacherOverallFeedback: teacherFeedback,
        modelAnswerUpgrade: modelUpgrade,
        outcome,
      });
      if(draftKey)localDrafts.current.delete(draftKey);
      setSubmissions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      const spPreview =
        teacherFeedback.trim() ||
        (draftNotes.length > 0
          ? `Thầy/cô đã ghi ${draftNotes.length} nhận xét mốc giây cho bài nói.`
          : 'Thầy/cô đã chấm điểm & gửi nhận xét Speaking.');
      void feedbackReceiptService
        .notifyStudentOfTeacherFeedback({
          studentId: updated.student_id,
          moduleType: 'speaking',
          sourceId: updated.id,
          containerId: updated.task_id,
          sectionKey: updated.id,
          title: activeTask?.title ?? 'Speaking & Shadowing',
          summaryPreview: spPreview,
          requiresRedo: outcome === 'needs_redo',
        })
        .catch(() => {});
      onGradingChanged?.();
      onNotify(
        outcome === 'completed'
          ? 'Đã lưu điểm & chốt hoàn thành Speaking!'
          : 'Đã lưu nhận xét mốc giây & yêu cầu học sinh thu âm lại (Redo).',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu kết quả chấm Speaking.',
        'error'
      );
    } finally {
      setSavingGrade(false);
    }
  };

  const handlePushNoteToVocab = async (note: SpeakingTimestampNote) => {
    if (!activeSub || !activeTask || !note.error_word_or_phrase) return;
    setPushingNoteId(note.id);
    try {
      const res = await speakingService.pushNoteToStudentFlashcard({
        teacherId,
        studentId: activeSub.student_id,
        submissionId: activeSub.id,
        noteId: note.id,
        word: note.error_word_or_phrase,
        phoneticOrFix: note.phonetic_or_fix ?? '',
        comment: note.comment,
        taskTitle: activeTask.title,
        currentNotes: draftNotes,
      });
      setDraftNotes(res.updatedSubmission.timestamp_notes);
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === res.updatedSubmission.id ? res.updatedSubmission : s
        )
      );
      onNotify(
        `Đã đẩy "${res.word}" vào Kho Từ vựng chung & Flashcard SRS của ${activeStudent?.name ?? 'học sinh'}!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Không thể đẩy từ vào Flashcard SRS.',
        'error'
      );
    } finally {
      setPushingNoteId(null);
    }
  };

  const handleCopyZaloFeedback = async () => {
    if (!activeSub || !activeTask) return;
    const text = buildSpeakingZaloFeedbackMessage({
      studentName: activeStudent?.name ?? 'Học sinh',
      taskTitle: activeTask.title,
      workflowStatus: activeSub.workflow_status,
      rubricScores,
      timestampNotes: draftNotes,
      teacherOverallFeedback: teacherFeedback,
      modelAnswerUpgrade: modelUpgrade,
    });
    try {
      await navigator.clipboard.writeText(text);
      onNotify(
        'Đã copy phiếu nhận xét theo mốc giây chuẩn Zalo! Bạn chỉ cần Ctrl/Cmd+V vào Zalo.',
        'success'
      );
    } catch {
      onNotify('Không copy được tự động, hãy kiểm tra quyền clipboard.', 'error');
    }
  };

  // ---------------- Quick Zalo Upload Helpers ----------------
  const openZaloModal = (presetTaskId?: string, presetStudentId?: string) => {
    setZTaskId(presetTaskId || filteredTasks[0]?.id || tasks[0]?.id || '');
    setZStudentId(
      presetStudentId ||
        students.find((s) => !isTestStudentAccount(s))?.id ||
        students[0]?.id ||
        ''
    );
    setZUrl('');
    setZScorePct('');
    setZScreenshotUrl('');
    setZStudentNote('');
    setZInputMode('github');
    setZaloModalOpen(true);
  };

  const handleSaveZaloAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zTaskId || !zStudentId || !zUrl.trim()) {
      onNotify('Chọn Đề bài, Học sinh và File/Link ghi âm trước khi lưu.', 'error');
      return;
    }
    if (isBlockedSpeakingUrl(zUrl) || isBlockedSpeakingUrl(zScreenshotUrl)) {
      onNotify(BASE64_SPEAKING_BLOCK_MESSAGE, 'error');
      return;
    }
    setSavingZalo(true);
    try {
      const saved = await speakingService.attachZaloOrExternalSubmission({
        taskId: zTaskId,
        studentId: zStudentId,
        recordingUrl: zUrl.trim(),
        sourceType: detectSpeakingSourceType(zUrl),
        externalScorePct: zScorePct.trim() ? Number(zScorePct) : null,
        resultScreenshotUrl: zScreenshotUrl.trim() || null,
        studentNote: zStudentNote.trim() || 'Giáo viên gắn từ file ghi âm Zalo',
      });
      setSubmissions((prev) => {
        const exists = prev.some((s) => s.id === saved.id);
        return exists
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [saved, ...prev];
      });
      setSelectedSubId(saved.id);
      setSubTab('grading');
      setZaloModalOpen(false);
      onNotify('Đã gắn bài nộp Zalo thành công — sẵn sàng chấm theo mốc giây!', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể gắn bài nộp Zalo.',
        'error'
      );
    } finally {
      setSavingZalo(false);
    }
  };

  // ---------------- Task Modal Helpers ----------------
  const openCreateTaskModal = () => {
    setEditingTaskId(null);
    setTTitle('');
    setTTrack(
      selectedTrack === 'ielts' ||
        selectedTrack === 'communication' ||
        selectedTrack === 'thptqg'
        ? selectedTrack
        : 'ielts'
    );
    setTMode('ielts_part2');
    setTStatus('published');
    setTTopic('');
    setTCuePointsText('');
    setTQuestionsText('');
    setTPrepSec(60);
    setTSpeakSec(120);
    setTModelAudioUrl('');
    setShowModelPicker(false);
    setTRefScript('');
    setTExternalUrl('');
    setTShowScriptBefore(true);
    setTVocabText('');
    setTTargetClasses(selectedClassId !== 'all' ? [selectedClassId] : []);
    setTDueAt('');
    setTaskModalOpen(true);
  };

  const openEditTaskModal = (task: SpeakingTaskRecord) => {
    setEditingTaskId(task.id);
    setTTitle(task.title);
    setTTrack(task.track);
    setTMode(task.task_mode);
    setTStatus(task.status);
    setTTopic(task.prompts?.topic ?? '');
    setTCuePointsText((task.prompts?.cue_points ?? []).join('\n'));
    setTQuestionsText((task.prompts?.questions ?? []).join('\n'));
    setTPrepSec(task.prep_seconds ?? 60);
    setTSpeakSec(task.speaking_seconds ?? 120);
    setTModelAudioUrl(task.model_audio_url ?? '');
    setShowModelPicker(false);
    setTRefScript(task.reference_script ?? '');
    setTExternalUrl(task.external_practice_tool_url ?? '');
    setTShowScriptBefore(task.show_script_before_submit);
    setTVocabText((task.target_vocab_phrases ?? []).join('\n'));
    setTTargetClasses(task.target_class_ids ?? []);
    setTDueAt(task.due_at ? task.due_at.slice(0, 16) : '');
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tTitle.trim()) {
      onNotify('Vui lòng nhập Tiêu đề bài Speaking.', 'error');
      return;
    }
    if (
      isBlockedSpeakingUrl(tModelAudioUrl) ||
      isBlockedSpeakingUrl(tExternalUrl)
    ) {
      onNotify(BASE64_SPEAKING_BLOCK_MESSAGE, 'error');
      return;
    }
    setSavingTask(true);
    try {
      const prompts: SpeakingPromptsPayload = {
        topic: tTopic.trim() || undefined,
        cue_points: tCuePointsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        questions: tQuestionsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const payload: UpsertSpeakingTaskInput = {
        id: editingTaskId ?? undefined,
        title: tTitle.trim(),
        track: tTrack,
        task_mode: tMode,
        status: tStatus,
        prompts,
        prep_seconds: Number(tPrepSec) || 0,
        speaking_seconds: Number(tSpeakSec) || 120,
        model_audio_url: tModelAudioUrl.trim() || null,
        reference_script: tRefScript.trim() || null,
        external_practice_tool_url: tExternalUrl.trim() || null,
        show_script_before_submit: tShowScriptBefore,
        target_vocab_phrases: tVocabText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        target_class_ids: tTargetClasses,
        assigned_student_ids: [],
        due_at: tDueAt ? new Date(tDueAt).toISOString() : null,
      };
      const saved = await speakingService.upsertTask(teacherId, payload);
      setTasks((prev) => {
        const exists = prev.some((t) => t.id === saved.id);
        return exists
          ? prev.map((t) => (t.id === saved.id ? saved : t))
          : [saved, ...prev];
      });
      setMatrixTaskId((curr) => curr || saved.id);
      setTaskModalOpen(false);
      onNotify(
        editingTaskId
          ? 'Đã cập nhật đề Speaking & Shadowing.'
          : 'Đã tạo đề Speaking & Shadowing mới.',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu đề Speaking.',
        'error'
      );
    } finally {
      setSavingTask(false);
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (!deleteTaskTarget) return;
    try {
      await speakingService.deleteTask(deleteTaskTarget.id);
      setTasks((prev) => prev.filter((t) => t.id !== deleteTaskTarget.id));
      setSubmissions((prev) =>
        prev.filter((s) => s.task_id !== deleteTaskTarget.id)
      );
      onNotify('Đã xóa đề Speaking.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khi xóa đề.', 'error');
    } finally {
      setDeleteTaskTarget(null);
    }
  };

  const matrixTask =
    filteredTasks.find((t) => t.id === matrixTaskId) ??
    filteredTasks[0] ??
    tasks[0] ??
    null;

  const matrixTargetStudents = useMemo(() => {
    const base = students.filter((s) => !isTestStudentAccount(s));
    const pool = base.length > 0 ? base : students;
    if (!matrixTask) return [];
    return pool.filter((s) => {
      if (classStudentSet && !classStudentSet.has(s.id)) return false;
      if (
        matrixTask.target_class_ids.length === 0 &&
        matrixTask.assigned_student_ids.length === 0
      ) {
        return true;
      }
      if (matrixTask.assigned_student_ids.includes(s.id)) return true;
      const sClasses = classMembers
        .filter((m) => m.student_id === s.id)
        .map((m) => m.class_id);
      return matrixTask.target_class_ids.some((cid) => sClasses.includes(cid));
    });
  }, [matrixTask, students, classMembers, classStudentSet]);

  const pendingCount = submissions.filter(
    (s) => s.workflow_status === 'submitted_pending'
  ).length;

  const selectedZaloStudent = studentMap.get(zStudentId) ?? null;

  return (
    <div className="space-y-5">
      {/* Header + Subtabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--fc-study-error)] text-white flex items-center justify-center shadow-sm">
            <Mic className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[var(--fc-ui-text)]">
              Speaking & Shadowing Hub · GitHub Releases + Gom file Zalo
            </h1>
            <p className="text-xs text-fc-muted">
              0 MB Supabase Storage · Nhận xét gắn mốc giây · 1-Click đẩy từ phát âm sai vào Flashcard SRS.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('grading')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'grading'
                ? 'bg-[var(--fc-study-primary)] text-white'
                : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
            }`}
          >
            <FileAudio2 className="w-3.5 h-3.5" />
            <span>Bàn chấm ({submissions.length})</span>
            {pendingCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-fc-mark text-fc-text font-extrabold">
                {pendingCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('class_matrix')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'class_matrix'
                ? 'bg-[var(--fc-study-primary)] text-white'
                : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Tiến độ lớp & Gom Zalo</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('tasks')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'tasks'
                ? 'bg-[var(--fc-study-primary)] text-white'
                : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Đề Speaking ({filteredTasks.length})</span>
          </button>

          <button
            type="button"
            onClick={() => openZaloModal()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--fc-study-pending)] text-white hover:opacity-90"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>+ Gắn file Zalo / Link ngoài</span>
          </button>

          <button
            type="button"
            onClick={openCreateTaskModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--fc-study-success)] text-white hover:bg-[var(--fc-study-success-ink)]"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>+ Tạo đề Speaking</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-fc-muted">
          Đang tải Trung tâm Speaking & Shadowing...
        </div>
      ) : null}

      {/* ===================== SUBTAB 1: GRADING DESK ===================== */}
      {!loading && subTab === 'grading' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Inbox */}
          <div className="lg:col-span-4 bg-white border border-[var(--fc-ui-divider)] rounded-2xl overflow-hidden shadow-sm">
            <div className="p-3.5 border-b border-fc-divider space-y-2.5 bg-[var(--fc-study-workspace)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={inboxQuery}
                  onChange={(e) => setInboxQuery(e.target.value)}
                  placeholder="Tìm tên học sinh hoặc bài Speaking..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', label: `Tất cả (${submissions.length})` },
                    { id: 'submitted_pending', label: `Chờ chấm (${pendingCount})` },
                    { id: 'needs_redo', label: 'Thu âm lại' },
                    { id: 'completed', label: 'Hoàn thành' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      statusFilter === f.id
                        ? 'bg-[var(--fc-study-primary)] text-white'
                        : 'bg-white border border-[var(--fc-ui-divider)] text-fc-muted hover:bg-fc-workspace'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-fc-divider max-h-[75vh] overflow-y-auto clean-scroll">
              {filteredSubmissions.length === 0 ? (
                <div className="p-6 text-center text-xs text-fc-muted space-y-2">
                  <div>Chưa có bài Speaking nào trong bộ lọc.</div>
                  <button
                    type="button"
                    onClick={() => openZaloModal()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold"
                  >
                    <UploadCloud className="w-3.5 h-3.5" /> Gắn file Zalo ngay
                  </button>
                </div>
              ) : (
                filteredSubmissions.map((sub) => {
                  const stu = studentMap.get(sub.student_id);
                  const task = taskMap.get(sub.task_id);
                  const statusMeta = PROGRESS_STATUS_META[sub.workflow_status];
                  const isActive = activeSub?.id === sub.id;
                  const latestAttempt =
                    sub.attempts[sub.attempts.length - 1] ?? null;

                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSelectedSubId(sub.id)}
                      className={`w-full text-left p-3.5 transition-colors ${
                        isActive ? 'bg-[var(--fc-study-selected)]/70' : 'hover:bg-[var(--fc-study-workspace)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--fc-ui-text)] truncate flex items-center gap-1.5">
                            <span className="truncate">{stu?.name ?? 'Học sinh'}</span>
                            {isTestStudentAccount(stu) ? (
                              <span className="px-1 py-0.5 rounded bg-fc-selected text-fc-pressed border border-fc-selected-border text-[9px] font-extrabold shrink-0">
                                TEST
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-fc-muted truncate mt-0.5">
                            {task?.title ?? 'Bài Speaking'}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-fc-workspace text-fc-text font-bold">
                          {sub.attempts.length} lượt nộp
                        </span>
                        {latestAttempt?.submitted_by === 'teacher_zalo_upload' ? (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold">
                            Từ Zalo
                          </span>
                        ) : null}
                        {typeof sub.rubric_scores?.overall_band === 'number' ? (
                          <span className="px-1.5 py-0.5 rounded bg-fc-selected text-[var(--fc-study-primary)] font-bold tabular-nums">
                            Band {sub.rubric_scores.overall_band.toFixed(1)}
                          </span>
                        ) : null}
                        <span className="text-fc-muted">
                          {sub.timestamp_notes.length} mốc giây
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Grading Workspace */}
          <div className="lg:col-span-8 space-y-4">
            {!activeSub || !activeTask ? (
              <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-fc-muted">
                Chọn 1 bài Speaking bên trái hoặc bấm "+ Gắn file Zalo / Link ngoài" để bắt đầu chấm theo mốc giây.
              </div>
            ) : (
              <>
                {/* Top Summary & Attempt Switcher */}
                <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[var(--fc-study-primary)] uppercase tracking-wide">
                        {SPEAKING_TASK_MODE_LABELS[activeTask.task_mode]}
                      </div>
                      <h2 className="text-base font-bold text-[var(--fc-ui-text)] mt-0.5">
                        {activeStudent?.name ?? 'Học sinh'} — {activeTask.title}
                      </h2>
                      {activeTask.prompts?.topic ? (
                        <p className="text-xs text-fc-muted mt-1">
                          Đề: {activeTask.prompts.topic}
                        </p>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        openZaloModal(activeTask.id, activeSub.student_id)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)] text-[11px] font-bold hover:bg-[var(--fc-study-pending-bg)]"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>Gắn thêm Lần thu mới</span>
                    </button>
                  </div>

                  <QuickParaphraseButton evidence={{
                    sourceModule: 'speaking', studentId: activeStudent?.id, target: modelUpgrade,
                    examRef: 'Bàn chấm Speaking', privateTerms: activeStudent?.name ? [activeStudent.name] : [],
                  }} />

                  {activeSub.attempts.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-fc-divider">
                      <span className="text-[11px] font-bold text-fc-muted mr-1">
                        Lịch sử lần nộp:
                      </span>
                      {activeSub.attempts.map((att) => (
                        <button
                          key={att.attempt_number}
                          type="button"
                          onClick={() => setActiveAttemptNum(att.attempt_number)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            activeAttemptNum === att.attempt_number
                              ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                              : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                          }`}
                        >
                          Lần {att.attempt_number} ·{' '}
                          {att.submitted_by === 'teacher_zalo_upload'
                            ? 'Zalo'
                            : 'HS nộp'}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Audio Reviewer + 1-Click SRS Push */}
                {currentAttempt ? (
                  <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 shadow-sm">
                    <TimestampedAudioReviewer
                      key={activeSub.id}
                      recordingUrl={currentAttempt.recording_url}
                      sourceType={currentAttempt.source_type}
                      externalScorePct={currentAttempt.external_score_pct}
                      resultScreenshotUrl={currentAttempt.result_screenshot_url}
                      attemptNumber={currentAttempt.attempt_number}
                      timestampNotes={draftNotes}
                      viewerRole="teacher"
                      onChangeNotes={setDraftNotes}
                      onPushNoteToVocab={handlePushNoteToVocab}
                      pushingNoteId={pushingNoteId}
                    />
                    <p className="mt-2 text-xs text-[var(--fc-study-muted)]">Nhận xét được gắn đúng lần thu. Nháp trong phiên này chỉ được gửi khi giáo viên chốt.</p>
                  </div>
                ) : null}

                {/* Rubric & Final Feedback */}
                <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
                      Chấm điểm Speaking & Xuất phiếu Zalo
                    </h3>
                    <div className="inline-flex rounded-lg border border-[var(--fc-ui-divider)] p-0.5 bg-[var(--fc-study-workspace)] text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setRubricMode('ielts')}
                        className={`px-2.5 py-1 rounded-md ${
                          rubricMode === 'ielts'
                            ? 'bg-[var(--fc-study-primary)] text-white'
                            : 'text-fc-muted'
                        }`}
                      >
                        IELTS Speaking (0–9.0)
                      </button>
                      <button
                        type="button"
                        onClick={() => setRubricMode('comm')}
                        className={`px-2.5 py-1 rounded-md ${
                          rubricMode === 'comm'
                            ? 'bg-[var(--fc-study-primary)] text-white'
                            : 'text-fc-muted'
                        }`}
                      >
                        Giao tiếp / Shadowing
                      </button>
                    </div>
                  </div>

                  {rubricMode === 'ielts' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      {(
                        [
                          { key: 'fluency_coherence', label: 'Fluency & Coh.' },
                          { key: 'lexical_resource', label: 'Lexical' },
                          { key: 'grammar_accuracy', label: 'Grammar' },
                          { key: 'pronunciation', label: 'Pronunciation' },
                        ] as const
                      ).map((item) => (
                        <div key={item.key}>
                          <label className="block text-[11px] font-bold text-fc-muted mb-1">
                            {item.label}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={9}
                            step={0.5}
                            value={rubricScores[item.key] ?? 6.0}
                            onChange={(e) =>
                              handleIeltsCriterionChange(
                                item.key,
                                Number(e.target.value)
                              )
                            }
                            className="w-full px-2.5 py-1.5 text-sm font-bold border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
                          />
                        </div>
                      ))}
                      <div>
                        <label className="block text-[11px] font-bold text-[var(--fc-study-primary)] mb-1">
                          Overall Band
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={9}
                          step={0.5}
                          value={rubricScores.overall_band ?? 6.0}
                          onChange={(e) =>
                            setRubricScores((p) => ({
                              ...p,
                              overall_band: roundToHalfBand(
                                Math.max(0, Math.min(9, Number(e.target.value)))
                              ),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-sm font-extrabold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] rounded-lg tabular-nums"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {(
                        [
                          { key: 'clarity', label: 'Độ rõ âm (0-10)', max: 10 },
                          {
                            key: 'intonation_linking',
                            label: 'Ngữ điệu / Nối âm (0-10)',
                            max: 10,
                          },
                          {
                            key: 'natural_reflex',
                            label: 'Phản xạ tự nhiên (0-10)',
                            max: 10,
                          },
                          {
                            key: 'shadowing_match_pct',
                            label: 'Shadowing Match (%)',
                            max: 100,
                          },
                        ] as const
                      ).map((item) => (
                        <div key={item.key}>
                          <label className="block text-[11px] font-bold text-fc-muted mb-1">
                            {item.label}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={item.max}
                            step={item.key === 'shadowing_match_pct' ? 1 : 0.5}
                            value={rubricScores[item.key] ?? ''}
                            onChange={(e) =>
                              setRubricScores((p) => ({
                                ...p,
                                [item.key]: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-sm font-bold border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-fc-text mb-1">
                        Nhận xét tổng quát của Giáo viên
                      </label>
                      <textarea
                        rows={3}
                        value={teacherFeedback}
                        onChange={(e) => setTeacherFeedback(e.target.value)}
                        placeholder="Tổng kết điểm mạnh & 2 điểm phát âm / phản xạ cần cải thiện ngay..."
                        className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-fc-text mb-1">
                        Câu trả lời nâng cấp tự nhiên (Model Answer Upgrade · Tùy chọn)
                      </label>
                      <textarea
                        rows={3}
                        value={modelUpgrade}
                        onChange={(e) => setModelUpgrade(e.target.value)}
                        placeholder="Gợi ý cách diễn đạt tự nhiên như người bản xứ / Band 7.5+..."
                        className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                      />
                    </div>
                  </div>

                  {/* Tag breakdown summary */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(Object.keys(SPEAKING_NOTE_CATEGORY_META) as SpeakingNoteCategory[]).map(
                      (cat) => {
                        const meta = SPEAKING_NOTE_CATEGORY_META[cat];
                        const count = draftNotes.filter(
                          (n) => n.category === cat
                        ).length;
                        return (
                          <span
                            key={cat}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                          >
                            {meta.shortLabel}: {count}
                          </span>
                        );
                      }
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-fc-divider">
                    <button
                      type="button"
                      onClick={() => void handleCopyZaloFeedback()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-fc-selected border border-fc-selected-border text-fc-pressed text-xs font-bold hover:bg-fc-selected"
                    >
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      <span>Copy phiếu nhận xét Zalo</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingGrade}
                        onClick={() => void handleSaveGrade('needs_redo')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-xs font-bold hover:bg-[var(--fc-study-pending-bg)] disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Yêu cầu Thu âm lại (Redo)</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingGrade}
                        onClick={() => void handleSaveGrade('completed')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] text-white text-xs font-bold hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Hoàn thành chấm</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* ===================== SUBTAB 2: CLASS MATRIX & QUICK ZALO ===================== */}
      {!loading && subTab === 'class_matrix' ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--fc-ui-text)]">
                Bảng Tiến độ Speaking 4 Trạng thái & Gom nhanh Voice Zalo
              </h2>
              <p className="text-xs text-fc-muted">
                Nếu học sinh gửi voice trực tiếp qua Zalo mà chưa nộp lên web, bấm "Gắn file Zalo" ngay trên dòng học sinh đó.
              </p>
            </div>
            <select
              value={matrixTask?.id ?? ''}
              onChange={(e) => setMatrixTaskId(e.target.value)}
              className="px-3 py-2 text-xs font-bold bg-white border border-[var(--fc-ui-divider)] rounded-xl min-w-[260px]"
            >
              {filteredTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({SPEAKING_TASK_MODE_LABELS[t.task_mode]})
                </option>
              ))}
            </select>
          </div>

          {!matrixTask ? (
            <div className="text-xs text-fc-muted text-center py-8">
              Chưa có đề Speaking nào. Bấm "+ Tạo đề Speaking" để bắt đầu.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--fc-ui-divider)] text-fc-muted text-left">
                    <th className="py-2.5 px-3 font-bold">Học sinh</th>
                    <th className="py-2.5 px-3 font-bold">Trạng thái</th>
                    <th className="py-2.5 px-3 font-bold">Lần nộp / Nguồn</th>
                    <th className="py-2.5 px-3 font-bold">Điểm / Band</th>
                    <th className="py-2.5 px-3 font-bold text-right">Thao tác nhanh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-fc-divider">
                  {matrixTargetStudents.map((stu) => {
                    const sub =
                      submissions.find(
                        (s) =>
                          s.task_id === matrixTask.id && s.student_id === stu.id
                      ) ?? null;
                    const status = sub?.workflow_status ?? 'not_started';
                    const meta = PROGRESS_STATUS_META[status];
                    const lastAtt = sub?.attempts[sub.attempts.length - 1];

                    return (
                      <tr key={stu.id} className="hover:bg-[var(--fc-study-workspace)]">
                        <td className="py-2.5 px-3 font-bold text-[var(--fc-ui-text)]">
                          {stu.name}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-fc-muted">
                          {sub ? (
                            <span>
                              {sub.attempts.length} lượt ·{' '}
                              {lastAtt
                                ? SPEAKING_SOURCE_TYPE_LABELS[lastAtt.source_type]
                                : ''}
                            </span>
                          ) : (
                            <span className="text-fc-muted">Chưa có bài</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[var(--fc-study-primary)] tabular-nums">
                          {typeof sub?.rubric_scores?.overall_band === 'number'
                            ? `Band ${sub.rubric_scores.overall_band.toFixed(1)}`
                            : typeof sub?.rubric_scores?.shadowing_match_pct ===
                                'number'
                              ? `${sub.rubric_scores.shadowing_match_pct}%`
                              : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right space-x-1.5">
                          {sub ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSubId(sub.id);
                                setSubTab('grading');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] font-bold hover:bg-[var(--fc-study-selected)]"
                            >
                              Chấm bài
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => openZaloModal(matrixTask.id, stu.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold hover:bg-fc-pending-bg"
                          >
                            <UploadCloud className="w-3 h-3" /> Gắn file Zalo
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* ===================== SUBTAB 3: SPEAKING TASKS ===================== */}
      {!loading && subTab === 'tasks' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTasks.map((task) => {
            const subCount = submissions.filter(
              (s) => s.task_id === task.id
            ).length;
            return (
              <div
                key={task.id}
                className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]">
                      {SPEAKING_TASK_MODE_LABELS[task.task_mode]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        task.status === 'published'
                          ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                          : task.status === 'draft'
                            ? 'bg-fc-workspace text-fc-muted'
                            : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                      }`}
                    >
                      {task.status === 'published'
                        ? 'Đang giao'
                        : task.status === 'draft'
                          ? 'Nháp'
                          : 'Lưu trữ'}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">{task.title}</h3>
                  {task.prompts?.topic ? (
                    <p className="text-xs text-fc-muted line-clamp-2">
                      {task.prompts.topic}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-fc-muted">
                    <span>Chuẩn bị {task.prep_seconds}s</span>
                    <span>· Nói {task.speaking_seconds}s</span>
                    {task.model_audio_url ? (
                      <span className="text-[var(--fc-study-primary)] font-semibold">
                        · Có Audio mẫu
                      </span>
                    ) : null}
                    <span>· {subCount} bài nộp</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fc-divider">
                  <CopyStudentLinkButton
                    target={{ kind: 'speaking_task', taskId: task.id }}
                    title={task.title}
                    dueAt={task.due_at}
                    isDraft={task.status !== 'published'}
                    showZaloInvite
                    variant="compact"
                    testId={`copy-speaking-link-${task.id}`}
                    onNotify={onNotify}
                  />
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => openEditTaskModal(task)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-fc-workspace text-fc-text text-xs font-bold hover:bg-fc-divider"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTaskTarget(task)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-xs font-bold hover:bg-[var(--fc-study-error-bg)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* ===================== QUICK ZALO / EXTERNAL ATTACH MODAL ===================== */}
      <Modal
        open={zaloModalOpen}
        onClose={() => setZaloModalOpen(false)}
        title="Gắn nhanh bài nộp Zalo / Link ngoài cho Học sinh"
        subtitle="Chọn file .m4a/.mp3 từ kho GitHub Releases (speaking-zalo) hoặc dán link Vocaroo / Drive / Web ngoài."
        maxWidthClass="max-w-3xl"
      >
        <form
          onSubmit={handleSaveZaloAttach}
          className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1 clean-scroll"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Bài Speaking / Shadowing *
              </label>
              <select
                required
                value={zTaskId}
                onChange={(e) => setZTaskId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-xl font-semibold"
              >
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Học sinh nộp bài *
              </label>
              <select
                required
                value={zStudentId}
                onChange={(e) => setZStudentId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-xl font-semibold"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--fc-ui-divider)] p-0.5 bg-fc-workspace text-xs font-bold">
            <button
              type="button"
              onClick={() => setZInputMode('github')}
              className={`px-3 py-1.5 rounded-lg ${
                zInputMode === 'github'
                  ? 'bg-white text-[var(--fc-study-primary)] shadow-sm'
                  : 'text-fc-muted'
              }`}
            >
              1. Chọn từ kho GitHub Releases (speaking-zalo)
            </button>
            <button
              type="button"
              onClick={() => setZInputMode('external')}
              className={`px-3 py-1.5 rounded-lg ${
                zInputMode === 'external'
                  ? 'bg-white text-[var(--fc-study-primary)] shadow-sm'
                  : 'text-fc-muted'
              }`}
            >
              2. Dán link Vocaroo / Drive / Web ngoài
            </button>
          </div>

          {zInputMode === 'github' ? (
            <GitHubAudioAssetPicker
              preferredTag="speaking-zalo"
              studentName={selectedZaloStudent?.name}
              selectedUrl={zUrl}
              onSelectAsset={(asset) => setZUrl(asset.downloadUrl)}
              onNotify={onNotify}
            />
          ) : null}

          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Đường dẫn file ghi âm / Link kết quả *
            </label>
            <input
              type="url"
              required
              value={zUrl}
              onChange={(e) => setZUrl(e.target.value)}
              placeholder="https://github.com/.../releases/download/speaking-zalo/minh-anh.m4a"
              className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
            />
            {zUrl.trim() && !isBlockedSpeakingUrl(zUrl) ? (
              <div className="text-[11px] text-[var(--fc-study-primary)] mt-1 flex items-center gap-1 font-semibold">
                <Sparkles className="w-3 h-3" /> Nhận diện nguồn:{' '}
                {SPEAKING_SOURCE_TYPE_LABELS[detectSpeakingSourceType(zUrl)]}
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Điểm Web Shadowing (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={zScorePct}
                onChange={(e) => setZScorePct(e.target.value)}
                placeholder="VD: 84"
                className="w-full px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-fc-text mb-1">
                Link ảnh chụp kết quả (tùy chọn, không Base64)
              </label>
              <input
                type="url"
                value={zScreenshotUrl}
                onChange={(e) => setZScreenshotUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Ghi chú ngắn (tùy chọn)
            </label>
            <input
              type="text"
              value={zStudentNote}
              onChange={(e) => setZStudentNote(e.target.value)}
              placeholder="VD: HS gửi file Zalo lúc 20:15"
              className="w-full px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-fc-divider">
            <button
              type="button"
              onClick={() => setZaloModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-bold text-fc-muted"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingZalo}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-pending)] text-white text-xs font-bold hover:bg-fc-pending disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{savingZalo ? 'Đang gắn...' : 'Gắn bài & Chấm ngay'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* ===================== CREATE / EDIT SPEAKING TASK MODAL ===================== */}
      <Modal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={
          editingTaskId
            ? 'Chỉnh sửa Đề Speaking & Shadowing'
            : 'Tạo Đề Speaking & Shadowing Mới'
        }
        subtitle="Audio mẫu lấy trực tiếp từ GitHub Releases (tag shadowing-models) hoặc URL ngoài — tuyệt đối 0 MB Storage."
        maxWidthClass="max-w-3xl"
      >
        <form
          onSubmit={handleSaveTask}
          className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1 clean-scroll"
        >
          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Tiêu đề bài Speaking *
            </label>
            <input
              type="text"
              required
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              placeholder="VD: IELTS Part 2 · Describe a useful skill"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-xl"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Chương trình
              </label>
              <select
                value={tTrack}
                onChange={(e) => setTTrack(e.target.value as SpeakingTrack)}
                className="w-full px-2.5 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl bg-white"
              >
                <option value="ielts">IELTS</option>
                <option value="communication">Giao tiếp</option>
                <option value="thptqg">THPT Quốc gia</option>
                <option value="general">Tổng hợp</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Chế độ luyện
              </label>
              <select
                value={tMode}
                onChange={(e) => {
                  const m = e.target.value as SpeakingTaskMode;
                  setTMode(m);
                  if (m === 'ielts_part2') {
                    setTPrepSec(60);
                    setTSpeakSec(120);
                  } else if (m === 'fluency_432') {
                    setTPrepSec(30);
                    setTSpeakSec(240);
                  }
                }}
                className="w-full px-2.5 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl bg-white"
              >
                {(
                  Object.keys(SPEAKING_TASK_MODE_LABELS) as SpeakingTaskMode[]
                ).map((m) => (
                  <option key={m} value={m}>
                    {SPEAKING_TASK_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Chuẩn bị (giây)
              </label>
              <input
                type="number"
                min={0}
                value={tPrepSec}
                onChange={(e) => setTPrepSec(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Thời gian nói (giây)
              </label>
              <input
                type="number"
                min={10}
                value={tSpeakSec}
                onChange={(e) => setTSpeakSec(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Chủ đề chính / Tình huống Cue Card
            </label>
            <textarea
              rows={2}
              value={tTopic}
              onChange={(e) => setTTopic(e.target.value)}
              placeholder="VD: Describe a skill you learned from a family member..."
              className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                4 Gợi ý Cue Card (mỗi dòng 1 ý)
              </label>
              <textarea
                rows={3}
                value={tCuePointsText}
                onChange={(e) => setTCuePointsText(e.target.value)}
                placeholder={'What the skill is\nWho taught you...\nWhy it is helpful...'}
                className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Danh sách câu hỏi Part 1 / Part 3 (mỗi dòng 1 câu)
              </label>
              <textarea
                rows={3}
                value={tQuestionsText}
                onChange={(e) => setTQuestionsText(e.target.value)}
                placeholder={'1. Do you prefer...\n2. How has this changed...'}
                className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
          </div>

          {/* Model Audio URL + GitHub Releases Picker */}
          <div className="space-y-2 p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-fc-text">
                Link Audio mẫu (Shadowing / Native Model)
              </label>
              <button
                type="button"
                onClick={() => setShowModelPicker((v) => !v)}
                className="text-xs font-bold text-[var(--fc-study-primary)] hover:underline"
              >
                {showModelPicker
                  ? 'Ẩn kho GitHub Releases'
                  : 'Chọn từ GitHub Releases (shadowing-models)'}
              </button>
            </div>
            <input
              type="url"
              value={tModelAudioUrl}
              onChange={(e) => setTModelAudioUrl(e.target.value)}
              placeholder="https://github.com/.../releases/download/shadowing-models/sample.mp3"
              className="w-full px-3 py-2 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-xl"
            />
            {showModelPicker ? (
              <GitHubAudioAssetPicker
                preferredTag="shadowing-models"
                selectedUrl={tModelAudioUrl}
                onSelectAsset={(asset) => setTModelAudioUrl(asset.downloadUrl)}
                onNotify={onNotify}
              />
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Link công cụ Shadowing miễn phí bên ngoài (Elsa / YouGlish / SpeechAce...)
              </label>
              <input
                type="url"
                value={tExternalUrl}
                onChange={(e) => setTExternalUrl(e.target.value)}
                placeholder="https://youglish.com/..."
                className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-fc-text mb-1">
                  Hạn nộp
                </label>
                <input
                  type="datetime-local"
                  value={tDueAt}
                  onChange={(e) => setTDueAt(e.target.value)}
                  className="w-full px-2 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-fc-text mb-1">
                  Trạng thái
                </label>
                <select
                  value={tStatus}
                  onChange={(e) => setTStatus(e.target.value as SpeakingTaskStatus)}
                  className="w-full px-2 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl bg-white"
                >
                  <option value="published">Đang giao</option>
                  <option value="draft">Nháp</option>
                  <option value="archived">Lưu trữ</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Reference Script (có thể đánh dấu trọng âm / nối âm `‿`)
              </label>
              <textarea
                rows={3}
                value={tRefScript}
                onChange={(e) => setTRefScript(e.target.value)}
                placeholder="WELL, I‿d HAVE to SAY that..."
                className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-fc-text mt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tShowScriptBefore}
                  onChange={(e) => setTShowScriptBefore(e.target.checked)}
                />
                <span>Hiện Script ngay trước khi học sinh nộp bài</span>
              </label>
            </div>
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Cụm từ / Idioms gợi ý (mỗi dòng 1 cụm)
              </label>
              <textarea
                rows={3}
                value={tVocabText}
                onChange={(e) => setTVocabText(e.target.value)}
                placeholder={'in the long run\nrecharge my batteries'}
                className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
              />
            </div>
          </div>

          {classes.length > 0 ? (
            <div>
              <label className="block text-xs font-bold text-fc-text mb-1">
                Giao cho Lớp (bỏ trống = toàn bộ học sinh phù hợp)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {classes
                  .filter((c) => !c.is_archived)
                  .map((c) => {
                    const checked = tTargetClasses.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setTTargetClasses((prev) =>
                            checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                          checked
                            ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                            : 'bg-white text-fc-text border-[var(--fc-ui-divider)]'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-fc-divider">
            <button
              type="button"
              onClick={() => setTaskModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] text-xs font-bold text-fc-muted"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingTask}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] text-white text-xs font-bold hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTask ? 'Đang lưu...' : 'Lưu đề Speaking'}</span>
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTaskTarget)}
        onCancel={() => setDeleteTaskTarget(null)}
        onConfirm={() => void handleConfirmDeleteTask()}
        title="Xóa đề Speaking này?"
        message={`Đề "${deleteTaskTarget?.title ?? ''}" và toàn bộ bài nộp / mốc giây của đề này sẽ bị xóa. Hành động không thể hoàn tác.`}
        confirmLabel="Xóa đề"
        variant="danger"
      />
    </div>
  );
};
