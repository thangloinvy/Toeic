import { loadDemoSnapshot, saveDemoSnapshot, makeId } from './storage';
import { examDelivery } from '../../utils/studentDelivery';
import { getErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { AssignmentRecord, AutoTagAnalysisSubmitItem, ErrorBankRecord, ErrorTagId, QuestionRecord, StudentAnswerSubmitItem, StudentExamStartPayload, StudentPublicExamInfo, StudentRecord, StudentSubmissionResult, StudentTagAttemptRecord, SubmissionAnswerRecord, SubmissionRecord, TagAttemptSubmitItem, TimeLogByPartSeconds, WorkspaceSnapshot, isTestStudentAccount } from '../../types';
import { autoTagErrorQuestion, classifyQuestionTargetTags } from '../../utils/errorAutoTagger';
import { SPACING_LOCK_MS, computeInterleavedMap, evaluateCbtThreshold, getAttemptDateKey, recomputeAllStudentTagMastery } from '../../utils/transferMasteryEngine';

export function demoGetAssignmentPublicInfo(code: string): StudentPublicExamInfo | null {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!assign) return null;
  const student = assign.student_id
    ? snap.students.find((s) => s.id === assign.student_id)
    : null;
  const qCount = snap.questions.filter((q) => q.assignment_id === assign.id).length;

  return {
    id: assign.id,
    code: assign.code,
    title: assign.title,
    type: assign.type,
    status: assign.status ?? 'published',
    time_limit_minutes: assign.time_limit_minutes,
    show_result_immediately: assign.show_result_immediately,
    student_name: student?.name ?? null,
    question_count: qCount,
  };
}

function demoExamResult(
  snap: WorkspaceSnapshot, assign: AssignmentRecord, student: StudentRecord,
  assignQuestions: QuestionRecord[], existingSub: SubmissionRecord
): StudentSubmissionResult {
  const existingAnsByQ = new Map(
    snap.submissionAnswers
      .filter((sa) => sa.submission_id === existingSub.id)
      .map((sa) => [sa.question_id, sa])
  );
  const replayReviewItems: StudentSubmissionResult['review_items'] = assign.show_result_immediately
    ? assignQuestions.map((q) => {
        const sa = existingAnsByQ.get(q.id);
        const selected = sa?.selected_option ?? null;
        const isCorrect = Boolean(sa?.is_correct);
        const isLucky = Boolean(sa?.is_lucky_guess);
        const latestErr =
          !isCorrect || !selected || isLucky
            ? snap.errorBank.find((eb) => eb.student_id === student.id && eb.question_id === q.id)
            : undefined;
        return {
          question_id: q.id,
          order_index: q.order_index,
          part: q.part,
          group_id: q.group_id ?? null,
          source_label: q.source_label,
          audio_url: q.audio_url ?? null,
          audio_script: q.audio_script ?? null,
          passage_text: q.passage_text ?? null,
          question_text: q.question_text,
          options: q.options,
          selected_option: selected,
          text_answer: sa?.text_answer ?? null,
          multi_selected_options: sa?.multi_selected_options ?? null,
          correct_option: q.correct_option,
          accepted_answers: q.accepted_answers,
          question_format: q.question_format,
          word_limit_rule: q.word_limit_rule ?? null,
          shared_options_pool: q.shared_options_pool ?? null,
          is_correct: isCorrect,
          is_lucky_guess: isLucky,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
          primary_tag: latestErr?.primary_tag ?? null,
          auto_tag_reason: latestErr?.auto_tag_reason ?? null,
          diagnostic_evidence: latestErr?.diagnostic_evidence ?? null,
        };
      })
    : [];
  return {
    submission_id: existingSub.id,
    assignment_title: assign.title,
    student_name: student.name,
    score_correct: existingSub.score_correct,
    score_total: existingSub.score_total,
    scaled_score: existingSub.scaled_score,
    score_scale_type: existingSub.score_scale_type,
    section_breakdown: existingSub.section_breakdown,
    total_seconds: existingSub.total_seconds,
    show_result_immediately: assign.show_result_immediately,
    idempotent_replay: true,
    review_items: replayReviewItems,
  };
}

