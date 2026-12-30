import { loadDemoSnapshot, normalizeWordKey, saveDemoSnapshot, makeId, upsertDemoLibraryEntryInSnap } from './storage';
import { StudentVocabRequestResult, VocabCardRecord, VocabLibraryRecord } from '../../types';
import { getTodayDateString } from '../../utils/srs';

export function demoStudentRequestVocabCard(params: {
  pin: string;
  word: string;
  exampleSentence?: string;
  studentNote?: string;
  sourceLabel?: string;
}): StudentVocabRequestResult {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === params.pin.trim().toUpperCase()
  );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const cleanWord = params.word.trim();
  const normWord = normalizeWordKey(cleanWord);
  if (!normWord) {
    throw new Error('Vui lòng chọn từ hoặc cụm từ hợp lệ.');
  }

  const existing = snap.vocabCards.find(
    (c) => c.student_id === student.id && normalizeWordKey(c.word) === normWord
  );

  if (existing && (existing.status ?? 'approved') === 'approved') {
    return {
      outcome: 'already_approved',
      message: 'Từ này đã có trong bộ từ vựng của em',
      matched_library: Boolean(existing.library_id),
      card: existing,
    };
  }

  if (existing && existing.status === 'pending') {
    const updated: VocabCardRecord = {
      ...existing,
      example_sentence: params.exampleSentence?.trim() || existing.example_sentence,
      student_note: params.studentNote?.trim() || existing.student_note || null,
    };
    snap.vocabCards = snap.vocabCards.map((c) => (c.id === existing.id ? updated : c));
    saveDemoSnapshot(snap);
    return {
      outcome: 'already_pending',
      message: 'Từ này em đã gửi đề xuất, đang chờ giáo viên duyệt',
      matched_library: Boolean(updated.library_id),
      card: updated,
    };
  }

  const libMatch = (snap.vocabLibrary ?? []).find(
    (l) => normalizeWordKey(l.word) === normWord
  );

  if (existing && existing.status === 'rejected') {
    const reopened: VocabCardRecord = {
      ...existing,
      word: libMatch?.word ?? cleanWord,
      library_id: libMatch?.id ?? null,
      part_of_speech: libMatch?.part_of_speech ?? existing.part_of_speech ?? '',
      toeic_meaning: libMatch?.toeic_meaning ?? existing.toeic_meaning ?? '',
      common_trap_meaning:
        libMatch?.common_trap_meaning ?? existing.common_trap_meaning ?? '',
      example_sentence:
        params.exampleSentence?.trim() ||
        libMatch?.example_sentence ||
        existing.example_sentence ||
        '',
      media_url: libMatch?.media_url ?? existing.media_url ?? null,
      media_type: libMatch?.media_type ?? existing.media_type ?? null,
      source_label: params.sourceLabel?.trim() || 'Học sinh đề xuất',
      status: 'pending',
      requested_by: 'student',
      student_note: params.studentNote?.trim() || null,
      created_at: new Date().toISOString(),
    };
    snap.vocabCards = snap.vocabCards.map((c) => (c.id === existing.id ? reopened : c));
    saveDemoSnapshot(snap);
    return {
      outcome: 'created_pending',
      message: `Đã gửi đề xuất từ '${reopened.word}' — Từ sẽ xuất hiện trong bộ học sau khi giáo viên duyệt.`,
      matched_library: Boolean(libMatch),
      card: reopened,
    };
  }

  const created: VocabCardRecord = {
    id: makeId('vc'),
    student_id: student.id,
    library_id: libMatch?.id ?? null,
    word: libMatch?.word ?? cleanWord,
    part_of_speech: libMatch?.part_of_speech || undefined,
    common_trap_meaning: libMatch?.common_trap_meaning ?? '',
    toeic_meaning: libMatch?.toeic_meaning ?? '',
    example_sentence:
      params.exampleSentence?.trim() || libMatch?.example_sentence || '',
    media_url: libMatch?.media_url ?? null,
    media_type: libMatch?.media_type ?? null,
    source_label: params.sourceLabel?.trim() || 'Học sinh đề xuất',
    cohort: 'recent',
    next_review_at: getTodayDateString(),
    mastery_level: 0,
    status: 'pending',
    requested_by: 'student',
    student_note: params.studentNote?.trim() || null,
    created_at: new Date().toISOString(),
  };
  snap.vocabCards = [created, ...snap.vocabCards];
  saveDemoSnapshot(snap);
  return {
    outcome: 'created_pending',
    message: `Đã gửi đề xuất từ '${created.word}' — Từ sẽ xuất hiện trong bộ học sau khi giáo viên duyệt.`,
    matched_library: Boolean(libMatch),
    card: created,
  };
}

