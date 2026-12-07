import { ERROR_TAXONOMY, ErrorTagId } from '../constants/errorTaxonomy';
import {
  ListeningDiagnosticEvidence,
  QuestionFormat,
  QuestionRecord,
} from '../types';
import { validateWordLimitRule } from './examScoringEngine';
import { analyzeListeningError } from './listeningErrorAnalyzer';
import {
  ScriptResolvableQuestion,
  isStaleListeningMissingScriptReason,
} from './listeningScriptParser';

export interface AutoTagInput {
  part: number; // 1..7
  group_id?: string | null;
  question_text?: string | null;
  passage_text?: string | null;
  audio_script?: string | null;
  audio_url?: string | null;
  options?: Record<string, string> | null; // { A, B, C, D }
  correct_option?: string | null;
  explanation?: string | null;
  evidence_sentence?: string | null;
  source_label?: string | null;
  order_in_group?: number;
  groupQuestions?: readonly ScriptResolvableQuestion[];
  // Hành vi làm bài
  selected_option?: string | null;
  text_answer?: string | null;
  multi_selected_options?: string[] | null;
  question_format?: QuestionFormat;
  word_limit_rule?: string | null;
  accepted_answers?: string[];
  initial_option?: string | null;
  is_correct: boolean;
  is_lucky_guess?: boolean;
  time_spent_seconds?: number;
  answer_change_count?: number;
  audio_replay_count?: number;
  // Tùy chọn đối chiếu kho từ vựng
  knownVocabWords?: string[]; // danh sách word_normalized từ vocab_library
}

export interface AutoTagOutput {
  error_tags: ErrorTagId[]; // Tối đa 3 nhãn quan trọng nhất
  primary_tag: ErrorTagId | null; // Nhãn gốc rễ chính (null khi nghi vấn sai đáp án gốc)
  sub_skill: string; // Tên tiểu kỹ năng ngắn gọn (tiếng Việt)
  auto_confidence: number; // 0.45 – 0.99
  auto_tag_reason: string; // 1–2 câu ngắn gọn giải thích bằng chứng máy đã đọc
  diagnostic_evidence?: ListeningDiagnosticEvidence | null;
}

const PRONOUN_SET = new Set([
  'i',
  'me',
  'my',
  'mine',
  'myself',
  'you',
  'your',
  'yours',
  'yourself',
  'yourselves',
  'he',
  'him',
  'his',
  'himself',
  'she',
  'her',
  'hers',
  'herself',
  'it',
  'its',
  'itself',
  'we',
  'us',
  'our',
  'ours',
  'ourselves',
  'they',
  'them',
  'their',
  'theirs',
  'themselves',
  'who',
  'whom',
  'whose',
  'which',
  'that',
  'this',
  'these',
  'those',
  'another',
  'other',
  'others',
  'each',
  'every',
]);

const CONJ_PREP_SET = new Set([
  'because',
  'because of',
  'although',
  'though',
  'even though',
  'despite',
  'in spite of',
  'while',
  'whereas',
  'during',
  'unless',
  'until',
  'since',
  'now that',
  'as soon as',
  'before',
  'after',
  'if',
  'whether',
  'however',
  'therefore',
  'moreover',
  'nevertheless',
  'thus',
  'accordingly',
  'as a result',
  'in addition',
  'as well as',
  'except',
  'through',
  'onto',
  'into',
  'between',
  'among',
  'within',
  'without',
  'along',
  'under',
  'over',
  'beyond',
  'regarding',
  'following',
  'due to',
  'owing to',
  'prior to',
]);

const CORE_POLYSEMY_WORDS = new Set([
  'account',
  'rate',
  'range',
  'check',
  'issue',
  'reserve',
  'handle',
  'feature',
  'address',
  'board',
  'charge',
  'cover',
  'current',
  'direct',
  'figure',
  'line',
  'match',
  'meet',
  'notice',
  'order',
  'post',
  'present',
  'project',
  'quarter',
  'run',
  'serve',
  'state',
  'stock',
  'subject',
  'term',
  'transfer',
  'turn',
  'view',
  'work',
]);

const AUX_PREFIX_REGEX =
  /^(?:to|be|being|been|will|would|has|have|had|are|is|was|were)\s+/i;

const PREPOSITION_COUNT_REGEX =
  /\b(of|in|on|at|for|with|by|from|to|about|under|over|between|through|during|without|regarding)\b/gi;

