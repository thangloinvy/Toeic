import { migrateDemoDelivery } from '../../utils/studentDelivery';
import { INITIAL_DEMO_SNAPSHOT } from '../../data/demoSeed';
import { buildDay02DemoBundle, DAY02_FOLDER_NAME } from '../../data/day02HuySeed';
import { normalizeErrorTagList, normalizeLegacyTag } from '../../constants/errorTaxonomy';
import { ErrorBankRecord, VocabCardRecord, VocabLibraryRecord, WorkspaceSnapshot, normalizeStudentRecord } from '../../types';

export const DEMO_STORE_KEY = 'toeic_cbt_platform_demo_v1';

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeWordKey(word: string): string {
  return word.trim().toLowerCase();
}

function hydrateDemoVocabAndLibrary(
  rawCards: VocabCardRecord[],
  rawLibrary?: VocabLibraryRecord[]
): { vocabCards: VocabCardRecord[]; vocabLibrary: VocabLibraryRecord[] } {
  const nowIso = new Date().toISOString();
  const libByNorm = new Map<string, VocabLibraryRecord>();

  for (const item of rawLibrary ?? []) {
    if (!item?.word?.trim()) continue;
    const norm = normalizeWordKey(item.word);
    if (!libByNorm.has(norm)) {
      libByNorm.set(norm, {
        ...item,
        word: item.word.trim(),
        word_normalized: norm,
        tags: Array.isArray(item.tags) ? item.tags : [],
        created_at: item.created_at || nowIso,
        updated_at: item.updated_at || item.created_at || nowIso,
      });
    }
  }

  const hydratedCards: VocabCardRecord[] = rawCards.map((c) => {
    const status = c.status ?? 'approved';
    const requestedBy = c.requested_by ?? 'teacher';
    const norm = normalizeWordKey(c.word || '');
    let matchedLib = norm ? libByNorm.get(norm) : undefined;

    if (!matchedLib && status === 'approved' && norm && c.toeic_meaning?.trim()) {
      matchedLib = {
        id: makeId('vlib'),
        word: c.word.trim(),
        word_normalized: norm,
        part_of_speech: c.part_of_speech ?? '',
        toeic_meaning: c.toeic_meaning.trim(),
        common_trap_meaning: c.common_trap_meaning ?? '',
        example_sentence: c.example_sentence ?? '',
        media_url: c.media_url ?? null,
        media_type: c.media_type ?? null,
        tags: c.source_label?.trim() ? [c.source_label.trim()] : [],
        created_at: c.created_at || nowIso,
        updated_at: c.created_at || nowIso,
      };
      libByNorm.set(norm, matchedLib);
    }

    return {
      ...c,
      status,
      requested_by: requestedBy,
      library_id: c.library_id ?? matchedLib?.id ?? null,
      student_note: c.student_note ?? null,
    };
  });

  const vocabLibrary = Array.from(libByNorm.values()).sort((a, b) =>
    (b.updated_at || '').localeCompare(a.updated_at || '')
  );

  return { vocabCards: hydratedCards, vocabLibrary };
}

export function upsertDemoLibraryEntryInSnap(
  snap: WorkspaceSnapshot,
  entry: {
    word: string;
    part_of_speech?: string;
    toeic_meaning: string;
    common_trap_meaning?: string;
    example_sentence?: string;
    media_url?: string | null;
    media_type?: VocabLibraryRecord['media_type'];
    source_tag?: string;
  }
): VocabLibraryRecord | null {
  const cleanWord = entry.word.trim();
  const cleanMeaning = entry.toeic_meaning.trim();
  if (!cleanWord || !cleanMeaning) return null;

  const norm = normalizeWordKey(cleanWord);
  const nowIso = new Date().toISOString();
  const list = snap.vocabLibrary ?? [];
  const existing = list.find((l) => normalizeWordKey(l.word) === norm);

  if (existing) {
    const nextTags = new Set(existing.tags ?? []);
    if (entry.source_tag?.trim()) nextTags.add(entry.source_tag.trim());
    const updated: VocabLibraryRecord = {
      ...existing,
      word: cleanWord,
      word_normalized: norm,
      part_of_speech: entry.part_of_speech?.trim() || existing.part_of_speech || '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning:
        entry.common_trap_meaning?.trim() || existing.common_trap_meaning || '',
      example_sentence:
        entry.example_sentence?.trim() || existing.example_sentence || '',
      media_url: entry.media_url ?? existing.media_url ?? null,
      media_type: entry.media_type ?? existing.media_type ?? null,
      tags: Array.from(nextTags),
      updated_at: nowIso,
    };
    snap.vocabLibrary = list.map((l) => (l.id === existing.id ? updated : l));
    return updated;
  }

  const created: VocabLibraryRecord = {
    id: makeId('vlib'),
    word: cleanWord,
    word_normalized: norm,
    part_of_speech: entry.part_of_speech?.trim() || '',
    toeic_meaning: cleanMeaning,
    common_trap_meaning: entry.common_trap_meaning?.trim() || '',
    example_sentence: entry.example_sentence?.trim() || '',
    media_url: entry.media_url ?? null,
    media_type: entry.media_type ?? null,
    tags: entry.source_tag?.trim() ? [entry.source_tag.trim()] : [],
    created_at: nowIso,
    updated_at: nowIso,
  };
  snap.vocabLibrary = [created, ...list];
  return created;
}

