import '../teacher/teacherContextWorkbench.css';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  CheckSquare,
  Edit3,
  Eye,
  FileText,
  Maximize2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Square,
  Target,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import {
  AssignmentTrack,
  CEFR_LEVELS,
  CefrLevel,
  ClassMemberRecord,
  ClassRecord,
  DEFAULT_ENABLED_MODES,
  DEFAULT_PACER_CONFIG,
  SPEED_READING_MODE_META,
  SpeedReadingComprehensionQuestion,
  SpeedReadingEnabledModes,
  SpeedReadingAttemptRecord,
  SpeedReadingModeId,
  SpeedReadingPacerConfig,
  SpeedReadingPacerMode,
  SpeedReadingScanItem,
  SpeedReadingTaskRecord,
  SpeedReadingTaskStatus,
  SpeedReadingTrack,
  StudentRecord,
  TRACK_META,
  getClassColorOption,
  isTestStudentAccount,
} from '../../types';
import { speedReadingService } from '../../services/modules/speedReadingService';
import {
  CEFR_PACER_BENCHMARKS,
  computeSuggestedWpmFromSamples,
  countEnglishWords,
  getActiveSequence,
  parseSpeedReadingQuickImport,
  splitIntoSentences,
} from '../../utils/speedReadingEngine';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { ClassroomProjectorModal } from './ClassroomProjectorModal';
import { CopyStudentLinkButton } from '../teacher/shared/CopyStudentLinkButton';
import { buildStudentAssignmentLink } from '../../utils/studentAssignmentLinks';
import { evaluateSpeedReadingDelivery } from '../../utils/speedReadingDelivery';