export function demoStartStudentExam(
  code: string,
  pin: string
): StudentExamStartPayload {
  const snap = loadDemoSnapshot();
  const base = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!base) {
    throw new Error(`Không tìm thấy mã bài tập "${code}".`);
  }

  const cleanPin = pin.trim().toUpperCase();
  const pinStudent = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === cleanPin
  );
  if (!pinStudent) {
    throw new Error('Mã PIN 4 số không chính xác. (Gợi ý Demo: 4601)');
  }

  const isTestStu = isTestStudentAccount(pinStudent);
  const delivery = examDelivery(snap, base, pinStudent.id);
  const { assignment: assign } = delivery;
  if (!isTestStu) {
    if ((assign.status ?? 'published') !== 'published') throw new Error('ASSIGNMENT_NOT_PUBLISHED');
    if (!delivery.assigned && !delivery.openLink) {
      throw new Error('ASSIGNMENT_NOT_ASSIGNED: Bạn không nằm trong danh sách được giao bài này.');
    }
    if (!delivery.previous) delivery.checkAttempt();
  }
  const student = pinStudent;
  const blocked = !isTestStu ? delivery.attemptBlock : null;

  const orderedQuestions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);
  const previous = delivery.previous && (blocked || assign.show_result_immediately)
    ? demoExamResult(snap, assign, student, orderedQuestions, delivery.previous) : null;
  const questions = blocked ? [] : orderedQuestions
    .map(
      ({
        correct_option: _c,
        accepted_answers: _aa,
        explanation: _e,
        evidence_sentence: _ev,
        audio_script: _as,
        ...rest
      }) => rest
    );

  return {
    assignment: {
      id: assign.id,
      code: assign.code,
      title: assign.title,
      type: assign.type,
      status: assign.status ?? 'published',
      folder_id: assign.folder_id ?? null,
      due_at: assign.due_at,
      closes_at: assign.closes_at,
      allow_pause: assign.allow_pause,
      time_limit_minutes: assign.time_limit_minutes,
      show_result_immediately: assign.show_result_immediately,
      max_audio_replays: assign.max_audio_replays ?? null,
      pre_read_seconds: assign.pre_read_seconds ?? null,
      listening_mask_mode: assign.listening_mask_mode ?? 'exam_standard',
      allow_student_toggle_mask: assign.allow_student_toggle_mask ?? true,
    },
    student: {
      id: student.id,
      name: student.name,
      is_test_student: isTestStu,
      isTestStudent: isTestStu,
    },
    previous_result: previous,
    attempt_block: blocked,
    questions,
  };
}

export function demoResetAssignmentData(assignmentId: string): {
  deleted_submissions: number;
  deleted_error_bank: number;
} {
  const snap = loadDemoSnapshot();
  const qIds = new Set(
    snap.questions.filter((q) => q.assignment_id === assignmentId).map((q) => q.id)
  );
  const subIds = new Set(
    snap.submissions.filter((s) => s.assignment_id === assignmentId).map((s) => s.id)
  );

  const prevErrorCount = snap.errorBank.length;
  snap.errorBank = snap.errorBank.filter((eb) => !eb.question_id || !qIds.has(eb.question_id));
  const deletedErrors = prevErrorCount - snap.errorBank.length;

  snap.submissionAnswers = snap.submissionAnswers.filter(
    (sa) => !subIds.has(sa.submission_id)
  );
  const prevSubCount = snap.submissions.length;
  snap.submissions = snap.submissions.filter((s) => s.assignment_id !== assignmentId);
  const deletedSubs = prevSubCount - snap.submissions.length;

  saveDemoSnapshot(snap);
  return {
    deleted_submissions: deletedSubs,
    deleted_error_bank: deletedErrors,
  };
}

export function demoDeleteSingleSubmission(submissionId: string): void {
  const snap = loadDemoSnapshot();
  snap.submissionAnswers = snap.submissionAnswers.filter(
    (sa) => sa.submission_id !== submissionId
  );
  snap.submissions = snap.submissions.filter((s) => s.id !== submissionId);
  saveDemoSnapshot(snap);
}