function hydrateDemoErrorBank(rawErrors: ErrorBankRecord[]): ErrorBankRecord[] {
  return rawErrors.map((e) => {
    const normalizedTags = normalizeErrorTagList(e.error_tags ?? [], e.part);
    const hasExistingTags = normalizedTags.length > 0;
    const tagSource = e.tag_source ?? (hasExistingTags ? 'teacher' : 'auto');
    const tagVerified = e.tag_verified ?? (hasExistingTags && tagSource === 'teacher');
    const primaryTag = e.primary_tag
      ? normalizeLegacyTag(e.primary_tag, e.part)
      : (normalizedTags[0] ?? null);

    return {
      ...e,
      error_tags: normalizedTags,
      primary_tag: primaryTag,
      auto_tags: Array.isArray(e.auto_tags) ? e.auto_tags : [],
      tag_source: tagSource,
      tag_verified: tagVerified,
      auto_confidence: typeof e.auto_confidence === 'number' ? e.auto_confidence : 0,
      auto_tag_reason: e.auto_tag_reason ?? null,
      sub_skill: e.sub_skill ?? null,
      last_selected_option: e.last_selected_option ?? e.selected_option ?? null,
      last_time_spent_seconds: e.last_time_spent_seconds ?? 0,
      last_is_lucky_guess: e.last_is_lucky_guess ?? false,
      wrong_count: e.wrong_count ?? 1,
      self_practice_correct_count: e.self_practice_correct_count ?? 0,
      verified_at: e.verified_at ?? (tagVerified ? e.created_at : null),
      updated_at: e.updated_at ?? e.created_at,
    };
  });
}

function hydrateDay02ForSnapshot(snap: WorkspaceSnapshot): WorkspaceSnapshot {
  const huyStudent = snap.students.find((s) =>
    s.name.trim().toLowerCase().includes('huy')
  );
  const huyId = huyStudent?.id ?? 'stu-02';
  const bundle = buildDay02DemoBundle(huyId);

  const folders = [...(snap.folders ?? [])];
  let day02Folder = folders.find(
    (f) => f.name.trim().toLowerCase() === DAY02_FOLDER_NAME.toLowerCase()
  );
  if (!day02Folder) {
    day02Folder = bundle.folder;
    folders.push(day02Folder);
  }

  const assignments = [...(snap.assignments ?? [])];
  const questions = [...(snap.questions ?? [])];
  const existingCodes = new Set(
    assignments.map((a) => a.code.trim().toUpperCase())
  );

  for (const pkg of bundle.assignments) {
    const codeUpper = pkg.code.trim().toUpperCase();
    if (!existingCodes.has(codeUpper)) {
      assignments.push({ ...pkg, folder_id: day02Folder.id });
      const existingQIds = new Set(questions.map((q) => q.id));
      for (const q of bundle.questions.filter((item) => item.assignment_id === pkg.id)) {
        if (!existingQIds.has(q.id)) {
          questions.push(q);
        }
      }
    }
  }

  const vocabLibrary = [...(snap.vocabLibrary ?? [])];
  const libByNorm = new Map(
    vocabLibrary.map((v) => [v.word_normalized || v.word.trim().toLowerCase(), v])
  );
  for (const lv of bundle.vocabLibrary) {
    const normKey = lv.word_normalized || lv.word.trim().toLowerCase();
    if (!libByNorm.has(normKey)) {
      vocabLibrary.push(lv);
      libByNorm.set(normKey, lv);
    }
  }

  const vocabCards = [...(snap.vocabCards ?? [])];
  const huyWordSet = new Set(
    vocabCards
      .filter((c) => c.student_id === huyId)
      .map((c) => c.word.trim().toLowerCase())
  );
  for (const vc of bundle.vocabCards) {
    const norm = vc.word.trim().toLowerCase();
    if (!huyWordSet.has(norm)) {
      const lib = libByNorm.get(norm);
      vocabCards.push({
        ...vc,
        library_id: lib?.id ?? vc.library_id,
      });
      huyWordSet.add(norm);
    }
  }

  const readingSections = (snap.readingSections ?? []).map((sec) => {
    const titleLower = sec.title.trim().toLowerCase();
    if (titleLower === 'chapter 1' || titleLower === 'chapter 2') {
      return { ...sec, is_unlocked: true };
    }
    return sec;
  });

  return {
    ...snap,
    folders,
    assignments,
    questions,
    vocabLibrary,
    vocabCards,
    readingSections,
  };
}