interface TeacherSpeedReadingTabProps {
  teacherId: string;
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  students: StudentRecord[];
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const QUICK_IMPORT_TEMPLATE = `Title: The Rise of Remote Collaboration
Topic: Workplace Technology
Level: B2
Track: ielts

=== PASSAGE ===
Remote collaboration tools have transformed how global teams communicate across time zones. Instead of waiting days for email replies, engineers can now resolve design conflicts within minutes using shared whiteboards.

However, researchers warn that constant notifications reduce deep focus time by nearly thirty percent. Forward-thinking companies therefore schedule quiet morning blocks during which non-urgent messages are paused.

=== QUIZ ===
1. What is the main benefit of shared whiteboards mentioned in paragraph 1?
A. They replace all meetings permanently.
B. They help global teams solve design conflicts much faster.
C. They eliminate time zone differences.
D. They automatically write engineering reports.
Answer: B
Explanation: Đoạn 1 nêu kỹ sư giải quyết xung đột thiết kế chỉ trong vài phút nhờ bảng trắng dùng chung.

2. Why do some companies introduce quiet morning blocks?
A. To save internet bandwidth.
B. To protect employees' deep focus time from frequent notifications.
C. To shorten total working hours.
D. To encourage employees to answer more emails.
Answer: B
Explanation: Đoạn 2 chỉ ra thông báo liên tục làm giảm 30% sự tập trung sâu.

=== SCAN ===
1. Tìm câu nêu tỷ lệ phần trăm thời gian tập trung sâu bị sụt giảm vì thông báo. [20s] -> "nearly thirty percent" | Câu 3 đề cập nearly thirty percent.
2. Tìm câu giải thích cách các công ty tiên phong giữ sự yên tĩnh buổi sáng. [20s] -> Sentence 4 | Câu cuối nêu quiet morning blocks.`;

export const TeacherSpeedReadingTab: React.FC<TeacherSpeedReadingTabProps> = ({
  teacherId,
  classes,
  classMembers,
  students,
  selectedClassId = 'all',
  selectedTrack = 'all',
  onNotify,
}) => {
  const [tasks, setTasks] = useState<SpeedReadingTaskRecord[]>([]);
  const [attempts, setAttempts] = useState<SpeedReadingAttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [attemptsLoadError, setAttemptsLoadError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'tasks' | 'student_results'>('tasks');
  const [studentResultsQuery, setStudentResultsQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Active Projector / Delete / Delivery / Results state
  const [projectorTask, setProjectorTask] = useState<SpeedReadingTaskRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SpeedReadingTaskRecord | null>(null);
  const [deliveryTask, setDeliveryTask] = useState<SpeedReadingTaskRecord | null>(null);
  const [resultsTask, setResultsTask] = useState<SpeedReadingTaskRecord | null>(null);
  const [zeroRecipientConfirmOpen, setZeroRecipientConfirmOpen] = useState(false);

  // Manual backfill / edit attempt state inside Results modal
  const [attemptFormOpen, setAttemptFormOpen] = useState(false);
  const [editingAttemptId, setEditingAttemptId] = useState<string | null>(null);
  const [attStudentId, setAttStudentId] = useState('');
  const [attContext, setAttContext] = useState<'homework' | 'self_practice'>('homework');
  const [attReadingSec, setAttReadingSec] = useState('');
  const [attWpm, setAttWpm] = useState('');
  const [attPacerWpm, setAttPacerWpm] = useState('');
  const [attCompCorrect, setAttCompCorrect] = useState('0');
  const [attCompTotal, setAttCompTotal] = useState('0');
  const [attScanCorrect, setAttScanCorrect] = useState('0');
  const [attScanTotal, setAttScanTotal] = useState('0');
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [deleteAttemptTarget, setDeleteAttemptTarget] = useState<SpeedReadingAttemptRecord | null>(null);

  const openNewAttemptForm = (task: SpeedReadingTaskRecord) => {
    setEditingAttemptId(null);
    setAttStudentId(realStudents[0]?.id ?? students[0]?.id ?? '');
    setAttContext('homework');
    setAttReadingSec('');
    setAttWpm('');
    setAttPacerWpm('');
    setAttCompCorrect('0');
    setAttCompTotal(String(task.comprehension_questions.length));
    setAttScanCorrect('0');
    setAttScanTotal(String(task.scan_items.length));
    setAttemptFormOpen(true);
  };

  const openEditAttemptForm = (att: SpeedReadingAttemptRecord, task: SpeedReadingTaskRecord) => {
    setEditingAttemptId(att.id);
    setAttStudentId(att.student_id);
    setAttContext(att.attempt_context === 'self_practice' ? 'self_practice' : 'homework');
    setAttReadingSec(
      typeof att.reading_seconds === 'number' && att.reading_seconds > 0
        ? String(att.reading_seconds)
        : ''
    );
    setAttWpm(
      typeof att.wpm_score === 'number' && att.wpm_score > 0
        ? String(att.wpm_score)
        : ''
    );
    setAttPacerWpm(
      typeof att.pacer_max_wpm === 'number' && att.pacer_max_wpm > 0
        ? String(att.pacer_max_wpm)
        : ''
    );
    setAttCompCorrect(String(att.comprehension_correct ?? 0));
    setAttCompTotal(String(att.comprehension_total ?? task.comprehension_questions.length));
    setAttScanCorrect(String(att.scan_correct ?? 0));
    setAttScanTotal(String(att.scan_total ?? task.scan_items.length));
    setAttemptFormOpen(true);
  };

  const handleSaveManualAttempt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resultsTask || !attStudentId) {
      onNotify('Vui lòng chọn học sinh.', 'error');
      return;
    }
    const secNum = Number(attReadingSec);
    const wpmNum = Number(attWpm);
    const pacerNum = Number(attPacerWpm);
    const hasSec = Number.isFinite(secNum) && secNum > 0;
    const hasWpm = Number.isFinite(wpmNum) && wpmNum > 0;

    if (!hasSec && !hasWpm && !(Number.isFinite(pacerNum) && pacerNum > 0)) {
      onNotify('Vui lòng nhập Thời gian đọc (giây), WPM thực tế hoặc tốc độ Pacer.', 'error');
      return;
    }

    const wc = resultsTask.word_count > 0 ? resultsTask.word_count : countEnglishWords(resultsTask.passage_text);
    const computedWpm = hasWpm
      ? Math.round(wpmNum)
      : hasSec && wc > 0
      ? Math.max(1, Math.round((wc / secNum) * 60))
      : null;
    const computedSec = hasSec
      ? Number(secNum.toFixed(2))
      : hasWpm && wc > 0
      ? Number(((wc / wpmNum) * 60).toFixed(2))
      : null;

    setSavingAttempt(true);
    try {
      const saved = await speedReadingService.upsertTeacherAttempt(teacherId, {
        id: editingAttemptId ?? undefined,
        task_id: resultsTask.id,
        student_id: attStudentId,
        task_title: resultsTask.title,
        attempt_context: attContext,
        reading_seconds: computedSec,
        wpm_score: computedWpm,
        pacer_max_wpm: Number.isFinite(pacerNum) && pacerNum > 0 ? Math.round(pacerNum) : null,
        comprehension_correct: Number(attCompCorrect) || 0,
        comprehension_total: Number(attCompTotal) || 0,
        scan_correct: Number(attScanCorrect) || 0,
        scan_total: Number(attScanTotal) || 0,
      });
      setAttempts((prev) =>
        editingAttemptId
          ? prev.map((a) => (a.id === saved.id ? saved : a))
          : [saved, ...prev]
      );
      setAttemptFormOpen(false);
      setEditingAttemptId(null);
      onNotify(
        editingAttemptId
          ? 'Đã cập nhật chỉ số Đọc nhanh cho học sinh!'
          : 'Đã ghi bù kết quả Đọc nhanh cho học sinh!',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu chỉ số Đọc nhanh.',
        'error'
      );
    } finally {
      setSavingAttempt(false);
    }
  };

  const handleConfirmDeleteAttempt = async () => {
    if (!deleteAttemptTarget) return;
    try {
      await speedReadingService.deleteTeacherAttempt(deleteAttemptTarget.id);
      setAttempts((prev) => prev.filter((a) => a.id !== deleteAttemptTarget.id));
      setDeleteAttemptTarget(null);
      onNotify('Đã xóa lượt nộp Đọc nhanh.', 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể xóa lượt nộp.',
        'error'
      );
    }
  };

  // Composer Modal state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>('B1');
  const [track, setTrack] = useState<SpeedReadingTrack>('general');
  const [status, setStatus] = useState<SpeedReadingTaskStatus>('published');
  const [passageText, setPassageText] = useState('');
  const [enabledModes, setEnabledModes] = useState<SpeedReadingEnabledModes>({
    ...DEFAULT_ENABLED_MODES,
  });
  const [pacerConfig, setPacerConfig] = useState<SpeedReadingPacerConfig>({
    ...DEFAULT_PACER_CONFIG,
  });
  const [quizList, setQuizList] = useState<SpeedReadingComprehensionQuestion[]>([]);
  const [scanList, setScanList] = useState<SpeedReadingScanItem[]>([]);
  const [targetClassIds, setTargetClassIds] = useState<string[]>([]);
  const [assignedStudentIds, setAssignedStudentIds] = useState<string[]>([]);
  const [allowSelfPractice, setAllowSelfPractice] = useState(true);
  const [dueAt, setDueAt] = useState('');
  const [saving, setSaving] = useState(false);

  // Quick Import panel state
  const [quickImportOpen, setQuickImportOpen] = useState(false);
  const [quickImportRaw, setQuickImportRaw] = useState('');
  const [appendQuickQuestions, setAppendQuickQuestions] = useState(false);
  const [activeScanPickerIdx, setActiveScanPickerIdx] = useState<number>(0);

  const quickImportPreview = useMemo(
    () => (quickImportRaw.trim() ? parseSpeedReadingQuickImport(quickImportRaw) : null),
    [quickImportRaw]
  );

  const [readingWpmSamples, setReadingWpmSamples] = useState<{
    loaded: boolean;
    readingRows: Array<{
      student_id: string;
      reading_wpm: number;
      reading_duration_seconds?: number;
      book_title?: string;
      section_title?: string;
      recorded_at?: string;
    }>;
  }>({ loaded: false, readingRows: [] });

  useEffect(() => {
    if ((!composerOpen && activeView !== 'student_results') || readingWpmSamples.loaded) return;
    let active = true;
    void speedReadingService
      .fetchTeacherReadingWpmSamples(teacherId)
      .catch(() => [])
      .then((readingRows) => {
        if (!active) return;
        setReadingWpmSamples({ loaded: true, readingRows });
      });
    return () => {
      active = false;
    };
  }, [composerOpen, activeView, teacherId, readingWpmSamples.loaded]);

  const speedWpmRows = useMemo(
    () =>
      attempts
        .filter(
          (a) =>
            Boolean(a.student_id) &&
            typeof a.wpm_score === 'number' &&
            a.wpm_score >= 40 &&
            a.wpm_score <= 500
        )
        .map((a) => ({ student_id: a.student_id, wpm_score: a.wpm_score as number })),
    [attempts]
  );

  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const attemptsByTaskId = useMemo(() => {
    const map = new Map<string, SpeedReadingAttemptRecord[]>();
    for (const att of attempts) {
      const list = map.get(att.task_id) ?? [];
      list.push(att);
      map.set(att.task_id, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    return map;
  }, [attempts]);

  const recipientStudentIds = useMemo(() => {
    const ids = new Set<string>(assignedStudentIds);
    for (const cid of targetClassIds) {
      for (const m of classMembers) {
        if (m.class_id === cid) ids.add(m.student_id);
      }
    }
    return ids;
  }, [assignedStudentIds, classMembers, targetClassIds]);

  const suggestedPacerWpm = useMemo(() => {
    const matchStudent = (sid: string) =>
      recipientStudentIds.size === 0 ? false : recipientStudentIds.has(sid);
    return computeSuggestedWpmFromSamples({
      speedReadingWpms: speedWpmRows
        .filter((r) => matchStudent(r.student_id))
        .map((r) => r.wpm_score),
      extensiveReadingWpms: readingWpmSamples.readingRows
        .filter((r) => matchStudent(r.student_id))
        .map((r) => r.reading_wpm),
      cefrLevel,
    });
  }, [cefrLevel, recipientStudentIds, readingWpmSamples.readingRows, speedWpmRows]);

  const effectivePacerMode: SpeedReadingPacerMode =
    pacerConfig.pacer_mode ?? 'manual';

  const loadTasks = async () => {
    setLoading(true);
    setAttemptsLoadError(null);
    try {
      const [tasksRes, attemptsRes, readingRes] = await Promise.allSettled([
        speedReadingService.fetchTeacherTasks(teacherId),
        speedReadingService.fetchTeacherAttempts(),
        speedReadingService.fetchTeacherReadingWpmSamples(teacherId),
      ]);
      if (tasksRes.status === 'fulfilled') {
        setTasks(tasksRes.value);
      } else {
        onNotify(
          tasksRes.reason instanceof Error
            ? tasksRes.reason.message
            : 'Không thể tải danh sách bài Đọc nhanh.',
          'error'
        );
      }
      if (attemptsRes.status === 'fulfilled') {
        setAttempts(attemptsRes.value);
        setAttemptsLoadError(null);
      } else {
        const msg =
          attemptsRes.reason instanceof Error
            ? attemptsRes.reason.message
            : 'Không thể tải dữ liệu tốc độ đọc của học sinh.';
        setAttemptsLoadError(msg);
        onNotify(msg, 'error');
      }
      if (readingRes.status === 'fulfilled') {
        setReadingWpmSamples({ loaded: true, readingRows: readingRes.value });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTasks();
  }, [teacherId]);

  const realStudents = useMemo(
    () => students.filter((s) => !isTestStudentAccount(s)),
    [students]
  );

  const selectedClassMemberIds = useMemo(() => {
    if (selectedClassId === 'all') return null;
    return new Set(
      classMembers
        .filter((m) => m.class_id === selectedClassId)
        .map((m) => m.student_id)
    );
  }, [classMembers, selectedClassId]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        t.track !== selectedTrack
      ) {
        return false;
      }
      if (selectedClassId !== 'all' && selectedClassMemberIds) {
        const hitClass = t.target_class_ids.includes(selectedClassId);
        const hitStu = t.assigned_student_ids.some((sid) =>
          selectedClassMemberIds.has(sid)
        );
        const isGlobal =
          t.target_class_ids.length === 0 && t.assigned_student_ids.length === 0;
        if (!hitClass && !hitStu && !isGlobal) return false;
      }
      if (q) {
        const hay = `${t.title} ${t.topic} ${t.cefr_level}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, selectedTrack, selectedClassId, selectedClassMemberIds, searchQuery]);

  const openCreateComposer = () => {
    setEditingId(null);
    setTitle('');
    setTopic('');
    setCefrLevel('B1');
    setTrack(
      selectedTrack !== 'all' && selectedTrack !== 'speed_reading'
        ? selectedTrack
        : 'general'
    );
    setStatus('published');
    setPassageText('');
    setEnabledModes({ ...DEFAULT_ENABLED_MODES });
    setPacerConfig({
      ...DEFAULT_PACER_CONFIG,
      ...CEFR_PACER_BENCHMARKS.B1,
      pacer_mode: 'auto',
    });
    setQuizList([]);
    setScanList([]);
    setTargetClassIds(selectedClassId !== 'all' ? [selectedClassId] : []);
    setAssignedStudentIds([]);
    setAllowSelfPractice(true);
    setDueAt('');
    setQuickImportOpen(false);
    setComposerOpen(true);
  };

  const openEditComposer = (task: SpeedReadingTaskRecord) => {
    setEditingId(task.id);
    setTitle(task.title);
    setTopic(task.topic);
    setCefrLevel(task.cefr_level);
    setTrack(task.track);
    setStatus(task.status);
    setPassageText(task.passage_text);
    setEnabledModes({ ...task.enabled_modes });
    setPacerConfig({
      ...task.pacer_config,
      pacer_mode: task.pacer_config?.pacer_mode ?? 'manual',
    });
    setQuizList([...task.comprehension_questions]);
    setScanList([...task.scan_items]);
    setTargetClassIds([...task.target_class_ids]);
    setAssignedStudentIds([...task.assigned_student_ids]);
    setAllowSelfPractice(task.allow_self_practice);
    setDueAt(task.due_at ? task.due_at.slice(0, 16) : '');
    setQuickImportOpen(false);
    setComposerOpen(true);
  };

  const toggleMode = (mode: SpeedReadingModeId) => {
    setEnabledModes((prev) => {
      const nextVal = !prev[mode];
      const next = { ...prev, [mode]: nextVal };
      if (nextVal && !next.sequence_order.includes(mode)) {
        next.sequence_order = [...next.sequence_order, mode];
      }
      return next;
    });
  };

  const moveModeOrder = (mode: SpeedReadingModeId, direction: -1 | 1) => {
    setEnabledModes((prev) => {
      const order = [...prev.sequence_order];
      const idx = order.indexOf(mode);
      if (idx < 0) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= order.length) return prev;
      [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
      return { ...prev, sequence_order: order };
    });
  };

  const sentences = useMemo(() => splitIntoSentences(passageText), [passageText]);
  const liveWordCount = useMemo(() => countEnglishWords(passageText), [passageText]);

  const handleRunQuickImport = () => {
    const parsed = parseSpeedReadingQuickImport(quickImportRaw);
    const appliedParts: string[] = [];

    if (parsed.hasExplicitTitle && parsed.title) {
      setTitle(parsed.title);
      appliedParts.push('tiêu đề');
    } else if (!title.trim() && parsed.title) {
      setTitle(parsed.title);
      appliedParts.push('tiêu đề');
    }

    if (parsed.hasExplicitTopic && parsed.topic) {
      setTopic(parsed.topic);
      appliedParts.push('chủ đề');
    }

    if (parsed.hasExplicitCefr) {
      setCefrLevel(parsed.cefr_level);
    }

    if (parsed.hasExplicitTrack) {
      setTrack(parsed.track);
    }

    if (parsed.passage_text.trim()) {
      setPassageText(parsed.passage_text);
      appliedParts.push(`đoạn văn (${parsed.word_count} từ)`);
    }

    if (parsed.comprehension_questions.length > 0) {
      setQuizList((prev) =>
        appendQuickQuestions && prev.length > 0
          ? [...prev, ...parsed.comprehension_questions]
          : parsed.comprehension_questions
      );
      const ansInfo =
        (parsed.answerKeyAppliedCount ?? 0) > 0
          ? ` (${parsed.answerKeyAppliedCount}/${parsed.comprehension_questions.length} đáp án)`
          : '';
      appliedParts.push(`${parsed.comprehension_questions.length} câu Quiz${ansInfo}`);
    }

    if (parsed.scan_items.length > 0) {
      setScanList(parsed.scan_items);
      appliedParts.push(`${parsed.scan_items.length} câu Scan`);
    }

    if (appliedParts.length === 0) {
      onNotify(
        parsed.warnings[0] ?? 'Chưa nhận diện được nội dung hợp lệ để điền vào form.',
        'info'
      );
      return;
    }

    if (parsed.warnings.length > 0) {
      onNotify(
        `Đã điền: ${appliedParts.join(', ')}. Lưu ý: ${parsed.warnings[0]}`,
        'info'
      );
    } else {
      onNotify(`Đã điền: ${appliedParts.join(', ')}!`, 'success');
    }
    setQuickImportOpen(false);
  };

  const performSaveTask = async (overrideStatus?: SpeedReadingTaskStatus) => {
    const finalStatus = overrideStatus ?? status;
    setSaving(true);
    try {
      await speedReadingService.upsertTask(teacherId, {
        id: editingId ?? undefined,
        title,
        topic,
        cefr_level: cefrLevel,
        track,
        status: finalStatus,
        passage_text: passageText,
        enabled_modes: enabledModes,
        pacer_config:
          effectivePacerMode === 'auto'
            ? {
                ...pacerConfig,
                pacer_mode: 'auto',
                initial_wpm: suggestedPacerWpm.initialWpm,
                target_wpm: suggestedPacerWpm.targetWpm,
              }
            : {
                ...pacerConfig,
                pacer_mode: 'manual',
              },
        comprehension_questions: quizList.filter((q) => q.question.trim()),
        scan_items: scanList.filter((s) => s.prompt.trim()),
        target_class_ids: targetClassIds,
        assigned_student_ids: assignedStudentIds,
        allow_self_practice: allowSelfPractice,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
      });
      await loadTasks();
      setZeroRecipientConfirmOpen(false);
      setComposerOpen(false);
      onNotify(
        finalStatus === 'draft'
          ? 'Đã lưu bài ở dạng Bản nháp (chỉ Giáo viên xem được).'
          : editingId
          ? 'Đã cập nhật bài Đọc nhanh.'
          : 'Đã tạo bài Đọc nhanh mới!',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu bài Đọc nhanh.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !passageText.trim()) {
      onNotify('Vui lòng nhập Tiêu đề và Đoạn văn tiếng Anh.', 'error');
      return;
    }
    const activeModes = getActiveSequence(enabledModes);
    if (activeModes.length === 0) {
      onNotify('Vui lòng bật ít nhất 1 trong 3 chế độ luyện tập.', 'error');
      return;
    }

    if (
      status === 'published' &&
      targetClassIds.length === 0 &&
      assignedStudentIds.length === 0
    ) {
      setZeroRecipientConfirmOpen(true);
      return;
    }

    await performSaveTask();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await speedReadingService.deleteTask(deleteTarget.id);
      await loadTasks();
      onNotify(`Đã xóa bài "${deleteTarget.title}".`, 'info');
      setDeleteTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể xóa bài Đọc nhanh.',
        'error'
      );
    }
  };

  const activeClasses = classes.filter((c) => !c.is_archived);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--fc-ui-text)] tracking-tight flex items-center gap-2">
            <Zap className="w-5 h-5 text-[var(--fc-study-primary)]" />
            <span>Trạm Luyện Đọc Nhanh 3-trong-1 (Speed Reading Lab)</span>
          </h1>
          <p className="text-sm text-fc-muted mt-0.5">
            Trình chiếu nhịp mắt trực tiếp trên lớp hoặc giao bài tập về nhà đo WPM thực tế + Skim/Scan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadTasks()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-fc-text bg-white border border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)] rounded-xl disabled:opacity-50"
            title="Tải lại danh sách bài và tốc độ đọc mới nhất của học sinh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Tải lại kết quả</span>
          </button>
          <button
            type="button"
            onClick={openCreateComposer}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[var(--fc-study-primary)] rounded-lg hover:bg-[var(--fc-study-hover)]"
          >
            <Plus className="w-4 h-4" />
            <span>Soạn bài Đọc nhanh mới</span>
          </button>
        </div>
      </div>

      {/* View Switcher & Search bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white p-1 rounded-xl border border-[var(--fc-ui-divider)]">
          <button
            type="button"
            onClick={() => setActiveView('tasks')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              activeView === 'tasks'
                ? 'bg-[var(--fc-study-primary)] text-white shadow-xs'
                : 'text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Bài Đọc nhanh ({filteredTasks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('student_results')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              activeView === 'student_results'
                ? 'bg-fc-primary text-white shadow-xs'
                : 'text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>
              Dữ liệu WPM Học sinh ({attempts.length + readingWpmSamples.readingRows.length})
            </span>
          </button>
        </div>

        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={activeView === 'tasks' ? searchQuery : studentResultsQuery}
            onChange={(e) =>
              activeView === 'tasks'
                ? setSearchQuery(e.target.value)
                : setStudentResultsQuery(e.target.value)
            }
            placeholder={
              activeView === 'tasks'
                ? 'Tìm theo tiêu đề, chủ đề, trình độ CEFR...'
                : 'Tìm theo tên học sinh (VD: Ngọc, Phúc)...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
          />
        </div>
      </div>

      {/* Visible Error Banner if attempts failed to load */}
      {attemptsLoadError ? (
        <div className="rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-study-error)]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[var(--fc-study-error)] shrink-0 mt-0.5" />
            <div>
              <b>Không tải được dữ liệu tốc độ đọc:</b> {attemptsLoadError}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadTasks()}
            className="px-3 py-1 rounded-lg bg-[var(--fc-study-error)] hover:opacity-90 text-white font-bold"
          >
            Thử lại
          </button>
        </div>
      ) : null}

      {activeView === 'student_results' ? (
        (() => {
          const q = studentResultsQuery.trim().toLowerCase();
          const taskTitleMap = new Map(tasks.map((t) => [t.id, t.title]));
          const combinedSpeedRows = attempts
            .map((att) => {
              const stu = studentById.get(att.student_id);
              return {
                kind: 'speed_lab' as const,
                id: `sr-${att.id}`,
                studentId: att.student_id,
                studentName: stu?.name ?? 'Học sinh',
                isTestOrDemo: stu ? isTestStudentAccount(stu) : false,
                title: att.task_title || taskTitleMap.get(att.task_id) || 'Bài Đọc nhanh',
                wpm:
                  typeof att.wpm_score === 'number' && att.wpm_score > 0
                    ? att.wpm_score
                    : null,
                pacerWpm:
                  typeof att.pacer_max_wpm === 'number' && att.pacer_max_wpm > 0
                    ? att.pacer_max_wpm
                    : null,
                durationSec:
                  typeof att.reading_seconds === 'number' && att.reading_seconds > 0
                    ? att.reading_seconds
                    : null,
                compText:
                  att.comprehension_total > 0
                    ? `${att.comprehension_correct}/${att.comprehension_total} (${Math.round(Number(att.comprehension_pct ?? 0))}%)`
                    : null,
                scanText:
                  att.scan_total > 0 ? `${att.scan_correct}/${att.scan_total}` : null,
                isSuspicious: Boolean(att.is_suspicious_wpm),
                contextLabel: att.attempt_context === 'self_practice' ? 'Tự luyện' : 'Bài giao',
                timestamp: att.created_at,
                rawAttempt: att,
                rawTask: tasks.find((t) => t.id === att.task_id) ?? null,
              };
            });

          const combinedReadingRows = readingWpmSamples.readingRows.map((r, idx) => {
            const stu = studentById.get(r.student_id);
            return {
              kind: 'extensive_reading' as const,
              id: `er-${r.student_id}-${idx}`,
              studentId: r.student_id,
              studentName: stu?.name ?? 'Học sinh',
              isTestOrDemo: stu ? isTestStudentAccount(stu) : false,
              title: [r.book_title, r.section_title].filter(Boolean).join(' · ') || 'Đọc mở rộng',
              wpm: r.reading_wpm,
              pacerWpm: null as number | null,
              durationSec: r.reading_duration_seconds ?? null,
              compText: null as string | null,
              scanText: null as string | null,
              isSuspicious: r.reading_wpm > 600,
              contextLabel: 'Đọc mở rộng',
              timestamp: r.recorded_at || '',
              rawAttempt: null as SpeedReadingAttemptRecord | null,
              rawTask: null as SpeedReadingTaskRecord | null,
            };
          });

          const filteredRows = [...combinedSpeedRows, ...combinedReadingRows]
            .filter((row) => {
              if (!q) return true;
              return (
                row.studentName.toLowerCase().includes(q) ||
                row.title.toLowerCase().includes(q)
              );
            })
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

          const matchedStudentsWithZero = students.filter(
            (s) =>
              (!q || s.name.toLowerCase().includes(q)) &&
              !filteredRows.some((r) => r.studentId === s.id)
          );

          return (
            <div className="space-y-4">
              <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-4 py-3 border-b border-fc-divider bg-[var(--fc-study-workspace)]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-fc-text">
                    Tổng hợp WPM toàn lớp ({filteredRows.length} bản ghi: {combinedSpeedRows.length} Đọc nhanh · {combinedReadingRows.length} Đọc mở rộng)
                  </div>
                  {tasks[0] ? (
                    <button
                      type="button"
                      onClick={() => {
                        setResultsTask(tasks[0]);
                        openNewAttemptForm(tasks[0]);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nhập bù kết quả</span>
                    </button>
                  ) : null}
                </div>

                {filteredRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-fc-muted space-y-1.5">
                    <div className="font-bold text-fc-text">
                      {q
                        ? `Chưa tìm thấy bản ghi WPM nào khớp "${studentResultsQuery}".`
                        : 'Chưa có dữ liệu tốc độ đọc nào từ học sinh.'}
                    </div>
                    <div>
                      Hệ thống đã kiểm tra cả bảng <b>Đọc nhanh (speed_reading_attempts)</b> lẫn <b>Đọc mở rộng (reading_wpm)</b>.
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-fc-divider">
                    {filteredRows.map((row) => (
                      <div
                        key={row.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold text-[var(--fc-ui-text)]">
                            <span>{row.studentName}</span>
                            {row.isTestOrDemo ? (
                              <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded bg-fc-selected text-[var(--fc-study-primary)]">
                                TEST/DEMO
                              </span>
                            ) : null}
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                                row.kind === 'speed_lab'
                                  ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                                  : 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25'
                              }`}
                            >
                              {row.contextLabel}
                            </span>
                            {row.isSuspicious ? (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]">
                                Nghi đọc lướt (&gt;600)
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-fc-muted mt-0.5 tabular-nums">
                            <b>{row.title}</b>
                            {row.timestamp
                              ? ` · ${new Date(row.timestamp).toLocaleString('vi-VN', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}`
                              : ''}
                            {row.durationSec ? ` · Đọc ${row.durationSec.toFixed(1)}s` : ''}
                            {row.compText ? ` · Hiểu ${row.compText}` : ''}
                            {row.scanText ? ` · Scan ${row.scanText}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold tabular-nums border ${
                              row.isSuspicious
                                ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                                : row.wpm
                                ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                                : 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]'
                            }`}
                          >
                            {row.wpm
                              ? `${row.wpm} WPM`
                              : row.pacerWpm
                              ? `Pacer ${row.pacerWpm} WPM`
                              : 'Chưa đo WPM'}
                          </span>
                          {row.rawAttempt && row.rawTask ? (
                            <button
                              type="button"
                              onClick={() => {
                                setResultsTask(row.rawTask!);
                                openEditAttemptForm(row.rawAttempt!, row.rawTask!);
                              }}
                              className="p-1.5 rounded-lg text-fc-muted hover:text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                              title="Sửa chỉ số lượt này"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {q && matchedStudentsWithZero.length > 0 ? (
                <div className="rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 px-4 py-2.5 text-xs text-[var(--fc-study-pending)]">
                  <b>Học sinh khớp "{studentResultsQuery}" nhưng chưa có bản ghi WPM:</b>{' '}
                  {matchedStudentsWithZero.map((s) => s.name).join(', ')}
                  {tasks[0] ? (
                    <button
                      type="button"
                      onClick={() => {
                        setResultsTask(tasks[0]);
                        openNewAttemptForm(tasks[0]);
                        setAttStudentId(matchedStudentsWithZero[0].id);
                      }}
                      className="ml-2 underline font-bold text-[var(--fc-study-primary)]"
                    >
                      + Nhập bù cho {matchedStudentsWithZero[0].name}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })()
      ) : loading ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-10 text-center text-sm text-fc-muted">
          Đang tải danh sách bài Đọc nhanh...
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white border border-dashed border-fc-control rounded-2xl p-10 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-fc-primary mx-auto" />
          <div className="text-sm font-bold text-[var(--fc-ui-text)]">
            Chưa có bài Đọc nhanh nào khớp bộ lọc hiện tại
          </div>
          <p className="text-xs text-fc-muted max-w-md mx-auto">
            Bấm "Soạn bài Đọc nhanh mới" để tạo hoặc dán nhanh bài từ Text/Markdown/JSON trong vài giây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredTasks.map((t) => {
            const seq = getActiveSequence(t.enabled_modes);
            const trackMeta = TRACK_META[t.track] ?? TRACK_META.general;
            const taskAttempts = attemptsByTaskId.get(t.id) ?? [];
            const validTimedWpms = taskAttempts
              .filter((a) => !a.is_suspicious_wpm && a.reading_seconds!==0 && typeof a.wpm_score === 'number' && Number.isFinite(a.wpm_score) && a.wpm_score > 0)
              .map((a) => a.wpm_score as number);
            const avgWpm =
              validTimedWpms.length > 0
                ? Math.round(validTimedWpms.reduce((s, v) => s + v, 0) / validTimedWpms.length)
                : null;
            const delivery = evaluateSpeedReadingDelivery(t, students, classes, classMembers);
            const deliveryBadgeClass =
              delivery.badgeTone === 'emerald'
                ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25'
                : delivery.badgeTone === 'amber'
                ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30'
                : delivery.badgeTone === 'rose'
                ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35'
                : 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]';
            return (
              <div
                key={t.id}
                className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-2xs"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${trackMeta.badgeClass}`}
                      >
                        {trackMeta.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-fc-workspace text-fc-text text-[11px] font-bold">
                        {t.cefr_level}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] text-[11px] font-bold tabular-nums">
                        {t.word_count} từ ·{' '}
                        {t.enabled_modes?.guided_pacer
                          ? t.pacer_config?.pacer_mode === 'auto'
                            ? `Pacer tự động (gợi ý ${t.pacer_config?.initial_wpm ?? CEFR_PACER_BENCHMARKS[t.cefr_level].initial_wpm} WPM)`
                            : `Mục tiêu ${t.pacer_config?.target_wpm ?? 220} WPM`
                          : 'Tự đo WPM'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditComposer(t)}
                        className="p-1.5 rounded-lg text-fc-muted hover:text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                        title="Chỉnh sửa bài"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(t)}
                        className="p-1.5 rounded-lg text-fc-muted hover:text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
                        title="Xóa bài"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-extrabold text-[var(--fc-ui-text)]">{t.title}</h3>
                    {t.topic && (
                      <div className="text-xs text-fc-muted mt-0.5">Chủ đề: {t.topic}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {seq.map((m, idx) => (
                      <span
                        key={m}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${SPEED_READING_MODE_META[m].badgeClass}`}
                      >
                        {idx + 1}. {SPEED_READING_MODE_META[m].shortLabel}
                      </span>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setDeliveryTask(t)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-opacity hover:opacity-90 ${deliveryBadgeClass}`}
                      title="Bấm để xem chi tiết học sinh nào nhận được bài này"
                    >
                      <Users className="w-3 h-3" />
                      <span>{delivery.badgeLabel}</span>
                      <span className="underline decoration-dotted ml-0.5">Xem ai nhận được</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setResultsTask(t)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                        taskAttempts.length > 0
                          ? 'bg-fc-selected text-fc-pressed border-fc-selected-border hover:bg-fc-selected'
                          : 'bg-[var(--fc-study-workspace)] text-fc-muted border-[var(--fc-ui-divider)] hover:bg-fc-workspace'
                      }`}
                      title="Bấm để xem bảng tốc độ đọc (WPM) và độ hiểu của từng học sinh"
                    >
                      <BarChart3 className="w-3 h-3" />
                      <span className="tabular-nums">
                        {taskAttempts.length > 0
                          ? `Kết quả: ${taskAttempts.length} lượt${avgWpm ? ` · TB ${avgWpm} WPM` : ''}`
                          : 'Chưa có HS nộp'}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-fc-muted">
                    <span>Quiz: <b>{t.comprehension_questions.length}</b> câu</span>
                    <span>•</span>
                    <span>Skim/Scan: <b>{t.scan_items.length}</b> thử thách</span>
                    {t.allow_self_practice && (
                      <>
                        <span>•</span>
                        <span className="text-[var(--fc-study-success-ink)] font-semibold">Mở Tự luyện</span>
                      </>
                    )}
                    {t.due_at && (
                      <>
                        <span>•</span>
                        <span>Hạn: {new Date(t.due_at).toLocaleString('vi-VN')}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-fc-divider">
                  <button
                    type="button"
                    onClick={() => setProjectorTask(t)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-fc-rail hover:bg-fc-rail-hover text-white"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Trình chiếu trên lớp</span>
                  </button>
                  <CopyStudentLinkButton
                    target={{ kind: 'speed_reading_task', taskId: t.id }}
                    title={t.title}
                    dueAt={t.due_at}
                    isDraft={t.status !== 'published'}
                    showZaloInvite
                    variant="compact"
                    testId={`copy-speed-reading-link-${t.id}`}
                    onNotify={onNotify}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      window.open(
                        buildStudentAssignmentLink({
                          kind: 'speed_reading_task',
                          taskId: t.id,
                        }),
                        '_blank',
                        'noopener'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25 hover:bg-[var(--fc-study-pending-bg)]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Mở link Học sinh</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Composer Modal */}
      <Modal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        title={editingId ? 'Chỉnh sửa bài Đọc nhanh 3-trong-1' : 'Soạn bài Đọc nhanh mới'}
        subtitle="Bật 1, 2 hoặc cả 3 chế độ thành chuỗi liên hoàn · Click trực tiếp vào câu để tạo đáp án Skim/Scan."
        maxWidthClass="max-w-5xl"
      >
        <form onSubmit={handleSaveTask} className="space-y-5">
          {/* Smart Quick Import Panel */}
          <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--fc-ui-text)]">
                <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)]" />
                <span>Nhập nhanh thông minh (Text / Markdown / JSON)</span>
              </div>
              <button
                type="button"
                onClick={() => setQuickImportOpen((o) => !o)}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-white border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
              >
                {quickImportOpen ? 'Thu gọn khung nhập nhanh' : 'Mở khung dán nhanh'}
              </button>
            </div>

            {quickImportOpen && (
              <div className="space-y-3">
                <textarea
                  rows={8}
                  value={quickImportRaw}
                  onChange={(e) => setQuickImportRaw(e.target.value)}
                  placeholder="Dán cả bài (tiêu đề + đoạn văn + câu hỏi + đáp án) HOẶC chỉ dán danh sách câu hỏi để giữ nguyên đoạn văn đã nhập..."
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-[var(--fc-study-selected-border)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />

                {/* Live Parse Preview — Kiểm tra kết quả nhận diện trước khi điền */}
                {quickImportPreview && (
                  <div className="rounded-xl border border-[var(--fc-study-selected-border)]/80 bg-white p-3 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-fc-text mr-1">Xem trước nhận diện:</span>
                      {quickImportPreview.hasExplicitTitle && quickImportPreview.title ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] font-semibold">
                          Tiêu đề: {quickImportPreview.title}
                        </span>
                      ) : null}
                      {quickImportPreview.passage_text.trim() ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-selected border border-fc-selected-border text-fc-pressed font-semibold">
                          Đoạn văn: {quickImportPreview.word_count} từ
                        </span>
                      ) : passageText.trim() ? (
                        <span className="px-2 py-0.5 rounded-full bg-fc-workspace border border-[var(--fc-ui-divider)] text-fc-text font-medium">
                          Giữ nguyên đoạn văn đã nhập ({liveWordCount} từ)
                        </span>
                      ) : null}
                      <span
                        className={`px-2 py-0.5 rounded-full border font-semibold ${
                          quickImportPreview.comprehension_questions.length > 0
                            ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
                            : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] text-fc-muted'
                        }`}
                      >
                        {quickImportPreview.comprehension_questions.length} câu Quiz
                        {(quickImportPreview.answerKeyAppliedCount ?? 0) > 0
                          ? ` · Khớp ${quickImportPreview.answerKeyAppliedCount} đáp án`
                          : ''}
                      </span>
                      {quickImportPreview.scan_items.length > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)] font-semibold">
                          {quickImportPreview.scan_items.length} câu Scan
                        </span>
                      ) : null}
                    </div>

                    {quickImportPreview.warnings.length > 0 ? (
                      <div className="rounded-lg bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 px-2.5 py-1.5 text-[11px] text-[var(--fc-study-pending)] space-y-0.5">
                        {quickImportPreview.warnings.map((w, i) => (
                          <div key={i}>• {w}</div>
                        ))}
                      </div>
                    ) : null}

                    {quickImportPreview.comprehension_questions.length > 0 ? (
                      <div className="max-h-52 overflow-y-auto divide-y divide-fc-divider border border-[var(--fc-ui-divider)] rounded-lg">
                        {quickImportPreview.comprehension_questions.map((q, idx) => {
                          const optEntries = (['A', 'B', 'C', 'D'] as const).filter(
                            (k) => q.options[k]?.trim()
                          );
                          return (
                            <div key={q.id} className="px-3 py-2 space-y-1">
                              <div className="font-semibold text-[var(--fc-ui-text)]">
                                {idx + 1}. {q.question}
                              </div>
                              <div className="flex flex-wrap gap-1.5 text-[11px]">
                                {optEntries.map((k) => {
                                  const isAns = q.correct_option === k;
                                  return (
                                    <span
                                      key={k}
                                      className={`px-2 py-0.5 rounded-md border ${
                                        isAns
                                          ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)] font-bold'
                                          : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] text-fc-muted'
                                      }`}
                                    >
                                      {isAns ? '✓ ' : ''}
                                      {k}. {q.options[k]}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setQuickImportRaw(QUICK_IMPORT_TEMPLATE)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-[var(--fc-ui-divider)] text-fc-text hover:bg-[var(--fc-study-workspace)]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Dán mẫu nhanh để thử</span>
                    </button>
                    {quizList.length > 0 &&
                    (quickImportPreview?.comprehension_questions.length ?? 0) > 0 ? (
                      <label className="inline-flex items-center gap-1.5 text-xs text-fc-text cursor-pointer">
                        <input
                          type="checkbox"
                          checked={appendQuickQuestions}
                          onChange={(e) => setAppendQuickQuestions(e.target.checked)}
                        />
                        <span>Cộng thêm vào {quizList.length} câu hiện có</span>
                      </label>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={handleRunQuickImport}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-[var(--fc-study-primary)] text-white hover:bg-[var(--fc-study-hover)]"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Phân tích &amp; Điền vào form</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Basic Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-fc-text mb-1">
                Tiêu đề bài đọc *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Urban Vertical Farming"
                className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-fc-text mb-1">
                Chủ đề (Topic)
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="VD: Environment"
                className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-fc-text mb-1">CEFR</label>
              <select
                value={cefrLevel}
                onChange={(e) => setCefrLevel(e.target.value as CefrLevel)}
                className="w-full px-2.5 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white"
              >
                {CEFR_LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-fc-text mb-1">
                Mục tiêu
              </label>
              <select
                value={track}
                onChange={(e) => setTrack(e.target.value as SpeedReadingTrack)}
                className="w-full px-2.5 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white"
              >
                <option value="ielts">IELTS</option>
                <option value="thptqg">THPT QG</option>
                <option value="toeic">TOEIC</option>
                <option value="communication">Giao tiếp</option>
                <option value="general">Tổng hợp</option>
              </select>
            </div>
          </div>

          {/* 3 Modes Toggle & Sequence */}
          <div className="p-4 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-fc-text">
                Bật/tắt &amp; Sắp xếp thứ tự chuỗi chế độ
              </span>
              {!enabledModes.guided_pacer ? (
                <span className="text-[11px] font-medium text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 px-2.5 py-1 rounded-full">
                  Chế độ B tự đo WPM thực tế — không cần nhập trước tốc độ
                </span>
              ) : null}
            </div>

            {enabledModes.guided_pacer ? (
              <div className="p-3 rounded-xl bg-white border border-[var(--fc-study-selected-border)]/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-fc-text">
                    Tốc độ khởi đầu cho Chế độ A (Máy dẫn nhịp mắt)
                  </div>
                  <div className="inline-flex bg-fc-workspace p-0.5 rounded-lg border border-[var(--fc-ui-divider)] text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() =>
                        setPacerConfig((p) => ({
                          ...p,
                          pacer_mode: 'auto',
                          initial_wpm: suggestedPacerWpm.initialWpm,
                          target_wpm: suggestedPacerWpm.targetWpm,
                        }))
                      }
                      className={`px-2.5 py-1 rounded-md transition-all ${
                        effectivePacerMode === 'auto'
                          ? 'bg-[var(--fc-study-primary)] text-white shadow-xs'
                          : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                      }`}
                    >
                      Tự động theo từng HS
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPacerConfig((p) => ({
                          ...p,
                          pacer_mode: 'manual',
                          initial_wpm: p.initial_wpm || suggestedPacerWpm.initialWpm,
                          target_wpm: p.target_wpm || suggestedPacerWpm.targetWpm,
                        }))
                      }
                      className={`px-2.5 py-1 rounded-md transition-all ${
                        effectivePacerMode === 'manual'
                          ? 'bg-white text-[var(--fc-ui-text)] shadow-xs'
                          : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                      }`}
                    >
                      Tự nhập cố định
                    </button>
                  </div>
                </div>

                {effectivePacerMode === 'auto' ? (
                  <div className="text-[11px] text-fc-muted bg-[var(--fc-study-selected)]/70 border border-fc-selected-border rounded-lg px-3 py-2 leading-relaxed">
                    <div className="font-semibold text-[var(--fc-ui-text)]">
                      Không cần biết trước WPM: dự kiến khởi đầu{' '}
                      <b className="tabular-nums">{suggestedPacerWpm.initialWpm} WPM</b> → mục tiêu{' '}
                      <b className="tabular-nums">{suggestedPacerWpm.targetWpm} WPM</b>
                    </div>
                    <div className="mt-0.5">
                      {suggestedPacerWpm.source === 'student_history' ? (
                        <>
                          Tính từ{' '}
                          <b>{suggestedPacerWpm.sampleCount}</b> lần đo gần nhất của HS được giao (
                          {suggestedPacerWpm.speedReadingCount} Đọc nhanh +{' '}
                          {suggestedPacerWpm.extensiveReadingCount} Đọc mở rộng). Khi từng em mở bài,
                          hệ thống tự điều chỉnh theo tốc độ riêng của em đó.
                        </>
                      ) : (
                        <>
                          Đang gợi ý theo mốc chuẩn <b>CEFR {cefrLevel}</b>
                          {recipientStudentIds.size === 0
                            ? ' (chọn lớp/HS bên dưới để tính trung bình thực tế nếu đã có dữ liệu).'
                            : ' (nhóm HS này chưa có dữ liệu WPM trước đó).'}
                          {' '}Khi HS hoàn thành lần đọc đầu tiên, hệ thống sẽ tự cập nhật cho các bài sau.
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="flex items-center gap-1.5">
                      <span className="text-fc-text">Tốc độ bắt đầu (WPM):</span>
                      <input
                        type="number"
                        min={80}
                        max={400}
                        step={10}
                        value={pacerConfig.initial_wpm}
                        onChange={(e) =>
                          setPacerConfig((p) => ({
                            ...p,
                            initial_wpm: Number(e.target.value) || CEFR_PACER_BENCHMARKS[cefrLevel].initial_wpm,
                          }))
                        }
                        className="w-16 px-2 py-1 border border-[var(--fc-ui-divider)] rounded bg-white tabular-nums"
                      />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span className="text-fc-text">Tốc độ mục tiêu (WPM):</span>
                      <input
                        type="number"
                        min={100}
                        max={450}
                        step={10}
                        value={pacerConfig.target_wpm}
                        onChange={(e) =>
                          setPacerConfig((p) => ({
                            ...p,
                            target_wpm: Number(e.target.value) || CEFR_PACER_BENCHMARKS[cefrLevel].target_wpm,
                          }))
                        }
                        className="w-16 px-2 py-1 border border-[var(--fc-ui-divider)] rounded bg-white tabular-nums"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPacerConfig((p) => ({
                          ...p,
                          initial_wpm: suggestedPacerWpm.initialWpm,
                          target_wpm: suggestedPacerWpm.targetWpm,
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] font-semibold"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>
                        Chưa biết? Gợi ý {suggestedPacerWpm.initialWpm}→{suggestedPacerWpm.targetWpm}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ) : null}

            <div className="space-y-2">
              {enabledModes.sequence_order.map((mode, idx) => {
                const enabled = enabledModes[mode];
                const meta = SPEED_READING_MODE_META[mode];
                return (
                  <div
                    key={mode}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border ${
                      enabled
                        ? 'bg-white border-[var(--fc-study-selected-border)]'
                        : 'bg-fc-workspace/70 border-[var(--fc-ui-divider)] opacity-65'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleMode(mode)}
                      className="flex items-center gap-2 text-left flex-1"
                    >
                      {enabled ? (
                        <CheckSquare className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-fc-muted shrink-0" />
                      )}
                      <div>
                        <div className="text-xs font-bold text-[var(--fc-ui-text)]">{meta.title}</div>
                        <div className="text-[11px] text-fc-muted">{meta.description}</div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveModeOrder(mode, -1)}
                        className="p-1 rounded hover:bg-fc-workspace disabled:opacity-30"
                        title="Đưa lên trước"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === enabledModes.sequence_order.length - 1}
                        onClick={() => moveModeOrder(mode, 1)}
                        className="p-1 rounded hover:bg-fc-workspace disabled:opacity-30"
                        title="Đưa xuống sau"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Passage Text */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-fc-text">
                Đoạn văn tiếng Anh *
              </label>
              <span className="text-xs font-semibold text-[var(--fc-study-primary)] tabular-nums">
                {liveWordCount} từ · {sentences.length} câu
              </span>
            </div>
            <textarea
              rows={6}
              required
              value={passageText}
              onChange={(e) => setPassageText(e.target.value)}
              placeholder="Dán đoạn văn tiếng Anh vào đây (có thể chia nhiều đoạn bằng xuống dòng)..."
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg leading-relaxed"
            />
          </div>

          {/* Comprehension Quiz Builder */}
          {enabledModes.timed_wpm && (
            <div className="p-4 rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/40 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--fc-study-success-ink)]">
                  Câu hỏi trắc nghiệm ý chính (Đóng văn bản - {quizList.length} câu)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setQuizList((prev) => [
                      ...prev,
                      {
                        id: `q-${Date.now()}-${prev.length}`,
                        question: '',
                        options: { A: '', B: '', C: '', D: '' },
                        correct_option: 'A',
                        explanation: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--fc-study-success)] text-white hover:bg-[var(--fc-study-success-ink)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm câu Quiz
                </button>
              </div>

              {quizList.map((q, qIdx) => (
                <div
                  key={q.id}
                  className="p-3 rounded-xl bg-white border border-[var(--fc-study-success)]/25 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-fc-text">
                      Câu {qIdx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setQuizList((prev) => prev.filter((_, idx) => idx !== qIdx))
                      }
                      className="text-xs text-[var(--fc-study-error)] hover:underline"
                    >
                      Xóa
                    </button>
                  </div>
                  <input
                    type="text"
                    value={q.question}
                    onChange={(e) =>
                      setQuizList((prev) =>
                        prev.map((item, idx) =>
                          idx === qIdx ? { ...item, question: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Nhập câu hỏi nắm ý chính..."
                    className="w-full px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                      <div key={opt} className="flex items-center gap-1.5">
                        <input
                          type="radio"
                          name={`quiz-ans-${q.id}`}
                          checked={q.correct_option === opt}
                          onChange={() =>
                            setQuizList((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx ? { ...item, correct_option: opt } : item
                              )
                            )
                          }
                        />
                        <span className="text-xs font-bold">{opt}.</span>
                        <input
                          type="text"
                          value={q.options[opt]}
                          onChange={(e) =>
                            setQuizList((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx
                                  ? {
                                      ...item,
                                      options: { ...item.options, [opt]: e.target.value },
                                    }
                                  : item
                              )
                            )
                          }
                          placeholder={
                            opt === 'D'
                              ? 'Đáp án D (tùy chọn — bỏ trống nếu chỉ có 3 đáp án)'
                              : `Đáp án ${opt}`
                          }
                          className="flex-1 px-2.5 py-1 text-xs border border-[var(--fc-ui-divider)] rounded"
                        />
                      </div>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={q.explanation ?? ''}
                    onChange={(e) =>
                      setQuizList((prev) =>
                        prev.map((item, idx) =>
                          idx === qIdx ? { ...item, explanation: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Giải thích ngắn (tùy chọn)..."
                    className="w-full px-2.5 py-1 text-xs border border-[var(--fc-ui-divider)] rounded"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Skim & Scan Builder with Click-to-Select Sentence Picker */}
          {enabledModes.skim_scan && (
            <div className="p-4 rounded-xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/40 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--fc-study-pending)]">
                  Thử thách Skim &amp; Scan ({scanList.length} câu — Click chọn câu trực tiếp ở dưới)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx = scanList.length;
                    setScanList((prev) => [
                      ...prev,
                      {
                        id: `scan-${Date.now()}-${prev.length}`,
                        prompt: '',
                        target_sentence_index: 0,
                        time_limit_seconds: 20,
                        explanation: '',
                      },
                    ]);
                    setActiveScanPickerIdx(nextIdx);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--fc-study-pending)] text-white hover:opacity-90"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm câu Scan
                </button>
              </div>

              {scanList.map((sc, sIdx) => (
                <div
                  key={sc.id}
                  onClick={() => setActiveScanPickerIdx(sIdx)}
                  className={`p-3 rounded-xl bg-white border space-y-2 cursor-pointer ${
                    activeScanPickerIdx === sIdx
                      ? 'border-fc-pending ring-1 ring-fc-pending/30'
                      : 'border-[var(--fc-study-pending)]/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--fc-study-pending)] flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5" />
                      Câu Scan {sIdx + 1} → Đang chọn: Câu [{(sc.target_sentence_index ?? 0) + 1}]
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] flex items-center gap-1">
                        Giây:
                        <input
                          type="number"
                          min={5}
                          max={90}
                          value={sc.time_limit_seconds}
                          onChange={(e) =>
                            setScanList((prev) =>
                              prev.map((item, idx) =>
                                idx === sIdx
                                  ? {
                                      ...item,
                                      time_limit_seconds:
                                        Math.max(5, Number(e.target.value) || 20),
                                    }
                                  : item
                              )
                            )
                          }
                          className="w-14 px-1.5 py-0.5 border border-[var(--fc-ui-divider)] rounded"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setScanList((prev) => prev.filter((_, idx) => idx !== sIdx));
                        }}
                        className="text-xs text-[var(--fc-study-error)] hover:underline"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={sc.prompt}
                    onChange={(e) =>
                      setScanList((prev) =>
                        prev.map((item, idx) =>
                          idx === sIdx ? { ...item, prompt: e.target.value } : item
                        )
                      )
                    }
                    placeholder="VD: Tìm câu nhắc tới số liệu tiết kiệm 95% nước..."
                    className="w-full px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
                  />
                  <input
                    type="text"
                    value={sc.explanation ?? ''}
                    onChange={(e) =>
                      setScanList((prev) =>
                        prev.map((item, idx) =>
                          idx === sIdx ? { ...item, explanation: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Giải thích ngắn khi chấm..."
                    className="w-full px-3 py-1 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
                  />
                </div>
              ))}

              {/* Interactive Sentence Picker */}
              {scanList.length > 0 && sentences.length > 0 && (
                <div className="p-3 rounded-xl bg-white border border-[var(--fc-study-pending)]/25 space-y-2">
                  <div className="text-[11px] font-bold text-[var(--fc-study-pending)]">
                    Click vào câu trong đoạn văn để gán đáp án cho Câu Scan{' '}
                    {Math.min(activeScanPickerIdx + 1, scanList.length)}:
                  </div>
                  <div className="flex flex-col gap-1 max-h-[180px] overflow-y-auto clean-scroll text-xs">
                    {sentences.map((s) => {
                      const activeScan =
                        scanList[Math.min(activeScanPickerIdx, scanList.length - 1)];
                      const picked = activeScan?.target_sentence_index === s.index;
                      return (
                        <button
                          key={s.index}
                          type="button"
                          onClick={() => {
                            const idxToUpdate = Math.min(
                              activeScanPickerIdx,
                              scanList.length - 1
                            );
                            setScanList((prev) =>
                              prev.map((item, idx) =>
                                idx === idxToUpdate
                                  ? { ...item, target_sentence_index: s.index }
                                  : item
                              )
                            );
                          }}
                          className={`text-left px-2.5 py-1.5 rounded-lg border transition-colors ${
                            picked
                              ? 'bg-[var(--fc-study-success-bg)] border-fc-success text-[var(--fc-study-success-ink)] font-semibold'
                              : 'bg-[var(--fc-study-workspace)] border-transparent text-fc-text hover:bg-[var(--fc-study-pending-bg)]'
                          }`}
                        >
                          <span className="font-mono font-bold text-[var(--fc-study-primary)] mr-1.5">
                            [Câu {s.index + 1}]
                          </span>
                          {s.text}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Assignment Targeting & Schedule */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]">
            <div className="space-y-2">
              <div className="text-xs font-bold text-fc-text">Giao cho Lớp học</div>
              <div className="flex flex-wrap gap-1.5">
                {activeClasses.length === 0 ? (
                  <span className="text-xs text-fc-muted italic">Chưa có lớp học.</span>
                ) : (
                  activeClasses.map((cls) => {
                    const checked = targetClassIds.includes(cls.id);
                    const opt = getClassColorOption(cls.color);
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() =>
                          setTargetClassIds((prev) =>
                            prev.includes(cls.id)
                              ? prev.filter((id) => id !== cls.id)
                              : [...prev, cls.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                          checked
                            ? `${opt.pillClass} ring-1 ring-fc-primary`
                            : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
                        }`}
                      >
                        {checked ? '✓ ' : ''}
                        {cls.name}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="text-xs font-bold text-fc-text pt-1">
                Hoặc giao riêng cho Học sinh ({assignedStudentIds.length})
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto clean-scroll">
                {realStudents.map((stu) => {
                  const checked = assignedStudentIds.includes(stu.id);
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() =>
                        setAssignedStudentIds((prev) =>
                          prev.includes(stu.id)
                            ? prev.filter((id) => id !== stu.id)
                            : [...prev, stu.id]
                        )
                      }
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                        checked
                          ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                          : 'bg-white text-fc-text border-[var(--fc-ui-divider)]'
                      }`}
                    >
                      {stu.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-fc-text mb-1">
                  Trạng thái xuất bản
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SpeedReadingTaskStatus)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                >
                  <option value="published">Xuất bản ngay (Học sinh nhìn thấy)</option>
                  <option value="draft">Bản nháp (Chỉ Giáo viên xem)</option>
                  <option value="archived">Lưu trữ</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-fc-text mb-1">
                  Hạn nộp (tùy chọn)
                </label>
                <input
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-fc-text cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={allowSelfPractice}
                  onChange={(e) => setAllowSelfPractice(e.target.checked)}
                />
                <span>Cho phép xuất hiện trong Khu Tự luyện của Học sinh</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-fc-divider">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="px-4 py-2 text-xs font-medium text-fc-text bg-white border border-[var(--fc-ui-divider)] rounded-lg hover:bg-[var(--fc-study-workspace)]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] rounded-lg hover:bg-[var(--fc-study-hover)] disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Đang lưu...' : 'Lưu bài Đọc nhanh'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Classroom Projector Modal */}
      <ClassroomProjectorModal
        open={Boolean(projectorTask)}
        task={projectorTask}
        onClose={() => setProjectorTask(null)}
      />

      {/* WPM Results Modal — Bảng kết quả tốc độ đọc của từng học sinh */}
      <Modal
        open={Boolean(resultsTask)}
        onClose={() => {
          setResultsTask(null);
          setAttemptFormOpen(false);
          setEditingAttemptId(null);
        }}
        title={resultsTask ? `Kết quả tốc độ đọc: ${resultsTask.title}` : 'Kết quả tốc độ đọc'}
        subtitle="Xem, chỉnh sửa hoặc nhập bù WPM thực tế, thời gian đọc, % hiểu bài và Skim/Scan"
      >
        {resultsTask ? (() => {
          const taskAttempts = attemptsByTaskId.get(resultsTask.id) ?? [];
          const validWpms = taskAttempts
            .filter((a) => !a.is_suspicious_wpm && a.reading_seconds!==0 && typeof a.wpm_score === 'number' && Number.isFinite(a.wpm_score) && a.wpm_score > 0)
            .map((a) => a.wpm_score as number);
          const avgWpm = validWpms.length > 0
            ? Math.round(validWpms.reduce((s, v) => s + v, 0) / validWpms.length)
            : null;
          const bestWpm = validWpms.length > 0 ? Math.max(...validWpms) : null;
          const compAttempts=taskAttempts.filter(a=>a.comprehension_total>0 && Number.isFinite(a.comprehension_correct) && a.comprehension_correct>=0 && a.comprehension_correct<=a.comprehension_total);
          const compTotal=compAttempts.reduce((sum,a)=>sum+a.comprehension_total,0);
          const avgComp=compTotal?Math.round(compAttempts.reduce((sum,a)=>sum+a.comprehension_correct,0)/compTotal*100):null;
          const sortedWpms=[...validWpms].sort((a,b)=>a-b);
          const medianWpm=sortedWpms.length ? Math.round((sortedWpms[Math.floor((sortedWpms.length-1)/2)] + sortedWpms[Math.ceil((sortedWpms.length-1)/2)])/2):null;
          const fastLowComp=taskAttempts.filter(a=>!a.is_suspicious_wpm && a.reading_seconds!==0 && medianWpm!==null && Number(a.wpm_score)>medianWpm && a.comprehension_total>0 && a.comprehension_correct/a.comprehension_total<.5);
          const wc = resultsTask.word_count > 0 ? resultsTask.word_count : countEnglishWords(resultsTask.passage_text);

          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="p-2.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                  <div className="text-lg font-extrabold text-[var(--fc-ui-text)] tabular-nums">
                    {taskAttempts.length}
                  </div>
                  <div className="text-[11px] font-semibold text-fc-muted">Lượt nộp</div>
                </div>
                <div className="p-2.5 rounded-xl bg-fc-selected border border-fc-selected-border">
                  <div className="text-lg font-extrabold text-fc-pressed tabular-nums">
                    {avgWpm ?? '—'}
                  </div>
                  <div className="text-[11px] font-semibold text-fc-hover">WPM TB</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)]">
                  <div className="text-lg font-extrabold text-[var(--fc-ui-text)] tabular-nums">
                    {bestWpm ?? '—'}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--fc-study-primary)]">WPM cao nhất</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25">
                  <div className="text-lg font-extrabold text-[var(--fc-study-success-ink)] tabular-nums">
                    {avgComp !== null ? `${avgComp}%` : '—'}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)]">Hiểu bài TB</div>
                </div>
              </div>

              <section className="fc-context-workbench__detail" data-testid="speed-reading-speed-accuracy"><span className="fc-context-workbench__kicker">ĐỌC NHANH VÀ ĐỌC HIỂU · {resultsTask.cefr_level} · {wc} TỪ</span><h3>{resultsTask.title}</h3><div className="fc-context-workbench__dark"><p>{medianWpm===null?'Chưa có WPM hợp lệ':`${medianWpm} từ/phút (trung vị)`} · {avgComp===null?'Chưa có điểm đọc hiểu':`${avgComp}% đúng`}</p><small>{validWpms.length} lượt tốc độ hợp lệ · {compAttempts.length} lượt có câu hỏi đọc hiểu ({compTotal} câu)</small></div><p>{taskAttempts.filter(a=>a.is_suspicious_wpm || a.reading_seconds===0).length} lượt có tốc độ bất thường hoặc thời gian 0 không tính vào WPM trung vị. {fastLowComp.length} lượt nhanh hơn trung vị nhưng đúng dưới một nửa số câu: kiểm tra từng lượt trước khi đánh giá.</p></section>
              {/* Nút mở form nhập bù hoặc Form sửa/nhập bù chỉ số */}
              {attemptFormOpen ? (
                <form
                  onSubmit={handleSaveManualAttempt}
                  className="p-3.5 rounded-xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--fc-ui-text)]">
                      {editingAttemptId ? 'Chỉnh sửa chỉ số lượt nộp' : 'Nhập bù kết quả cho học sinh'}
                    </span>
                    <span className="text-[11px] text-[var(--fc-study-primary)] tabular-nums">
                      Độ dài bài: <b>{wc}</b> từ
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">Học sinh</span>
                      <select
                        value={attStudentId}
                        disabled={Boolean(editingAttemptId)}
                        onChange={(e) => setAttStudentId(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white disabled:bg-fc-workspace"
                      >
                        <option value="">— Chọn học sinh —</option>
                        {students.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                            {isTestStudentAccount(s) ? ' (TEST/DEMO)' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">Loại lượt</span>
                      <select
                        value={attContext}
                        onChange={(e) =>
                          setAttContext(e.target.value === 'self_practice' ? 'self_practice' : 'homework')
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white"
                      >
                        <option value="homework">Bài giao</option>
                        <option value="self_practice">Tự luyện</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">Thời gian đọc (giây)</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.5"
                        value={attReadingSec}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAttReadingSec(val);
                          const n = Number(val);
                          if (Number.isFinite(n) && n > 0 && wc > 0) {
                            setAttWpm(String(Math.max(1, Math.round((wc / n) * 60))));
                          }
                        }}
                        placeholder="VD: 120"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">WPM thực tế</span>
                      <input
                        type="number"
                        min="1"
                        max="1200"
                        value={attWpm}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAttWpm(val);
                          const n = Number(val);
                          if (Number.isFinite(n) && n > 0 && wc > 0) {
                            setAttReadingSec(String(Number(((wc / n) * 60).toFixed(1))));
                          }
                        }}
                        placeholder="VD: 175"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">Pacer cao nhất (WPM)</span>
                      <input
                        type="number"
                        min="40"
                        max="600"
                        value={attPacerWpm}
                        onChange={(e) => setAttPacerWpm(e.target.value)}
                        placeholder="Tùy chọn"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">Quiz đúng</span>
                      <input
                        type="number"
                        min="0"
                        value={attCompCorrect}
                        onChange={(e) => setAttCompCorrect(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">Tổng câu Quiz</span>
                      <input
                        type="number"
                        min="0"
                        value={attCompTotal}
                        onChange={(e) => setAttCompTotal(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">Scan đúng</span>
                      <input
                        type="number"
                        min="0"
                        value={attScanCorrect}
                        onChange={(e) => setAttScanCorrect(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-fc-text">Tổng câu Scan</span>
                      <input
                        type="number"
                        min="0"
                        value={attScanTotal}
                        onChange={(e) => setAttScanTotal(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-fc-control bg-white tabular-nums"
                      />
                    </label>
                  </div>

                  <p className="text-[11px] text-[var(--fc-study-primary)]">
                    Chỉ cần nhập <b>Thời gian đọc</b> hoặc <b>WPM</b> — ô còn lại sẽ tự tính theo {wc} từ.
                  </p>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAttemptFormOpen(false);
                        setEditingAttemptId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-fc-text font-semibold hover:bg-[var(--fc-study-workspace)]"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={savingAttempt}
                      className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white font-bold disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingAttempt ? 'Đang lưu...' : 'Lưu chỉ số'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => openNewAttemptForm(resultsTask)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nhập bù kết quả cho học sinh</span>
                  </button>
                </div>
              )}

              {taskAttempts.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-xs text-fc-muted space-y-1.5">
                  <div className="font-bold text-fc-text">Chưa có lượt hoàn thành nào được ghi nhận.</div>
                  <div>Bạn có thể bấm <b>Nhập bù kết quả cho học sinh</b> phía trên nếu học sinh đã đọc xong mà chưa kịp lưu.</div>
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-fc-divider border border-[var(--fc-ui-divider)] rounded-xl">
                  {taskAttempts.map((att) => {
                    const stu = studentById.get(att.student_id);
                    const isTestOrDemo = stu ? isTestStudentAccount(stu) : false;
                    const wpmLabel =
                      typeof att.wpm_score === 'number' && att.wpm_score > 0
                        ? `${att.wpm_score} WPM`
                        : typeof att.pacer_max_wpm === 'number' && att.pacer_max_wpm > 0
                        ? `Pacer ${att.pacer_max_wpm} WPM`
                        : 'Chưa đo WPM';
                    return (
                      <div
                        key={att.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold text-[var(--fc-ui-text)]">
                            <span>{stu?.name ?? 'Học sinh'}</span>
                            {isTestOrDemo ? (
                              <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded bg-fc-selected text-[var(--fc-study-primary)]">
                                TEST/DEMO
                              </span>
                            ) : null}
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-fc-workspace text-fc-muted">
                              {att.attempt_context === 'self_practice' ? 'Tự luyện' : 'Bài giao'}
                            </span>
                            {att.is_suspicious_wpm ? (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]">
                                Nghi đọc lướt (&gt;600)
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-fc-muted mt-0.5 tabular-nums">
                            {new Date(att.created_at).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {typeof att.reading_seconds === 'number' && att.reading_seconds > 0
                              ? ` · Đọc ${att.reading_seconds.toFixed(1)}s`
                              : ''}
                            {att.comprehension_total > 0
                              ? ` · Hiểu ${att.comprehension_correct}/${att.comprehension_total} (${Math.round(Number(att.comprehension_pct ?? 0))}%)`
                              : ''}
                            {att.scan_total > 0
                              ? ` · Scan ${att.scan_correct}/${att.scan_total}`
                              : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold tabular-nums border ${
                              att.is_suspicious_wpm
                                ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                                : typeof att.wpm_score === 'number' && att.wpm_score > 0
                                ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                                : 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]'
                            }`}
                          >
                            {wpmLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditAttemptForm(att, resultsTask)}
                            className="p-1.5 rounded-lg text-fc-muted hover:text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                            title="Sửa chỉ số lượt này"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteAttemptTarget(att)}
                            className="p-1.5 rounded-lg text-fc-muted hover:text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
                            title="Xóa lượt này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void loadTasks()}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-fc-selected border border-fc-selected-border text-fc-pressed hover:bg-fc-selected"
                >
                  Tải lại
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResultsTask(null);
                    setAttemptFormOpen(false);
                    setEditingAttemptId(null);
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-fc-workspace hover:bg-fc-divider text-fc-text"
                >
                  Đóng
                </button>
              </div>
            </div>
          );
        })() : null}
      </Modal>

      {/* Confirm Delete Attempt */}
      <ConfirmModal
        open={Boolean(deleteAttemptTarget)}
        title="Xóa lượt nộp Đọc nhanh?"
        message="Bạn có chắc muốn xóa lượt ghi nhận tốc độ đọc này khỏi hồ sơ học sinh?"
        confirmLabel="Xóa lượt"
        onConfirm={handleConfirmDeleteAttempt}
        onCancel={() => setDeleteAttemptTarget(null)}
      />

      {/* Confirm Delete */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa bài Đọc nhanh?"
        message={`Xóa "${deleteTarget?.title}" sẽ xóa luôn lịch sử các lần luyện gắn với bài này.`}
        confirmLabel="Xóa bài"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Delivery Check Modal — Xem ai nhận được bài */}
      <Modal
        open={Boolean(deliveryTask)}
        onClose={() => setDeliveryTask(null)}
        title={deliveryTask ? `Kiểm tra giao bài: ${deliveryTask.title}` : 'Kiểm tra giao bài'}
        subtitle="Đối chiếu chính xác theo trạng thái xuất bản, lớp học, giao riêng và tài khoản Test/Demo"
      >
        {deliveryTask ? (() => {
          const check = evaluateSpeedReadingDelivery(
            deliveryTask,
            students,
            classes,
            classMembers
          );
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="p-2.5 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25">
                  <div className="text-lg font-extrabold text-[var(--fc-study-success-ink)] tabular-nums">
                    {check.realAssignedCount}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)]">HS được giao</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25">
                  <div className="text-lg font-extrabold text-[var(--fc-study-pending)] tabular-nums">
                    {check.realSelfPracticeOnlyCount}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--fc-study-pending)]">Chỉ thấy Tự luyện</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)]">
                  <div className="text-lg font-extrabold text-[var(--fc-ui-text)] tabular-nums">
                    {check.testPreviewCount}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--fc-study-primary)]">TEST / DEMO</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                  <div className="text-lg font-extrabold text-fc-text tabular-nums">
                    {check.notReceivingRealCount}
                  </div>
                  <div className="text-[11px] font-semibold text-fc-muted">Chưa nhận</div>
                </div>
              </div>

              {check.hasZeroRealAssigned && (
                <div className="p-3 rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-xs text-[var(--fc-study-error)] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[var(--fc-study-error)] shrink-0 mt-0.5" />
                  <div>
                    <b>Chưa có học sinh thật nào nhận được bài trong mục Bài được giao.</b>{' '}
                    Hãy bấm <b>Chỉnh sửa bài</b> để chọn Lớp học hoặc Học sinh cụ thể (và đảm bảo trạng thái là <i>Xuất bản ngay</i>).
                  </div>
                </div>
              )}

              <div className="max-h-72 overflow-y-auto divide-y divide-fc-divider border border-[var(--fc-ui-divider)] rounded-xl">
                {check.rows.length === 0 ? (
                  <div className="p-4 text-center text-xs text-fc-muted">
                    Chưa có hồ sơ học sinh nào.
                  </div>
                ) : (
                  check.rows.map((r) => {
                    const statusTone =
                      r.status === 'assigned_direct' || r.status === 'assigned_class'
                        ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25'
                        : r.status === 'test_preview'
                        ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                        : r.status === 'self_practice'
                        ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25'
                        : 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]';
                    const statusText =
                      r.status === 'assigned_direct' || r.status === 'assigned_class'
                        ? 'Đã nhận'
                        : r.status === 'test_preview'
                        ? 'Xem QA'
                        : r.status === 'self_practice'
                        ? 'Tự luyện'
                        : r.status === 'blocked_draft'
                        ? 'Bị ẩn'
                        : 'Chưa nhận';
                    return (
                      <div
                        key={r.studentId}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-bold text-[var(--fc-ui-text)]">
                            <span>{r.studentName}</span>
                            {r.isTestOrDemo ? (
                              <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded bg-fc-selected text-[var(--fc-study-primary)]">
                                TEST/DEMO
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-fc-muted mt-0.5">{r.reason}</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusTone}`}>
                          {statusText}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const target = deliveryTask;
                    setDeliveryTask(null);
                    openEditComposer(target);
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white"
                >
                  Chỉnh sửa giao bài
                </button>
                <button
                  type="button"
                  onClick={() => setDeliveryTask(null)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-fc-workspace hover:bg-fc-divider text-fc-text"
                >
                  Đóng
                </button>
              </div>
            </div>
          );
        })() : null}
      </Modal>

      {/* Soft Guard Modal: Xuất bản nhưng chưa chọn lớp hay học sinh */}
      <Modal
        open={zeroRecipientConfirmOpen}
        onClose={() => setZeroRecipientConfirmOpen(false)}
        title="Chưa chọn lớp hay học sinh nào"
        subtitle="Phòng tránh trường hợp xuất bản bài nhưng không học sinh nào nhìn thấy"
      >
        <div className="space-y-4 text-xs text-fc-text">
          <div className="p-3.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 flex items-start gap-2.5 text-[var(--fc-study-pending)] leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
            <div>
              Bài <b>"{title.trim() || 'Bài Đọc nhanh mới'}"</b> đang ở trạng thái{' '}
              <b>Xuất bản ngay</b> nhưng chưa chọn <b>Lớp học</b> hoặc <b>Học sinh</b> nào.
              {allowSelfPractice ? (
                <>
                  {' '}Học sinh sẽ <b>không thấy</b> ở mục <i>Bài được giao</i> (chỉ có thể thấy trong <i>Khu Tự luyện</i>).
                </>
              ) : (
                <>
                  {' '}Sẽ <b>không có học sinh thật nào</b> nhìn thấy bài này.
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setZeroRecipientConfirmOpen(false)}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white"
            >
              Quay lại chọn lớp / HS
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void performSaveTask('draft')}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-fc-control text-fc-text hover:bg-[var(--fc-study-workspace)]"
            >
              Lưu thành Bản nháp
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void performSaveTask('published')}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] hover:bg-fc-pending-bg"
            >
              {allowSelfPractice ? 'Vẫn xuất bản (chỉ Tự luyện)' : 'Vẫn xuất bản'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
