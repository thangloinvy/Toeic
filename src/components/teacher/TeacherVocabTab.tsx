import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Database,
  Edit3,
  Eye,
  FileSpreadsheet,
  GitCompareArrows,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import {
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  StudentRecord,
  StudentTrackId,
  VocabBulkImportItem,
  VocabBulkImportMode,
  VocabBulkImportResult,
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabLibraryRecord,
  VocabMediaType,
} from '../../types';
import { FilteredEmptyBanner } from './layout/FilteredEmptyBanner';
import { FcPagination } from '../ui/patterns';
import {
  FlashcardRevealStep,
  cleanTargetVocabWord,
  getNextRevealStep,
  mergePosAndIpa,
  splitExampleAndTranslation,
} from '../../utils/flashcardClozeMasker';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import {
  AUTO_SPEAK_FLIP_STORAGE_KEY,
  ResolvedCardDirection,
  VocabStudyDirection,
  buildMixedDirectionsForQueue,
  checkTypedVocabAnswer,
  isTypingKeyboardEventTarget,
  loadBooleanPref,
  loadSavedStudyDirection,
  saveBooleanPref,
  saveStudyDirection,
  speakEnglishWord,
} from '../../utils/vocabStudy';
import { buildStudentHubLink } from '../../utils/routing';
import { TypingCheckResult } from '../vocab/ReverseRecallCard';
import { ProgressiveFlashcardCard } from '../vocab/ProgressiveFlashcardCard';
import { ExampleLookupButton, VocabMediaInputField } from '../vocab/VocabMediaInputField';
import { StudyDirectionSelector } from '../vocab/StudyDirectionSelector';
import { VocabMediaPreloader } from '../vocab/VocabMediaPreloader';
import { VocabMediaPreview } from '../vocab/VocabMediaPreview';
import {
  SrsGrade,
  buildOralQuizDeck,
  formatDateVi,
  getTodayDateString,
  gradeVocabCard,
  isRecentVocab,
} from '../../utils/srs';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { BulkImportVocabModal } from './BulkImportVocabModal';
import { StudentSelfStudyReport } from './StudentSelfStudyReport';
import { TeacherAuditionSongsPanel } from './TeacherAuditionSongsPanel';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const TeacherParaphraseWorkspace = lazyWithRetry(
  () => import('../paraphrase/TeacherParaphraseWorkspace'),
  'TeacherParaphraseWorkspace'
);

type VocabSubTab =
  | 'student_cards'
  | 'pending_requests'
  | 'master_library'
  | 'audition_songs'
  | 'paraphrase';

interface PendingDraftEdit {
  word: string;
  part_of_speech: string;
  toeic_meaning: string;
  common_trap_meaning: string;
  example_sentence: string;
  media_url: string;
  media_type: VocabMediaType;
}

