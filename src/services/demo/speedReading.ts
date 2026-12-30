import { loadDemoSnapshot } from './storage';
import { DEFAULT_ENABLED_MODES, DEFAULT_PACER_CONFIG, SpeedReadingAttemptContext, SpeedReadingAttemptRecord, SpeedReadingComprehensionReviewItem, SpeedReadingScanReviewItem, SpeedReadingScanSubmissionItem, SpeedReadingTaskRecord, StudentSpeedReadingHubPayload } from '../../types';
import { calculateWpm, countEnglishWords } from '../../utils/speedReadingEngine';

// ============================================================================
// Demo Store Implementations: Speed Reading Lab & Targeted Error Redo
// ============================================================================
const SAMPLE_SPEED_PASSAGE = `Urban vertical farming has evolved from an experimental concept into a practical solution for crowded cities. By stacking crops indoors under precision LED lighting, modern farms use up to 95 percent less water than traditional open fields. Moreover, growing leafy greens inside vacant warehouses cuts transportation distances from thousands of kilometers to just a few city blocks.

Critics still point out that high electricity costs limit which crops are profitable. For instance, wheat and rice require too much energy per calorie to grow indoors. However, engineers are rapidly pairing vertical farms with solar microgrids and waste heat from nearby data centers. In Singapore, a rooftop facility already supplies fresh herbs to forty local supermarkets year-round, proving that clean urban agriculture can scale efficiently when energy and logistics align.`;

export const DEMO_SPEED_READING_TASKS: SpeedReadingTaskRecord[] = [
  {
    id: 'sample-sr-1',
    title: 'Urban Vertical Farming & Sustainable Cities',
    topic: 'Environment & Urban Innovation',
    cefr_level: 'B2',
    track: 'ielts',
    status: 'published',
    passage_text: SAMPLE_SPEED_PASSAGE,
    word_count: countEnglishWords(SAMPLE_SPEED_PASSAGE),
    custom_chunks: null,
    enabled_modes: { ...DEFAULT_ENABLED_MODES },
    pacer_config: { ...DEFAULT_PACER_CONFIG },
    comprehension_questions: [
      {
        id: 'sq-1',
        question: 'What is the main advantage of indoor vertical farms mentioned in paragraph 1?',
        options: {
          A: 'They eliminate the need for lighting completely.',
          B: 'They reduce water usage dramatically and shorten food transport.',
          C: 'They can produce rice cheaper than open fields.',
          D: 'They only operate during summer months.',
        },
        correct_option: 'B',
        explanation: 'Đoạn 1 nêu nông trại thẳng đứng tiết kiệm tới 95% nước và rút ngắn quãng đường vận chuyển xuống vài dãy phố.',
      },
      {
        id: 'sq-2',
        question: 'Why are wheat and rice currently unsuitable for indoor farming?',
        options: {
          A: 'They require too much electricity per calorie produced.',
          B: 'Supermarkets prefer imported grains.',
          C: 'LED lighting damages grain roots.',
          D: 'Warehouses lack enough rooftop space.',
        },
        correct_option: 'A',
        explanation: 'Đoạn 2 nêu rõ: "wheat and rice require too much energy per calorie to grow indoors."',
      },
      {
        id: 'sq-3',
        question: 'How are engineers addressing high power consumption?',
        options: {
          A: 'By banning LED lights in warehouses.',
          B: 'By moving farms back to rural valleys.',
          C: 'By combining solar microgrids and waste heat from data centers.',
          D: 'By watering crops less frequently.',
        },
        correct_option: 'C',
        explanation: 'Kỹ sư đang kết hợp lưới điện mặt trời mini và nhiệt thải từ trung tâm dữ liệu gần đó.',
      },
    ],
    scan_items: [
      {
        id: 'scan-1',
        prompt: 'Tìm câu chứa con số phần trăm nước được tiết kiệm nhờ nông trại thẳng đứng.',
        target_sentence_index: 1,
        time_limit_seconds: 20,
        explanation: 'Câu thứ 2: "...use up to 95 percent less water than traditional open fields."',
      },
      {
        id: 'scan-2',
        prompt: 'Tìm câu nêu ví dụ thành phố Singapore đang cung cấp rau thơm cho 40 siêu thị.',
        target_sentence_index: 6,
        time_limit_seconds: 20,
        explanation: 'Câu cuối cùng nhắc tới Singapore và forty local supermarkets.',
      },
    ],
    target_class_ids: [],
    assigned_student_ids: ['stu-01'],
    allow_self_practice: true,
    due_at: null,
    created_at: new Date().toISOString(),
  },
];

