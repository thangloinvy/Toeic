import { loadDemoSnapshot, saveDemoSnapshot } from './storage';
import { buildWorkspaceQuestionLookup, resolveQuestionRealAudioAndScript } from '../../utils/questionAudioResolver';
import { normalizeErrorTagList, normalizeLegacyTag } from '../../constants/errorTaxonomy';
import { ErrorBankRecord, ErrorReviewAttemptResult, ErrorTag, StudentWeaknessPendingAssignment, StudentWeaknessProfilePayload, ToeicPart } from '../../types';
import { autoTagErrorQuestion } from '../../utils/errorAutoTagger';
import { SPACING_LOCK_MS, getSpacingLockState, recomputeAllStudentTagMastery } from '../../utils/transferMasteryEngine';
import { computePartStatsFromWorkspace } from '../../utils/recommendationEngine';

// ============================================================================
// AUTO-TAGGING, VERIFICATION & STUDENT WEAKNESS PROFILE — DEMO SANDBOX
// ============================================================================
export function demoVerifyErrorBankItem(
  id: string,
  verified = true
): ErrorBankRecord {
  const snap = loadDemoSnapshot();
  const nowIso = new Date().toISOString();
  let updated: ErrorBankRecord | null = null;
  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id === id) {
      updated = {
        ...e,
        tag_verified: verified,
        verified_at: verified ? nowIso : null,
        updated_at: nowIso,
      };
      return updated;
    }
    return e;
  });
  if (!updated) throw new Error('Không tìm thấy câu hỏi trong Kho Câu yếu.');
  saveDemoSnapshot(snap);
  return updated;
}

export function demoUpdateErrorBankTags(
  id: string,
  payload: {
    error_tags: ErrorTag[];
    primary_tag?: ErrorTag | null;
    sub_skill?: string | null;
    teacher_note?: string;
  }
): ErrorBankRecord {
  const snap = loadDemoSnapshot();
  const nowIso = new Date().toISOString();
  let updated: ErrorBankRecord | null = null;
  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id === id) {
      const cleanTags = normalizeErrorTagList(payload.error_tags, e.part);
      const primary = payload.primary_tag
        ? normalizeLegacyTag(payload.primary_tag, e.part)
        : (cleanTags[0] ?? null);
      updated = {
        ...e,
        error_tags: cleanTags,
        primary_tag: primary,
        sub_skill:
          payload.sub_skill !== undefined ? payload.sub_skill : e.sub_skill,
        teacher_note:
          payload.teacher_note !== undefined
            ? payload.teacher_note
            : e.teacher_note,
        tag_source: 'teacher',
        tag_verified: true,
        verified_at: nowIso,
        updated_at: nowIso,
      };
      return updated;
    }
    return e;
  });
  if (!updated) throw new Error('Không tìm thấy câu hỏi trong Kho Câu yếu.');
  saveDemoSnapshot(snap);
  return updated;
}

export function demoBulkVerifyErrorBankItems(ids: string[]): number {
  if (ids.length === 0) return 0;
  const snap = loadDemoSnapshot();
  const idSet = new Set(ids);
  const nowIso = new Date().toISOString();
  let count = 0;
  snap.errorBank = snap.errorBank.map((e) => {
    if (idSet.has(e.id)) {
      count += 1;
      return {
        ...e,
        tag_verified: true,
        verified_at: nowIso,
        updated_at: nowIso,
      };
    }
    return e;
  });
  saveDemoSnapshot(snap);
  return count;
}

