import type {
  FillWordBankPayload,
  InlineChoicePayload,
  MatchingPayload,
  MultiSelectPayload,
  MultipleChoicePayload,
  OrderingPayload,
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
  ShortAnswerPayload,
  TextHighlightPayload,
  TrueFalsePayload,
} from '../types/reading';
import { detectMatchingUpgradeFromActivity } from './matchingBoardHelper';
import {
  buildReadingWordSearchPayload,
  detectWordSearchUpgradeFromActivity,
  isWordSearchActivityBlock,
  type WordSearchWordInput,
} from './readingWordSearchHelper';
import {
  extractMultipleChoiceQuestions,
  parseReadingBulkInput,
  type ParsedReadingActivityDraft,
  type SectionPedagogicalIntent,
} from './readingBulkParser';
import {
  extractBookCoverCandidatesFromSections,
  normalizeCoverUrl,
  type BookCoverCandidate,
} from './readingCoverHelpers';
import {
  classifySectionPedagogicalIntent,
  extractAutoActivitiesFromExerciseMarkdown,
  extractReferencedChapterNumbers,
  isBookBackLoadedActivities,
  isFrontIntroReferenceTitle,
  stripInlineExercisesFromStoryMarkdown,
} from './readingZipSmartOrganizer';

export interface SectionStudentSafetyInfo {
  realSubmissionCount: number;
  testSubmissionCount: number;
  realStudentNames: string[];
  isRealStudentProtected: boolean;
}

export interface MetadataDeleteCandidate {
  section: ReadingSectionRecord;
  intentReason: string;
  safety: SectionStudentSafetyInfo;
}

export interface BogusActivityCandidate {
  section: ReadingSectionRecord;
  activity: ReadingActivityRecord;
  reason: string;
  safety: SectionStudentSafetyInfo;
}

export interface MatchingUpgradeCandidate {
  section: ReadingSectionRecord;
  activity: ReadingActivityRecord;
  payload: MatchingPayload;
  reason: string;
  safety: SectionStudentSafetyInfo;
}

export interface WordSearchUpgradeCandidate {
  section: ReadingSectionRecord;
  activity: ReadingActivityRecord;
  payload: TextHighlightPayload;
  answerKey: string[];
  reason: string;
  safety: SectionStudentSafetyInfo;
}

export interface SectionVocabExtractionCandidate {
  section: ReadingSectionRecord;
  activitiesToCreate: ParsedReadingActivityDraft[];
  reason: string;
  safety: SectionStudentSafetyInfo;
}

export interface MultipleChoiceUpgradeCandidate {
  section: ReadingSectionRecord;
  activity: ReadingActivityRecord;
  payload: MultipleChoicePayload;
  answerKey: Record<string, string> | null;
  reason: string;
  safety: SectionStudentSafetyInfo;
}

export interface SectionExerciseExtractionCandidate {
  section: ReadingSectionRecord;
  activitiesToCreate: ParsedReadingActivityDraft[];
  reason: string;
  safety: SectionStudentSafetyInfo;
}

/**
 * Phát hiện bài tập bị parser cũ nhận nhầm (VD: matching / short_answer / ordering)
 * nhưng thực chất là bài Trắc nghiệm A/B/C/D (Comprehension check).
 */