export function demoSubmitStudentExam(params: {
  code: string;
  pin: string;
  startedAt: string;
  totalSeconds: number;
  tabSwitchCount: number;
  timeLogByPart: TimeLogByPartSeconds;
  answers: StudentAnswerSubmitItem[];
  autoAnalysis?: AutoTagAnalysisSubmitItem[];
  tagAttempts?: TagAttemptSubmitItem[];
  clientAttemptId?: string | null;
  nowIsoOverride?: string;
}): StudentSubmissionResult {
  const snap = loadDemoSnapshot();
  const base = snap.assignments.find(
    (a) => a.code.toLowerCase() === params.code.trim().toLowerCase()
  );
  if (!base) throw new Error('Không tìm thấy bài tập.');

  const cleanPin = params.pin.trim().toUpperCase();
  const pinStudent = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === cleanPin
  );
  if (!pinStudent) throw new Error('Mã PIN không hợp lệ.');
  const isTestStu = isTestStudentAccount(pinStudent);
  const delivery = examDelivery(snap, base, pinStudent.id);
  const { assignment: assign } = delivery;
  if (!isTestStu) {
    if ((assign.status ?? 'published') !== 'published') throw new Error('ASSIGNMENT_NOT_PUBLISHED');
    if (!delivery.assigned && !delivery.openLink) {
      throw new Error('ASSIGNMENT_NOT_ASSIGNED: Bạn không nằm trong danh sách được giao bài này.');
    }
  }
  const student = pinStudent;

  const assignQuestions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);

  const normalizedAttemptId = params.clientAttemptId?.trim() || null;
  if (normalizedAttemptId) {
    const existingSub = snap.submissions.find(
      (s) =>
        s.student_id === student.id &&
        s.assignment_id === assign.id &&
        s.client_attempt_id === normalizedAttemptId
    );
    if (existingSub) {
      return demoExamResult(snap, assign, student, assignQuestions, existingSub);
    }
  }

  if (!isTestStu) delivery.checkAttempt();
  const ansMap = new Map(params.answers.map((a) => [a.question_id, a]));
  const anaMap = new Map((params.autoAnalysis ?? []).map((a) => [a.question_id, a]));
  const tagAttMap = new Map((params.tagAttempts ?? []).map((t) => [t.question_id, t]));
  const knownVocabWords = (snap.vocabLibrary ?? []).map((l) => l.word);
  const subId = makeId('sub');
  const nowIso = params.nowIsoOverride || new Date().toISOString();
  const lock24hIso = new Date(new Date(nowIso).getTime() + SPACING_LOCK_MS).toISOString();
  const attemptDateKey = getAttemptDateKey(nowIso);

  const studentSubIds = new Set(
    snap.submissions.filter((s) => s.student_id === student.id).map((s) => s.id)
  );
  const previouslyAnsweredQIds = new Set(
    snap.submissionAnswers
      .filter((sa) => studentSubIds.has(sa.submission_id))
      .map((sa) => sa.question_id)
  );
  const isGuidedReadingRedoGlobal = (assign.code ?? '').toUpperCase().startsWith('REDO-R-');
  const isRemediationRedoGlobal =
    assign.type === 'weakness_drill' || isGuidedReadingRedoGlobal;

  const autoTargetTagsByQ = new Map<string, ErrorTagId[]>();
  const interleaveInputs: Array<{
    question_id: string;
    part?: number;
    target_tags?: ErrorTagId[];
  }> = [];
  for (const q of assignQuestions) {
    const groupMates = assignQuestions.filter(
      (m) =>
        (Boolean(q.group_id) && m.group_id === q.group_id) ||
        (Boolean(q.audio_url) && m.audio_url === q.audio_url)
    );
    const tTags = classifyQuestionTargetTags(q, groupMates);
    autoTargetTagsByQ.set(q.id, tTags);
    interleaveInputs.push({ question_id: q.id, part: q.part, target_tags: tTags });
  }
  const interleavedMap = computeInterleavedMap(interleaveInputs);
  const newTagAttemptRows: StudentTagAttemptRecord[] = [];

  let scoreCorrect = 0;
  const newSubAnswers: SubmissionAnswerRecord[] = [];
  const reviewItems: StudentSubmissionResult['review_items'] = [];

  for (const q of assignQuestions) {
    const input = ansMap.get(q.id);
    const selected = input?.selected_option ?? null;
    const initial = input?.initial_option ?? selected;
    const isCorrect = Boolean(selected) && selected === q.correct_option;
    const isLucky = Boolean(input?.is_lucky_guess);
    const timeSpent = Math.max(0, input?.time_spent_seconds ?? 0);
    const changes = Math.max(0, input?.answer_change_count ?? 0);
    const replays = Math.max(0, input?.audio_replay_count ?? 0);

    if (isCorrect) scoreCorrect += 1;

    newSubAnswers.push({
      id: makeId('sa'),
      submission_id: subId,
      question_id: q.id,
      selected_option: selected,
      initial_option: initial,
      is_correct: isCorrect,
      is_lucky_guess: isLucky,
      time_spent_seconds: timeSpent,
      answer_change_count: changes,
      audio_replay_count: replays,
    });

    // Auto-sync error_bank strictly keyed by (student_id, question_id), with Reading Redo fallback matching source/stem
    const isGuidedReadingRedo = (assign.code ?? '').toUpperCase().startsWith('REDO-R-');
    const isRemediationRedo = assign.type === 'weakness_drill' || isGuidedReadingRedo;
    let existingErrIdx = snap.errorBank.findIndex(
      (eb) => eb.student_id === student.id && eb.question_id === q.id
    );
    if (existingErrIdx === -1 && isRemediationRedo) {
      const normText = (q.question_text ?? '').trim().toLowerCase().slice(0, 80);
      existingErrIdx = snap.errorBank.findIndex(
        (eb) =>
          eb.student_id === student.id &&
          eb.status !== 'mastered' &&
          ((Boolean(q.source_label) &&
            eb.source_label === q.source_label &&
            eb.part === q.part) ||
            (normText.length >= 12 &&
              (eb.question_text ?? '').trim().toLowerCase().slice(0, 80) === normText))
      );
    }

    if (!isCorrect || !selected || isLucky) {
      const providedAna = anaMap.get(q.id);
      const groupMates = assignQuestions.filter(
        (m) =>
          (Boolean(q.group_id) && m.group_id === q.group_id) ||
          (Boolean(q.audio_url) && m.audio_url === q.audio_url)
      );
      const orderInGroup = groupMates.findIndex((m) => m.id === q.id);
      const tagged = providedAna
        ? providedAna
        : autoTagErrorQuestion({
            part: q.part,
            group_id: q.group_id ?? null,
            audio_script: q.audio_script ?? null,
            audio_url: q.audio_url ?? null,
            question_text: q.question_text,
            passage_text: q.passage_text,
            options: q.options,
            correct_option: q.correct_option,
            explanation: q.explanation,
            evidence_sentence: q.evidence_sentence,
            source_label: q.source_label,
            order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
            groupQuestions: groupMates,
            selected_option: selected,
            initial_option: initial,
            is_correct: isCorrect,
            is_lucky_guess: isLucky,
            time_spent_seconds: timeSpent,
            answer_change_count: changes,
            audio_replay_count: replays,
            knownVocabWords,
          });

      if (existingErrIdx === -1) {
        const newErr: ErrorBankRecord = {
          id: makeId('eb'),
          student_id: student.id,
          question_id: q.id,
          source_label: q.source_label,
          part: q.part,
          question_text: q.question_text,
          passage_text: q.passage_text ?? null,
          audio_script: q.audio_script ?? null,
          audio_url: q.audio_url ?? null,
          group_id: q.group_id ?? null,
          options: q.options,
          correct_option: q.correct_option,
          selected_option: selected,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
          error_tags: tagged.error_tags,
          primary_tag: tagged.primary_tag,
          auto_tags: tagged.error_tags,
          tag_source: 'auto',
          tag_verified: false,
          auto_confidence: tagged.auto_confidence,
          auto_tag_reason: tagged.auto_tag_reason,
          diagnostic_evidence: tagged.diagnostic_evidence ?? null,
          sub_skill: tagged.sub_skill,
          last_selected_option: selected,
          last_time_spent_seconds: timeSpent,
          last_is_lucky_guess: isLucky,
          wrong_count: 1,
          self_practice_correct_count: 0,
          verified_at: null,
          updated_at: nowIso,
          teacher_note:
            isLucky && isCorrect
              ? 'Học sinh tự tích Khoanh đại — đã tự động gắn nhãn.'
              : '',
          status: 'new',
          consecutive_correct_count: 0,
          unlock_review_at: lock24hIso,
          resolved_at: null,
          review_pass_count: 0,
          last_review_verified_reason: false,
          visual_chunks: [],
          created_at: nowIso,
        };
        snap.errorBank.unshift(newErr);
      } else {
        const cur = snap.errorBank[existingErrIdx];
        if (cur.tag_verified) {
          // Bảo toàn tuyệt đối nhãn GV đã duyệt; chỉ hợp nhất thêm nhãn hành vi mới phát sinh
          const mergedTags = [...cur.error_tags];
          for (const t of tagged.error_tags) {
            if (t.startsWith('beh_') && !mergedTags.includes(t)) {
              mergedTags.push(t);
            }
          }
          snap.errorBank[existingErrIdx] = {
            ...cur,
            audio_script: q.audio_script ?? cur.audio_script ?? null,
            selected_option: selected,
            last_selected_option: selected,
            last_time_spent_seconds: timeSpent,
            last_is_lucky_guess: isLucky,
            wrong_count: (cur.wrong_count ?? 1) + 1,
            consecutive_correct_count: 0,
            mastered_at: null,
            unlock_review_at: lock24hIso,
            status: cur.status === 'mastered' ? 'relapsed' : cur.status,
            error_tags: mergedTags,
            auto_tags: tagged.error_tags,
            auto_tag_reason: tagged.auto_tag_reason,
            diagnostic_evidence: tagged.diagnostic_evidence ?? cur.diagnostic_evidence ?? null,
            updated_at: nowIso,
          };
        } else {
          snap.errorBank[existingErrIdx] = {
            ...cur,
            audio_script: q.audio_script ?? cur.audio_script ?? null,
            selected_option: selected,
            last_selected_option: selected,
            last_time_spent_seconds: timeSpent,
            last_is_lucky_guess: isLucky,
            wrong_count: (cur.wrong_count ?? 1) + 1,
            consecutive_correct_count: 0,
            mastered_at: null,
            unlock_review_at: lock24hIso,
            status: cur.status === 'mastered' ? 'relapsed' : cur.status,
            error_tags: tagged.error_tags,
            auto_tags: tagged.error_tags,
            primary_tag: tagged.primary_tag,
            auto_confidence: tagged.auto_confidence,
            auto_tag_reason: tagged.auto_tag_reason,
            diagnostic_evidence: tagged.diagnostic_evidence ?? null,
            sub_skill: tagged.sub_skill,
            updated_at: nowIso,
          };
        }
      }
    } else if (existingErrIdx !== -1) {
      const cur = snap.errorBank[existingErrIdx];
      if (cur.status === 'new' || cur.status === 'reviewing' || cur.status === 'relapsed') {
        const threshold = getErrorMasteryThreshold();
        const nextCount = (cur.consecutive_correct_count ?? 0) + 1;
        // Làm đúng lại câu cũ trong Error Bank chỉ nâng tối đa lên `resolved` (Tầng 1) —
        // tuyệt đối không tự phong `mastered` từ câu cũ.
        const nextStatus: ErrorBankRecord['status'] =
          isGuidedReadingRedo || nextCount >= 1 ? 'resolved' : 'reviewing';
        snap.errorBank[existingErrIdx] = {
          ...cur,
          last_selected_option: selected,
          last_time_spent_seconds: timeSpent,
          last_is_lucky_guess: false,
          consecutive_correct_count: nextCount,
          mastery_threshold: threshold,
          resolved_at: nextStatus === 'resolved' ? nowIso : cur.resolved_at ?? null,
          review_pass_count: (cur.review_pass_count ?? 0) + 1,
          last_review_verified_reason: true,
          status: nextStatus,
          updated_at: nowIso,
        };
      }
    }

    // Ghi nhận lượt đánh giá theo kỹ năng (cả ĐÚNG & SAI) phục vụ Transfer-Verified Mastery
    const providedTagAtt = tagAttMap.get(q.id);
    const resolvedTags =
      providedTagAtt && providedTagAtt.tag_ids.length > 0
        ? providedTagAtt.tag_ids
        : (autoTargetTagsByQ.get(q.id) ?? []);
    const isUnseen =
      providedTagAtt?.is_unseen ??
      (!isRemediationRedoGlobal && !previouslyAnsweredQIds.has(q.id) && existingErrIdx === -1);
    const isInterleaved =
      providedTagAtt?.is_interleaved ?? (interleavedMap.get(q.id) ?? false);
    const cbtRes =
      providedTagAtt !== undefined
        ? { passed: providedTagAtt.cbt_passed }
        : evaluateCbtThreshold({
            part: q.part,
            is_correct: isCorrect,
            is_lucky_guess: isLucky,
            time_spent_seconds: timeSpent,
            audio_replay_count: replays,
          });
    for (const tagId of resolvedTags) {
      newTagAttemptRows.push({
        id: makeId('ta'),
        student_id: student.id,
        tag_id: tagId,
        question_id: q.id,
        assignment_id: assign.id,
        submission_id: subId,
        is_correct: isCorrect,
        is_lucky_guess: isLucky,
        time_spent_seconds: timeSpent,
        audio_replay_count: replays,
        is_unseen: isUnseen,
        is_interleaved: isInterleaved,
        cbt_passed: cbtRes.passed,
        attempt_date: attemptDateKey,
        created_at: nowIso,
      });
    }

    if (assign.show_result_immediately) {
      const latestErr = snap.errorBank.find(
        (eb) => eb.student_id === student.id && eb.question_id === q.id
      );
      reviewItems.push({
        question_id: q.id,
        order_index: q.order_index,
        part: q.part,
        group_id: q.group_id ?? null,
        source_label: q.source_label,
        audio_url: q.audio_url ?? null,
        audio_script: q.audio_script ?? null,
        passage_text: q.passage_text ?? null,
        question_text: q.question_text,
        options: q.options,
        selected_option: selected,
        correct_option: q.correct_option,
        is_correct: isCorrect,
        is_lucky_guess: isLucky,
        explanation: q.explanation,
        evidence_sentence: q.evidence_sentence ?? null,
        primary_tag: !isCorrect || !selected || isLucky ? (latestErr?.primary_tag ?? null) : null,
        auto_tag_reason: !isCorrect || !selected || isLucky ? (latestErr?.auto_tag_reason ?? null) : null,
        diagnostic_evidence: !isCorrect || !selected || isLucky ? (latestErr?.diagnostic_evidence ?? null) : null,
      });
    }
  }

  const newSubmission: SubmissionRecord = {
    distribution_id: delivery.wave?.id,
    id: subId,
    assignment_id: assign.id,
    student_id: student.id,
    started_at: params.startedAt || nowIso,
    submitted_at: nowIso,
    total_seconds: Math.max(0, params.totalSeconds),
    score_correct: scoreCorrect,
    score_total: assignQuestions.length,
    tab_switch_count: Math.max(0, params.tabSwitchCount),
    time_log_by_part: params.timeLogByPart,
    status: 'submitted',
    ...(normalizedAttemptId ? { client_attempt_id: normalizedAttemptId } : {}),
  };

  snap.submissions.unshift(newSubmission);
  snap.submissionAnswers.push(...newSubAnswers);
  snap.studentTagAttempts = [...(snap.studentTagAttempts ?? []), ...newTagAttemptRows];

  const recomputed = recomputeAllStudentTagMastery(
    student.id,
    snap.studentTagAttempts,
    snap.errorBank,
    snap.studentTagMastery ?? [],
    nowIso
  );
  snap.errorBank = recomputed.updatedErrorBank;
  snap.studentTagMastery = [
    ...(snap.studentTagMastery ?? []).filter((m) => m.student_id !== student.id),
    ...recomputed.tagMasteries,
  ];
  saveDemoSnapshot(snap);

  return {
    submission_id: subId,
    assignment_title: assign.title,
    student_name: student.name,
    score_correct: scoreCorrect,
    score_total: assignQuestions.length,
    total_seconds: params.totalSeconds,
    show_result_immediately: assign.show_result_immediately,
    idempotent_replay: false,
    review_items: assign.show_result_immediately ? reviewItems : [],
  };
}