export function demoBackfillAutoTagsForStudent(studentId?: string): number {
  const snap = loadDemoSnapshot();
  const qById = new Map(snap.questions.map((q) => [q.id, q]));
  const knownVocabWords = (snap.vocabLibrary ?? []).map((l) => l.word);
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  snap.errorBank = snap.errorBank.map((e) => {
    if (studentId && e.student_id !== studentId) return e;
    const needsTag =
      (e.error_tags ?? []).length === 0 || !e.tag_verified;
    if (!needsTag) return e;

    const q = e.question_id ? qById.get(e.question_id) : undefined;
    const groupMates = q
      ? snap.questions.filter(
          (m) =>
            m.assignment_id === q.assignment_id &&
            ((Boolean(q.group_id) && m.group_id === q.group_id) ||
              (Boolean(q.audio_url) && m.audio_url === q.audio_url))
        )
      : [];
    const orderInGroup = q ? groupMates.findIndex((m) => m.id === q.id) : -1;
    const tagged = autoTagErrorQuestion({
      part: q?.part ?? e.part,
      group_id: q?.group_id ?? e.group_id ?? null,
      audio_script: q?.audio_script ?? e.audio_script ?? null,
      audio_url: q?.audio_url ?? e.audio_url ?? null,
      question_text: q?.question_text || e.question_text,
      passage_text: q?.passage_text ?? e.passage_text,
      options: q?.options ?? e.options,
      correct_option: q?.correct_option ?? e.correct_option,
      explanation: q?.explanation || e.explanation,
      evidence_sentence: q?.evidence_sentence ?? e.evidence_sentence,
      source_label: q?.source_label || e.source_label,
      order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
      groupQuestions: groupMates,
      selected_option: e.last_selected_option ?? e.selected_option ?? null,
      is_correct: false,
      is_lucky_guess: Boolean(e.last_is_lucky_guess),
      time_spent_seconds: e.last_time_spent_seconds ?? 0,
      knownVocabWords,
    });
    updatedCount += 1;
    return {
      ...e,
      audio_script: q?.audio_script ?? e.audio_script ?? null,
      error_tags: tagged.error_tags,
      auto_tags: tagged.error_tags,
      primary_tag: tagged.primary_tag,
      auto_confidence: tagged.auto_confidence,
      auto_tag_reason: tagged.auto_tag_reason,
      diagnostic_evidence: tagged.diagnostic_evidence ?? null,
      sub_skill: tagged.sub_skill,
      tag_source: 'auto',
      tag_verified: false,
      updated_at: nowIso,
    };
  });

  if (updatedCount > 0) saveDemoSnapshot(snap);
  return updatedCount;
}