export function detectMultipleChoiceUpgradeFromActivity(
  act: ReadingActivityRecord,
  sec: ReadingSectionRecord
): {
  payload: MultipleChoicePayload;
  answerKey: Record<string, string> | null;
  reason: string;
} | null {
  if (act.activity_type === 'multiple_choice' || act.activity_type === 'true_false') {
    return null;
  }

  // Giữ lại đáp án giáo viên đã nhập nếu có (VD: { '1': 'A', '2': 'B' })
  const existingKeyMap: Record<string, string> = {};
  if (
    act.answer_key &&
    typeof act.answer_key === 'object' &&
    !Array.isArray(act.answer_key)
  ) {
    for (const [k, v] of Object.entries(act.answer_key)) {
      if (typeof v === 'string' && v.trim()) {
        existingKeyMap[k.trim().toLowerCase()] = v.trim();
      }
    }
  }

  // 1. Thử bóc trực tiếp từ các dòng câu hỏi trong activity (VD: short_answer) hoặc từ section markdown
  const candidateLines: string[] = [];
  if (act.instruction?.trim()) candidateLines.push(act.instruction.trim());
  if (act.activity_type === 'short_answer') {
    const p = act.payload as ShortAnswerPayload;
    for (const q of p?.questions ?? []) {
      if (q.prompt?.trim()) {
        candidateLines.push(...q.prompt.split(/\r?\n/));
      }
    }
  } else if (act.activity_type === 'matching') {
    const mp = act.payload as MatchingPayload;
    const lefts = mp?.left_items ?? [];
    const rights = mp?.right_items ?? [];
    // Dấu hiệu kinh điển của MCQ bị parser cũ bẻ thành Matching: nhiều right_items có text lặp/nhiều hơn left_items (>= 2x)
    const looksLikeMangledMcq =
      lefts.length >= 1 &&
      (rights.length >= lefts.length * 2 ||
        rights.some((r, idx) =>
          rights.slice(0, idx).some((prev) => prev.id === r.id)
        ));
    if (looksLikeMangledMcq && rights.length >= 2) {
      const perQ = Math.max(2, Math.round(rights.length / lefts.length));
      if (rights.length === lefts.length * perQ && perQ >= 2 && perQ <= 5) {
        const items = lefts.map((l, lIdx) => ({
          id: l.id || String(lIdx + 1),
          prompt: l.text.replace(/^\d+[.)]\s*/, '').trim(),
          options: rights
            .slice(lIdx * perQ, (lIdx + 1) * perQ)
            .map((r, oIdx) => ({
              id: String.fromCharCode(97 + oIdx),
              text: r.text.trim(),
            })),
        }));
        if (items.every((it) => it.prompt && it.options.length >= 2)) {
          return {
            payload: { items },
            answerKey: null,
            reason: `Chuyển đổi bài Trắc nghiệm A/B/C (${items.length} câu) bị nhận nhầm sang Matching`,
          };
        }
      }
    }
  }

  const fromActivity = extractMultipleChoiceQuestions(candidateLines, existingKeyMap);
  if (fromActivity && fromActivity.items.length >= 1) {
    return {
      payload: { items: fromActivity.items },
      answerKey:
        fromActivity.hasExplicitKey || Object.keys(fromActivity.answerKey).length > 0
          ? fromActivity.answerKey
          : null,
      reason: `Chuyển đổi bài Trắc nghiệm (${fromActivity.items.length} câu A/B/C/D) từ ${act.activity_type}`,
    };
  }

  // 2. Fallback: đối chiếu từ nội dung gốc của section (khi section chỉ chứa bài tập đó)
  const secMd = String(sec.content_markdown ?? '').trim();
  if (
    secMd &&
    (act.activity_type === 'matching' ||
      act.activity_type === 'short_answer' ||
      act.activity_type === 'ordering')
  ) {
    const fromSec = extractMultipleChoiceQuestions(secMd.split(/\r?\n/), existingKeyMap);
    if (fromSec && fromSec.items.length >= 1) {
      return {
        payload: { items: fromSec.items },
        answerKey:
          fromSec.hasExplicitKey || Object.keys(fromSec.answerKey).length > 0
            ? fromSec.answerKey
            : null,
        reason: `Khôi phục ${fromSec.items.length} câu Trắc nghiệm A/B/C/D từ nội dung "${sec.title}"`,
      };
    }
  }

  return null;
}

export function collectMatchingWordsForSection(
  secActs: readonly ReadingActivityRecord[]
): WordSearchWordInput[] {
  const words: WordSearchWordInput[] = [];
  const seen = new Set<string>();
  const addFromMatching = (p: MatchingPayload, keyMap?: Record<string, string> | null) => {
    const rightById = new Map((p.right_items ?? []).map((r) => [r.id.toLowerCase(), r.text]));
    for (const li of p.left_items ?? []) {
      const cleanW = li.text.replace(/^\d+[.)]\s*/, '').trim();
      if (!cleanW || seen.has(cleanW.toLowerCase())) continue;
      seen.add(cleanW.toLowerCase());
      const k = keyMap?.[li.id]?.toLowerCase();
      words.push({
        word: cleanW,
        ...(k && rightById.get(k) ? { hint: rightById.get(k) } : {}),
      });
    }
  };

  for (const act of secActs) {
    if (act.activity_type === 'matching') {
      const keyObj =
        act.answer_key && !Array.isArray(act.answer_key) && typeof act.answer_key === 'object'
          ? (act.answer_key as Record<string, string>)
          : null;
      addFromMatching(act.payload as MatchingPayload, keyObj);
      continue;
    }
    const up = detectMatchingUpgradeFromActivity(act);
    if (up) {
      addFromMatching(up.payload, null);
    }
  }
  return words;
}

/**
 * Phát hiện các bài Matching hoặc Word Search vẫn đang nằm thô trong `section.content_markdown`
 * (ví dụ mục Vocabulary / Before Reading của sách Robin Hood nhập trước bản nâng cấp)
 * mà chưa được tách thành hoạt động tương tác ở cột Phải.
 */