export function demoStudentAddSharedVocabWord(params: {
  pin: string;
  studentId?: string | null;
  word: string;
  partOfSpeech?: string;
  toeicMeaning: string;
  commonTrapMeaning?: string;
  exampleSentence?: string;
  mediaUrl?: string | null;
  mediaType?: VocabCardRecord['media_type'];
  sourceLabel?: string;
}): StudentVocabRequestResult {
  const snap = loadDemoSnapshot();
  const cleanPin = params.pin.trim().toUpperCase();
  const student =
    (params.studentId
      ? snap.students.find((s) => s.id === params.studentId)
      : undefined) ??
    snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Không tìm thấy hồ sơ học sinh cho phiên đăng nhập hiện tại.');
  }

  const cleanWord = params.word.trim();
  const cleanMeaning = params.toeicMeaning.trim();
  const normWord = normalizeWordKey(cleanWord);
  if (!normWord || !cleanMeaning) {
    throw new Error('Vui lòng nhập đầy đủ Từ tiếng Anh và Nghĩa tiếng Việt.');
  }

  const nowIso = new Date().toISOString();
  const todayStr = getTodayDateString();
  const sourceTag = params.sourceLabel?.trim() || `HS ${student.name} đóng góp`;

  const libMatch = (snap.vocabLibrary ?? []).find(
    (l) => normalizeWordKey(l.word) === normWord
  );
  const existingStudentCard = snap.vocabCards.find(
    (c) => c.student_id === student.id && normalizeWordKey(c.word) === normWord
  );

  // Kiểm tra trùng lặp: Nếu đã có trong Kho chung hoặc thẻ của học sinh -> Không tạo bản ghi trùng, đưa thẳng vào lượt ôn hôm nay!
  if (libMatch || (existingStudentCard && (existingStudentCard.status ?? 'approved') === 'approved')) {
    const resolvedLib =
      libMatch ??
      upsertDemoLibraryEntryInSnap(snap, {
        word: existingStudentCard!.word,
        part_of_speech: existingStudentCard!.part_of_speech,
        toeic_meaning: existingStudentCard!.toeic_meaning,
        common_trap_meaning: existingStudentCard!.common_trap_meaning,
        example_sentence: existingStudentCard!.example_sentence,
        media_url: existingStudentCard!.media_url ?? null,
        media_type: existingStudentCard!.media_type ?? null,
        source_tag: sourceTag,
      });

    let activatedCard: VocabCardRecord;
    if (existingStudentCard) {
      activatedCard = {
        ...existingStudentCard,
        library_id: resolvedLib?.id ?? existingStudentCard.library_id ?? null,
        status: 'approved',
        is_shared: true,
        toeic_meaning: existingStudentCard.toeic_meaning || resolvedLib?.toeic_meaning || cleanMeaning,
        example_sentence:
          existingStudentCard.example_sentence ||
          params.exampleSentence?.trim() ||
          resolvedLib?.example_sentence ||
          '',
        media_url: existingStudentCard.media_url ?? params.mediaUrl ?? resolvedLib?.media_url ?? null,
        media_type:
          existingStudentCard.media_type ?? params.mediaType ?? resolvedLib?.media_type ?? null,
        next_review_at: todayStr,
      };
      snap.vocabCards = snap.vocabCards.map((c) =>
        c.id === existingStudentCard.id ? activatedCard : c
      );
    } else {
      activatedCard = {
        id: makeId('vc'),
        student_id: student.id,
        library_id: resolvedLib?.id ?? null,
        word: resolvedLib?.word ?? cleanWord,
        part_of_speech: resolvedLib?.part_of_speech || params.partOfSpeech?.trim() || undefined,
        common_trap_meaning: resolvedLib?.common_trap_meaning ?? params.commonTrapMeaning?.trim() ?? '',
        toeic_meaning: resolvedLib?.toeic_meaning ?? cleanMeaning,
        example_sentence: resolvedLib?.example_sentence ?? params.exampleSentence?.trim() ?? '',
        media_url: resolvedLib?.media_url ?? params.mediaUrl ?? null,
        media_type: resolvedLib?.media_type ?? params.mediaType ?? null,
        source_label: sourceTag,
        cohort: 'recent',
        status: 'approved',
        requested_by: 'student',
        is_shared: true,
        created_by_student_id: resolvedLib?.created_by_student_id ?? student.id,
        contributor_name: resolvedLib?.contributor_name ?? student.name,
        next_review_at: todayStr,
        mastery_level: 1,
        created_at: nowIso,
      };
      snap.vocabCards = [activatedCard, ...snap.vocabCards];
    }

    saveDemoSnapshot(snap);
    return {
      outcome: 'already_shared',
      matched_library: true,
      message: `Từ '${activatedCard.word}' đã có sẵn trong Danh sách chung — Đã đưa ngay vào lượt ôn hôm nay của em!`,
      card: activatedCard,
    };
  }

  // Từ hoàn toàn mới: Ghi trực tiếp vào Danh sách chung + thẻ SRS của HS (kích hoạt ngay, KHÔNG qua chờ duyệt)
  const newLibItem: VocabLibraryRecord = {
    id: makeId('vlib'),
    word: cleanWord,
    word_normalized: normWord,
    part_of_speech: params.partOfSpeech?.trim() || null,
    toeic_meaning: cleanMeaning,
    common_trap_meaning: params.commonTrapMeaning?.trim() || null,
    example_sentence: params.exampleSentence?.trim() || null,
    media_url: params.mediaUrl || null,
    media_type: params.mediaUrl ? (params.mediaType ?? 'image') : null,
    is_shared: true,
    created_by_student_id: student.id,
    contributor_name: student.name,
    tags: [sourceTag],
    created_at: nowIso,
    updated_at: nowIso,
  };
  snap.vocabLibrary = [newLibItem, ...(snap.vocabLibrary ?? [])];

  // Kích hoạt ngay cho chính học sinh đóng góp & chia sẻ cho các bạn cùng hệ thống học ngay trong SRS
  const targetStudents = snap.students.length > 0 ? snap.students : [student];
  let ownCard: VocabCardRecord | null = null;
  for (const s of targetStudents) {
    const existingForPeer = snap.vocabCards.find(
      (c) => c.student_id === s.id && normalizeWordKey(c.word) === normWord
    );
    if (existingForPeer && (existingForPeer.status ?? 'approved') === 'approved') {
      if (s.id === student.id) ownCard = existingForPeer;
      continue;
    }
    const cardRow: VocabCardRecord = {
      id: existingForPeer?.id ?? makeId('vc'),
      student_id: s.id,
      library_id: newLibItem.id,
      word: cleanWord,
      part_of_speech: params.partOfSpeech?.trim() || undefined,
      common_trap_meaning: params.commonTrapMeaning?.trim() ?? '',
      toeic_meaning: cleanMeaning,
      example_sentence: params.exampleSentence?.trim() ?? '',
      media_url: params.mediaUrl || null,
      media_type: params.mediaUrl ? (params.mediaType ?? 'image') : null,
      source_label: sourceTag,
      cohort: 'recent',
      status: 'approved',
      requested_by: 'student',
      is_shared: true,
      created_by_student_id: student.id,
      contributor_name: student.name,
      next_review_at: todayStr,
      mastery_level: 1,
      created_at: nowIso,
    };
    if (existingForPeer) {
      snap.vocabCards = snap.vocabCards.map((c) =>
        c.id === existingForPeer.id ? cardRow : c
      );
    } else {
      snap.vocabCards = [cardRow, ...snap.vocabCards];
    }
    if (s.id === student.id) ownCard = cardRow;
  }

  saveDemoSnapshot(snap);
  const finalCard = ownCard!;
  return {
    outcome: 'added_shared',
    matched_library: false,
    message: `Đã lưu '${cleanWord}' trực tiếp vào Kho từ vựng chung! Em có thể ôn tập ngay không cần chờ duyệt.`,
    card: finalCard,
  };
}