export function demoReanalyzeListeningErrorsFromScript(options?: {
  studentId?: string;
  includeLowConfidenceVerified?: boolean;
  forceUpgradeEngineV2?: boolean;
}): number {
  const snap = loadDemoSnapshot();
  const lookup = buildWorkspaceQuestionLookup(snap.questions);
  const knownVocabWords = (snap.vocabLibrary ?? []).map((v) => v.word);
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  snap.errorBank = snap.errorBank.map((e) => {
    if (options?.studentId && e.student_id !== options.studentId) return e;
    const q = e.question_id ? lookup.byId.get(e.question_id) : undefined;
    const part = q?.part ?? e.part;
    if (part > 4) return e;

    const isLowConfOrV1 =
      !e.diagnostic_evidence ||
      (e.diagnostic_evidence.engine_version ?? 1) < 2 ||
      (e.auto_confidence ?? 0) < 0.75;
    if (
      e.tag_verified &&
      !options?.forceUpgradeEngineV2 &&
      !(options?.includeLowConfidenceVerified && isLowConfOrV1)
    ) {
      return e;
    }

    const crossResolved = resolveQuestionRealAudioAndScript(
      {
        id: e.id,
        question_id: e.question_id,
        part,
        source_label: q?.source_label || e.source_label,
        question_text: q?.question_text || e.question_text,
        audio_url: q?.audio_url ?? e.audio_url ?? null,
        audio_script: q?.audio_script ?? e.audio_script ?? null,
      },
      lookup
    );

    const effectiveAudioUrl = crossResolved.audioUrl ?? q?.audio_url ?? e.audio_url ?? null;
    const effectiveAudioScript =
      q?.audio_script?.trim() ||
      crossResolved.inheritedScript ||
      e.audio_script?.trim() ||
      null;

    const groupMates = q
      ? snap.questions.filter(
          (m) =>
            m.assignment_id === q.assignment_id &&
            ((Boolean(q.group_id) && m.group_id === q.group_id) ||
              (Boolean(q.audio_url) && m.audio_url === q.audio_url))
        )
      : [];
    const orderInGroup = q ? groupMates.findIndex((m) => m.id === q.id) : -1;

    const tagged = autoTagErrorQuestion({
      part,
      group_id: q?.group_id ?? e.group_id ?? null,
      audio_script: effectiveAudioScript,
      audio_url: effectiveAudioUrl,
      question_text: q?.question_text || e.question_text,
      passage_text: q?.passage_text ?? e.passage_text,
      options: q?.options ?? e.options,
      correct_option: q?.correct_option ?? e.correct_option,
      explanation: q?.explanation || e.explanation,
      evidence_sentence: q?.evidence_sentence ?? e.evidence_sentence,
      source_label: q?.source_label || e.source_label,
      order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
      groupQuestions: groupMates,
      selected_option: e.last_selected_option ?? e.selected_option ?? null,
      is_correct: false,
      is_lucky_guess: Boolean(e.last_is_lucky_guess),
      time_spent_seconds: e.last_time_spent_seconds ?? 0,
      knownVocabWords,
    });
    updatedCount += 1;

    if (e.tag_verified) {
      return {
        ...e,
        audio_url: effectiveAudioUrl,
        audio_script: effectiveAudioScript,
        auto_tags: tagged.error_tags,
        auto_confidence: tagged.auto_confidence,
        auto_tag_reason: tagged.auto_tag_reason,
        diagnostic_evidence: tagged.diagnostic_evidence ?? null,
        updated_at: nowIso,
      };
    }

    return {
      ...e,
      audio_url: effectiveAudioUrl,
      audio_script: effectiveAudioScript,
      error_tags: tagged.error_tags,
      auto_tags: tagged.error_tags,
      primary_tag: tagged.primary_tag,
      auto_confidence: tagged.auto_confidence,
      auto_tag_reason: tagged.auto_tag_reason,
      diagnostic_evidence: tagged.diagnostic_evidence ?? null,
      sub_skill: tagged.sub_skill,
      tag_source: 'auto',
      tag_verified: false,
      updated_at: nowIso,
    };
  });

  if (updatedCount > 0) saveDemoSnapshot(snap);
  return updatedCount;
}