export function detectMissingVocabularyExercisesFromSectionMarkdown(
  sec: ReadingSectionRecord,
  secActs: readonly ReadingActivityRecord[]
): ParsedReadingActivityDraft[] {
  const md = String(sec.content_markdown ?? '').trim();
  if (!md) return [];

  const isVocabOrPreReading =
    sec.category === 'vocabulary' ||
    sec.category === 'pre_reading' ||
    /\b(?:vocab|word\s*square|word\s*search|before\s+(?:you\s+)?read|think\s+ahead)\b/i.test(
      `${sec.title}\n${md}`
    );
  if (!isVocabOrPreReading) return [];

  const mdLines = md.split(/\r?\n/);
  const hasWsInMd = isWordSearchActivityBlock(mdLines, sec.title);
  const hasDotlessMatchInMd =
    /(?:^|\n)\s*\d{1,2}[.)]?\s+\S+[\s\S]*\n\s*[A-Ha-h][.)]?\s+\S+/m.test(md);
  if (!hasWsInMd && !hasDotlessMatchInMd) return [];

  const existingHasMatching = secActs.some(
    (a) => a.activity_type === 'matching' || Boolean(detectMatchingUpgradeFromActivity(a))
  );
  const existingHasWordSearch = secActs.some(
    (a) =>
      (a.activity_type === 'text_highlight' &&
        (a.payload as TextHighlightPayload)?.variant === 'word_search') ||
      Boolean(detectWordSearchUpgradeFromActivity(a))
  );

  if (existingHasMatching && existingHasWordSearch) return [];

  try {
    const parsed = parseReadingBulkInput(`## ${sec.title || 'Vocabulary'}\n${md}`);
    const drafts = parsed.sections.flatMap((s) => s.activities);
    const out: ParsedReadingActivityDraft[] = [];
    const contextWords = [...collectMatchingWordsForSection(secActs)];

    for (const d of drafts) {
      if (d.activity_type === 'matching') {
        const p = d.payload as MatchingPayload;
        for (const li of p.left_items ?? []) {
          const w = li.text.replace(/^\d+[.)]\s*/, '').trim();
          if (w && !contextWords.some((x) => x.word.toLowerCase() === w.toLowerCase())) {
            contextWords.push({ word: w });
          }
        }
        if (!existingHasMatching) {
          out.push(d);
        }
      } else if (
        d.activity_type === 'text_highlight' &&
        (d.payload as TextHighlightPayload)?.variant === 'word_search'
      ) {
        if (!existingHasWordSearch) {
          const curWs = (d.payload as TextHighlightPayload).word_search;
          if ((!curWs || curWs.words.length < 2) && contextWords.length >= 2) {
            const rebuilt = buildReadingWordSearchPayload(
              contextWords,
              d.instruction,
              `${sec.id}:ws`
            );
            out.push({
              ...d,
              payload: rebuilt.payload,
              answer_key: rebuilt.answerKey,
              warnings: [],
            });
          } else if (curWs && curWs.words.length >= 2) {
            out.push(d);
          }
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export interface ChapterPairMergeCandidate {
  exerciseSection: ReadingSectionRecord;
  targetStorySection: ReadingSectionRecord;
  activitiesCount: number;
  safety: SectionStudentSafetyInfo;
}

export interface StoryTrimCandidate {
  section: ReadingSectionRecord;
  cleanedMarkdown: string;
  newWordCount: number;
  removedWordCount: number;
  strippedPreview: string;
  extractedActivities?: ParsedReadingActivityDraft[];
}

export interface ReorderPlan {
  hasChanges: boolean;
  currentOrderIds: string[];
  recommendedOrderIds: string[];
  movedTitles: string[];
}

export interface SectionHealthAuditRow {
  section: ReadingSectionRecord;
  resolvedIntent: SectionPedagogicalIntent;
  source: 'ai' | 'manual' | 'rule';
  reason: string;
  activitiesCount: number;
  wordCount: number;
  safety: SectionStudentSafetyInfo;
}

export interface ReadingBookHealthReport {
  book: ReadingBookRecord;
  totalSections: number;
  totalRealStudentSubmissions: number;
  realStudentNames: string[];
  sectionAudits: SectionHealthAuditRow[];
  metadataToDelete: MetadataDeleteCandidate[];
  bogusActivitiesToDelete: BogusActivityCandidate[];
  multipleChoiceUpgrades: MultipleChoiceUpgradeCandidate[];
  matchingUpgrades: MatchingUpgradeCandidate[];
  wordSearchUpgrades: WordSearchUpgradeCandidate[];
  sectionVocabExtractions: SectionVocabExtractionCandidate[];
  sectionExerciseExtractions: SectionExerciseExtractionCandidate[];
  chapterPairMerges: ChapterPairMergeCandidate[];
  reorderPlan: ReorderPlan;
  storyTrims: StoryTrimCandidate[];
  coverCandidates: BookCoverCandidate[];
  needsCover: boolean;
  suggestedCoverUrl: string | null;
  isBackLoadedBook: boolean;
  actionableIssueCount: number;
}

function countPlainWordsSafe(markdown: string): number {
  const cleaned = String(markdown ?? '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<(?:sup|sub)\b[^>]*>[\s\S]*?<\/(?:sup|sub)>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~>|\\-]+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF]/.test(w)).length;
}

function isBeforeReadingTitle(title: string): boolean {
  return /^(?:before\s+(?:you\s+)?read(?:ing)?|think\s+ahead|beyond\s+the\s+story|pre-?reading)\b/i.test(
    title.trim()
  );
}

function isGlossaryTitle(title: string): boolean {
  return /^(?:glossary|word\s*list|key\s+vocabulary)\b/i.test(title.trim());
}

function isProjectOrExitTitle(title: string): boolean {
  return /^(?:projects?|exit\s+test|final\s+test|review\s+test|test(?:\s+yourself)?)\b/i.test(
    title.trim()
  );
}

function isDossierTitle(title: string): boolean {
  return /^(?:dossier|focus\s+on\s+(?!vocabulary\b|language\b))/i.test(
    title.trim()
  );
}

/**
 * Kiểm tra bài tập có cấu trúc câu hỏi / yêu cầu làm bài thật sự hay không
 * để KHÔNG bao giờ xóa nhầm các bài tự luận / đọc hiểu mở (`answer_key = null`)
 * trên các mục Dossier (VD: "Medieval Times in England") hoặc Chương truyện.
 */
function looksLikeGenuineQuestionContent(act: ReadingActivityRecord): boolean {
  if (act.answer_key !== null) return true;
  if (act.payload?.audio_url?.trim()) return true;

  switch (act.activity_type) {
    case 'multiple_choice':
      return ((act.payload as MultipleChoicePayload)?.items?.length ?? 0) >= 1;
    case 'true_false':
      return ((act.payload as TrueFalsePayload)?.items?.length ?? 0) >= 2;
    case 'multi_select':
      return ((act.payload as MultiSelectPayload)?.items?.length ?? 0) >= 2;
    case 'matching': {
      const mp = act.payload as MatchingPayload;
      return (mp?.left_items?.length ?? 0) >= 2 && (mp?.right_items?.length ?? 0) >= 2;
    }
    case 'fill_word_bank': {
      const fb = act.payload as FillWordBankPayload;
      return (
        (fb?.items?.length ?? 0) >= 2 ||
        (fb?.blank_ids?.length ?? 0) >= 2 ||
        Boolean(fb?.passage && /(?:\{\{\d+\}\}|_{2,}|\.{3,})/.test(fb.passage))
      );
    }
    case 'inline_choice':
      return ((act.payload as InlineChoicePayload)?.items?.length ?? 0) >= 2;
    case 'ordering':
      return ((act.payload as OrderingPayload)?.items?.length ?? 0) >= 2;
    case 'short_answer': {
      const sp = act.payload as ShortAnswerPayload;
      const qs = (sp?.questions ?? []).filter(
        (q) =>
          Boolean(q?.prompt?.trim()) &&
          !/^\s*!\[[^\]]*\]\([^)]+\)\s*$/.test(q.prompt)
      );
      if (qs.length >= 2) return true;
      if (qs.length === 1) {
        const combined = `${act.instruction ?? ''} ${qs[0].prompt ?? ''}`;
        if (
          combined.includes('?') ||
          /\b(?:answer|complete|write|discuss|explain|describe|choose|match|tick|listen|fill|look\s+at|reading\s+pictures|what|why|how|who|when|where)\b/i.test(
            combined
          )
        ) {
          return true;
        }
      }
      return Boolean(sp?.reading_box?.text?.trim());
    }
    default:
      return false;
  }
}

/**
 * Phát hiện bài tập tự sinh / bài tập giả không hợp lệ trên từng mục để giáo viên dọn trong 1 chạm.
 * (Ví dụ: bài tập dính vào mục Chỉ đọc như The Characters / Introduction / Book brief,
 * bài tập bị parser cũ bóc nhầm từ thẻ ảnh minh họa hoặc mảnh văn xuôi tự sinh "... Check" không có câu hỏi thật).
 */
function detectBogusActivityReason(
  act: ReadingActivityRecord,
  resolvedIntent: SectionPedagogicalIntent,
  aiReason?: string
): string | null {
  if (resolvedIntent === 'read_only_reference') {
    return (
      aiReason ||
      'Mục Chỉ đọc (Book brief / Nhân vật / Introduction / Glossary) không cần bài tập'
    );
  }

  const strippedInstruction = String(act.instruction ?? '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/[^a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF]/g, '')
    .trim();

  if (strippedInstruction.length < 8 && act.answer_key === null && !looksLikeGenuineQuestionContent(act)) {
    return 'Bài tập lỗi tự sinh từ ảnh minh họa / thiếu câu hỏi';
  }

  const titleTrimmed = String(act.title ?? '').trim();
  if (
    resolvedIntent === 'story_chapter' &&
    act.answer_key === null &&
    /\bCheck$/i.test(titleTrimmed) &&
    !looksLikeGenuineQuestionContent(act) &&
    (act.activity_type === 'short_answer' ||
      act.activity_type === 'writing_project' ||
      act.activity_type === 'ordering' ||
      act.activity_type === 'text_highlight')
  ) {
    return 'Bài tập tự sinh nhầm trên chương truyện / Dossier (chưa có câu hỏi hợp lệ)';
  }

  return null;
}

/**
 * Đếm số bài nộp/nháp của học sinh THẬT (loại bỏ tài khoản `is_test_student`) trên một đầu sách.
 */
export function countRealStudentSubmissionsForBook(
  bookId: string,
  submissions: readonly ReadingSubmissionRecord[],
  students: ReadonlyArray<{ id: string; is_test_student?: boolean | null }>
): number {
  const testIds = new Set(
    students.filter((s) => Boolean(s.is_test_student)).map((s) => s.id)
  );
  let count = 0;
  for (const sub of submissions) {
    if (sub.book_id !== bookId) continue;
    if (testIds.has(sub.student_id)) continue;
    count += 1;
  }
  return count;
}

/**
 * Kiểm toán toàn diện sức khỏe một đầu sách Đọc mở rộng đã lưu trên DB:
 * - Phát hiện mục rác Tác giả/NXB/Bản quyền, bài tập giả trên mục Chỉ đọc,
 *   lệch thứ tự cuối sách, bài tập dính cuối văn bản truyện, thiếu ảnh bìa.
 * - Khóa cứng bảo vệ 100% mọi mục đã có bài làm của học sinh THẬT (`isRealStudentProtected = true`).
 */
export function auditReadingBookHealth(params: {
  book: ReadingBookRecord;
  sections: readonly ReadingSectionRecord[];
  activities: readonly ReadingActivityRecord[];
  submissions: readonly ReadingSubmissionRecord[];
  students: ReadonlyArray<{
    id: string;
    name: string;
    is_test_student?: boolean | null;
  }>;
  aiOverrides?: ReadonlyMap<
    string,
    { intent: SectionPedagogicalIntent; reason?: string; source?: 'ai' | 'manual' }
  >;
}): ReadingBookHealthReport {
  const { book, sections, activities, submissions, students, aiOverrides } = params;

  const bookSections = [...sections]
    .filter((s) => s.book_id === book.id)
    .sort((a, b) => a.sort_order - b.sort_order);

  const studentById = new Map(students.map((s) => [s.id, s]));
  const testIds = new Set(
    students.filter((s) => Boolean(s.is_test_student)).map((s) => s.id)
  );

  const actsBySecId = new Map<string, ReadingActivityRecord[]>();
  for (const act of activities) {
    const arr = actsBySecId.get(act.section_id) ?? [];
    arr.push(act);
    actsBySecId.set(act.section_id, arr);
  }
  actsBySecId.forEach((arr) => arr.sort((a, b) => a.sort_order - b.sort_order));

  const subsBySecId = new Map<string, ReadingSubmissionRecord[]>();
  const bookRealStudentNames = new Set<string>();
  let totalRealStudentSubmissions = 0;

  for (const sub of submissions) {
    if (sub.book_id !== book.id) continue;
    const arr = subsBySecId.get(sub.section_id) ?? [];
    arr.push(sub);
    subsBySecId.set(sub.section_id, arr);
    if (!testIds.has(sub.student_id)) {
      totalRealStudentSubmissions += 1;
      const stu = studentById.get(sub.student_id);
      bookRealStudentNames.add(stu?.name?.trim() || 'Học viên');
    }
  }

  const safetyBySecId = new Map<string, SectionStudentSafetyInfo>();
  const intentBySecId = new Map<string, SectionPedagogicalIntent>();

  const sectionAudits: SectionHealthAuditRow[] = [];
  const metadataToDelete: MetadataDeleteCandidate[] = [];
  const bogusActivitiesToDelete: BogusActivityCandidate[] = [];
  const multipleChoiceUpgrades: MultipleChoiceUpgradeCandidate[] = [];
  const matchingUpgrades: MatchingUpgradeCandidate[] = [];
  const wordSearchUpgrades: WordSearchUpgradeCandidate[] = [];
  const sectionVocabExtractions: SectionVocabExtractionCandidate[] = [];
  const sectionExerciseExtractions: SectionExerciseExtractionCandidate[] = [];
  const extractedExerciseActsBySecId = new Map<string, ParsedReadingActivityDraft[]>();
  const storyTrims: StoryTrimCandidate[] = [];
  const storyByChapterNum = new Map<number, ReadingSectionRecord>();

  for (const sec of bookSections) {
    const secSubs = subsBySecId.get(sec.id) ?? [];
    const realNames = new Set<string>();
    let realCount = 0;
    let testCount = 0;
    for (const sub of secSubs) {
      if (testIds.has(sub.student_id)) {
        testCount += 1;
      } else {
        realCount += 1;
        const stu = studentById.get(sub.student_id);
        realNames.add(stu?.name?.trim() || 'Học viên');
      }
    }
    const safety: SectionStudentSafetyInfo = {
      realSubmissionCount: realCount,
      testSubmissionCount: testCount,
      realStudentNames: Array.from(realNames),
      isRealStudentProtected: realCount > 0,
    };
    safetyBySecId.set(sec.id, safety);

    const secActs = actsBySecId.get(sec.id) ?? [];
    const aiPick = aiOverrides?.get(sec.id);

    // Probe with empty activities first so existing bogus activities on Glossary / Author don't mask its true reference role
    const probeIntent = classifySectionPedagogicalIntent({
      title: sec.title,
      category: sec.category,
      content_markdown: sec.content_markdown,
      activities: [],
    });
    const hasGenuineActivities = secActs.some((a) =>
      looksLikeGenuineQuestionContent(a)
    );
    const isExplicitRefTitle =
      isFrontIntroReferenceTitle(sec.title) || isGlossaryTitle(sec.title);
    const aiSuggestsReadOnlyOnRealExerciseSection =
      aiPick?.intent === 'read_only_reference' &&
      hasGenuineActivities &&
      !isExplicitRefTitle;
    const resolvedIntent: SectionPedagogicalIntent =
      (!aiSuggestsReadOnlyOnRealExerciseSection ? aiPick?.intent : undefined) ??
      (probeIntent === 'metadata_skip' ||
      (probeIntent === 'read_only_reference' &&
        (!hasGenuineActivities || isExplicitRefTitle))
        ? probeIntent
        : classifySectionPedagogicalIntent({
            title: sec.title,
            category: sec.category,
            content_markdown: sec.content_markdown,
            activities: secActs.map((a) => ({
              tempId: a.id,
              sort_order: a.sort_order,
              title: a.title ?? '',
              instruction: a.instruction,
              activity_type: a.activity_type,
              grading_mode: a.grading_mode,
              payload: a.payload,
              answer_key: a.answer_key,
              confidence: 1,
              warnings: [],
              rawBlock: '',
            })),
          }));

    intentBySecId.set(sec.id, resolvedIntent);

    const defaultReasonForIntent =
      resolvedIntent === 'metadata_skip'
        ? 'Thông tin Tác giả / Nhà xuất bản / Bản quyền'
        : resolvedIntent === 'read_only_reference'
          ? 'Mục Chỉ đọc (Giới thiệu / Nhân vật / Glossary)'
          : resolvedIntent === 'exercise_block'
            ? 'Khối bài tập thực hành'
            : 'Chương truyện đọc';

    sectionAudits.push({
      section: sec,
      resolvedIntent,
      source: aiPick ? (aiPick.source === 'manual' ? 'manual' : 'ai') : 'rule',
      reason: aiPick?.reason?.trim() || defaultReasonForIntent,
      activitiesCount: secActs.length,
      wordCount: sec.word_count ?? countPlainWordsSafe(sec.content_markdown ?? ''),
      safety,
    });

    if (resolvedIntent === 'metadata_skip') {
      metadataToDelete.push({
        section: sec,
        intentReason:
          aiPick?.reason ||
          'Thông tin Tác giả / Nhà xuất bản / Bản quyền / Mục lục',
        safety,
      });
      continue;
    }

    const secMatchingWords = collectMatchingWordsForSection(secActs);
    for (const act of secActs) {
      const bogusReason = detectBogusActivityReason(
        act,
        resolvedIntent,
        aiPick?.reason
      );
      if (bogusReason) {
        bogusActivitiesToDelete.push({
          section: sec,
          activity: act,
          reason: bogusReason,
          safety,
        });
      } else {
        const mcqProposal = detectMultipleChoiceUpgradeFromActivity(act, sec);
        if (mcqProposal) {
          multipleChoiceUpgrades.push({
            section: sec,
            activity: act,
            payload: mcqProposal.payload,
            answerKey: mcqProposal.answerKey,
            reason: mcqProposal.reason,
            safety,
          });
          continue;
        }
        const matchProposal = detectMatchingUpgradeFromActivity(act);
        if (matchProposal) {
          matchingUpgrades.push({
            section: sec,
            activity: act,
            payload: matchProposal.payload,
            reason: matchProposal.reason,
            safety,
          });
        } else {
          const wsProposal = detectWordSearchUpgradeFromActivity(
            act,
            secMatchingWords
          );
          if (wsProposal) {
            wordSearchUpgrades.push({
              section: sec,
              activity: act,
              payload: wsProposal.payload,
              answerKey: wsProposal.answerKey,
              reason: wsProposal.reason,
              safety,
            });
          }
        }
      }
    }

    if (resolvedIntent !== 'read_only_reference') {
      const missingVocabDrafts = detectMissingVocabularyExercisesFromSectionMarkdown(
        sec,
        secActs
      );
      if (missingVocabDrafts.length > 0) {
        const labels = missingVocabDrafts.map((d) =>
          d.activity_type === 'matching' ? 'Matching' : 'Word Search'
        );
        sectionVocabExtractions.push({
          section: sec,
          activitiesToCreate: missingVocabDrafts,
          reason: `Phát hiện ${labels.join(' + ')} nằm trong nội dung văn bản chưa tách thành bài tương tác`,
          safety,
        });
      } else if (
        resolvedIntent === 'exercise_block' &&
        secActs.length === 0 &&
        sec.content_markdown?.trim()
      ) {
        const extractedActs = extractAutoActivitiesFromExerciseMarkdown(
          sec.content_markdown,
          sec.title
        );
        if (extractedActs.length > 0) {
          extractedExerciseActsBySecId.set(sec.id, extractedActs);
          sectionExerciseExtractions.push({
            section: sec,
            activitiesToCreate: extractedActs,
            reason: `Phát hiện ${extractedActs.length} bài tập (${extractedActs
              .map((a) => a.activity_type)
              .join(', ')}) trong mục "${sec.title}" chưa được tạo thẻ tương tác`,
            safety,
          });
        }
      }
    }

    if (resolvedIntent === 'read_only_reference') {
      continue;
    }

    if (resolvedIntent === 'story_chapter') {
      const chNums = extractReferencedChapterNumbers(sec.title);
      if (chNums.length > 0 && !storyByChapterNum.has(chNums[0])) {
        storyByChapterNum.set(chNums[0], sec);
      }

      if (sec.content_markdown?.trim()) {
        const trimmed = stripInlineExercisesFromStoryMarkdown(sec.content_markdown);
        if (trimmed.wasTrimmed && trimmed.strippedExerciseMarkdown) {
          const oldWords = countPlainWordsSafe(sec.content_markdown);
          const newWords = countPlainWordsSafe(trimmed.cleanedStoryMarkdown);
          const inlineExtracted =
            secActs.length === 0
              ? extractAutoActivitiesFromExerciseMarkdown(
                  trimmed.strippedExerciseMarkdown,
                  `${sec.title} Check`
                )
              : [];
          storyTrims.push({
            section: sec,
            cleanedMarkdown: trimmed.cleanedStoryMarkdown,
            newWordCount: newWords,
            removedWordCount: Math.max(1, oldWords - newWords),
            strippedPreview: trimmed.strippedExerciseMarkdown.slice(0, 180),
            ...(inlineExtracted.length > 0 ? { extractedActivities: inlineExtracted } : {}),
          });
        }
      }
    }
  }

  const isBackLoadedBook = isBookBackLoadedActivities(
    bookSections.map((s) => ({
      title: s.title,
      sectionIntent: intentBySecId.get(s.id),
    }))
  );

  // Đề xuất ghép bài tập của từng chương vào cột Phải của chính chương truyện đó
  // (áp dụng cho cả sách dồn cuối sách lẫn sách xen kẽ như Robin Hood để hiển thị chia đôi màn hình)
  const chapterPairMerges: ChapterPairMergeCandidate[] = [];
  const mergedExerciseIds = new Set<string>();
  let lastStorySection: ReadingSectionRecord | null = null;

  for (const sec of bookSections) {
    const intent = intentBySecId.get(sec.id);
    if (intent === 'story_chapter') {
      lastStorySection = sec;
      continue;
    }
    if (intent !== 'exercise_block') {
      if (intent === 'read_only_reference') {
        lastStorySection = null;
      }
      continue;
    }

    const secActs = actsBySecId.get(sec.id) ?? [];
    const extractedActsCount = extractedExerciseActsBySecId.get(sec.id)?.length ?? 0;
    if (secActs.length === 0 && extractedActsCount === 0) continue;

    const refChs = extractReferencedChapterNumbers(sec.title);
    let targetStory: ReadingSectionRecord | null = null;

    if (refChs.length === 1 && storyByChapterNum.has(refChs[0])) {
      targetStory = storyByChapterNum.get(refChs[0])!;
    } else if (
      refChs.length === 0 &&
      lastStorySection &&
      /^(?:activities|exercises?|chapter\s*\d*\s*check|understanding\s+the\s+text|comprehension(?:\s+check)?|the\s+text\s+and\s+beyond)\b/i.test(
        sec.title.trim()
      )
    ) {
      targetStory = lastStorySection;
    }

    if (targetStory && targetStory.id !== sec.id && !mergedExerciseIds.has(sec.id)) {
      mergedExerciseIds.add(sec.id);
      chapterPairMerges.push({
        exerciseSection: sec,
        targetStorySection: targetStory,
        activitiesCount: secActs.length > 0 ? secActs.length : extractedActsCount,
        safety: safetyBySecId.get(sec.id) ?? {
          realSubmissionCount: 0,
          testSubmissionCount: 0,
          realStudentNames: [],
          isRealStudentProtected: false,
        },
      });
    }
  }

  // Compute recommended pedagogical section order (even for sections kept or protected!)
  const metaBucket: ReadingSectionRecord[] = [];
  const introBucket: ReadingSectionRecord[] = [];
  const beforeBucket: ReadingSectionRecord[] = [];
  const storyChapters: ReadingSectionRecord[] = [];
  const pairedAfterChapter = new Map<number, ReadingSectionRecord[]>();
  const dossierBucket: ReadingSectionRecord[] = [];
  const afterBucket: ReadingSectionRecord[] = [];
  const projectBucket: ReadingSectionRecord[] = [];
  const glossaryBucket: ReadingSectionRecord[] = [];

  for (const sec of bookSections) {
    const intent = intentBySecId.get(sec.id) ?? 'story_chapter';
    if (intent === 'metadata_skip') {
      metaBucket.push(sec);
      continue;
    }
    if (intent === 'read_only_reference') {
      if (isGlossaryTitle(sec.title)) glossaryBucket.push(sec);
      else introBucket.push(sec);
      continue;
    }
    if (intent === 'story_chapter') {
      if (isDossierTitle(sec.title)) {
        dossierBucket.push(sec);
      } else {
        storyChapters.push(sec);
      }
      continue;
    }

    // exercise_block
    if (isBeforeReadingTitle(sec.title)) {
      beforeBucket.push(sec);
      continue;
    }
    const refChs = extractReferencedChapterNumbers(sec.title);
    if (refChs.length >= 1) {
      const anchorCh = refChs[refChs.length - 1];
      if (storyByChapterNum.has(anchorCh)) {
        const list = pairedAfterChapter.get(anchorCh) ?? [];
        list.push(sec);
        pairedAfterChapter.set(anchorCh, list);
        continue;
      }
    }
    if (isProjectOrExitTitle(sec.title) || sec.category === 'project') {
      projectBucket.push(sec);
    } else if (isGlossaryTitle(sec.title)) {
      glossaryBucket.push(sec);
    } else {
      afterBucket.push(sec);
    }
  }

  const orderedStoryWithPaired: ReadingSectionRecord[] = [];
  for (const st of storyChapters) {
    orderedStoryWithPaired.push(st);
    const chNums = extractReferencedChapterNumbers(st.title);
    if (chNums.length > 0) {
      const anchored = pairedAfterChapter.get(chNums[0]);
      if (anchored && anchored.length > 0) {
        orderedStoryWithPaired.push(...anchored);
        pairedAfterChapter.delete(chNums[0]);
      }
    }
  }
  pairedAfterChapter.forEach((leftover) => orderedStoryWithPaired.push(...leftover));

  const recommendedList = [
    ...metaBucket,
    ...introBucket,
    ...beforeBucket,
    ...orderedStoryWithPaired,
    ...dossierBucket,
    ...afterBucket,
    ...projectBucket,
    ...glossaryBucket,
  ];

  const currentOrderIds = bookSections.map((s) => s.id);
  let finalRecommendedList: ReadingSectionRecord[] = isBackLoadedBook
    ? recommendedList
    : [...bookSections];

  if (!isBackLoadedBook) {
    const firstNonIntroIdx = bookSections.findIndex((sec) => {
      const intent = intentBySecId.get(sec.id);
      return intent === 'exercise_block' || intent === 'story_chapter';
    });
    const hasMisplacedFrontIntro =
      firstNonIntroIdx >= 0 &&
      bookSections.some((sec, idx) => {
        const intent = intentBySecId.get(sec.id);
        return (
          idx > firstNonIntroIdx &&
          intent === 'read_only_reference' &&
          isFrontIntroReferenceTitle(sec.title)
        );
      });

    if (hasMisplacedFrontIntro) {
      const leadingMeta: ReadingSectionRecord[] = [];
      const hoistedIntros: ReadingSectionRecord[] = [];
      const remaining: ReadingSectionRecord[] = [];
      for (const sec of bookSections) {
        const intent = intentBySecId.get(sec.id);
        if (
          intent === 'metadata_skip' &&
          hoistedIntros.length === 0 &&
          remaining.length === 0
        ) {
          leadingMeta.push(sec);
        } else if (
          intent === 'read_only_reference' &&
          isFrontIntroReferenceTitle(sec.title)
        ) {
          hoistedIntros.push(sec);
        } else {
          remaining.push(sec);
        }
      }
      finalRecommendedList = [...leadingMeta, ...hoistedIntros, ...remaining];
    }
  }

  const recommendedOrderIds = finalRecommendedList.map((s) => s.id);
  const movedTitles: string[] = [];
  finalRecommendedList.forEach((sec, idx) => {
    if (currentOrderIds[idx] !== sec.id) {
      movedTitles.push(sec.title);
    }
  });
  const reorderHasChanges =
    recommendedOrderIds.length === currentOrderIds.length &&
    recommendedOrderIds.some((id, idx) => id !== currentOrderIds[idx]);

  const needsCover = !normalizeCoverUrl(book.cover_url);
  const coverCandidates = extractBookCoverCandidatesFromSections(bookSections);
  const suggestedCoverUrl = needsCover ? (coverCandidates[0]?.url ?? null) : null;

  const unlockedMetaCount = metadataToDelete.filter(
    (m) => !m.safety.isRealStudentProtected
  ).length;
  const unlockedBogusActsCount = bogusActivitiesToDelete.filter(
    (b) => !b.safety.isRealStudentProtected
  ).length;
  const unlockedMcqUpgradesCount = multipleChoiceUpgrades.filter(
    (m) => !m.safety.isRealStudentProtected
  ).length;
  const unlockedMatchingUpgradesCount = matchingUpgrades.filter(
    (m) => !m.safety.isRealStudentProtected
  ).length;
  const unlockedWordSearchUpgradesCount = wordSearchUpgrades.filter(
    (w) => !w.safety.isRealStudentProtected
  ).length;
  const unlockedVocabExtractionsCount = sectionVocabExtractions.filter(
    (v) => !v.safety.isRealStudentProtected
  ).length;
  const unlockedExerciseExtractionsCount = sectionExerciseExtractions.filter(
    (v) => !v.safety.isRealStudentProtected
  ).length;
  const unlockedMergesCount = chapterPairMerges.filter(
    (p) => !p.safety.isRealStudentProtected
  ).length;

  const actionableIssueCount =
    unlockedMetaCount +
    unlockedBogusActsCount +
    unlockedMcqUpgradesCount +
    unlockedMatchingUpgradesCount +
    unlockedWordSearchUpgradesCount +
    unlockedVocabExtractionsCount +
    unlockedExerciseExtractionsCount +
    unlockedMergesCount +
    (reorderHasChanges ? 1 : 0) +
    storyTrims.length +
    (needsCover && suggestedCoverUrl ? 1 : 0);

  return {
    book,
    totalSections: bookSections.length,
    totalRealStudentSubmissions,
    realStudentNames: Array.from(bookRealStudentNames),
    sectionAudits,
    metadataToDelete,
    bogusActivitiesToDelete,
    multipleChoiceUpgrades,
    matchingUpgrades,
    wordSearchUpgrades,
    sectionVocabExtractions,
    sectionExerciseExtractions,
    chapterPairMerges,
    reorderPlan: {
      hasChanges: reorderHasChanges,
      currentOrderIds,
      recommendedOrderIds,
      movedTitles,
    },
    storyTrims,
    coverCandidates,
    needsCover,
    suggestedCoverUrl,
    isBackLoadedBook,
    actionableIssueCount,
  };
}