function stripAuxPrefix(raw: string): string {
  let s = raw.trim().toLowerCase();
  for (let i = 0; i < 3; i++) {
    const next = s.replace(AUX_PREFIX_REGEX, '').trim();
    if (next === s) break;
    s = next;
  }
  return s.replace(/[^a-z]/g, '');
}

function stripDerivationalPrefix(stem: string): string {
  const m = stem.match(/^(?:un|in|im|ir|il|dis|non|re|pre|over|under)([a-z]{4,})$/);
  return m ? m[1] : stem;
}

/**
 * Kiểm tra tỉ lệ các phương án có chung gốc từ (Word Form / Verb Form).
 * Trả về số phương án chia sẻ chung tiền tố dài >= 4 ký tự (hoặc >= 60% chiều dài từ ngắn nhất).
 */
export function computeSharedStemRatio(optValues: string[]): {
  sharedCount: number;
  ratio: number;
  hasAuxPrefixCount: number;
  verbEndingCount: number;
} {
  if (optValues.length < 3) {
    return { sharedCount: 0, ratio: 0, hasAuxPrefixCount: 0, verbEndingCount: 0 };
  }

  const hasAuxPrefixCount = optValues.filter((v) =>
    AUX_PREFIX_REGEX.test(v.trim())
  ).length;
  const cleaned = optValues
    .map((v) => stripDerivationalPrefix(stripAuxPrefix(v)))
    .filter((s) => s.length >= 3);
  if (cleaned.length < 3) {
    return { sharedCount: 0, ratio: 0, hasAuxPrefixCount, verbEndingCount: 0 };
  }

  let bestCluster = 0;
  for (let i = 0; i < cleaned.length; i++) {
    let cluster = 1;
    for (let j = 0; j < cleaned.length; j++) {
      if (i === j) continue;
      const a = cleaned[i];
      const b = cleaned[j];
      const minLen = Math.min(a.length, b.length);
      let common = 0;
      while (common < minLen && a[common] === b[common]) {
        common += 1;
      }
      const threshold = Math.min(4, Math.ceil(minLen * 0.6));
      if (common >= threshold) {
        cluster += 1;
      }
    }
    if (cluster > bestCluster) bestCluster = cluster;
  }

  const verbEndingCount = optValues.filter((v) => {
    const lower = v.trim().toLowerCase();
    return (
      AUX_PREFIX_REGEX.test(lower) ||
      /(?:ing|ed|es|s)$/.test(lower.split(/\s+/).pop() ?? '')
    );
  }).length;

  return {
    sharedCount: bestCluster,
    ratio: bestCluster / optValues.length,
    hasAuxPrefixCount,
    verbEndingCount,
  };
}

interface CandidateTag {
  id: ErrorTagId;
  confidence: number;
  reason: string;
  subSkill?: string;
  isContent: boolean;
}