export function demoAddStudentVocabByPin(params: {
  pin: string;
  word: string;
  toeicMeaning?: string;
  commonTrapMeaning?: string;
  partOfSpeech?: string;
  exampleSentence?: string;
  sourceLabel?: string;
  studentNote?: string;
}): VocabCardRecord {
  const res = demoStudentRequestVocabCard({
    pin: params.pin,
    word: params.word,
    exampleSentence: params.exampleSentence,
    studentNote: params.studentNote,
    sourceLabel: params.sourceLabel,
  });
  return res.card;
}

export function demoApprovePendingVocabCard(
  cardId: string,
  patch?: {
    word?: string;
    part_of_speech?: string;
    toeic_meaning?: string;
    common_trap_meaning?: string;
    example_sentence?: string;
    media_url?: string | null;
    media_type?: VocabCardRecord['media_type'];
  }
): { card: VocabCardRecord; libraryItem: VocabLibraryRecord } {
  const snap = loadDemoSnapshot();
  const target = snap.vocabCards.find((c) => c.id === cardId);
  if (!target) {
    throw new Error('Không tìm thấy thẻ từ đề xuất.');
  }

  const finalWord = (patch?.word ?? target.word).trim();
  const finalMeaning = (patch?.toeic_meaning ?? target.toeic_meaning ?? '').trim();
  if (!finalWord || !finalMeaning) {
    throw new Error('Vui lòng nhập Nghĩa TOEIC chuẩn trước khi duyệt từ vựng này.');
  }

  const finalPos = (patch?.part_of_speech ?? target.part_of_speech ?? '').trim();
  const finalTrap = (patch?.common_trap_meaning ?? target.common_trap_meaning ?? '').trim();
  const finalEx = (patch?.example_sentence ?? target.example_sentence ?? '').trim();
  const finalMediaUrl =
    patch?.media_url !== undefined ? patch.media_url : (target.media_url ?? null);
  const finalMediaType =
    patch?.media_type !== undefined ? patch.media_type : (target.media_type ?? null);

  const libItem = upsertDemoLibraryEntryInSnap(snap, {
    word: finalWord,
    part_of_speech: finalPos,
    toeic_meaning: finalMeaning,
    common_trap_meaning: finalTrap,
    example_sentence: finalEx,
    media_url: finalMediaUrl,
    media_type: finalMediaType,
    source_tag: target.source_label,
  });

  const approvedCard: VocabCardRecord = {
    ...target,
    library_id: libItem?.id ?? target.library_id ?? null,
    word: finalWord,
    part_of_speech: finalPos || undefined,
    toeic_meaning: finalMeaning,
    common_trap_meaning: finalTrap,
    example_sentence: finalEx,
    media_url: finalMediaUrl,
    media_type: finalMediaType,
    status: 'approved',
    mastery_level: 0,
    next_review_at: getTodayDateString(),
  };

  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? approvedCard : c));
  saveDemoSnapshot(snap);
  return { card: approvedCard, libraryItem: libItem! };
}