interface TeacherVocabTabProps {
  teacherId: string;
  vocabCards: VocabCardRecord[];
  vocabLibrary?: VocabLibraryRecord[];
  vocabGameSessions?: VocabGameSessionRecord[];
  students: StudentRecord[];
  classes?: ClassRecord[];
  classMembers?: ClassMemberRecord[];
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  initialSubTab?: VocabSubTab;
  onSubTabChange?: (tab: VocabSubTab) => void;
  onClearFilters?: () => void;
  onUpsertCard: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onBulkImportCards?: (
    studentId: string,
    cards: VocabBulkImportItem[],
    mode: VocabBulkImportMode
  ) => Promise<VocabBulkImportResult>;
  onDeleteCard: (id: string) => Promise<void>;
  onReloadWorkspace: () => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const TeacherVocabTab: React.FC<TeacherVocabTabProps> = ({
  teacherId,
  vocabCards,
  vocabLibrary = [],
  vocabGameSessions = [],
  students: rawStudents,
  classes = [],
  classMembers = [],
  selectedClassId = 'all',
  selectedTrack = 'all',
  initialSubTab,
  onSubTabChange,
  onClearFilters,
  onUpsertCard,
  onBulkImportCards,
  onDeleteCard,
  onReloadWorkspace,
  onNotify,
}) => {
  const students = useMemo(() => {
    return rawStudents.filter((s) => {
      if (selectedClassId !== 'all') {
        const inClass = classMembers.some(
          (m) => m.class_id === selectedClassId && m.student_id === s.id
        );
        if (!inClass) return false;
      }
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
    });
  }, [rawStudents, classMembers, selectedClassId, selectedTrack]);

  const scopedStudentIdSet = useMemo(
    () => new Set(students.map((s) => s.id)),
    [students]
  );

  const [subTab, setSubTab] = useState<VocabSubTab>(initialSubTab ?? 'student_cards');
  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);
  const handleSelectSubTab = (next: VocabSubTab) => {
    setSubTab(next);
    onSubTabChange?.(next);
  };
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    students[0]?.id ?? 'all'
  );
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [cohortFilter, setCohortFilter] = useState<'all' | 'recent' | 'older'>('all');

  // Oral 5-min SRS Quiz State
  const [quizActive, setQuizActive] = useState(false);
  const [quizDeck, setQuizDeck] = useState<VocabCardRecord[]>([]);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizRevealStep, setQuizRevealStep] = useState<FlashcardRevealStep>(0);
  const [quizOpenedHints, setQuizOpenedHints] = useState<{
    step1: boolean;
    step2: boolean;
  }>({ step1: false, step2: false });
  const quizHintsUsed =
    (quizOpenedHints.step1 ? 1 : 0) + (quizOpenedHints.step2 ? 1 : 0);
  const [quizGrading, setQuizGrading] = useState(false);
  const [quizSec, setQuizSec] = useState(300);
  const [quizRunning, setQuizRunning] = useState(false);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizResults, setQuizResults] = useState<
    Array<{ card: VocabCardRecord; grade: SrsGrade }>
  >([]);

  // Bidirectional Study Mode & Active Recall States
  const [studyDirection, setStudyDirection] = useState<VocabStudyDirection>(() =>
    loadSavedStudyDirection()
  );
  const [quizMixedDirections, setQuizMixedDirections] = useState<ResolvedCardDirection[]>([]);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [typingResult, setTypingResult] = useState<TypingCheckResult | null>(null);
  const [autoSpeakOnFlip, setAutoSpeakOnFlip] = useState<boolean>(() =>
    loadBooleanPref(AUTO_SPEAK_FLIP_STORAGE_KEY, true)
  );
  const prevQuizStepRef = useRef<FlashcardRevealStep>(0);

  // Student Card Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VocabCardRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VocabCardRecord | null>(null);

  const [cardStudentId, setCardStudentId] = useState<string>(students[0]?.id ?? '');
  const [word, setWord] = useState('');
  const [pos, setPos] = useState('v.');
  const [trapMeaning, setTrapMeaning] = useState('');
  const [toeicMeaning, setToeicMeaning] = useState('');
  const [example, setExample] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<VocabMediaType>('image');
  const [source, setSource] = useState('ETS 2022');
  const [cohort, setCohort] = useState<'recent' | 'older'>('recent');

  // Sub-tab 2: Pending Approval States
  const [expandedPendingEdits, setExpandedPendingEdits] = useState<Record<string, boolean>>({});
  const [pendingDrafts, setPendingDrafts] = useState<Record<string, PendingDraftEdit>>({});
  const [busyPendingId, setBusyPendingId] = useState<string | null>(null);
  const [bulkApproving, setBulkApproving] = useState(false);
  const [chosenPendingIds,setChosenPendingIds]=useState<string[]>([]);

  // Sub-tab 3: Master Library States
  const [libSearch, setLibSearch] = useState('');
  const [libTagFilter, setLibTagFilter] = useState('all');
  const [libOnlyMedia, setLibOnlyMedia] = useState(false);
  const [selectedLibIds, setSelectedLibIds] = useState<string[]>([]);

  // Master Library Add/Edit Modal
  const [libModalOpen, setLibModalOpen] = useState(false);
  const [editingLib, setEditingLib] = useState<VocabLibraryRecord | null>(null);
  const [libWord, setLibWord] = useState('');
  const [libPos, setLibPos] = useState('');
  const [libTrap, setLibTrap] = useState('');
  const [libMeaning, setLibMeaning] = useState('');
  const [libExample, setLibExample] = useState('');
  const [libMediaUrl, setLibMediaUrl] = useState('');
  const [libMediaType, setLibMediaType] = useState<VocabMediaType>('image');
  const [libTagsText, setLibTagsText] = useState('');
  const [syncLibToStudents, setSyncLibToStudents] = useState(true);
  const [savingLib, setSavingLib] = useState(false);
  const [deleteLibTarget, setDeleteLibTarget] = useState<VocabLibraryRecord | null>(null);

  // Assign Library Words to Students Modal
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignTargetLibIds, setAssignTargetLibIds] = useState<string[]>([]);
  const [assignStudentIds, setAssignStudentIds] = useState<string[]>([]);
  const [assigningBusy, setAssigningBusy] = useState(false);

  useEffect(() => {
    if (
      selectedStudentId !== 'all' &&
      students.length > 0 &&
      !students.some((s) => s.id === selectedStudentId)
    ) {
      setSelectedStudentId(students[0].id);
    }
  }, [students, selectedStudentId]);

  const studentNameMap = useMemo(() => {
    const m = new Map<string, StudentRecord>();
    for (const s of students) m.set(s.id, s);
    return m;
  }, [students]);

  const libraryByNorm = useMemo(() => {
    const m = new Map<string, VocabLibraryRecord>();
    for (const l of vocabLibrary) {
      m.set(l.word.trim().toLowerCase(), l);
    }
    return m;
  }, [vocabLibrary]);

  const libraryById = useMemo(() => {
    const m = new Map<string, VocabLibraryRecord>();
    for (const l of vocabLibrary) {
      m.set(l.id, l);
    }
    return m;
  }, [vocabLibrary]);

  // Approved cards vs Pending cards
  const approvedCardsAll = useMemo(
    () =>
      vocabCards.filter(
        (c) =>
          (c.status ?? 'approved') === 'approved' &&
          (selectedClassId === 'all' && selectedTrack === 'all'
            ? true
            : scopedStudentIdSet.has(c.student_id))
      ),
    [vocabCards, selectedClassId, selectedTrack, scopedStudentIdSet]
  );

  const approvedCardsForSelectedStudent = useMemo(() => {
    if (selectedStudentId === 'all' || students.length <= 1) {
      return selectedStudentId === 'all'
        ? approvedCardsAll
        : approvedCardsAll.filter((c) => c.student_id === selectedStudentId);
    }
    return approvedCardsAll.filter((c) => c.student_id === selectedStudentId);
  }, [approvedCardsAll, selectedStudentId, students.length]);

  const pendingCards = useMemo(
    () =>
      vocabCards
        .filter(
          (c) =>
            c.status === 'pending' &&
            (selectedClassId === 'all' && selectedTrack === 'all'
              ? true
              : scopedStudentIdSet.has(c.student_id))
        )
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')),
    [vocabCards, selectedClassId, selectedTrack, scopedStudentIdSet]
  );

  const getLibraryMatchForCard = useCallback(
    (card: VocabCardRecord): VocabLibraryRecord | null => {
      if (card.library_id && libraryById.has(card.library_id)) {
        return libraryById.get(card.library_id)!;
      }
      return libraryByNorm.get(card.word.trim().toLowerCase()) ?? null;
    },
    [libraryById, libraryByNorm]
  );

  const matchedPendingCount = useMemo(
    () =>
      pendingCards.filter((c) => {
        const lib = getLibraryMatchForCard(c);
        return Boolean(lib && lib.toeic_meaning?.trim());
      }).length,
    [pendingCards, getLibraryMatchForCard]
  );

  const chosenPendingCards = pendingCards.filter(c => chosenPendingIds.includes(c.id) && Boolean(getLibraryMatchForCard(c)?.toeic_meaning?.trim()));
  useEffect(()=>setChosenPendingIds([]),[selectedClassId,selectedTrack]);

  // Auto-lookup in Student Card Add/Edit modal
  const matchedLibInCardModal = useMemo(() => {
    const clean = word.trim().toLowerCase();
    if (!clean) return null;
    return libraryByNorm.get(clean) ?? null;
  }, [word, libraryByNorm]);

  const applyLibraryToCardForm = () => {
    if (!matchedLibInCardModal) return;
    setWord(matchedLibInCardModal.word);
    if (matchedLibInCardModal.part_of_speech) setPos(matchedLibInCardModal.part_of_speech);
    setToeicMeaning(matchedLibInCardModal.toeic_meaning);
    setTrapMeaning(matchedLibInCardModal.common_trap_meaning ?? '');
    if (!example.trim() && matchedLibInCardModal.example_sentence) {
      setExample(matchedLibInCardModal.example_sentence);
    }
    if (matchedLibInCardModal.media_url) {
      setMediaUrl(matchedLibInCardModal.media_url);
      setMediaType(
        matchedLibInCardModal.media_type ??
          normalizeMediaUrl(matchedLibInCardModal.media_url).type
      );
    }
  };

  // Student count per library word
  const studentCountByLibNorm = useMemo(() => {
    const sets = new Map<string, Set<string>>();
    for (const c of approvedCardsAll) {
      const norm = c.word.trim().toLowerCase();
      if (!sets.has(norm)) sets.set(norm, new Set());
      sets.get(norm)!.add(c.student_id);
    }
    const counts = new Map<string, number>();
    sets.forEach((stuSet, norm) => counts.set(norm, stuSet.size));
    return counts;
  }, [approvedCardsAll]);

  const allLibraryTags = useMemo(() => {
    const t = new Set<string>();
    for (const item of vocabLibrary) {
      for (const tag of item.tags ?? []) {
        if (tag.trim()) t.add(tag.trim());
      }
    }
    return Array.from(t).sort();
  }, [vocabLibrary]);

  const filteredLibrary = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return vocabLibrary.filter((item) => {
      if (libOnlyMedia && !item.media_url?.trim()) return false;
      if (libTagFilter !== 'all' && !(item.tags ?? []).includes(libTagFilter)) return false;
      if (q) {
        const hay = `${item.word} ${item.toeic_meaning} ${item.common_trap_meaning ?? ''} ${item.example_sentence ?? ''} ${(item.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vocabLibrary, libSearch, libTagFilter, libOnlyMedia]);

  const VOCAB_PAGE_SIZE = 24;
  const [libraryPage, setLibraryPage] = useState(1);
  const totalLibraryPages = Math.max(
    1,
    Math.ceil(filteredLibrary.length / VOCAB_PAGE_SIZE)
  );
  const safeLibraryPage = Math.min(libraryPage, totalLibraryPages);
  const pagedLibrary = useMemo(
    () =>
      filteredLibrary.slice(
        (safeLibraryPage - 1) * VOCAB_PAGE_SIZE,
        safeLibraryPage * VOCAB_PAGE_SIZE
      ),
    [filteredLibrary, safeLibraryPage]
  );

  useEffect(() => {
    setLibraryPage(1);
  }, [libSearch, libTagFilter, libOnlyMedia]);

  const resetQuizCardInteraction = useCallback(() => {
    setQuizRevealStep(0);
    setQuizOpenedHints({ step1: false, step2: false });
    setTypedAnswer('');
    setTypingResult(null);
    prevQuizStepRef.current = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const handleChangeStudyDirection = (nextDir: VocabStudyDirection) => {
    setStudyDirection(nextDir);
    saveStudyDirection(nextDir);
    if (quizActive && !quizFinished) {
      if (nextDir === 'mixed' && quizMixedDirections.length !== quizDeck.length) {
        setQuizMixedDirections(buildMixedDirectionsForQueue(quizDeck));
      }
      resetQuizCardInteraction();
    }
  };

  const handleToggleAutoSpeakOnFlip = () => {
    setAutoSpeakOnFlip((prev) => {
      const next = !prev;
      saveBooleanPref(AUTO_SPEAK_FLIP_STORAGE_KEY, next);
      return next;
    });
  };

  useEffect(() => {
    if (!quizActive || quizFinished || !quizRunning) return;
    const id = window.setInterval(() => {
      setQuizSec((p) => (p > 0 ? p - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [quizActive, quizFinished, quizRunning]);

  const filteredStudentCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return approvedCardsForSelectedStudent.filter((c) => {
      if (cohortFilter === 'recent' && !isRecentVocab(c)) return false;
      if (cohortFilter === 'older' && isRecentVocab(c)) return false;
      if (q) {
        const hay = `${c.word} ${c.common_trap_meaning} ${c.toeic_meaning} ${c.example_sentence}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [approvedCardsForSelectedStudent, search, cohortFilter]);

  const [studentCardPage, setStudentCardPage] = useState(1);
  const totalStudentCardPages = Math.max(
    1,
    Math.ceil(filteredStudentCards.length / VOCAB_PAGE_SIZE)
  );
  const safeStudentCardPage = Math.min(studentCardPage, totalStudentCardPages);
  const pagedStudentCards = useMemo(
    () =>
      filteredStudentCards.slice(
        (safeStudentCardPage - 1) * VOCAB_PAGE_SIZE,
        safeStudentCardPage * VOCAB_PAGE_SIZE
      ),
    [filteredStudentCards, safeStudentCardPage]
  );

  useEffect(() => {
    setStudentCardPage(1);
  }, [selectedStudentId, search, cohortFilter, selectedClassId, selectedTrack]);

  const startQuiz = () => {
    const deck = buildOralQuizDeck(approvedCardsForSelectedStudent, 8);
    if (deck.length === 0) return;
    setQuizDeck(deck);
    setQuizMixedDirections(buildMixedDirectionsForQueue(deck));
    setQuizIdx(0);
    setQuizGrading(false);
    setQuizSec(300);
    setQuizRunning(true);
    setQuizFinished(false);
    setQuizResults([]);
    resetQuizCardInteraction();
    setQuizActive(true);
  };

  const currentQuizCard = quizDeck[quizIdx];
  const quizHasImage = Boolean(currentQuizCard?.media_url?.trim());
  const quizHasExample = Boolean(
    splitExampleAndTranslation(currentQuizCard?.example_sentence ?? '').englishSentence
  );
  const resolvedQuizDirection: ResolvedCardDirection = useMemo(() => {
    if (studyDirection === 'en_to_vi') return 'en_to_vi';
    if (studyDirection === 'vi_media_to_en') return 'vi_media_to_en';
    return quizMixedDirections[quizIdx] ?? 'en_to_vi';
  }, [studyDirection, quizMixedDirections, quizIdx]);

  useEffect(() => {
    if (
      quizActive &&
      !quizFinished &&
      currentQuizCard &&
      resolvedQuizDirection === 'vi_media_to_en' &&
      prevQuizStepRef.current < 3 &&
      quizRevealStep === 3 &&
      autoSpeakOnFlip
    ) {
      speakEnglishWord(
        cleanTargetVocabWord(currentQuizCard.word) || currentQuizCard.word,
        0.95
      );
    }
    prevQuizStepRef.current = quizRevealStep;
  }, [
    quizActive,
    quizFinished,
    currentQuizCard,
    resolvedQuizDirection,
    quizRevealStep,
    autoSpeakOnFlip,
  ]);

  const handleAdvanceQuizStep = useCallback(() => {
    if (quizRevealStep >= 3) return;
    const next = getNextRevealStep(quizRevealStep, quizHasImage, quizHasExample);
    setQuizRevealStep(next);
    if (next === 1) {
      setQuizOpenedHints((prev) => (prev.step1 ? prev : { ...prev, step1: true }));
    } else if (next === 2) {
      setQuizOpenedHints((prev) => (prev.step2 ? prev : { ...prev, step2: true }));
    }
  }, [quizRevealStep, quizHasImage, quizHasExample]);

  const handleRevealQuizAnswerNow = useCallback(() => {
    setQuizRevealStep(3);
  }, []);

  const handleSubmitTypedAnswer = () => {
    if (!currentQuizCard || !typedAnswer.trim()) return;
    const cleanTarget = cleanTargetVocabWord(currentQuizCard.word) || currentQuizCard.word;
    const isCorrect = checkTypedVocabAnswer(typedAnswer, cleanTarget);
    setTypingResult({
      status: isCorrect ? 'correct' : 'incorrect',
      typed: typedAnswer.trim(),
    });
    setQuizRevealStep(3);
  };

  const handleGrade = useCallback(
    async (grade: SrsGrade) => {
      const cur = quizDeck[quizIdx];
      if (!cur || quizGrading) return;
      setQuizGrading(true);
      try {
        const updated = gradeVocabCard(cur, grade);
        await onUpsertCard(updated);
        setQuizResults((p) => [...p, { card: updated, grade }]);
        if (quizIdx + 1 < quizDeck.length) {
          setQuizIdx((i) => i + 1);
          resetQuizCardInteraction();
        } else {
          setQuizFinished(true);
          setQuizRunning(false);
          resetQuizCardInteraction();
        }
      } finally {
        setQuizGrading(false);
      }
    },
    [quizDeck, quizIdx, quizGrading, onUpsertCard, resetQuizCardInteraction]
  );

  useEffect(() => {
    if (!quizActive || quizFinished) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingKeyboardEventTarget(e.target)) return;

      if (e.code === 'Space' && quizRevealStep < 3) {
        e.preventDefault();
        handleAdvanceQuizStep();
        return;
      }

      if (e.key === 'Enter' && quizRevealStep < 3) {
        e.preventDefault();
        handleRevealQuizAnswerNow();
        return;
      }

      if (quizRevealStep >= 3 && !quizGrading) {
        if (e.key === '1') {
          e.preventDefault();
          void handleGrade('forgot');
        } else if (e.key === '2') {
          e.preventDefault();
          void handleGrade('vague');
        } else if (e.key === '3') {
          e.preventDefault();
          void handleGrade('solid');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    quizActive,
    quizFinished,
    quizRevealStep,
    quizGrading,
    handleAdvanceQuizStep,
    handleRevealQuizAnswerNow,
    handleGrade,
  ]);

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetStu =
      editing?.student_id ||
      cardStudentId ||
      (selectedStudentId !== 'all' ? selectedStudentId : students[0]?.id) ||
      'stu-01';

    await onUpsertCard({
      id: editing?.id,
      student_id: targetStu,
      word: word.trim(),
      part_of_speech: pos.trim() || undefined,
      common_trap_meaning: trapMeaning.trim(),
      toeic_meaning: toeicMeaning.trim(),
      example_sentence: example.trim(),
      media_url: mediaUrl.trim() ? normalizeMediaUrl(mediaUrl).url : null,
      media_type: mediaUrl.trim() ? mediaType : null,
      source_label: source.trim() || 'ETS',
      cohort,
      next_review_at: editing?.next_review_at ?? getTodayDateString(),
      mastery_level: editing?.mastery_level ?? (cohort === 'recent' ? 1 : 2),
      status: 'approved',
      requested_by: editing?.requested_by ?? 'teacher',
    });
    setModalOpen(false);
  };

  // Pending Proposal Handlers
  const getPendingDraft = (card: VocabCardRecord): PendingDraftEdit => {
    if (pendingDrafts[card.id]) return pendingDrafts[card.id];
    const lib = getLibraryMatchForCard(card);
    const rawMedia = card.media_url || lib?.media_url || '';
    return {
      word: lib?.word || card.word,
      part_of_speech: card.part_of_speech || lib?.part_of_speech || '',
      toeic_meaning: card.toeic_meaning || lib?.toeic_meaning || '',
      common_trap_meaning:
        card.common_trap_meaning || lib?.common_trap_meaning || '',
      example_sentence: card.example_sentence || lib?.example_sentence || '',
      media_url: rawMedia,
      media_type:
        card.media_type ??
        lib?.media_type ??
        (rawMedia ? normalizeMediaUrl(rawMedia).type : 'image'),
    };
  };

  const updatePendingDraftField = (
    card: VocabCardRecord,
    patch: Partial<PendingDraftEdit>
  ) => {
    setPendingDrafts((prev) => ({
      ...prev,
      [card.id]: {
        ...getPendingDraft(card),
        ...patch,
      },
    }));
  };

  const handleOneClickApprove = async (card: VocabCardRecord) => {
    const draft = getPendingDraft(card);
    if (!draft.toeic_meaning.trim()) {
      setExpandedPendingEdits((p) => ({ ...p, [card.id]: true }));
      onNotify?.('Vui lòng nhập Nghĩa TOEIC chuẩn trước khi duyệt.', 'error');
      return;
    }
    setBusyPendingId(card.id);
    try {
      await dataService.approvePendingVocabCard(teacherId, card.id, {
        word: draft.word.trim(),
        part_of_speech: draft.part_of_speech.trim(),
        toeic_meaning: draft.toeic_meaning.trim(),
        common_trap_meaning: draft.common_trap_meaning.trim(),
        example_sentence: draft.example_sentence.trim(),
        media_url: draft.media_url.trim()
          ? normalizeMediaUrl(draft.media_url).url
          : null,
        media_type: draft.media_url.trim() ? draft.media_type : null,
      });
      await onReloadWorkspace();
      onNotify?.(`Đã duyệt từ "${draft.word}" và đưa vào bộ học của học sinh!`);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể duyệt từ đề xuất.',
        'error'
      );
    } finally {
      setBusyPendingId(null);
    }
  };

  const handleBulkApproveMatched = async () => {
    if (bulkApproving || !chosenPendingCards.length) return;
    const ids=chosenPendingCards.map(c=>c.id);
    setBulkApproving(true);
    try {
      const res = await dataService.bulkApproveMatchedPendingCards(teacherId,null,ids);
      setChosenPendingIds(prev=>prev.filter(id=>!res.cards.some(card=>card.id===id)));
      await onReloadWorkspace();
      onNotify?.(`Đã duyệt ${res.approvedCount}/${ids.length} thẻ đã chọn. ${res.approvedCount===ids.length?'':'Thẻ chưa duyệt vẫn có thể thử lại.'}`);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể duyệt hàng loạt.',
        'error'
      );
    } finally {
      setBulkApproving(false);
    }
  };

  const handleRejectPending = async (card: VocabCardRecord) => {
    setBusyPendingId(card.id);
    try {
      await dataService.rejectPendingVocabCard(card.id);
      await onReloadWorkspace();
      onNotify?.(`Đã từ chối đề xuất từ "${card.word}".`, 'info');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể từ chối đề xuất.',
        'error'
      );
    } finally {
      setBusyPendingId(null);
    }
  };

  // Master Library Handlers
  const openCreateLibModal = () => {
    setEditingLib(null);
    setLibWord('');
    setLibPos('v.');
    setLibMeaning('');
    setLibTrap('');
    setLibExample('');
    setLibMediaUrl('');
    setLibMediaType('image');
    setLibTagsText('');
    setSyncLibToStudents(true);
    setLibModalOpen(true);
  };

  const openEditLibModal = (item: VocabLibraryRecord) => {
    setEditingLib(item);
    setLibWord(item.word);
    setLibPos(item.part_of_speech ?? '');
    setLibMeaning(item.toeic_meaning);
    setLibTrap(item.common_trap_meaning ?? '');
    setLibExample(item.example_sentence ?? '');
    setLibMediaUrl(item.media_url ?? '');
    setLibMediaType(
      item.media_type ??
        (item.media_url ? normalizeMediaUrl(item.media_url).type : 'image')
    );
    setLibTagsText((item.tags ?? []).join(', '));
    setSyncLibToStudents(true);
    setLibModalOpen(true);
  };

  const handleSaveLibItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLib(true);
    try {
      const tags = libTagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const saved = await dataService.upsertVocabLibraryItem(
        {
          id: editingLib?.id,
          word: libWord.trim(),
          part_of_speech: libPos.trim(),
          toeic_meaning: libMeaning.trim(),
          common_trap_meaning: libTrap.trim(),
          example_sentence: libExample.trim(),
          media_url: libMediaUrl.trim() ? normalizeMediaUrl(libMediaUrl).url : null,
          media_type: libMediaUrl.trim() ? libMediaType : null,
          tags,
        },
        syncLibToStudents
      );
      await onReloadWorkspace();
      setLibModalOpen(false);
      onNotify?.(
        editingLib
          ? `Đã cập nhật "${saved.word}" trong Kho chung${
              syncLibToStudents ? ' và đồng bộ sang học sinh' : ''
            }.`
          : `Đã thêm "${saved.word}" vào Kho từ vựng chung.`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu vào Kho từ vựng chung.',
        'error'
      );
    } finally {
      setSavingLib(false);
    }
  };

  const openAssignModalForIds = (ids: string[]) => {
    if (ids.length === 0) return;
    setAssignTargetLibIds(ids);
    setAssignStudentIds(
      selectedStudentId !== 'all'
        ? [selectedStudentId]
        : students[0]
          ? [students[0].id]
          : []
    );
    setAssignModalOpen(true);
  };

  const handleConfirmAssignLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (assignTargetLibIds.length === 0 || assignStudentIds.length === 0) return;
    setAssigningBusy(true);
    try {
      const res = await dataService.assignLibraryItemsToStudents(
        teacherId,
        assignTargetLibIds,
        assignStudentIds
      );
      await onReloadWorkspace();
      setAssignModalOpen(false);
      setSelectedLibIds([]);
      onNotify?.(
        `Đã giao ${res.assigned} thẻ từ vựng cho ${assignStudentIds.length} học sinh (tự động bỏ qua ${res.skipped} từ đã có).`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể giao từ vựng cho học sinh.',
        'error'
      );
    } finally {
      setAssigningBusy(false);
    }
  };

  if (quizActive) {
    const cur = currentQuizCard;
    const recentInDeck = quizDeck.filter((c) => isRecentVocab(c)).length;

    return (
      <div className="max-w-3xl mx-auto space-y-5">
        <VocabMediaPreloader
          active={quizActive && !quizFinished}
          cards={quizDeck.slice(quizIdx, quizIdx + 4)}
        />

        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-[var(--fc-ui-text)]">
              Kiểm tra miệng 5 phút đầu giờ (In-Class SRS 50/50)
            </div>
            <div className="text-xs text-fc-muted">
              Trộn {recentInDeck} từ mới buổi trước + {quizDeck.length - recentInDeck} từ cũ 1–2 tuần trước • Space lật thẻ • Phím 1–3 chấm nhanh
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <StudyDirectionSelector
              value={studyDirection}
              onChange={handleChangeStudyDirection}
              size="sm"
            />
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-xs font-bold tabular-nums">
              <Clock className="w-3.5 h-3.5 text-fc-primary" />
              <span>{formatClock(quizSec)}</span>
              <button
                type="button"
                onClick={() => setQuizRunning((r) => !r)}
                className="ml-1 text-fc-muted hover:text-[var(--fc-ui-text)]"
              >
                {quizRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                resetQuizCardInteraction();
                setQuizActive(false);
              }}
              className="px-3 py-1.5 text-xs font-medium text-fc-muted bg-fc-workspace rounded-lg hover:bg-fc-divider"
            >
              Thoát
            </button>
          </div>
        </div>

        {quizFinished ? (
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-fc-divider">
              <h2 className="text-lg font-bold text-[var(--fc-ui-text)]">
                Hoàn thành kiểm tra đầu giờ — Đã lưu lịch SRS
              </h2>
              <span className="text-lg font-bold text-[var(--fc-study-success)] tabular-nums">
                {quizResults.filter((r) => r.grade === 'solid').length}/{quizResults.length} thuộc chắc
              </span>
            </div>
            <div className="divide-y divide-fc-divider border border-[var(--fc-ui-divider)] rounded-xl overflow-hidden">
              {quizResults.map(({ card, grade }) => (
                <div key={card.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div>
                    <b className="text-[var(--fc-ui-text)]">{card.word}</b>
                    <span className="text-xs text-fc-muted ml-2">{card.toeic_meaning}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold">
                      {grade === 'solid' ? 'Thuộc chắc' : grade === 'vague' ? 'Nhớ mơ hồ' : 'Quên'}
                    </span>
                    <span className="text-fc-muted">• Ôn lại {formatDateVi(card.next_review_at)}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={startQuiz}
                className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-fc-hover bg-fc-selected border border-fc-selected-border rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Chạy lượt mới
              </button>
              <button
                type="button"
                onClick={() => setQuizActive(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-fc-rail rounded-lg"
              >
                Xong
              </button>
            </div>
          </div>
        ) : cur ? (
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-fc-muted tabular-nums">
                Thẻ {quizIdx + 1} / {quizDeck.length}
              </span>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                  isRecentVocab(cur)
                    ? 'bg-fc-selected text-fc-hover border-fc-selected-border'
                    : 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                }`}
              >
                {isRecentVocab(cur) ? 'Từ mới buổi trước' : 'Từ cũ 1–2 tuần trước'}
              </span>
            </div>

            <ProgressiveFlashcardCard
              card={cur}
              direction={resolvedQuizDirection}
              revealStep={quizRevealStep}
              hintsUsed={quizHintsUsed}
              onAdvanceStep={handleAdvanceQuizStep}
              onRevealAnswerNow={handleRevealQuizAnswerNow}
              typedAnswer={typedAnswer}
              onTypedAnswerChange={setTypedAnswer}
              typingResult={typingResult}
              onSubmitTypedAnswer={handleSubmitTypedAnswer}
              autoSpeakOnReveal={autoSpeakOnFlip}
              onToggleAutoSpeakOnReveal={handleToggleAutoSpeakOnFlip}
            />

            {quizRevealStep >= 3 ? (
              <div className="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  disabled={quizGrading}
                  onClick={() => void handleGrade('forgot')}
                  className="py-3 rounded-xl border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] disabled:opacity-50"
                >
                  <div className="text-sm font-bold">1. Quên</div>
                  <div className="text-[11px] text-[var(--fc-study-error)]">Ôn lại sau 1 ngày</div>
                </button>
                <button
                  type="button"
                  disabled={quizGrading}
                  onClick={() => void handleGrade('vague')}
                  className={`py-3 rounded-xl border bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] disabled:opacity-50 ${
                    quizHintsUsed >= 1
                      ? 'border-fc-pending ring-2 ring-fc-pending/70'
                      : 'border-[var(--fc-study-pending)]/25'
                  }`}
                >
                  <div className="text-sm font-bold">2. Nhớ mơ hồ</div>
                  <div className="text-[11px] text-[var(--fc-study-pending)]">
                    {quizHintsUsed >= 1
                      ? `Đề xuất (${quizHintsUsed} gợi ý) • 3 ngày`
                      : 'Ôn lại sau 3 ngày'}
                  </div>
                </button>
                <button
                  type="button"
                  disabled={quizGrading}
                  onClick={() => void handleGrade('solid')}
                  className={`py-3 rounded-xl border bg-[var(--fc-study-success-bg)] hover:bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] disabled:opacity-50 ${
                    quizHintsUsed === 0
                      ? 'border-fc-success ring-2 ring-fc-success/70'
                      : 'border-[var(--fc-study-success)]/25'
                  }`}
                >
                  <div className="text-sm font-bold">3. Thuộc chắc</div>
                  <div className="text-[11px] text-[var(--fc-study-success-ink)]">
                    {quizHintsUsed === 0
                      ? 'Đề xuất · Nhớ ngay • 7–14 ngày'
                      : 'Ôn lại sau 7–14 ngày'}
                  </div>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  const activeStudentObj =
    (selectedStudentId !== 'all'
      ? studentNameMap.get(selectedStudentId)
      : students[0]) ?? students[0];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-[var(--fc-ui-text)] tracking-tight">
              Quản lý Từ vựng SRS &amp; Kho Từ vựng dùng chung
            </h1>
            {activeStudentObj ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)] text-xs font-semibold">
                <KeyRound className="w-3 h-3" />
                <span>
                  {activeStudentObj.name} • PIN: <b>{activeStudentObj.pin_code}</b>
                </span>
              </span>
            ) : null}
          </div>
          <p className="text-sm text-fc-muted mt-0.5">
            Tái sử dụng nghĩa TOEIC &amp; GIF từ Kho chung cho mọi học sinh • Chỉ từ đã duyệt mới vào SRS &amp; Trò chơi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeStudentObj ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const hubLink = buildStudentHubLink();
                  window.open(hubLink, '_blank', 'noopener');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--fc-study-pending)] bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 rounded-lg hover:bg-[var(--fc-study-pending-bg)]"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Mở link Học sinh</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const hubLink = buildStudentHubLink();
                  const msg = `Chào ${activeStudentObj.name}, đây là Cổng tự học Fluency Coach của em (xem toàn bộ bài tập, ôn Flashcard SRS & chơi 3 game từ vựng):\n• Link Cổng Học sinh: ${hubLink}\n• Mã PIN đăng nhập của em: ${activeStudentObj.pin_code}`;
                  navigator.clipboard
                    ?.writeText(msg)
                    .then(() =>
                      onNotify?.('Đã copy Link Cổng Học sinh + Mã PIN để gửi qua Zalo!')
                    )
                    .catch(() => onNotify?.(`Link Cổng Học sinh: ${hubLink}`, 'info'));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] rounded-lg hover:bg-[var(--fc-study-selected)]"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Link Cổng HS</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {students.length === 0 && (selectedClassId !== 'all' || selectedTrack !== 'all') ? (
        <FilteredEmptyBanner
          selectedClassId={selectedClassId}
          selectedTrack={selectedTrack}
          classes={classes}
          entityLabel="học viên / thẻ từ vựng"
          onResetFilters={onClearFilters}
        />
      ) : null}

      {/* Vocab Sub-tabs Navigation */}
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => handleSelectSubTab('student_cards')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
              subTab === 'student_cards'
                ? 'bg-fc-primary text-white shadow-xs'
                : 'text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Từ của Học sinh</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] rounded-full tabular-nums ${
                subTab === 'student_cards'
                  ? 'bg-fc-primary text-white'
                  : 'bg-fc-workspace text-fc-muted'
              }`}
            >
              {approvedCardsForSelectedStudent.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSubTab('pending_requests')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
              subTab === 'pending_requests'
                ? 'bg-[var(--fc-study-error)] text-white shadow-xs'
                : 'text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]'
            }`}
          >
            <Inbox className="w-4 h-4" />
            <span>Chờ duyệt từ HS</span>
            {pendingCards.length > 0 ? (
              <span
                className={`px-2 py-0.5 text-[11px] font-extrabold rounded-full tabular-nums ${
                  subTab === 'pending_requests'
                    ? 'bg-white text-[var(--fc-study-error)]'
                    : 'bg-[var(--fc-study-error)] text-white'
                }`}
              >
                {pendingCards.length}
              </span>
            ) : (
              <span
                className={`px-1.5 py-0.5 text-[11px] rounded-full tabular-nums ${
                  subTab === 'pending_requests'
                    ? 'bg-[var(--fc-study-error)] text-white'
                    : 'bg-fc-workspace text-fc-muted'
                }`}
              >
                0
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSelectSubTab('master_library')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
              subTab === 'master_library'
                ? 'bg-[var(--fc-study-success)] text-white shadow-xs'
                : 'text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>Kho Từ vựng chung</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] rounded-full tabular-nums ${
                subTab === 'master_library'
                  ? 'bg-[var(--fc-study-success)] text-white'
                  : 'bg-fc-workspace text-fc-muted'
              }`}
            >
              {vocabLibrary.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSubTab('paraphrase')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
              subTab === 'paraphrase'
                ? 'bg-[var(--fc-study-primary)] text-white shadow-xs'
                : 'text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]'
            }`}
          >
            <GitCompareArrows className="w-4 h-4" />
            <span>Bản đồ Paraphrase</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSubTab('audition_songs')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
              subTab === 'audition_songs'
                ? 'bg-fc-error text-white shadow-xs'
                : 'text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]'
            }`}
          >
            <Music2 className="w-4 h-4" />
            <span>Sàn Audition 3D</span>
          </button>
        </div>

        {students.length > 1 && subTab === 'student_cards' ? (
          <div className="flex items-center gap-2 px-2">
            <span className="text-xs font-semibold text-fc-muted">Học sinh:</span>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold border border-[var(--fc-ui-divider)] rounded-lg bg-[var(--fc-study-workspace)]"
            >
              <option value="all">Tất cả học sinh ({approvedCardsAll.length})</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {/* =====================================================================
          SUB-TAB 1: TỪ CỦA HỌC SINH (APPROVED CARDS)
         ===================================================================== */}
      {subTab === 'student_cards' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white border border-[var(--fc-ui-divider)] rounded-xl p-3.5">
            <StudyDirectionSelector
              value={studyDirection}
              onChange={handleChangeStudyDirection}
              size="sm"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={approvedCardsForSelectedStudent.length === 0}
                onClick={startQuiz}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[var(--fc-study-success)] rounded-lg hover:bg-[var(--fc-study-success-ink)] disabled:opacity-40"
              >
                <Sparkles className="w-4 h-4" />
                <span>Kiểm tra miệng 5 phút (50/50)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setCardStudentId(
                    selectedStudentId !== 'all'
                      ? selectedStudentId
                      : (students[0]?.id ?? '')
                  );
                  setWord('');
                  setPos('v.');
                  setTrapMeaning('');
                  setToeicMeaning('');
                  setExample('');
                  setMediaUrl('');
                  setMediaType('image');
                  setSource('ETS 2022');
                  setCohort('recent');
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-fc-primary rounded-lg hover:bg-fc-hover"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm từ mới</span>
              </button>

              {onBulkImportCards ? (
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-fc-hover bg-fc-selected border border-fc-selected-border rounded-lg hover:bg-fc-selected"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Nhập hàng loạt từ Text</span>
                </button>
              ) : null}
            </div>
          </div>

          <StudentSelfStudyReport
            sessions={vocabGameSessions}
            vocabCards={approvedCardsForSelectedStudent}
            studentId={selectedStudentId !== 'all' ? selectedStudentId : null}
          />

          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm từ vựng, nghĩa hay câu ví dụ..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
              />
            </div>

            <div className="inline-flex bg-fc-workspace p-0.5 rounded-lg border border-[var(--fc-ui-divider)]">
              {(
                [
                  ['all', `Tất cả (${approvedCardsForSelectedStudent.length})`],
                  ['recent', 'Từ mới'],
                  ['older', 'Từ cũ 1–2 tuần'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCohortFilter(k)}
                  className={`px-3 py-1 rounded-md text-xs font-medium ${
                    cohortFilter === k
                      ? 'bg-white text-[var(--fc-ui-text)] shadow-xs'
                      : 'text-fc-muted'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {filteredStudentCards.length === 0 ? (
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-10 text-center text-sm text-fc-muted">
              Chưa có thẻ từ vựng đã duyệt phù hợp bộ lọc. Bạn có thể bấm{' '}
              <b>Thêm từ mới</b> hoặc chọn từ có sẵn từ tab <b>Kho Từ vựng chung</b> để giao cho học sinh!
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {pagedStudentCards.map((card) => {
                const stuObj = studentNameMap.get(card.student_id);
                return (
                  <div
                    key={card.id}
                    className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-lg font-bold text-[var(--fc-ui-text)]">
                            {card.word}
                          </span>
                          {card.part_of_speech ? (
                            <span className="text-xs px-1.5 py-0.5 bg-fc-workspace text-fc-muted rounded">
                              {card.part_of_speech}
                            </span>
                          ) : null}
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                              isRecentVocab(card)
                                ? 'bg-fc-selected text-fc-hover border-fc-selected-border'
                                : 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                            }`}
                          >
                            {isRecentVocab(card) ? 'Mới' : '1–2 tuần trước'}
                          </span>
                          {students.length > 1 && stuObj ? (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-fc-workspace text-fc-text">
                              {stuObj.name}
                            </span>
                          ) : null}
                          {card.contributor_name || card.requested_by === 'student' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25">
                              🌟 Đóng góp: {card.contributor_name || stuObj?.name || 'Học sinh'}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-fc-muted mt-0.5 tabular-nums">
                          {card.source_label} • Mức {card.mastery_level}/5 • Ôn tiếp:{' '}
                          {formatDateVi(card.next_review_at)}
                        </div>
                      </div>

                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(card);
                            setCardStudentId(card.student_id);
                            setWord(card.word);
                            setPos(card.part_of_speech ?? '');
                            setTrapMeaning(card.common_trap_meaning);
                            setToeicMeaning(card.toeic_meaning);
                            setExample(card.example_sentence);
                            setMediaUrl(card.media_url ?? '');
                            setMediaType(
                              card.media_type ??
                                (card.media_url
                                  ? normalizeMediaUrl(card.media_url).type
                                  : 'image')
                            );
                            setSource(card.source_label);
                            setCohort(card.cohort);
                            setModalOpen(true);
                          }}
                          className="p-1.5 text-fc-muted hover:text-fc-primary rounded-lg"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(card)}
                          className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)] rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25">
                        <div className="text-[11px] font-semibold text-[var(--fc-study-error)] mb-0.5">
                          Nghĩa cũ hay nhầm
                        </div>
                        <div className="text-xs font-medium text-[var(--fc-study-error)]">
                          {card.common_trap_meaning || '—'}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25">
                        <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)] mb-0.5">
                          Nghĩa công sở TOEIC
                        </div>
                        <div className="text-xs font-semibold text-[var(--fc-study-success-ink)]">
                          {card.toeic_meaning}
                        </div>
                      </div>
                    </div>

                    {card.example_sentence ? (
                      <div className="p-2.5 rounded-lg bg-[var(--fc-study-workspace)] border border-fc-divider text-xs text-fc-text flex items-start gap-2">
                        <BookOpen className="w-3.5 h-3.5 text-fc-muted shrink-0 mt-0.5" />
                        <span>"{card.example_sentence}"</span>
                      </div>
                    ) : null}

                    {card.media_url ? (
                      <VocabMediaPreview
                        cardId={card.id}
                        variant="thumbnail"
                        lazyPlay
                        mediaUrl={card.media_url}
                        mediaType={card.media_type}
                        alt={card.word}
                        enableZoom
                        className="h-24 w-36 rounded-lg border border-[var(--fc-ui-divider)] object-cover bg-[var(--fc-study-workspace)]"
                      />
                    ) : null}
                  </div>
                );
              })}
              </div>
              {totalStudentCardPages > 1 ? (
                <div className="flex justify-center pt-2">
                  <FcPagination
                    currentPage={safeStudentCardPage}
                    totalPages={totalStudentCardPages}
                    onPageChange={setStudentCardPage}
                  />
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* =====================================================================
          SUB-TAB 2: CHỜ DUYỆT TỪ HỌC SINH (PENDING REQUESTS)
         ===================================================================== */}
      {subTab === 'pending_requests' ? (
        <div className="space-y-4">
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-[var(--fc-ui-text)]">
                Hàng đợi Từ đề xuất từ Học sinh ({pendingCards.length})
              </div>
              <p className="text-xs text-fc-muted mt-0.5">
                Học sinh bôi đen từ lúc xem lại bài sẽ gửi vào đây. Chỉ khi bạn bấm <b>Duyệt</b> từ mới xuất hiện trong Flashcard &amp; Game của học sinh.
              </p>
            </div>

            {matchedPendingCount > 0 ? (
              <div className="flex flex-wrap items-center gap-2"><button type="button" className="fc-button min-h-11 px-3" disabled={bulkApproving} onClick={()=>setChosenPendingIds(pendingCards.filter(c=>Boolean(getLibraryMatchForCard(c)?.toeic_meaning?.trim())).map(c=>c.id))}>Chọn thẻ khớp Kho chung ({matchedPendingCount})</button><button type="button" className="fc-button min-h-11 px-3" disabled={bulkApproving || !chosenPendingCards.length} onClick={()=>setChosenPendingIds([])}>Bỏ chọn</button>
              <button
                type="button"
                disabled={bulkApproving || !chosenPendingCards.length}
                onClick={() => void handleBulkApproveMatched()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs sm:text-sm font-bold disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {bulkApproving
                    ? 'Đang duyệt hàng loạt...'
                    : `Duyệt ${chosenPendingCards.length} thẻ đã chọn`}
                </span>
              </button></div>
            ) : null}
          </div>

          {pendingCards.length === 0 ? (
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-fc-success mx-auto" />
              <div className="text-sm font-bold text-[var(--fc-ui-text)]">
                Không có từ đề xuất nào đang chờ duyệt
              </div>
              <p className="text-xs text-fc-muted">
                Khi học sinh bôi đen từ mới trong màn hình xem lại bài thi hoặc sách đọc mở rộng, yêu cầu sẽ hiện tại đây.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {pendingCards.map((card) => {
                const stu = studentNameMap.get(card.student_id);
                const libMatch = getLibraryMatchForCard(card);
                const hasReadyLibraryMatch = Boolean(
                  libMatch && libMatch.toeic_meaning?.trim()
                );
                const isEditingInline =
                  !hasReadyLibraryMatch || Boolean(expandedPendingEdits[card.id]);
                const draft = getPendingDraft(card);
                const isBusy = busyPendingId === card.id || bulkApproving;

                return (
                  <div
                    key={card.id}
                    className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2.5">
                      <label className="inline-flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={!hasReadyLibraryMatch || isBusy} aria-label={`Chọn từ ${card.word}`} checked={chosenPendingIds.includes(card.id)} onChange={e=>setChosenPendingIds(ids=>e.target.checked?[...new Set([...ids,card.id])]:ids.filter(id=>id!==card.id))}/> Chọn</label>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-xs font-bold">
                            HS: {stu?.name ?? 'Học sinh'}
                          </span>
                          <span className="text-lg font-extrabold text-[var(--fc-ui-text)]">
                            {card.word}
                          </span>
                          {hasReadyLibraryMatch ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/35 text-xs font-bold">
                              <Sparkles className="w-3 h-3" />
                              <span>Đã có sẵn trong Kho chung</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30 text-xs font-semibold">
                              Từ mới chưa có trong Kho chung
                            </span>
                          )}
                          {card.source_label ? (
                            <span className="text-[11px] text-fc-muted">
                              • Nguồn: {card.source_label}
                            </span>
                          ) : null}
                        </div>

                        {card.example_sentence ? (
                          <p className="text-xs sm:text-sm text-fc-text bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]/80 rounded-xl px-3 py-2">
                            <span className="font-semibold text-fc-muted mr-1.5">
                              Ngữ cảnh:
                            </span>
                            &ldquo;{card.example_sentence}&rdquo;
                          </p>
                        ) : null}

                        {card.student_note ? (
                          <p className="text-xs font-medium text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] rounded-xl px-3 py-1.5">
                            <b>Ghi chú của học sinh:</b> {card.student_note}
                          </p>
                        ) : null}
                      </div>

                      {hasReadyLibraryMatch && !isEditingInline ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOneClickApprove(card)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" />
                            <span>Duyệt ngay (1-click)</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setExpandedPendingEdits((p) => ({ ...p, [card.id]: true }))
                            }
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-fc-workspace hover:bg-fc-divider text-fc-text text-xs font-semibold"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRejectPending(card)}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 text-xs font-semibold"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Từ chối</span>
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {/* Preview meaning when matched in Library and collapsed */}
                    {hasReadyLibraryMatch && !isEditingInline && libMatch ? (
                      <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)]/60 border border-[var(--fc-study-success)]/25 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="space-y-0.5">
                          <div className="text-[var(--fc-study-success-ink)]">
                            <b>Nghĩa TOEIC (Kho chung):</b> {libMatch.toeic_meaning}
                            {libMatch.part_of_speech
                              ? ` (${libMatch.part_of_speech})`
                              : ''}
                          </div>
                          {libMatch.common_trap_meaning ? (
                            <div className="text-[var(--fc-study-error)]">
                              <b>Nghĩa bẫy:</b> {libMatch.common_trap_meaning}
                            </div>
                          ) : null}
                        </div>
                        {libMatch.media_url ? (
                          <VocabMediaPreview
                            variant="thumbnail"
                            lazyPlay
                            mediaUrl={libMatch.media_url}
                            mediaType={libMatch.media_type}
                            alt={libMatch.word}
                            enableZoom
                            className="h-16 w-24 rounded-lg border border-[var(--fc-study-success)]/25 object-cover bg-white"
                          />
                        ) : null}
                      </div>
                    ) : null}

                    {/* Inline Editor for New Words (or when Sửa clicked) */}
                    {isEditingInline ? (
                      <div className="p-3.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-semibold text-fc-muted mb-1">
                              Từ / Cụm từ chuẩn *
                            </label>
                            <input
                              type="text"
                              value={draft.word}
                              onChange={(e) =>
                                updatePendingDraftField(card, { word: e.target.value })
                              }
                              className="w-full px-3 py-1.5 text-sm font-bold bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-fc-muted mb-1">
                              Loại từ
                            </label>
                            <input
                              type="text"
                              value={draft.part_of_speech}
                              onChange={(e) =>
                                updatePendingDraftField(card, {
                                  part_of_speech: e.target.value,
                                })
                              }
                              placeholder="n. / v. / adj."
                              className="w-full px-3 py-1.5 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-[var(--fc-study-success-ink)] mb-1">
                              Nghĩa công sở TOEIC *
                            </label>
                            <input
                              type="text"
                              value={draft.toeic_meaning}
                              onChange={(e) =>
                                updatePendingDraftField(card, {
                                  toeic_meaning: e.target.value,
                                })
                              }
                              placeholder="Nhập nghĩa TOEIC chuẩn..."
                              className="w-full px-3 py-1.5 text-sm bg-white border border-[var(--fc-study-success)]/35 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-[var(--fc-study-error)] mb-1">
                              Nghĩa bẫy hay nhầm (tùy chọn)
                            </label>
                            <input
                              type="text"
                              value={draft.common_trap_meaning}
                              onChange={(e) =>
                                updatePendingDraftField(card, {
                                  common_trap_meaning: e.target.value,
                                })
                              }
                              placeholder="Nghĩa phổ thông dễ bẫy..."
                              className="w-full px-3 py-1.5 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                            <label className="block text-[11px] font-semibold text-fc-muted">
                              Câu ví dụ ngữ cảnh
                            </label>
                            <ExampleLookupButton
                              word={draft.word}
                              onApply={({ example: suggestedEx, ipa, partOfSpeech }) =>
                                updatePendingDraftField(card, {
                                  ...(suggestedEx ? { example_sentence: suggestedEx } : {}),
                                  part_of_speech: ipa
                                    ? mergePosAndIpa(
                                        draft.part_of_speech || partOfSpeech || '',
                                        ipa
                                      )
                                    : draft.part_of_speech || partOfSpeech || '',
                                })
                              }
                            />
                          </div>
                          <input
                            type="text"
                            value={draft.example_sentence}
                            onChange={(e) =>
                              updatePendingDraftField(card, {
                                example_sentence: e.target.value,
                              })
                            }
                            className="w-full px-3 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                          />
                        </div>

                        <VocabMediaInputField
                          compact
                          word={draft.word}
                          mediaUrl={draft.media_url}
                          mediaType={draft.media_type}
                          onChangeMedia={(url, mt) =>
                            updatePendingDraftField(card, {
                              media_url: url,
                              media_type: mt,
                            })
                          }
                        />

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          {hasReadyLibraryMatch ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPendingEdits((p) => ({
                                  ...p,
                                  [card.id]: false,
                                }))
                              }
                              className="px-3 py-1.5 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                            >
                              Thu gọn
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRejectPending(card)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--fc-study-error)] bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 rounded-lg hover:bg-[var(--fc-study-error-bg)]"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Từ chối</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOneClickApprove(card)}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] rounded-lg disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {isBusy
                                ? 'Đang duyệt...'
                                : 'Duyệt & Lưu vào Kho chung'}
                            </span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* =====================================================================
          SUB-TAB 3: KHO TỪ VỰNG CHUNG (MASTER LIBRARY)
         ===================================================================== */}
      {subTab === 'master_library' ? (
        <div className="space-y-4">
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-[var(--fc-ui-text)]">
                  Kho Từ vựng dùng chung ({vocabLibrary.length} từ duy nhất)
                </div>
                <p className="text-xs text-fc-muted mt-0.5">
                  Soạn nghĩa TOEIC &amp; gắn ảnh GIF 1 lần duy nhất — chọn nhiều từ để giao nhanh cho bất kỳ học sinh mới nào mà không phải gõ lại.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedLibIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => openAssignModalForIds(selectedLibIds)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs sm:text-sm font-bold shadow-xs"
                  >
                    <Send className="w-4 h-4" />
                    <span>Giao cho Học sinh... ({selectedLibIds.length} từ)</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={openCreateLibModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs sm:text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm từ vào Kho chung</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-fc-divider">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-fc-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={libSearch}
                  onChange={(e) => setLibSearch(e.target.value)}
                  placeholder="Tìm kiếm từ, nghĩa TOEIC, nghĩa bẫy trong Kho chung..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {allLibraryTags.length > 0 ? (
                  <select
                    value={libTagFilter}
                    onChange={(e) => setLibTagFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg bg-white"
                  >
                    <option value="all">Mọi chủ đề / Tag</option>
                    {allLibraryTags.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                ) : null}

                <button
                  type="button"
                  onClick={() => setLibOnlyMedia((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    libOnlyMedia
                      ? 'bg-fc-selected text-fc-hover border-fc-selected-border'
                      : 'bg-white text-fc-muted border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Có Ảnh/GIF</span>
                </button>

                {filteredLibrary.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const allFilteredIds = filteredLibrary.map((i) => i.id);
                      const allSelected = allFilteredIds.every((id) =>
                        selectedLibIds.includes(id)
                      );
                      if (allSelected) {
                        setSelectedLibIds((prev) =>
                          prev.filter((id) => !allFilteredIds.includes(id))
                        );
                      } else {
                        setSelectedLibIds(
                          Array.from(new Set([...selectedLibIds, ...allFilteredIds]))
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-fc-workspace hover:bg-fc-divider text-fc-text"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>Chọn tất cả ({filteredLibrary.length})</span>
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {filteredLibrary.length === 0 ? (
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-fc-muted">
              Không tìm thấy từ vựng nào trong Kho chung khớp với bộ lọc hiện tại.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {pagedLibrary.map((item) => {
                const checked = selectedLibIds.includes(item.id);
                const studyingCount =
                  studentCountByLibNorm.get(item.word.trim().toLowerCase()) ?? 0;

                return (
                  <div
                    key={item.id}
                    className={`bg-white border rounded-xl p-4 space-y-3 transition-colors ${
                      checked
                        ? 'border-fc-primary ring-2 ring-fc-selected-border'
                        : 'border-[var(--fc-ui-divider)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedLibIds((p) => [...p, item.id]);
                            } else {
                              setSelectedLibIds((p) => p.filter((x) => x !== item.id));
                            }
                          }}
                          className="mt-1.5 w-4 h-4 rounded border-fc-control text-[var(--fc-study-primary)] focus:ring-[var(--fc-study-primary)]"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-lg font-bold text-[var(--fc-ui-text)]">
                              {item.word}
                            </span>
                            {item.part_of_speech ? (
                              <span className="text-xs px-1.5 py-0.5 bg-fc-workspace text-fc-muted rounded">
                                {item.part_of_speech}
                              </span>
                            ) : null}
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]">
                              <Users className="w-3 h-3" />
                              <span>{studyingCount} HS đang học</span>
                            </span>
                            {item.contributor_name || item.created_by_student_id ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25">
                                🌟 Đóng góp: {item.contributor_name || 'Học sinh'}
                              </span>
                            ) : null}
                          </div>

                          {(item.tags ?? []).length > 0 ? (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {(item.tags ?? []).map((tag) => (
                                <span
                                  key={tag}
                                  className="text-[10px] font-medium px-2 py-0.5 rounded bg-fc-workspace text-fc-muted"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </label>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openAssignModalForIds([item.id])}
                          className="px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-xs font-semibold"
                          title="Giao từ này cho học sinh"
                        >
                          Giao HS
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditLibModal(item)}
                          className="p-1.5 text-fc-muted hover:text-fc-primary rounded-lg"
                          title="Sửa từ trong Kho chung"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteLibTarget(item)}
                          className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)] rounded-lg"
                          title="Xóa khỏi Kho chung"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25">
                        <div className="text-[11px] font-semibold text-[var(--fc-study-error)] mb-0.5">
                          Nghĩa cũ hay nhầm
                        </div>
                        <div className="text-xs font-medium text-[var(--fc-study-error)]">
                          {item.common_trap_meaning || '—'}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25">
                        <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)] mb-0.5">
                          Nghĩa công sở TOEIC
                        </div>
                        <div className="text-xs font-semibold text-[var(--fc-study-success-ink)]">
                          {item.toeic_meaning}
                        </div>
                      </div>
                    </div>

                    {item.example_sentence ? (
                      <div className="p-2.5 rounded-lg bg-[var(--fc-study-workspace)] border border-fc-divider text-xs text-fc-text flex items-start gap-2">
                        <BookOpen className="w-3.5 h-3.5 text-fc-muted shrink-0 mt-0.5" />
                        <span>"{item.example_sentence}"</span>
                      </div>
                    ) : null}

                    {item.media_url ? (
                      <VocabMediaPreview
                        variant="thumbnail"
                        lazyPlay
                        mediaUrl={item.media_url}
                        mediaType={item.media_type}
                        alt={item.word}
                        enableZoom
                        className="h-24 w-36 rounded-lg border border-[var(--fc-ui-divider)] object-cover bg-[var(--fc-study-workspace)]"
                      />
                    ) : null}
                  </div>
                );
              })}
              </div>
              {totalLibraryPages > 1 ? (
                <div className="flex justify-center pt-2">
                  <FcPagination
                    currentPage={safeLibraryPage}
                    totalPages={totalLibraryPages}
                    onPageChange={setLibraryPage}
                  />
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* =====================================================================
          SUB-TAB 4: NHẠC SÀN AUDITION 3D DO GIÁO VIÊN GỬI
         ===================================================================== */}
      {subTab === 'audition_songs' ? (
        <TeacherAuditionSongsPanel
          teacherId={teacherId}
          students={students}
          onNotify={onNotify}
        />
      ) : null}

      {/* =====================================================================
          SUB-TAB 5: BẢN ĐỒ PARAPHRASE
         ===================================================================== */}
      {subTab === 'paraphrase' ? (
        <Suspense
          fallback={
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-8 text-center text-xs text-fc-muted">
              Đang tải Bản đồ Paraphrase...
            </div>
          }
        >
          <TeacherParaphraseWorkspace />
        </Suspense>
      ) : null}

      {/* =====================================================================
          MODAL 1: THÊM / SỬA THẺ TỪ CỦA HỌC SINH (CÓ TÁI SỬ DỤNG 1-CLICK)
         ===================================================================== */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Chỉnh sửa thẻ từ học sinh' : 'Thêm từ đa nghĩa / Collocation'}
        subtitle="Tự động đồng bộ vào Kho từ vựng chung để tái sử dụng cho các học sinh sau"
      >
        <form onSubmit={handleSaveCard} className="space-y-3.5">
          {!editing && students.length > 1 ? (
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Giao cho Học sinh
              </label>
              <select
                value={cardStudentId}
                onChange={(e) => setCardStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="grid grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={word}
              onChange={(e) => setWord(e.target.value)}
              placeholder="Từ vựng *"
              className="col-span-2 px-3 py-2 text-sm font-semibold border border-[var(--fc-ui-divider)] rounded-lg"
            />
            <input
              type="text"
              value={pos}
              onChange={(e) => setPos(e.target.value)}
              placeholder="Loại từ (v./n.)"
              className="px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>

          {matchedLibInCardModal ? (
            <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-xs text-[var(--fc-study-success-ink)] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5 font-bold text-[var(--fc-study-success-ink)]">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Đã có sẵn trong Kho từ vựng chung</span>
                </div>
                <p className="truncate">
                  <b>{matchedLibInCardModal.word}</b> → {matchedLibInCardModal.toeic_meaning}
                </p>
              </div>
              <button
                type="button"
                onClick={applyLibraryToCardForm}
                className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white font-bold text-xs shrink-0"
              >
                Tái sử dụng từ Kho chung
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={trapMeaning}
              onChange={(e) => setTrapMeaning(e.target.value)}
              placeholder="Nghĩa cũ hay nhầm (tùy chọn)"
              className="px-3 py-2 text-sm bg-[var(--fc-study-error-bg)]/40 border border-[var(--fc-study-error)]/25 rounded-lg"
            />
            <input
              type="text"
              required
              value={toeicMeaning}
              onChange={(e) => setToeicMeaning(e.target.value)}
              placeholder="Nghĩa công sở TOEIC *"
              className="px-3 py-2 text-sm bg-[var(--fc-study-success-bg)]/40 border border-[var(--fc-study-success)]/25 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-fc-text">
                Câu ví dụ gốc *{' '}
                <span className="font-normal text-fc-muted">
                  (Có thể kèm dịch: Câu Anh | Nghĩa Việt)
                </span>
              </label>
              <ExampleLookupButton
                word={word}
                onApply={({ example: suggestedEx, ipa, partOfSpeech }) => {
                  if (suggestedEx) setExample(suggestedEx);
                  if (ipa) {
                    setPos((prevPos) => mergePosAndIpa(prevPos || partOfSpeech || '', ipa));
                  } else if (partOfSpeech && !pos.trim()) {
                    setPos(partOfSpeech);
                  }
                }}
              />
            </div>
            <textarea
              rows={2}
              required
              value={example}
              onChange={(e) => setExample(e.target.value)}
              placeholder="Câu ví dụ gốc ETS * (hoặc bấm ✨ Gợi ý câu ví dụ chuẩn)"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>

          <VocabMediaInputField
            word={word}
            mediaUrl={mediaUrl}
            mediaType={mediaType}
            onChangeMedia={(url, mt) => {
              setMediaUrl(url);
              setMediaType(mt);
            }}
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Nguồn đề"
              className="px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
            />
            <select
              value={cohort}
              onChange={(e) => setCohort(e.target.value as 'recent' | 'older')}
              className="px-3 py-2 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            >
              <option value="recent">Từ mới buổi trước</option>
              <option value="older">Từ cũ 1–2 tuần trước</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-fc-primary rounded-lg"
            >
              Lưu thẻ từ &amp; Đồng bộ Kho chung
            </button>
          </div>
        </form>
      </Modal>

      {/* =====================================================================
          MODAL 2: THÊM / SỬA TỪ TRONG KHO CHUNG (MASTER LIBRARY)
         ===================================================================== */}
      <Modal
        open={libModalOpen}
        onClose={() => setLibModalOpen(false)}
        title={
          editingLib
            ? 'Chỉnh sửa từ trong Kho từ vựng chung'
            : 'Thêm từ mới vào Kho từ vựng chung'
        }
        subtitle="Từ trong Kho chung không phân biệt hoa/thường và dùng chung cho mọi học sinh"
      >
        <form onSubmit={handleSaveLibItem} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={libWord}
              onChange={(e) => setLibWord(e.target.value)}
              placeholder="Từ / Cụm từ *"
              className="col-span-2 px-3 py-2 text-sm font-bold border border-[var(--fc-ui-divider)] rounded-lg"
            />
            <input
              type="text"
              value={libPos}
              onChange={(e) => setLibPos(e.target.value)}
              placeholder="Loại từ (n./v.)"
              className="px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={libTrap}
              onChange={(e) => setLibTrap(e.target.value)}
              placeholder="Nghĩa cũ hay nhầm (tùy chọn)"
              className="px-3 py-2 text-sm bg-[var(--fc-study-error-bg)]/40 border border-[var(--fc-study-error)]/25 rounded-lg"
            />
            <input
              type="text"
              required
              value={libMeaning}
              onChange={(e) => setLibMeaning(e.target.value)}
              placeholder="Nghĩa công sở TOEIC *"
              className="px-3 py-2 text-sm bg-[var(--fc-study-success-bg)]/40 border border-[var(--fc-study-success)]/25 rounded-lg"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-fc-text">
                Câu ví dụ chuẩn
              </label>
              <ExampleLookupButton
                word={libWord}
                onApply={({ example: suggestedEx, ipa, partOfSpeech }) => {
                  if (suggestedEx) setLibExample(suggestedEx);
                  if (ipa) {
                    setLibPos((prevPos) =>
                      mergePosAndIpa(prevPos || partOfSpeech || '', ipa)
                    );
                  } else if (partOfSpeech && !libPos.trim()) {
                    setLibPos(partOfSpeech);
                  }
                }}
              />
            </div>
            <textarea
              rows={2}
              value={libExample}
              onChange={(e) => setLibExample(e.target.value)}
              placeholder="Câu ví dụ chuẩn (tùy chọn)"
              className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>

          <input
            type="text"
            value={libTagsText}
            onChange={(e) => setLibTagsText(e.target.value)}
            placeholder="Chủ đề / Tags (cách nhau bởi dấu phẩy, VD: Part 5, Hợp đồng, ETS 2024)"
            className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
          />

          <VocabMediaInputField
            word={libWord}
            mediaUrl={libMediaUrl}
            mediaType={libMediaType}
            onChangeMedia={(url, mt) => {
              setLibMediaUrl(url);
              setLibMediaType(mt);
            }}
          />

          {editingLib ? (
            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-fc-selected/70 border border-fc-selected-border cursor-pointer text-xs text-fc-pressed font-medium">
              <input
                type="checkbox"
                checked={syncLibToStudents}
                onChange={(e) => setSyncLibToStudents(e.target.checked)}
                className="w-4 h-4 rounded border-fc-selected-border text-fc-primary"
              />
              <span>
                Đồng bộ cập nhật nghĩa &amp; ảnh minh họa sang tất cả học sinh đang học từ này
              </span>
            </label>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLibModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingLib}
              className="px-4 py-2 text-xs font-semibold text-white bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] rounded-lg disabled:opacity-50"
            >
              {savingLib ? 'Đang lưu...' : 'Lưu vào Kho chung'}
            </button>
          </div>
        </form>
      </Modal>

      {/* =====================================================================
          MODAL 3: GIAO TỪ TỪ KHO CHUNG CHO 1 HOẶC NHIỀU HỌC SINH
         ===================================================================== */}
      <Modal
        open={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title={`Giao ${assignTargetLibIds.length} từ vựng cho Học sinh`}
        subtitle="Hệ thống sẽ tự động bỏ qua những từ mà học sinh đã có sẵn trong bộ học"
      >
        <form onSubmit={handleConfirmAssignLibrary} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-fc-text">
                Chọn Học sinh nhận từ vựng ({assignStudentIds.length}/{students.length})
              </label>
              {students.length > 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setAssignStudentIds(
                      assignStudentIds.length === students.length
                        ? []
                        : students.map((s) => s.id)
                    )
                  }
                  className="text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
                >
                  {assignStudentIds.length === students.length
                    ? 'Bỏ chọn tất cả'
                    : 'Chọn tất cả học sinh'}
                </button>
              ) : null}
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-fc-divider border border-[var(--fc-ui-divider)] rounded-xl">
              {students.map((s) => {
                const checked = assignStudentIds.includes(s.id);
                return (
                  <label
                    key={s.id}
                    className="flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--fc-study-workspace)] cursor-pointer text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setAssignStudentIds((p) => [...p, s.id]);
                          } else {
                            setAssignStudentIds((p) => p.filter((id) => id !== s.id));
                          }
                        }}
                        className="w-4 h-4 rounded border-fc-control text-[var(--fc-study-primary)]"
                      />
                      <span className="font-semibold text-[var(--fc-ui-text)]">{s.name}</span>
                    </div>
                    <span className="text-xs text-fc-muted">PIN: {s.pin_code}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssignModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={assigningBusy || assignStudentIds.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] rounded-lg disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{assigningBusy ? 'Đang giao...' : 'Xác nhận giao từ vựng'}</span>
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa thẻ từ của học sinh?"
        message={
          deleteTarget
            ? `Xóa từ "${deleteTarget.word}" khỏi bộ học của học sinh này? (Từ gốc trong Kho chung vẫn được giữ nguyên)`
            : ''
        }
        confirmLabel="Xóa khỏi bộ HS"
        onConfirm={() => {
          if (deleteTarget) void onDeleteCard(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteLibTarget)}
        title="Xóa từ khỏi Kho từ vựng chung?"
        message={
          deleteLibTarget
            ? `Xóa từ "${deleteLibTarget.word}" khỏi Kho chung? Các thẻ đã giao cho học sinh trước đó sẽ không bị mất.`
            : ''
        }
        confirmLabel="Xóa khỏi Kho chung"
        onConfirm={async () => {
          if (deleteLibTarget) {
            try {
              await dataService.deleteVocabLibraryItem(deleteLibTarget.id);
              await onReloadWorkspace();
              onNotify?.(`Đã xóa "${deleteLibTarget.word}" khỏi Kho chung.`, 'info');
            } catch (err) {
              onNotify?.(
                err instanceof Error ? err.message : 'Không thể xóa từ khỏi Kho chung.',
                'error'
              );
            }
          }
          setDeleteLibTarget(null);
        }}
        onCancel={() => setDeleteLibTarget(null)}
      />

      {onBulkImportCards ? (
        <BulkImportVocabModal
          open={bulkModalOpen}
          onClose={() => setBulkModalOpen(false)}
          students={students}
          existingVocabCards={approvedCardsAll}
          onBulkImport={onBulkImportCards}
        />
      ) : null}
    </div>
  );
};