export function autoTagErrorQuestion(input: AutoTagInput): AutoTagOutput {
  const candidates = new Map<ErrorTagId, CandidateTag>();
  const addCandidate = (
    id: ErrorTagId,
    confidence: number,
    reason: string,
    subSkill?: string
  ) => {
    const isContent = ERROR_TAXONOMY[id].dimension !== 'behavior_signal';
    const existing = candidates.get(id);
    if (!existing || confidence > existing.confidence) {
      candidates.set(id, { id, confidence, reason, subSkill, isContent });
    }
  };

  const part = Math.max(1, Math.min(7, Math.round(input.part || 5)));
  const isListeningPart = part >= 1 && part <= 4;
  const timeSec = isListeningPart ? 0 : Math.max(0, Math.round(input.time_spent_seconds ?? 0));
  const replays = Math.max(0, Math.round(input.audio_replay_count ?? 0));

  // =========================================================================
  // LỚP A — PHÂN TÍCH HÀNH VI LÀM BÀI (BEHAVIORAL SIGNALS)
  // =========================================================================
  if (input.is_lucky_guess) {
    addCandidate(
      'beh_lucky_guess',
      0.95,
      'HS bấm cờ Không chắc / Khoanh đại'
    );
  }

  if (
    input.initial_option &&
    input.correct_option &&
    input.initial_option === input.correct_option &&
    input.selected_option !== input.correct_option
  ) {
    addCandidate(
      'beh_changed_right_wrong',
      0.98,
      `HS ban đầu chọn đúng (${input.initial_option}) nhưng đổi sang sai (${input.selected_option ?? 'bỏ trống'})`
    );
  }

  if (!input.selected_option && !input.text_answer && !(input.multi_selected_options && input.multi_selected_options.length > 0)) {
    addCandidate('beh_blank', 0.95, 'HS bỏ trống câu hỏi');
  } else if (!isListeningPart && part === 5 && timeSec > 0 && timeSec < 5 && !input.is_correct) {
    addCandidate(
      'beh_rushed_reading',
      0.88,
      `Làm câu Part 5 quá nhanh (${timeSec}s)`
    );
  } else if (!isListeningPart && part >= 6 && timeSec > 0 && timeSec < 4 && !input.is_correct) {
    addCandidate(
      'beh_rushed_reading',
      0.85,
      `Làm câu Part ${part} quá nhanh (${timeSec}s)`
    );
  }

  // =========================================================================
  // LỚP A2 — GẮN NHÃN CHUYÊN SÂU CHO IELTS & THPT QG
  // =========================================================================
  const qFormat = input.question_format;
  if (qFormat === 'tfng_ynng' && !input.is_correct) {
    const stuU = (input.selected_option ?? '').toUpperCase();
    const corU = (input.correct_option ?? '').toUpperCase();
    const confusedNg =
      (stuU === 'FALSE' && corU === 'NOT GIVEN') ||
      (stuU === 'NOT GIVEN' && corU === 'FALSE') ||
      (stuU === 'NO' && corU === 'NOT GIVEN') ||
      (stuU === 'NOT GIVEN' && corU === 'NO');
    addCandidate(
      'ielts_false_vs_ng',
      confusedNg ? 0.96 : 0.85,
      confusedNg
        ? `Nhầm trực tiếp giữa ${stuU} và ${corU}`
        : `Sai phân biệt trạng thái ${corU || 'TFNG/YNNG'}`,
      'TFNG / YNNG'
    );
  } else if ((qFormat === 'gap_fill' || qFormat === 'short_answer') && !input.is_correct) {
    const stuTxt = (input.text_answer ?? input.selected_option ?? '').trim();
    const limitCheck = validateWordLimitRule(stuTxt, input.word_limit_rule);
    if (limitCheck.isExceeded) {
      addCandidate(
        'ielts_word_limit_exceeded',
        0.97,
        limitCheck.message ?? 'Gõ vượt giới hạn số từ cho phép của đề IELTS',
        'Tuân thủ Word Limit'
      );
    } else if (stuTxt) {
      addCandidate(
        'ielts_gap_spelling_plural',
        0.9,
        `Đáp án tự gõ "${stuTxt}" chưa khớp chính tả/số ít-nhiều chuẩn`,
        'Chính tả & Ngữ pháp Gap-fill'
      );
    }
  } else if (qFormat === 'matching' && !input.is_correct) {
    addCandidate(
      'p7_paraphrase_miss',
      0.9,
      'Chưa khớp câu/đoạn diễn đạt lại (Paraphrase) ở dạng Matching',
      'Matching Paraphrase'
    );
  } else if (qFormat === 'thpt_arrangement' && !input.is_correct) {
    addCandidate(
      'thpt_arrangement_flow',
      0.94,
      'Sai mạch liên kết trong bài sắp xếp hội thoại/thư/đoạn văn a–e',
      'Sắp xếp mạch logic'
    );
  } else if (qFormat === 'thpt_clause_cloze' && !input.is_correct) {
    addCandidate(
      'p56_clause_participle',
      0.92,
      'Sai cấu trúc mệnh đề quan hệ / rút gọn mệnh đề phân từ trong bài đọc điền',
      'Mệnh đề & Liên kết câu'
    );
  } else if (qFormat === 'thpt_leaflet_cloze' && !input.is_correct) {
    addCandidate(
      'p56_collocation_phrasal',
      0.88,
      'Sai collocation / cụm động từ / trật tự từ trong tờ rơi-thông báo THPT QG',
      'Collocation & Cụm từ'
    );
  } else if (qFormat === 'thpt_reading_comp' && !input.is_correct) {
    const qLower = (input.question_text ?? '').toLowerCase();
    if (/\[i\]|\[ii\]|\[iii\]|\[iv\]|where would the following sentence/i.test(qLower)) {
      addCandidate(
        'p7_inference_insert',
        0.95,
        'Sai vị trí chèn câu [I]–[IV] trong đoạn đọc hiểu THPT QG',
        'Chèn câu [I]–[IV]'
      );
    } else {
      addCandidate(
        'p7_paraphrase_miss',
        0.9,
        'Nhầm câu paraphrase / từ quy chiếu / ý chi tiết trong đọc hiểu THPT QG',
        'Đọc hiểu Paraphrase'
      );
    }
  }

  // Tốc độ làm bài CHỈ áp dụng cho Reading (Part >= 5). Tuyệt đối không gắn nhãn tốc độ cho Listening (Part 1–4).
  if (part >= 5) {
    if (part === 5 && timeSec > 35) {
      addCandidate(
        'beh_slow_processing',
        0.9,
        `Tốn ${timeSec}s (vượt chuẩn 30s/câu Part 5)`
      );
    } else if (part === 6 && timeSec > 50) {
      addCandidate(
        'beh_slow_processing',
        0.85,
        `Tốn ${timeSec}s cho 1 câu Part 6`
      );
    } else if (part === 7 && timeSec > 90) {
      addCandidate(
        'beh_slow_processing',
        0.85,
        `Tốn ${timeSec}s cho 1 câu Part 7`
      );
    }
  }

  if ((part === 2 || part === 3 || part === 4) && replays >= 2) {
    addCandidate(
      'beh_multi_replay',
      0.9,
      `Nghe lại Audio ${replays} lần`
    );
  }

  // =========================================================================
  // LỚP B — PHÂN TÍCH CẤU TRÚC & NGÔN NGỮ THEO TỪNG PART
  // =========================================================================
  const exp = (input.explanation ?? '').toLowerCase();
  const qText = (input.question_text ?? '').toLowerCase();
  const optValues = Object.values(input.options ?? {})
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);
  const optLower = optValues.map((s) => s.toLowerCase());

  const knownVocabSet = new Set(
    (input.knownVocabWords ?? []).map((w) => w.trim().toLowerCase()).filter(Boolean)
  );

  let listeningEvidence: ListeningDiagnosticEvidence | null = null;

  if (part <= 4) {
    const diag = analyzeListeningError({
      part,
      group_id: input.group_id,
      audio_script: input.audio_script,
      passage_text: input.passage_text,
      audio_url: input.audio_url,
      question_text: input.question_text,
      options: input.options,
      correct_option: input.correct_option,
      selected_option: input.selected_option,
      explanation: input.explanation,
      evidence_sentence: input.evidence_sentence,
      audio_replay_count: replays,
      order_in_group: input.order_in_group,
      groupQuestions: input.groupQuestions,
    });
    listeningEvidence = diag.diagnostic_evidence;
    if (diag.diagnostic_evidence?.suspicious_key_conflict) {
      return {
        error_tags: [],
        primary_tag: null,
        sub_skill: diag.sub_skill,
        auto_confidence: 0.99,
        auto_tag_reason: diag.auto_tag_reason,
        diagnostic_evidence: listeningEvidence,
      };
    }
    diag.error_tags.forEach((tagId, idx) => {
      const conf = idx === 0 ? diag.auto_confidence : Math.max(0.75, Number((diag.auto_confidence - 0.04 * idx).toFixed(2)));
      addCandidate(
        tagId,
        conf,
        idx === 0 ? diag.auto_tag_reason : ERROR_TAXONOMY[tagId].label,
        idx === 0 ? diag.sub_skill : ERROR_TAXONOMY[tagId].shortLabel
      );
    });
  } else if (part === 5 || part === 6) {
    const avgOptLen =
      optValues.length > 0
        ? optValues.reduce((s, v) => s + v.length, 0) / optValues.length
        : 0;
    const avgOptWords =
      optValues.length > 0
        ? optValues.reduce((s, v) => s + v.split(/\s+/).filter(Boolean).length, 0) /
          optValues.length
        : 0;

    let matchedP56 = false;

    // 1. Part 6 sentence insertion
    if (part === 6 && (avgOptLen >= 28 || avgOptWords >= 5)) {
      addCandidate(
        'p6_sentence_insert',
        0.96,
        '4 phương án là câu hoàn chỉnh cần điền theo mạch đoạn văn Part 6',
        'Điền câu liên kết đoạn văn Part 6'
      );
      matchedP56 = true;
    }

    // 2. Pronouns
    if (!matchedP56) {
      const pronounHits = optLower.filter((o) => PRONOUN_SET.has(o)).length;
      if (pronounHits >= 3) {
        addCandidate(
          'p56_pronoun_relative',
          0.95,
          `${pronounHits}/4 phương án thuộc nhóm Đại từ / Tính từ sở hữu`,
          'Đại từ & Mệnh đề quan hệ'
        );
        matchedP56 = true;
      }
    }

    // 3. Conjunction & Preposition
    if (!matchedP56) {
      const conjPrepHits = optLower.filter((o) => CONJ_PREP_SET.has(o)).length;
      if (
        conjPrepHits >= 2 ||
        /liên từ|giới từ|nối 2 mệnh đề|cụm danh từ.*mệnh đề/i.test(exp)
      ) {
        addCandidate(
          'p56_conj_prep',
          0.92,
          conjPrepHits >= 2
            ? `${conjPrepHits}/4 phương án thuộc nhóm Liên từ / Giới từ`
            : 'Giải thích phân biệt Liên từ & Giới từ',
          'Liên từ vs Giới từ & Tách mệnh đề'
        );
        if (timeSec > 30 || /mệnh đề|tách cụm/i.test(exp)) {
          addCandidate(
            'p56_clause_participle',
            0.84,
            'Cần tách rõ 2 mệnh đề S–V để phân biệt liên từ và giới từ',
            'Tách cụm & Mệnh đề S–V–O'
          );
        }
        matchedP56 = true;
      }
    }

    // 4. Shared stem (Word Form / Verb Tense & Voice / Broken Trick)
    if (!matchedP56) {
      const stemInfo = computeSharedStemRatio(optValues);
      if (stemInfo.sharedCount >= 3) {
        const isVerbPattern =
          stemInfo.hasAuxPrefixCount >= 2 ||
          (stemInfo.verbEndingCount >= 3 &&
            /thì|động từ chia thì|bị động|to v|v-ing|would like|sau will/i.test(
              exp
            ));

        const hasBrokenTrickSignal =
          /mẹo cũ|nhìn 1 từ|because of \+ n|be \+ adv \+ v3|after \+ v-ing|before \+ v-ing|danh từ ghép|n \+ n|rút gọn/i.test(
            exp
          ) ||
          /(because of|due to|after|before|without)\s+[\w\s]{0,20}[-_]{3,}/i.test(
            qText
          ) ||
          /(is|are|was|were|be|when|if)\s+[-_]{3,}\s+\w+(ed|en)\b/i.test(qText);

        if (hasBrokenTrickSignal) {
          addCandidate(
            isVerbPattern ? 'p56_verb_tense_voice' : 'p56_word_form',
            0.91,
            isVerbPattern
              ? 'Câu thuộc dạng chia thì / dạng động từ + bẫy mẹo nhìn 1 từ'
              : 'Câu thuộc dạng biến thể Từ loại (Word Form) + bẫy mẹo nhìn 1 từ',
            isVerbPattern ? 'Chia thì / Dạng động từ' : 'Từ loại (Word Form)'
          );
          addCandidate(
            'p56_trap_one_word_trick',
            0.93,
            '4 đáp án cùng gốc từ + phát hiện bẫy mẹo nhìn 1 từ trước–sau',
            'Phá bẫy mẹo nhìn 1 từ trước–sau'
          );
        } else if (isVerbPattern) {
          addCandidate(
            'p56_verb_tense_voice',
            0.9,
            '4 đáp án chia thì / dạng động từ / bị động cùng gốc',
            'Thì, Dạng & Bị động của Động từ'
          );
        } else {
          addCandidate(
            'p56_word_form',
            0.9,
            '4 phương án cùng gốc từ (Word Form)',
            'Từ loại (N / Adj / Adv / V)'
          );
        }
        matchedP56 = true;
      }
    }

    // 5. Polysemy & Context Vocabulary (4 distinct words)
    if (!matchedP56) {
      const matchesPolysemy =
        /đa nghĩa|nghĩa công sở|nghĩa phổ thông/i.test(exp) ||
        optLower.some((o) => CORE_POLYSEMY_WORDS.has(o) || knownVocabSet.has(o)) ||
        Array.from(CORE_POLYSEMY_WORDS).some((w) =>
          new RegExp(`\\b${w}\\b`, 'i').test(qText)
        );

      if (matchesPolysemy) {
        addCandidate(
          'p56_vocab_context',
          0.88,
          'Phát hiện từ đa nghĩa công sở TOEIC trong phương án / giải thích',
          'Từ đa nghĩa & Ngữ cảnh TOEIC'
        );
      } else {
        addCandidate(
          'p56_collocation_phrasal',
          0.84,
          '4 phương án khác gốc từ — kết hợp từ / cụm động từ theo ngữ cảnh',
          'Collocation & Cụm động từ'
        );
      }
    }

    // 6. Long sentence chunking / mệnh đề check
    const prepMatches = qText.match(PREPOSITION_COUNT_REGEX) ?? [];
    if (
      (prepMatches.length >= 2 && timeSec > 35) ||
      /tách cụm|khung câu|chủ ngữ chính/i.test(exp)
    ) {
      addCandidate(
        'p56_clause_participle',
        0.86,
        prepMatches.length >= 2 && timeSec > 35
          ? `Câu dài nhiều cụm giới từ và tốn ${timeSec}s`
          : 'Giải thích yêu cầu tách cụm S–V–O / rút gọn mệnh đề',
        'Tách cụm & Mệnh đề S–V–O'
      );
      if (/tách cụm|khung câu|nhìn từ.*ngay trước|manager/i.test(exp)) {
        addCandidate(
          'p56_trap_one_word_trick',
          0.85,
          'Cụm giới từ chen giữa Chủ ngữ & Động từ dễ gây sập bẫy nhìn 1 từ',
          'Mẹo nhìn 1 từ (bỏ khung S–V–O)'
        );
      }
    }
  } else if (part === 7) {
    let matchedP7 = false;
    if (/\bNOT\b|not mentioned|not indicated|not true|not stated/i.test(input.question_text ?? '')) {
      addCandidate(
        'p7_not_true_question',
        0.96,
        'Câu hỏi dạng phủ định (NOT / TRUE)',
        'Câu hỏi phủ định (NOT)'
      );
      matchedP7 = true;
    } else if (/closest in meaning/i.test(qText)) {
      addCandidate(
        'p7_paraphrase_miss',
        0.96,
        'Câu hỏi tìm từ đồng nghĩa ngữ cảnh (closest in meaning)',
        'Từ đồng nghĩa & Paraphrase'
      );
      matchedP7 = true;
    } else if (/positions marked|\[1\]|best belong/i.test(qText)) {
      addCandidate(
        'p7_inference_insert',
        0.96,
        'Câu hỏi chèn câu vào vị trí [1]–[4]',
        'Điền câu vị trí [1]–[4]'
      );
      matchedP7 = true;
    } else if (/purpose of|mainly about|why (was|is|did).*written/i.test(qText)) {
      addCandidate(
        'p7_main_idea',
        0.93,
        'Câu hỏi ý chính & mục đích văn bản',
        'Ý chính & Mục đích văn bản'
      );
      matchedP7 = true;
    }

    if (/paraphras|đồng nghĩa|=/i.test(exp)) {
      addCandidate(
        'p7_paraphrase_miss',
        0.9,
        'Giải thích chỉ rõ bẫy diễn đạt lại (Paraphrasing) Part 7',
        'Bẫy Paraphrasing Part 7'
      );
      matchedP7 = true;
    }

    if (/đoán bừa|suy diễn|ghép chữ|từ quen/i.test(exp) || !matchedP7) {
      const hasExpKeyword = /đoán bừa|suy diễn|ghép chữ|từ quen/i.test(exp);
      if (!matchedP7) {
        addCandidate(
          'p7_scanning_miss',
          0.74,
          'Câu đọc hiểu chi tiết Part 7 — cần dò đúng vùng thông tin & câu bằng chứng',
          'Dò vùng thông tin (Scanning)'
        );
      }
      addCandidate(
        'p7_trap_over_inference',
        hasExpKeyword ? 0.88 : 0.65,
        hasExpKeyword
          ? 'Giải thích chỉ rõ lỗi đoán bừa / suy diễn quá đà không có trong bài'
          : 'Cần đối chiếu trực tiếp câu bằng chứng để tránh suy diễn',
        'Bẫy suy diễn quá đà'
      );
    }
  }

  // =========================================================================
  // TỔNG HỢP: ƯU TIÊN ROOT_CAUSE LÀM PRIMARY_TAG + ĐA BẪY THÀNH PHẦN (MAX 4)
  // =========================================================================
  const allList = Array.from(candidates.values());
  const rootCauseTags = allList
    .filter((c) => ERROR_TAXONOMY[c.id].dimension === 'root_cause')
    .sort((a, b) => b.confidence - a.confidence);
  const trapTags = allList
    .filter((c) => ERROR_TAXONOMY[c.id].dimension === 'distractor_trap')
    .sort((a, b) => b.confidence - a.confidence);
  const contentTags = [...rootCauseTags, ...trapTags];

  // Tách sạch hành vi khỏi thẻ ngôn ngữ: CHỈ dùng beh_blank khi câu bị bỏ trống mà không có nhãn ngôn ngữ mạnh
  let primaryCandidate: CandidateTag | undefined =
    rootCauseTags[0] ?? trapTags[0] ?? candidates.get('beh_blank');

  if (!primaryCandidate) {
    primaryCandidate = {
      id:
        part === 1
          ? 'p1_wrong_action_gesture'
          : part === 2
          ? 'p2_indirect_response'
          : part <= 4
          ? 'p34_missed_opening'
          : part === 7
          ? 'p7_scanning_miss'
          : 'p56_vocab_context',
      confidence: 0.55,
      reason: 'Chưa đủ dữ liệu phân tích sâu — cần giáo viên kiểm tra lại',
      subSkill: `Kỹ năng Part ${part}`,
      isContent: true,
    };
  }

  const orderedSelected: CandidateTag[] = [primaryCandidate];
  for (const c of contentTags) {
    if (orderedSelected.length >= 4) break;
    if (!orderedSelected.some((x) => x.id === c.id)) {
      orderedSelected.push(c);
    }
  }

  const error_tags = orderedSelected.map((c) => c.id);
  const primary_tag = primaryCandidate.id;
  const bestDisplay =
    allList.filter((c) => c.isContent).sort((a, b) => b.confidence - a.confidence)[0] ??
    primaryCandidate;
  const sub_skill =
    bestDisplay.subSkill ||
    ERROR_TAXONOMY[primary_tag].shortLabel;

  const rawConf = bestDisplay.confidence ?? primaryCandidate.confidence;
  const auto_confidence = Number(Math.max(0.45, Math.min(0.98, rawConf)).toFixed(2));
  const auto_tag_reason =
    part <= 4 && bestDisplay.reason
      ? bestDisplay.reason
      : orderedSelected
          .slice(0, 2)
          .map((c) => c.reason)
          .join('; ');

  return {
    error_tags,
    primary_tag,
    sub_skill,
    auto_confidence,
    auto_tag_reason,
    diagnostic_evidence: listeningEvidence,
  };
}