export function demoBulkApproveMatchedPendingCards(studentId?: string | null,cardIds?: readonly string[]): {
  approvedCount: number;
  cards: VocabCardRecord[];
} {
  const snap = loadDemoSnapshot();
  const libByNorm = new Map<string, VocabLibraryRecord>();
  for (const l of snap.vocabLibrary ?? []) {
    libByNorm.set(normalizeWordKey(l.word), l);
  }

  const approvedList: VocabCardRecord[] = [];
  const today = getTodayDateString();

  snap.vocabCards = snap.vocabCards.map((c) => {
    if (c.status !== 'pending') return c;
    if (cardIds && !cardIds.includes(c.id)) return c;
    if (studentId && c.student_id !== studentId) return c;

    const lib =
      (c.library_id ? (snap.vocabLibrary ?? []).find((l) => l.id === c.library_id) : undefined) ??
      libByNorm.get(normalizeWordKey(c.word));

    const meaning = (lib?.toeic_meaning || c.toeic_meaning || '').trim();
    if (!lib || !meaning) return c;

    const approved: VocabCardRecord = {
      ...c,
      library_id: lib.id,
      word: lib.word,
      part_of_speech: lib.part_of_speech || c.part_of_speech,
      toeic_meaning: meaning,
      common_trap_meaning: lib.common_trap_meaning || c.common_trap_meaning || '',
      example_sentence: c.example_sentence || lib.example_sentence || '',
      media_url: lib.media_url ?? c.media_url ?? null,
      media_type: lib.media_type ?? c.media_type ?? null,
      status: 'approved',
      mastery_level: 0,
      next_review_at: today,
    };
    approvedList.push(approved);
    return approved;
  });

  if (approvedList.length > 0) {
    saveDemoSnapshot(snap);
  }
  return { approvedCount: approvedList.length, cards: approvedList };
}