export interface SubmitSpeedReadingAttemptParams {
  pinCode: string;
  task: SpeedReadingTaskRecord;
  studentId: string;
  attemptContext: SpeedReadingAttemptContext;
  pacerMaxWpm?: number | null;
  readingSeconds?: number | null;
  quizAnswers?: Record<string, 'A' | 'B' | 'C' | 'D'>;
  scanAnswers?: SpeedReadingScanSubmissionItem[];
  comprehensionCorrect?: number;
  comprehensionTotal?: number;
  scanCorrect?: number;
  scanTotal?: number;
  scanAvgSeconds?: number;
  tabSwitchCount: number;
}

export function gradeSpeedReadingLocally(params: SubmitSpeedReadingAttemptParams): {
  comprehensionCorrect: number;
  comprehensionTotal: number;
  comprehensionPct: number;
  scanCorrect: number;
  scanTotal: number;
  scanAvgSeconds: number;
  comprehensionReview: SpeedReadingComprehensionReviewItem[];
  scanReview: SpeedReadingScanReviewItem[];
} {
  const { task, quizAnswers, scanAnswers } = params;
  const timedEnabled = task.enabled_modes?.timed_wpm ?? true;
  const scanEnabled = task.enabled_modes?.skim_scan ?? true;

  const comprehensionReview: SpeedReadingComprehensionReviewItem[] = [];
  let comprehensionCorrect = 0;
  const compQs = timedEnabled ? task.comprehension_questions : [];
  compQs.forEach((q) => {
    const picked = quizAnswers?.[q.id] ?? null;
    const expected = String(q.correct_option ?? '').trim().toUpperCase();
    const isOk = Boolean(picked && expected && picked.trim().toUpperCase() === expected);
    if (isOk) comprehensionCorrect += 1;
    comprehensionReview.push({
      id: q.id,
      question: q.question,
      options: q.options,
      correct_option: expected,
      explanation: q.explanation,
      selected_option: picked,
      is_correct: isOk,
    });
  });

  const comprehensionTotal = compQs.length;
  const hasAnyQuizInput = Boolean(quizAnswers && Object.keys(quizAnswers).length > 0);
  const finalCompCorrect =
    hasAnyQuizInput || compQs.every((q) => Boolean(q.correct_option))
      ? comprehensionCorrect
      : (params.comprehensionCorrect ?? 0);
  const comprehensionPct =
    comprehensionTotal > 0
      ? Math.round((finalCompCorrect / comprehensionTotal) * 1000) / 10
      : 0;

  const scanReview: SpeedReadingScanReviewItem[] = [];
  let scanCorrect = 0;
  let sumReaction = 0;
  let timedScanCnt = 0;
  const scanItems = scanEnabled ? task.scan_items : [];
  scanItems.forEach((si, idx) => {
    const sub =
      scanAnswers?.find((a) => a.id === si.id) ?? scanAnswers?.[idx] ?? null;
    const pickedIdx =
      sub && typeof sub.picked_sentence_index === 'number'
        ? sub.picked_sentence_index
        : null;
    const targetIdx =
      typeof si.target_sentence_index === 'number' ? si.target_sentence_index : -1;
    const isOk = pickedIdx !== null && targetIdx >= 0 && pickedIdx === targetIdx;
    if (isOk) scanCorrect += 1;
    if (sub && Number.isFinite(sub.reaction_sec)) {
      sumReaction += Math.max(0, sub.reaction_sec);
      timedScanCnt += 1;
    }
    scanReview.push({
      id: si.id,
      prompt: si.prompt,
      target_sentence_index: targetIdx,
      time_limit_seconds: si.time_limit_seconds,
      explanation: si.explanation,
      picked_sentence_index: pickedIdx,
      is_correct: isOk,
    });
  });

  const scanTotal = scanItems.length;
  const hasAnyScanInput = Boolean(scanAnswers && scanAnswers.length > 0);
  const finalScanCorrect =
    hasAnyScanInput || scanItems.every((si) => typeof si.target_sentence_index === 'number')
      ? scanCorrect
      : (params.scanCorrect ?? 0);
  const scanAvgSeconds =
    timedScanCnt > 0
      ? Number((sumReaction / timedScanCnt).toFixed(2))
      : Number((params.scanAvgSeconds ?? 0).toFixed(2));

  return {
    comprehensionCorrect: finalCompCorrect,
    comprehensionTotal,
    comprehensionPct,
    scanCorrect: finalScanCorrect,
    scanTotal,
    scanAvgSeconds,
    comprehensionReview,
    scanReview,
  };
}