export function loadDemoSnapshot(): WorkspaceSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_STORE_KEY);
    if (!raw) {
      const fresh = structuredClone(INITIAL_DEMO_SNAPSHOT);
      fresh.students = fresh.students.map(normalizeStudentRecord);
      const hydrated = hydrateDemoVocabAndLibrary(fresh.vocabCards, fresh.vocabLibrary);
      fresh.vocabCards = hydrated.vocabCards;
      fresh.vocabLibrary = hydrated.vocabLibrary;
      fresh.errorBank = hydrateDemoErrorBank(fresh.errorBank);
      saveDemoSnapshot(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
    if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.assignments)) {
      const fallback = structuredClone(INITIAL_DEMO_SNAPSHOT);
      fallback.students = fallback.students.map(normalizeStudentRecord);
      const hydrated = hydrateDemoVocabAndLibrary(fallback.vocabCards, fallback.vocabLibrary);
      fallback.vocabCards = hydrated.vocabCards;
      fallback.vocabLibrary = hydrated.vocabLibrary;
      fallback.errorBank = hydrateDemoErrorBank(fallback.errorBank);
      return fallback;
    }
    const hydrated = hydrateDemoVocabAndLibrary(
      Array.isArray(parsed.vocabCards) ? parsed.vocabCards : [],
      Array.isArray(parsed.vocabLibrary) ? parsed.vocabLibrary : undefined
    );
    return migrateDemoDelivery(hydrateDay02ForSnapshot({
      students: parsed.students.map(normalizeStudentRecord),
      checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [],
      studentScoreCheckpoints: Array.isArray(parsed.studentScoreCheckpoints)
        ? parsed.studentScoreCheckpoints
        : structuredClone(INITIAL_DEMO_SNAPSHOT.studentScoreCheckpoints ?? []),
      folders: Array.isArray(parsed.folders)
        ? parsed.folders
        : structuredClone(INITIAL_DEMO_SNAPSHOT.folders),
      assignments: parsed.assignments.map((a) => ({
        ...a,
        status: a.status ?? 'published',
      })),
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      submissionAnswers: Array.isArray(parsed.submissionAnswers) ? parsed.submissionAnswers : [],
      errorBank: hydrateDemoErrorBank(
        Array.isArray(parsed.errorBank) ? parsed.errorBank : []
      ),
      studentTagAttempts: Array.isArray(parsed.studentTagAttempts)
        ? parsed.studentTagAttempts
        : [],
      studentTagMastery: Array.isArray(parsed.studentTagMastery)
        ? parsed.studentTagMastery
        : [],
      paraphraseMappings: Array.isArray(parsed.paraphraseMappings) ? parsed.paraphraseMappings : [],
      vocabCards: hydrated.vocabCards,
      vocabLibrary: hydrated.vocabLibrary,
      vocabGameSessions: Array.isArray(parsed.vocabGameSessions)
        ? parsed.vocabGameSessions
        : structuredClone(INITIAL_DEMO_SNAPSHOT.vocabGameSessions ?? []),
      auditionWordAttempts: Array.isArray(parsed.auditionWordAttempts)
        ? parsed.auditionWordAttempts
        : [],
      auditionSongs: Array.isArray(parsed.auditionSongs)
        ? parsed.auditionSongs
        : [],
      auditionShopWallets:
        parsed.auditionShopWallets &&
        typeof parsed.auditionShopWallets === 'object' &&
        !Array.isArray(parsed.auditionShopWallets)
          ? parsed.auditionShopWallets
          : {},
      contentDistributions: Array.isArray(parsed.contentDistributions) ? parsed.contentDistributions : [],
      readingBooks:
        Array.isArray(parsed.readingBooks) && parsed.readingBooks.length > 0
          ? parsed.readingBooks
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingBooks ?? []),
      readingSections:
        Array.isArray(parsed.readingSections) && parsed.readingSections.length > 0
          ? parsed.readingSections
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingSections ?? []),
      readingActivities:
        Array.isArray(parsed.readingActivities) && parsed.readingActivities.length > 0
          ? parsed.readingActivities
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingActivities ?? []),
      readingRevisions: parsed.readingRevisions ?? [],
      readingSubmissions: Array.isArray(parsed.readingSubmissions)
        ? parsed.readingSubmissions
        : [],
      classes: Array.isArray(parsed.classes)
        ? parsed.classes
        : structuredClone(INITIAL_DEMO_SNAPSHOT.classes ?? []),
      classMembers: Array.isArray(parsed.classMembers)
        ? parsed.classMembers
        : structuredClone(INITIAL_DEMO_SNAPSHOT.classMembers ?? []),
    }));
  } catch {
    const fallback = structuredClone(INITIAL_DEMO_SNAPSHOT);
    fallback.students = fallback.students.map(normalizeStudentRecord);
    const hydrated = hydrateDemoVocabAndLibrary(fallback.vocabCards, fallback.vocabLibrary);
    fallback.vocabCards = hydrated.vocabCards;
    fallback.vocabLibrary = hydrated.vocabLibrary;
    return fallback;
  }
}