export function demoRejectPendingVocabCard(cardId: string): void {
  const snap = loadDemoSnapshot();
  snap.vocabCards = snap.vocabCards.map((c) =>
    c.id === cardId ? { ...c, status: 'rejected' } : c
  );
  saveDemoSnapshot(snap);
}

export function demoUpsertVocabLibraryItem(
  item: {
    id?: string;
    word: string;
    part_of_speech?: string;
    toeic_meaning: string;
    common_trap_meaning?: string;
    example_sentence?: string;
    media_url?: string | null;
    media_type?: VocabLibraryRecord['media_type'];
    tags?: string[];
  },
  syncToStudents: boolean
): VocabLibraryRecord {
  const snap = loadDemoSnapshot();
  const cleanWord = item.word.trim();
  const cleanMeaning = item.toeic_meaning.trim();
  if (!cleanWord || !cleanMeaning) {
    throw new Error('Từ vựng và Nghĩa TOEIC không được để trống.');
  }
  const norm = normalizeWordKey(cleanWord);
  const nowIso = new Date().toISOString();
  const list = snap.vocabLibrary ?? [];

  const duplicate = list.find(
    (l) => normalizeWordKey(l.word) === norm && l.id !== item.id
  );
  const targetId = item.id ?? duplicate?.id;

  let saved: VocabLibraryRecord;
  if (targetId) {
    const prev = list.find((l) => l.id === targetId);
    saved = {
      id: targetId,
      word: cleanWord,
      word_normalized: norm,
      part_of_speech: item.part_of_speech?.trim() ?? prev?.part_of_speech ?? '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning:
        item.common_trap_meaning?.trim() ?? prev?.common_trap_meaning ?? '',
      example_sentence:
        item.example_sentence?.trim() ?? prev?.example_sentence ?? '',
      media_url: item.media_url !== undefined ? item.media_url : (prev?.media_url ?? null),
      media_type: item.media_type !== undefined ? item.media_type : (prev?.media_type ?? null),
      tags: item.tags ?? prev?.tags ?? [],
      created_at: prev?.created_at ?? nowIso,
      updated_at: nowIso,
    };
    snap.vocabLibrary = list.map((l) => (l.id === targetId ? saved : l));
  } else {
    saved = {
      id: makeId('vlib'),
      word: cleanWord,
      word_normalized: norm,
      part_of_speech: item.part_of_speech?.trim() ?? '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning: item.common_trap_meaning?.trim() ?? '',
      example_sentence: item.example_sentence?.trim() ?? '',
      media_url: item.media_url ?? null,
      media_type: item.media_type ?? null,
      tags: item.tags ?? [],
      created_at: nowIso,
      updated_at: nowIso,
    };
    snap.vocabLibrary = [saved, ...list];
  }

  if (syncToStudents) {
    snap.vocabCards = snap.vocabCards.map((c) => {
      if (c.library_id === saved.id || normalizeWordKey(c.word) === norm) {
        return {
          ...c,
          library_id: saved.id,
          word: saved.word,
          part_of_speech: saved.part_of_speech || c.part_of_speech,
          toeic_meaning: saved.toeic_meaning,
          common_trap_meaning: saved.common_trap_meaning ?? c.common_trap_meaning,
          example_sentence: saved.example_sentence || c.example_sentence,
          media_url: saved.media_url ?? null,
          media_type: saved.media_type ?? null,
        };
      }
      return c;
    });
  }

  saveDemoSnapshot(snap);
  return saved;
}