export function demoGetStudentSpeedReadingHub(
  pinCode: string,
  options?: { studentId?: string | null }
): StudentSpeedReadingHubPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pinCode.trim().toUpperCase();
  const stu =
    (options?.studentId
      ? snap.students.find((s) => s.id === options.studentId)
      : undefined) ??
    snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  const stuId = stu?.id ?? options?.studentId ?? '';
  const isTestStu = Boolean(stu?.is_test_student || stu?.is_demo_account);
  const clsSet = new Set(
    (snap.classMembers ?? [])
      .filter((cm) => cm.student_id === stuId)
      .map((cm) => cm.class_id)
  );
  const assigned = DEMO_SPEED_READING_TASKS.filter(
    (t) =>
      t.status === 'published' &&
      (isTestStu ||
        (t.assigned_student_ids ?? []).includes(stuId) ||
        (t.target_class_ids ?? []).some((cid) => clsSet.has(cid)))
  );
  return {
    student: {
      id: stuId || 'demo-student',
      name: stu?.name ?? 'Học sinh Demo',
      is_demo_account: stu?.is_demo_account ?? true,
      is_test_student: stu?.is_test_student,
    },
    assigned_tasks: assigned,
    self_practice_tasks: assigned,
    attempts: [],
  };
}

export function demoSubmitSpeedReadingAttempt(
  params: SubmitSpeedReadingAttemptParams
): SpeedReadingAttemptRecord {
  const readingSec =
    typeof params.readingSeconds === 'number' && params.readingSeconds > 0
      ? Number(params.readingSeconds.toFixed(2))
      : null;
  const { wpm, isSuspicious } =
    readingSec !== null
      ? calculateWpm(params.task.word_count, readingSec)
      : { wpm: null as number | null, isSuspicious: false };
  const graded = gradeSpeedReadingLocally(params);
  return {
    id: `demo-sr-att-${Date.now()}`,
    task_id: params.task.id,
    student_id: params.studentId,
    attempt_context: params.attemptContext,
    pacer_max_wpm: params.pacerMaxWpm ?? null,
    reading_seconds: readingSec,
    wpm_score: wpm,
    is_suspicious_wpm: isSuspicious,
    comprehension_correct: graded.comprehensionCorrect,
    comprehension_total: graded.comprehensionTotal,
    comprehension_pct: graded.comprehensionPct,
    scan_correct: graded.scanCorrect,
    scan_total: graded.scanTotal,
    scan_avg_seconds: graded.scanAvgSeconds,
    tab_switch_count: params.tabSwitchCount,
    created_at: new Date().toISOString(),
    task_title: params.task.title,
    comprehension_review: graded.comprehensionReview,
    scan_review: graded.scanReview,
  };
}