export function demoGetStudentWeaknessProfile(
  pin: string,
  studentId?: string | null
): StudentWeaknessProfilePayload {
  const snap = loadDemoSnapshot();
  const student =
    (studentId ? snap.students.find((s) => s.id === studentId) : undefined) ??
    snap.students.find(
      (s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase()
    );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const qById = new Map(snap.questions.map((q) => [q.id, q]));
  const assignById = new Map(snap.assignments.map((a) => [a.id, a]));

  const errorItems: ErrorBankRecord[] = snap.errorBank
    .filter((eb) => {
      if (eb.student_id !== student.id || eb.status === 'mastered') return false;
      const q = eb.question_id ? qById.get(eb.question_id) : undefined;
      const asg = q ? assignById.get(q.assignment_id) : undefined;
      if (asg && (asg.status ?? 'published') !== 'published') return false;
      return true;
    })
    .map((eb) => {
      const q = eb.question_id ? qById.get(eb.question_id) : undefined;
      const asg = q ? assignById.get(q.assignment_id) : undefined;
      return {
        ...eb,
        assignment_id: q?.assignment_id ?? eb.assignment_id ?? null,
        track: asg?.track ?? eb.track ?? 'toeic',
        group_id: q?.group_id ?? eb.group_id ?? null,
        audio_url: q?.audio_url ?? eb.audio_url ?? null,
        audio_script: q?.audio_script ?? eb.audio_script ?? null,
        passage_text: q?.passage_text ?? eb.passage_text ?? null,
        question_text: q?.question_text || eb.question_text,
        options: q?.options ?? eb.options,
        correct_option: q?.correct_option ?? eb.correct_option,
        explanation: q?.explanation || eb.explanation,
        evidence_sentence: q?.evidence_sentence ?? eb.evidence_sentence ?? null,
      };
    });

  const partStats = computePartStatsFromWorkspace(
    snap.submissions,
    snap.submissionAnswers,
    snap.questions,
    student.id
  ).map((p) => ({
    ...p,
    total_time_seconds: p.total_time_seconds ?? 0,
  }));

  const studentSubs = snap.submissions
    .filter((s) => s.student_id === student.id)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));

  const recentTimeLogs = studentSubs.slice(0, 5).map((s) => s.time_log_by_part ?? {});

  const nowMs = Date.now();
  const approvedVocab = snap.vocabCards.filter(
    (c) => c.student_id === student.id && (c.status ?? 'approved') === 'approved'
  );
  const dueVocabCount = approvedVocab.filter(
    (c) => new Date(c.next_review_at).getTime() <= nowMs
  ).length;

  const missedCountMap = new Map<string, number>();
  for (const gs of snap.vocabGameSessions ?? []) {
    if (gs.student_id !== student.id) continue;
    for (const w of gs.missed_words ?? []) {
      const clean = w.trim();
      if (!clean) continue;
      missedCountMap.set(clean, (missedCountMap.get(clean) ?? 0) + 1);
    }
  }
  const topMissedWords = Array.from(missedCountMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([w]) => w);

  const submittedAssignIds = new Set(studentSubs.map((s) => s.assignment_id));
  const pendingAssignments: StudentWeaknessPendingAssignment[] = snap.assignments
    .filter(
      (a) =>
        (a.status ?? 'published') === 'published' &&
        (!a.student_id || a.student_id === student.id) &&
        !submittedAssignIds.has(a.id)
    )
    .map((a) => {
      const aQs = snap.questions.filter((q) => q.assignment_id === a.id);
      const parts = Array.from(new Set(aQs.map((q) => q.part))).sort(
        (x, y) => x - y
      ) as ToeicPart[];
      return {
        id: a.id,
        code: a.code,
        title: a.title,
        type: a.type,
        time_limit_minutes: a.time_limit_minutes,
        parts,
        question_count: aQs.length,
      };
    });

  return {
    student: { id: student.id, name: student.name },
    error_items: errorItems,
    part_stats: partStats,
    recent_time_logs: recentTimeLogs,
    vocab_summary: {
      due_count: dueVocabCount,
      approved_total: approvedVocab.length,
      top_missed_words: topMissedWords,
    },
    pending_assignments: pendingAssignments,
  };
}