export function demoDeleteVocabLibraryItem(libraryId: string): void {
  const snap = loadDemoSnapshot();
  snap.vocabLibrary = (snap.vocabLibrary ?? []).filter((l) => l.id !== libraryId);
  snap.vocabCards = snap.vocabCards.map((c) =>
    c.library_id === libraryId ? { ...c, library_id: null } : c
  );
  saveDemoSnapshot(snap);
}

export function demoAssignLibraryItemsToStudents(
  libraryIds: string[],
  studentIds: string[]
): { assigned: number; skipped: number; cards: VocabCardRecord[] } {
  const snap = loadDemoSnapshot();
  const libMap = new Map<string, VocabLibraryRecord>();
  for (const l of snap.vocabLibrary ?? []) {
    libMap.set(l.id, l);
  }

  let assigned = 0;
  let skipped = 0;
  const createdOrActivated: VocabCardRecord[] = [];
  const today = getTodayDateString();
  const nowIso = new Date().toISOString();

  for (const stuId of studentIds) {
    for (const libId of libraryIds) {
      const lib = libMap.get(libId);
      if (!lib) continue;
      const norm = normalizeWordKey(lib.word);
      const existing = snap.vocabCards.find(
        (c) => c.student_id === stuId && normalizeWordKey(c.word) === norm
      );

      if (existing) {
        if ((existing.status ?? 'approved') === 'approved') {
          skipped += 1;
          continue;
        }
        const upgraded: VocabCardRecord = {
          ...existing,
          library_id: lib.id,
          word: lib.word,
          part_of_speech: lib.part_of_speech || existing.part_of_speech,
          toeic_meaning: lib.toeic_meaning,
          common_trap_meaning: lib.common_trap_meaning || existing.common_trap_meaning || '',
          example_sentence: existing.example_sentence || lib.example_sentence || '',
          media_url: lib.media_url ?? existing.media_url ?? null,
          media_type: lib.media_type ?? existing.media_type ?? null,
          status: 'approved',
          mastery_level: 0,
          next_review_at: today,
        };
        snap.vocabCards = snap.vocabCards.map((c) => (c.id === existing.id ? upgraded : c));
        createdOrActivated.push(upgraded);
        assigned += 1;
      } else {
        const created: VocabCardRecord = {
          id: makeId('vc'),
          student_id: stuId,
          library_id: lib.id,
          word: lib.word,
          part_of_speech: lib.part_of_speech || undefined,
          toeic_meaning: lib.toeic_meaning,
          common_trap_meaning: lib.common_trap_meaning || '',
          example_sentence: lib.example_sentence || '',
          media_url: lib.media_url ?? null,
          media_type: lib.media_type ?? null,
          source_label: 'Kho từ vựng chung',
          cohort: 'recent',
          next_review_at: today,
          mastery_level: 0,
          status: 'approved',
          requested_by: 'teacher',
          created_at: nowIso,
        };
        snap.vocabCards = [created, ...snap.vocabCards];
        createdOrActivated.push(created);
        assigned += 1;
      }
    }
  }

  if (assigned > 0) {
    saveDemoSnapshot(snap);
  }
  return { assigned, skipped, cards: createdOrActivated };
}
