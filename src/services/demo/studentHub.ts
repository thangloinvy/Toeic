import { saveDemoSnapshot, loadDemoSnapshot } from './storage';
import { examDelivery } from '../../utils/studentDelivery';
import { DEMO_TEST_MIN_ARCADE_WORDS, buildDemoTestArcadeCards, isDemoUnlockPin } from '../../utils/vocabGames';
import { StudentHubAssignmentItem, StudentHubPayload, StudentRecord, WorkspaceSnapshot, isTestStudentAccount } from '../../types';

function buildDemoStudentHubPayload(
  snap: WorkspaceSnapshot,
  studentId: string
): StudentHubPayload {
  const student = snap.students.find((s) => s.id === studentId);
  if (!student) {
    throw new Error('Không tìm thấy hồ sơ học sinh.');
  }

  const studentClassIds = new Set(
    (snap.classMembers ?? [])
      .filter((cm) => cm.student_id === student.id)
      .map((cm) => cm.class_id)
  );
  const classes = (snap.classes ?? [])
    .filter((c) => !c.is_archived && studentClassIds.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      primary_track: c.primary_track,
      color: c.color,
    }));

  const submittedAssignIds = new Set<string>();
  const submissionsByAssignment = new Map<string, WorkspaceSnapshot['submissions']>();
  for (const submission of snap.submissions) {
    if (submission.student_id !== student.id) continue;
    const id = submission.assignment_id;
    if (!submission.distribution_id) submittedAssignIds.add(id);
    const rows = submissionsByAssignment.get(id) ?? [];
    rows.push(submission);
    submissionsByAssignment.set(id, rows);
  }
  const questionCounts = new Map<string, number>();
  for (const { assignment_id: id } of snap.questions) {
    questionCounts.set(id, (questionCounts.get(id) ?? 0) + 1);
  }

  const isTestStu = isTestStudentAccount(student);
  const publishedAssignments: StudentHubAssignmentItem[] = snap.assignments
    .flatMap((base) => {
      if ((base.status ?? 'published') !== 'published') return [];
      const delivery = examDelivery(snap, base, student.id);
      return isTestStu || delivery.assigned || (!delivery.waveOnly && submittedAssignIds.has(base.id))
        ? [delivery.assignment] : [];
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => {
      const qCount = questionCounts.get(a.id) ?? 0;
      const latestSub = submissionsByAssignment.get(a.id)
        ?.sort((x, y) => Date.parse(y.submitted_at) - Date.parse(x.submitted_at))[0] ?? null;

      return {
        id: a.id,
        code: a.code,
        title: a.title,
        type: a.type,
        status: a.status ?? 'published',
        track: a.track ?? 'toeic',
        module_type: a.module_type ?? 'standard_exam',
        due_at: a.due_at ?? null,
        time_limit_minutes: a.time_limit_minutes,
        show_result_immediately: a.show_result_immediately,
        question_count: qCount,
        created_at: a.created_at,
        latest_submission: latestSub
          ? {
              id: latestSub.id,
              score_correct: latestSub.score_correct,
              score_total: latestSub.score_total,
              total_seconds: latestSub.total_seconds,
              submitted_at: latestSub.submitted_at,
              status: latestSub.status,
            }
          : null,
      };
    });

  const vocabCards = snap.vocabCards
    .filter((c) => c.student_id === student.id && (c.status ?? 'approved') === 'approved')
    .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));

  const pendingVocabCards = snap.vocabCards
    .filter((c) => c.student_id === student.id && c.status === 'pending')
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  const recentSessions = (snap.vocabGameSessions ?? [])
    .filter((g) => g.student_id === student.id)
    .sort((a, b) => b.played_at.localeCompare(a.played_at))
    .slice(0, 10);

  return {
    student: {
      id: student.id,
      name: student.name,
      current_listening: student.current_listening,
      current_reading: student.current_reading,
      target_score: student.target_score,
      active_tracks: student.active_tracks,
      track_targets: student.track_targets,
      baseline_scores: student.baseline_scores,
      current_scores: student.current_scores,
      is_demo_account: isTestStu,
      is_test_student: isTestStu,
      isTestStudent: isTestStu,
    },
    classes,
    assignments: publishedAssignments,
    vocab_cards: vocabCards,
    pending_vocab_cards: pendingVocabCards,
    recent_game_sessions: recentSessions,
  };
}

export function ensureDemoPin5678Student(snap: WorkspaceSnapshot): StudentRecord {
  const nowIso = new Date().toISOString();
  let changed = false;
  const found = snap.students.find((s) => s.pin_code.trim().toUpperCase() === '5678');
  let resolvedStudent: StudentRecord;

  if (!found) {
    resolvedStudent = {
      id: 'stu-demo-5678',
      name: 'Học sinh Demo (5678)',
      pin_code: '5678',
      current_listening: 300,
      current_reading: 260,
      target_score: 650,
      active_tracks: ['toeic'],
      track_targets: { toeic: { current_l: 300, current_r: 260, target: 650 } },
      baseline_scores: { toeic: 560 },
      current_scores: { toeic: 560 },
      is_demo_account: true,
      is_test_student: true,
      isTestStudent: true,
      created_at: nowIso,
    };
    snap.students = [...snap.students, resolvedStudent];
    changed = true;
  } else if (!found.is_demo_account || !found.is_test_student || !found.isTestStudent) {
    resolvedStudent = {
      ...found,
      is_demo_account: true,
      is_test_student: true,
      isTestStudent: true,
    };
    snap.students = snap.students.map((s) =>
      s.id === resolvedStudent.id ? resolvedStudent : s
    );
    changed = true;
  } else {
    resolvedStudent = found;
  }

  const existingWords = new Set(
    snap.vocabCards
      .filter(
        (c) => c.student_id === resolvedStudent.id && (c.status ?? 'approved') === 'approved'
      )
      .map((c) => c.word.trim().toLowerCase())
      .filter(Boolean)
  );

  if (existingWords.size < DEMO_TEST_MIN_ARCADE_WORDS) {
    const starterCards = buildDemoTestArcadeCards(resolvedStudent.id, nowIso).filter(
      (seed) => !existingWords.has(seed.word.trim().toLowerCase())
    );
    if (starterCards.length > 0) {
      snap.vocabCards = [...snap.vocabCards, ...starterCards];
      changed = true;
    }
  }

  if (changed) {
    saveDemoSnapshot(snap);
  }
  return resolvedStudent;
}

export function demoLoginStudentHub(pin: string): StudentHubPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim().toUpperCase();
  if (!cleanPin) {
    throw new Error('Vui lòng nhập mã PIN học sinh.');
  }
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Mã PIN không chính xác. (Gợi ý Demo: 4601)');
  }
  return buildDemoStudentHubPayload(snap, student.id);
}
