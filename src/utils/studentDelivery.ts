import type { AssignmentRecord, ContentDistributionRecord, WorkspaceSnapshot } from '../types';

// Match the database ordering: one active wave per learner and source.
// A shared attempt satisfies overlapping waves, so use the earliest deadline.
export function studentWave(
  data: WorkspaceSnapshot, kind: 'assignment' | 'reading', source: string, student: string, now = Date.now()
) {
  const groups = new Set((data.classMembers ?? []).filter(m => m.student_id === student).map(m => m.class_id));
  const waves = (data.contentDistributions ?? []).filter(w => w.source_id === source && w.status !== 'draft' &&
    (kind === 'assignment' ? w.source_kind === kind : ['worksheet', 'reading_book'].includes(w.source_kind)));
  const active = waves.filter(w => w.status === 'published' && (!w.publish_at || Date.parse(w.publish_at) <= now) &&
    !w.excluded_student_ids?.includes(student) && (w.assigned_student_ids?.includes(student) ||
      data.classes?.some(c => !c.is_archived && groups.has(c.id) && w.target_class_ids?.includes(c.id))));
  const deadline = (w: ContentDistributionRecord) => w.due_at ? Date.parse(w.due_at) : Infinity;
  active.sort((a, b) => deadline(a) - deadline(b) || Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id));
  return { wave: active.at(0), managed: waves.length > 0 };
}

export function examDelivery(data: WorkspaceSnapshot, base: AssignmentRecord, student: string, now = Date.now()) {
  const { wave, managed } = studentWave(data, 'assignment', base.id, student, now);
  const waveOnly = base.wave_only ?? managed;
  const direct = base.student_id === student || (!waveOnly && (base.assigned_student_ids?.includes(student) ||
    data.classMembers?.some(m => m.student_id === student && base.target_class_ids?.includes(m.class_id))));
  const openLink = !waveOnly && !managed && !base.student_id && !base.assigned_student_ids?.length && !base.target_class_ids?.length;
  const rules = wave?.exam_rules;
  const due = wave ? wave.due_at : base.due_at;
  const closes = rules && (!rules.allowLateSubmit || rules.autoCloseAtDue) ? due : null;
  const assignment = {
    ...base, due_at: due, closes_at: closes, allow_pause: rules?.allowPause,
    time_limit_minutes: rules?.timeLimitMinutes ?? base.time_limit_minutes,
    show_result_immediately: rules ? rules.answerRevealPolicy === 'after_submit' ||
      (rules.answerRevealPolicy === 'after_due' && !!due && Date.parse(due) <= now) : base.show_result_immediately,
  };
  const attempts = wave?.exam_rules ? data.submissions.filter(s =>
    s.student_id === student && s.assignment_id === base.id && s.distribution_id === wave.id
  ).sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at) || a.id.localeCompare(b.id)) : [];
  const previous = attempts.at(0);
  const attemptBlock = closes && Date.parse(closes) <= now
    ? 'Đề đã hết hạn nộp.'
    : rules?.maxAttempts && attempts.length >= rules.maxAttempts && previous?.status !== 'needs_redo'
      ? 'Em đã dùng hết số lượt làm đề này.' : null;
  return {
    wave, assignment, assigned: Boolean(wave || direct), openLink, waveOnly, previous, attemptBlock,
    checkAttempt() {
      if (attemptBlock) throw new Error(attemptBlock);
    },
  };
}

// Older demo snapshots cached wave recipients on the source. Mark them before
// an edit or deletion can remove the last indication of their origin.
export function migrateDemoDelivery(data: WorkspaceSnapshot): WorkspaceSnapshot {
  for (const d of data.contentDistributions ?? []) {
    if (d.status === 'draft') continue;
    const source = d.source_kind === 'assignment'
      ? data.assignments.find(a => a.id === d.source_id)
      : d.source_kind !== 'video_worksheet'
        ? data.readingBooks?.find(b => b.id === d.source_id && !b.worksheet_class_id)
        : undefined;
    if (!source || source.wave_only !== undefined) continue;
    source.wave_only = true;
    if (source.status === 'draft' && d.status === 'published' && d.publish_at &&
        Date.parse(d.publish_at) > Date.parse(d.created_at)) source.status = 'published';
  }
  return data;
}

export function effectiveExamElapsed(elapsed: number, startedAt?: string, allowPause?: boolean, now = Date.now()) {
  if (allowPause !== false || !startedAt) return elapsed;
  return Math.max(elapsed, Math.floor((now - Date.parse(startedAt)) / 1000) || 0);
}

// Views use these effective deadlines without writing derived recipients back
// into an assignment editor. An empty map means the source has no active grants.
export function examAudienceIndex(data: WorkspaceSnapshot, now = Date.now()) {
  const active = new Set(data.classes?.filter(c => !c.is_archived).map(c => c.id));
  const rosters = new Map<string, string[]>();
  for (const member of data.classMembers ?? []) {
    if (!rosters.has(member.class_id)) rosters.set(member.class_id, []);
    rosters.get(member.class_id)!.push(member.student_id);
  }
  const index = new Map<string, Map<string, string | null>>();
  for (const wave of data.contentDistributions ?? []) {
    if (wave.source_kind !== 'assignment' || wave.status === 'draft') continue;
    if (!index.has(wave.source_id)) index.set(wave.source_id, new Map());
    if (wave.status !== 'published' || (wave.publish_at && !(Date.parse(wave.publish_at) <= now))) continue;
    const deadlines = index.get(wave.source_id)!;
    const excluded = new Set(wave.excluded_student_ids);
    const add = (id: string) => {
      if (excluded.has(id)) return;
      const prior = deadlines.get(id);
      if (!prior || (wave.due_at && Date.parse(wave.due_at) < Date.parse(prior))) {
        deadlines.set(id, wave.due_at ?? null);
      }
    };
    wave.assigned_student_ids.forEach(add);
    for (const group of wave.target_class_ids) {
      if (active.has(group)) rosters.get(group)?.forEach(add);
    }
  }
  for (const a of data.assignments) {
    if (!a.wave_only && !index.has(a.id)) continue;
    const deadlines = index.get(a.id) ?? new Map<string, string | null>();
    const addDirect = (id: string) => {
      if (!deadlines.has(id)) deadlines.set(id, a.due_at ?? null);
    };
    if (a.student_id) addDirect(a.student_id);
    if (a.wave_only === false) {
      a.assigned_student_ids?.forEach(addDirect);
      for (const group of a.target_class_ids ?? []) rosters.get(group)?.forEach(addDirect);
    }
    index.set(a.id, deadlines);
  }
  return index;
}