/**
 * Kiểm tra xem 1 câu lỗi Listening có cần tự động chạy lại chẩn đoán không
 * (VD: trước đây bị gắn auto_tag_reason "Chưa đủ dữ liệu text..." nhưng nay Script/Explanation đã có dữ liệu mới).
 */
export function shouldAutoRefreshListeningDiagnosis(
  part: number,
  existingReason?: string | null,
  existingEvidence?: ListeningDiagnosticEvidence | null,
  resolvedScript?: string | null
): boolean {
  if (part > 4) return false;
  if ((resolvedScript ?? '').trim().length === 0) return false;
  if (!existingEvidence) return true;
  if ((existingEvidence.engine_version ?? 1) < 2) return true;
  if (existingEvidence.script_mode !== 'full') return true;
  if (isStaleListeningMissingScriptReason(existingReason)) return true;
  return false;
}

const VALID_ERROR_TAG_SET = new Set<string>(Object.keys(ERROR_TAXONOMY));

/**
 * Phân loại 1–3 nhãn kỹ năng cốt lõi (ErrorTagId) mà một câu hỏi TOEIC kiểm tra,
 * dùng cho cả đáp án ĐÚNG lẫn SAI trên câu hỏi MỚI (Transfer Mastery).
 * - Ưu tiên `question.target_tags` do giáo viên gắn thủ công nếu có.
 * - Tuyệt đối không trả về nhãn hành vi thuần (`beh_blank`, `beh_lucky_guess`, ...).
 */