export function demoRecordErrorReviewAttempt(
  pin: string,
  errorBankId: string,
  isCorrect: boolean,
  verifiedReason: boolean,
  options?: {
    nowIsoOverride?: string;
    selectedOption?: string | null;
  }
): ErrorReviewAttemptResult {
  const snap = loadDemoSnapshot();
  const nowIso = options?.nowIsoOverride || new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();

  const targetItem = snap.errorBank.find((e) => e.id === errorBankId);
  if (!targetItem) {
    throw new Error('Không tìm thấy câu yếu thuộc tài khoản của em.');
  }

  const cleanPin = pin.trim().toUpperCase();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === cleanPin
  );
  if (!student || targetItem.student_id !== student.id) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const lockState = getSpacingLockState(targetItem, nowMs);
  if (lockState.locked) {
    throw new Error(
      `Câu yếu này đang trong thời gian giãn cách ≥ 24 giờ (${lockState.countdownLabel}) để chống học vẹt.`
    );
  }

  const effectiveCorrect =
    options?.selectedOption !== undefined
      ? Boolean(
          options.selectedOption &&
            targetItem.correct_option &&
            options.selectedOption.trim().toUpperCase() ===
              targetItem.correct_option.trim().toUpperCase()
        )
      : isCorrect;

  const nextConsecutive = effectiveCorrect
    ? (targetItem.consecutive_correct_count ?? 0) + 1
    : 0;
  const nextPassCount = effectiveCorrect
    ? (targetItem.review_pass_count ?? 0) + 1
    : (targetItem.review_pass_count ?? 0);
  const lock24hIso = new Date(nowMs + SPACING_LOCK_MS).toISOString();

  // Tầng 1: Đúng + xác nhận lý do -> `resolved` (TUYỆT ĐỐI không tự phong `mastered`)
  let nextStatus: ErrorBankRecord['status'] = targetItem.status;
  if (!effectiveCorrect) {
    nextStatus = targetItem.status === 'mastered' ? 'relapsed' : 'reviewing';
  } else if (verifiedReason) {
    nextStatus = 'resolved';
  } else if (targetItem.status === 'new' || targetItem.status === 'relapsed') {
    nextStatus = 'reviewing';
  }

  const result: ErrorReviewAttemptResult = {
    error_id: targetItem.id,
    status: nextStatus,
    consecutive_correct_count: nextConsecutive,
    review_pass_count: nextPassCount,
    unlock_review_at: !effectiveCorrect
      ? lock24hIso
      : (targetItem.unlock_review_at ?? nowIso),
    resolved_at: nextStatus === 'resolved' ? nowIso : (targetItem.resolved_at ?? null),
    last_review_verified_reason: Boolean(effectiveCorrect && verifiedReason),
  };

  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id !== errorBankId) return e;
    return {
      ...e,
      self_practice_correct_count: effectiveCorrect
        ? (e.self_practice_correct_count ?? 0) + 1
        : (e.self_practice_correct_count ?? 0),
      consecutive_correct_count: nextConsecutive,
      review_pass_count: nextPassCount,
      unlock_review_at: result.unlock_review_at,
      resolved_at: result.resolved_at,
      last_review_verified_reason: result.last_review_verified_reason,
      mastered_at: nextStatus === 'mastered' ? e.mastered_at ?? nowIso : null,
      status: nextStatus,
      updated_at: nowIso,
    };
  });

  const recomputed = recomputeAllStudentTagMastery(
    targetItem.student_id,
    snap.studentTagAttempts ?? [],
    snap.errorBank,
    snap.studentTagMastery ?? [],
    nowIso
  );
  snap.errorBank = recomputed.updatedErrorBank;
  snap.studentTagMastery = [
    ...(snap.studentTagMastery ?? []).filter((m) => m.student_id !== targetItem.student_id),
    ...recomputed.tagMasteries,
  ];
  saveDemoSnapshot(snap);
  return result;
}

export function demoUnlockErrorReviewEarly(errorBankId: string): ErrorBankRecord | null {
  const snap = loadDemoSnapshot();
  const nowIso = new Date().toISOString();
  let updated: ErrorBankRecord | null = null;
  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id !== errorBankId) return e;
    updated = {
      ...e,
      unlock_review_at: nowIso,
      updated_at: nowIso,
    };
    return updated;
  });
  if (updated) {
    saveDemoSnapshot(snap);
  }
  return updated;
}

export function demoRecordSelfPracticeAttempt(
  pin: string,
  errorBankId: string,
  isCorrect: boolean
): {
  id: string;
  status: ErrorBankRecord['status'];
  self_practice_correct_count: number;
  consecutive_correct_count: number;
} {
  const res = demoRecordErrorReviewAttempt(pin, errorBankId, isCorrect, isCorrect);
  const snap = loadDemoSnapshot();
  const updated = snap.errorBank.find((e) => e.id === errorBankId);
  return {
    id: res.error_id,
    status: res.status,
    self_practice_correct_count: updated?.self_practice_correct_count ?? (isCorrect ? 1 : 0),
    consecutive_correct_count: res.consecutive_correct_count,
  };
}