export function saveDemoSnapshot(snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage limits
  }
}

export function resetDemoSnapshot(): WorkspaceSnapshot {
  const fresh = structuredClone(INITIAL_DEMO_SNAPSHOT);
  fresh.students = fresh.students.map(normalizeStudentRecord);
  const hydrated = hydrateDemoVocabAndLibrary(fresh.vocabCards, fresh.vocabLibrary);
  fresh.vocabCards = hydrated.vocabCards;
  fresh.vocabLibrary = hydrated.vocabLibrary;
  fresh.errorBank = hydrateDemoErrorBank(fresh.errorBank);
  saveDemoSnapshot(fresh);
  return fresh;
}

export function exportDemoSnapshotJson(): string {
  return JSON.stringify(loadDemoSnapshot(), null, 2);
}

export function importDemoSnapshotJson(raw: string): WorkspaceSnapshot {
  const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
  if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.assignments)) {
    throw new Error('File JSON không đúng cấu trúc dữ liệu của Fluency Coach.');
  }
  const normalized: WorkspaceSnapshot = {
    students: parsed.students,
    checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [],
    folders: Array.isArray(parsed.folders) ? parsed.folders : [],
    assignments: parsed.assignments,
    questions: Array.isArray(parsed.questions) ? parsed.questions : [],
    submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
    submissionAnswers: Array.isArray(parsed.submissionAnswers) ? parsed.submissionAnswers : [],
    errorBank: Array.isArray(parsed.errorBank) ? parsed.errorBank : [],
    paraphraseMappings: Array.isArray(parsed.paraphraseMappings) ? parsed.paraphraseMappings : [],
    vocabCards: Array.isArray(parsed.vocabCards) ? parsed.vocabCards : [],
    vocabGameSessions: Array.isArray(parsed.vocabGameSessions) ? parsed.vocabGameSessions : [],
    auditionWordAttempts: Array.isArray(parsed.auditionWordAttempts)
      ? parsed.auditionWordAttempts
      : [],
    auditionSongs: Array.isArray(parsed.auditionSongs) ? parsed.auditionSongs : [],
    auditionShopWallets:
      parsed.auditionShopWallets &&
      typeof parsed.auditionShopWallets === 'object' &&
      !Array.isArray(parsed.auditionShopWallets)
        ? parsed.auditionShopWallets
        : {},
    contentDistributions: Array.isArray(parsed.contentDistributions) ? parsed.contentDistributions : [],
    readingBooks: Array.isArray(parsed.readingBooks) ? parsed.readingBooks : [],
    readingSections: Array.isArray(parsed.readingSections) ? parsed.readingSections : [],
    readingActivities: Array.isArray(parsed.readingActivities) ? parsed.readingActivities : [],
    readingRevisions: parsed.readingRevisions ?? [],
    readingSubmissions: Array.isArray(parsed.readingSubmissions) ? parsed.readingSubmissions : [],
    classes: Array.isArray(parsed.classes) ? parsed.classes : [],
    classMembers: Array.isArray(parsed.classMembers) ? parsed.classMembers : [],
  };
  migrateDemoDelivery(normalized);
  saveDemoSnapshot(normalized);
  return normalized;
}