export function classifyQuestionTargetTags(
  question: {
    id: string;
    part: number;
    group_id?: string | null;
    question_text?: string | null;
    passage_text?: string | null;
    audio_script?: string | null;
    audio_url?: string | null;
    options?: Record<string, string> | null;
    correct_option?: string | null;
    explanation?: string | null;
    evidence_sentence?: string | null;
    order_in_group?: number;
    target_tags?: QuestionRecord['target_tags'];
  },
  groupQuestions?: readonly ScriptResolvableQuestion[]
): ErrorTagId[] {
  // 1. Tôn trọng tag chuẩn giáo viên đã gắn trên AssignmentBuilderModal
  if (Array.isArray(question.target_tags) && question.target_tags.length > 0) {
    const cleanTeacherTags = question.target_tags.filter(
      (t): t is ErrorTagId =>
        VALID_ERROR_TAG_SET.has(t) && ERROR_TAXONOMY[t]?.dimension !== 'behavior_signal'
    );
    if (cleanTeacherTags.length > 0) {
      return Array.from(new Set(cleanTeacherTags)).slice(0, 3);
    }
  }

  const part = Number(question.part) || 5;
  const qLower = (question.question_text ?? '').toLowerCase();
  const passageLower = (question.passage_text ?? '').toLowerCase();
  const scriptLower = (question.audio_script ?? '').toLowerCase();
  const expLower = (question.explanation ?? '').toLowerCase();

  // 2. Chọn 1 phương án nhiễu giả lập để autoTagErrorQuestion chạy phân tích nội dung câu hỏi
  // (không bao giờ kích hoạt beh_blank hoặc beh_lucky_guess)
  const optKeys = Object.keys(question.options ?? {}).filter((k) => Boolean(question.options?.[k]));
  const syntheticDistractor =
    optKeys.find((k) => k.toUpperCase() !== String(question.correct_option ?? 'A').toUpperCase()) ??
    (String(question.correct_option ?? 'A').toUpperCase() === 'A' ? 'B' : 'A');

  const auto = autoTagErrorQuestion({
    part,
    group_id: question.group_id ?? null,
    question_text: question.question_text ?? '',
    passage_text: question.passage_text ?? null,
    audio_script: question.audio_script ?? null,
    audio_url: question.audio_url ?? null,
    options: question.options ?? { A: '', B: '', C: '', D: '' },
    correct_option: question.correct_option ?? 'A',
    selected_option: syntheticDistractor,
    explanation: question.explanation ?? '',
    evidence_sentence: question.evidence_sentence ?? null,
    is_correct: false,
    is_lucky_guess: false,
    time_spent_seconds: 15,
    audio_replay_count: 0,
    order_in_group: question.order_in_group ?? 0,
    groupQuestions,
  });

  const collected: ErrorTagId[] = auto.error_tags.filter(
    (t): t is ErrorTagId =>
      VALID_ERROR_TAG_SET.has(t) && ERROR_TAXONOMY[t]?.dimension !== 'behavior_signal'
  );

  // 3. Bổ sung heuristic đặc trưng từng Part cho câu hỏi ĐÚNG (khi cần chính xác theo đề bài)
  if (part === 1) {
    if (/\bbeing\b/i.test(scriptLower) || /being \+ v3|tiến diễn bị động/i.test(expLower)) {
      if (!collected.includes('p1_passive_being_confusion')) {
        collected.unshift('p1_passive_being_confusion');
      }
    } else if (/vị trí|nơi chốn|địa điểm|location|next to|on the|in front of/i.test(`${scriptLower} ${expLower}`)) {
      if (!collected.includes('p1_wrong_location_state')) {
        collected.push('p1_wrong_location_state');
      }
    }
    if (collected.length === 0) collected.push('p1_wrong_action_gesture');
  } else if (part === 2) {
    if (/^(who|where|when|why|how|which|what)\b/i.test(scriptLower.trim()) || /\bwh[- ]?question\b|từ để hỏi/i.test(expLower)) {
      if (!collected.includes('p2_wh_misheard')) {
        collected.unshift('p2_wh_misheard');
      }
    }
    if (collected.length === 0) collected.push('p2_indirect_response');
  } else if (part === 3 || part === 4) {
    if (
      /graphic|chart|table|map|schedule|voucher|menu|floor|directory|look at the/i.test(
        `${qLower} ${passageLower}`
      )
    ) {
      if (!collected.includes('p34_graphic_or_implied')) {
        collected.unshift('p34_graphic_or_implied');
      }
    }
    if (/paraphras|đồng nghĩa|diễn đạt lại|=/i.test(expLower)) {
      if (!collected.includes('p34_paraphrase_miss')) collected.push('p34_paraphrase_miss');
    }
    if (collected.length === 0) collected.push('p34_paraphrase_miss');
  } else if (part === 5 || part === 6) {
    if (collected.length === 0) collected.push('p56_vocab_context');
  } else if (part === 7) {
    if (collected.length === 0) collected.push('p7_scanning_miss');
  }

  return Array.from(new Set(collected)).slice(0, 3);
}
