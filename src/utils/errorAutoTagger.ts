import { ERROR_TAXONOMY, ErrorTagId } from '../constants/errorTaxonomy';

export interface AutoTagInput {
  part: number; // 1..7
  question_text?: string | null;
  passage_text?: string | null;
  options?: Record<string, string> | null; // { A, B, C, D }
  correct_option?: string | null;
  explanation?: string | null;
  evidence_sentence?: string | null;
  source_label?: string | null;
  // Hành vi làm bài
  selected_option?: string | null;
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
  primary_tag: ErrorTagId; // Nhãn gốc rễ chính để vẽ biểu đồ & đề xuất bài
  sub_skill: string; // Tên tiểu kỹ năng ngắn gọn (tiếng Việt)
  auto_confidence: number; // 0.45 – 0.98
  auto_tag_reason: string; // 1–2 câu ngắn gọn giải thích bằng chứng máy đã đọc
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
    const isContent = ERROR_TAXONOMY[id].category !== 'behavior';
    const existing = candidates.get(id);
    if (!existing || confidence > existing.confidence) {
      candidates.set(id, { id, confidence, reason, subSkill, isContent });
    }
  };

  const part = Math.max(1, Math.min(7, Math.round(input.part || 5)));
  const timeSec = Math.max(0, Math.round(input.time_spent_seconds ?? 0));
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

  if (!input.selected_option) {
    addCandidate('beh_rushed_or_blank', 0.95, 'HS bỏ trống câu hỏi');
  } else if (part === 5 && timeSec > 0 && timeSec < 5 && !input.is_correct) {
    addCandidate(
      'beh_rushed_or_blank',
      0.88,
      `Làm câu Part 5 quá nhanh (${timeSec}s)`
    );
  }

  if (part === 5 && timeSec > 35) {
    addCandidate(
      'beh_slow_processing',
      0.9,
      `Tốn ${timeSec}s (vượt chuẩn 30s/câu Part 5)`
    );
  } else if (part === 7 && timeSec > 90) {
    addCandidate(
      'beh_slow_processing',
      0.85,
      `Tốn ${timeSec}s cho 1 câu Part 7`
    );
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

  if (part === 1) {
    if (/bị động|being|has been|have been|trạng thái|vị trí/i.test(exp)) {
      addCandidate(
        'lc_p1_action_state',
        0.88,
        'Giải thích Part 1 đề cập bẫy hành động/trạng thái bị động',
        'Mô tả tranh (Động từ & Trạng thái)'
      );
    } else {
      addCandidate(
        'lc_p1_action_state',
        0.72,
        'Câu Part 1 mô tả tranh',
        'Mô tả tranh (Động từ & Trạng thái)'
      );
    }
  } else if (part === 2) {
    if (
      /đồng âm|lặp từ|phát âm giống|tương tự|homophone|similar sound|repeat/i.test(
        exp
      )
    ) {
      addCandidate(
        'lc_p2_sound_repeat',
        0.92,
        'Giải thích chỉ rõ bẫy đồng âm / lặp từ Part 2',
        'Bẫy đồng âm & Lặp từ'
      );
    } else if (
      /gián tiếp|vòng vo|ngụ ý|từ chối|đẩy sang|không trả lời thẳng|indirect/i.test(
        exp
      )
    ) {
      addCandidate(
        'lc_p2_indirect',
        0.92,
        'Giải thích chỉ rõ dạng câu trả lời gián tiếp Part 2',
        'Câu trả lời gián tiếp'
      );
    } else if (
      /sai wh|trả lời cho (when|where|who|why|how)|yes\/no|không dùng (yes|no)/i.test(
        exp
      )
    ) {
      addCandidate(
        'lc_p2_wh_mismatch',
        0.9,
        'Giải thích chỉ rõ lỗi nghe nhầm từ để hỏi Wh- / Yes-No',
        'Nghe nhầm từ để hỏi Wh-'
      );
    } else {
      addCandidate(
        'lc_p2_indirect',
        0.55,
        'Chưa có từ khóa bẫy trong giải thích — cần giáo viên kiểm tra lại',
        'Phản xạ Part 2 (cần GV xác nhận)'
      );
    }
  } else if (part === 3 || part === 4) {
    let matchedP34 = false;
    if (
      /look at the (graphic|map|chart|table|schedule|list|directory|diagram|floor plan)/i.test(
        qText
      )
    ) {
      addCandidate(
        'lc_p34_graphic',
        0.96,
        'Câu hỏi yêu cầu kết hợp hình ảnh / bảng biểu',
        'Kết hợp hình ảnh / Biểu đồ'
      );
      matchedP34 = true;
    }
    if (
      qText.includes('"') ||
      qText.includes('“') ||
      /imply when|mean when|why does the (man|woman|speaker) say/i.test(qText)
    ) {
      addCandidate(
        'lc_p34_implied',
        0.96,
        'Câu hỏi trích dẫn lời nói hỏi ngụ ý (Implied Meaning)',
        'Câu hỏi ngụ ý (Implied Meaning)'
      );
      matchedP34 = true;
    }
    if (/paraphras|đồng nghĩa|diễn đạt lại|=/i.test(exp)) {
      addCandidate(
        'lc_p34_paraphrase',
        0.9,
        'Giải thích chỉ rõ bẫy diễn đạt lại (Paraphrasing)',
        'Bẫy Paraphrasing Nghe'
      );
      matchedP34 = true;
    }
    if (!matchedP34 || replays >= 2) {
      addCandidate(
        'lc_p34_slow_preread',
        replays >= 2 ? 0.78 : 0.6,
        replays >= 2
          ? `Nghe lại ${replays} lượt — có dấu hiệu hụt nhịp đọc trước 8s`
          : 'Câu nghe Part 3–4 chưa rõ loại bẫy cụ thể — nên rà soát kỹ năng đọc trước 8s',
        'Đọc trước câu hỏi (8s) & Bắt ý chính'
      );
    }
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
        'rc_p6_sentence_insert',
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
          'rc_p56_pronoun',
          0.95,
          `${pronounHits}/4 phương án thuộc nhóm Đại từ / Tính từ sở hữu`,
          'Đại từ & Tính từ sở hữu'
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
          'rc_p56_conj_prep',
          0.92,
          conjPrepHits >= 2
            ? `${conjPrepHits}/4 phương án thuộc nhóm Liên từ / Giới từ`
            : 'Giải thích phân biệt Liên từ & Giới từ',
          'Liên từ vs Giới từ & Tách mệnh đề'
        );
        if (timeSec > 30 || /mệnh đề|tách cụm/i.test(exp)) {
          addCandidate(
            'rc_p56_chunking_svo',
            0.84,
            'Cần tách rõ 2 mệnh đề S–V để phân biệt liên từ và giới từ',
            'Tách cụm S–V–O'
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
            'rc_p56_broken_trick',
            0.93,
            '4 đáp án cùng gốc từ + phát hiện bẫy mẹo nhìn 1 từ trước–sau',
            'Phá bẫy mẹo nhìn 1 từ trước–sau'
          );
          if (!isVerbPattern) {
            addCandidate(
              'rc_p56_word_form',
              0.84,
              'Câu thuộc dạng biến thể Từ loại (Word Form)',
              'Từ loại (N / Adj / Adv / V)'
            );
          }
        } else if (isVerbPattern) {
          addCandidate(
            'rc_p56_verb_tense_voice',
            0.9,
            '4 đáp án chia thì / dạng động từ / bị động cùng gốc',
            'Thì, Dạng & Bị động của Động từ'
          );
        } else {
          addCandidate(
            'rc_p56_word_form',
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
          'rc_vocab_polysemy',
          0.88,
          'Phát hiện từ đa nghĩa công sở TOEIC trong phương án / giải thích',
          'Từ đa nghĩa công sở TOEIC'
        );
      } else {
        addCandidate(
          'rc_vocab_context',
          0.84,
          '4 phương án khác gốc từ — bài tập từ vựng theo ngữ cảnh',
          'Từ vựng ngữ cảnh & Collocation'
        );
      }
    }

    // 6. Long sentence chunking check
    const prepMatches = qText.match(PREPOSITION_COUNT_REGEX) ?? [];
    if (
      (prepMatches.length >= 2 && timeSec > 35) ||
      /tách cụm|khung câu|chủ ngữ chính/i.test(exp)
    ) {
      addCandidate(
        'rc_p56_chunking_svo',
        0.86,
        prepMatches.length >= 2 && timeSec > 35
          ? `Câu dài nhiều cụm giới từ và tốn ${timeSec}s`
          : 'Giải thích yêu cầu tách cụm S–V–O',
        'Tách cụm S–V–O'
      );
    }
  } else if (part === 7) {
    let matchedP7 = false;
    if (/\bNOT\b|not mentioned|not indicated|not true|not stated/i.test(input.question_text ?? '')) {
      addCandidate(
        'rc_p7_not_question',
        0.96,
        'Câu hỏi dạng phủ định (NOT / TRUE)',
        'Câu hỏi phủ định (NOT)'
      );
      matchedP7 = true;
    } else if (/closest in meaning/i.test(qText)) {
      addCandidate(
        'rc_p7_synonym',
        0.96,
        'Câu hỏi tìm từ đồng nghĩa ngữ cảnh (closest in meaning)',
        'Từ đồng nghĩa ngữ cảnh'
      );
      matchedP7 = true;
    } else if (/positions marked|\[1\]|best belong/i.test(qText)) {
      addCandidate(
        'rc_p7_sentence_pos',
        0.96,
        'Câu hỏi chèn câu vào vị trí [1]–[4]',
        'Điền câu vị trí [1]–[4]'
      );
      matchedP7 = true;
    } else if (/purpose of|mainly about|why (was|is|did).*written/i.test(qText)) {
      addCandidate(
        'rc_p7_main_idea',
        0.93,
        'Câu hỏi ý chính & mục đích văn bản',
        'Ý chính & Mục đích văn bản'
      );
      matchedP7 = true;
    }

    if (/paraphras|đồng nghĩa|=/i.test(exp)) {
      addCandidate(
        'rc_p7_paraphrase',
        0.9,
        'Giải thích chỉ rõ bẫy diễn đạt lại (Paraphrasing) Part 7',
        'Bẫy Paraphrasing Part 7'
      );
      matchedP7 = true;
    }

    if (/đoán bừa|suy diễn|ghép chữ|từ quen/i.test(exp) || !matchedP7) {
      const hasExpKeyword = /đoán bừa|suy diễn|ghép chữ|từ quen/i.test(exp);
      addCandidate(
        'rc_p7_guessing',
        hasExpKeyword ? 0.88 : 0.65,
        hasExpKeyword
          ? 'Giải thích chỉ rõ lỗi đoán bừa / suy diễn theo từ quen'
          : 'Câu đọc hiểu chi tiết Part 7 — cần đối chiếu đúng câu bằng chứng',
        'Đối chiếu bằng chứng Part 7'
      );
    }
  }

  // =========================================================================
  // TỔNG HỢP: CHỌN PRIMARY_TAG + TỐI ĐA 3 NHÃN QUAN TRỌNG NHẤT
  // =========================================================================
  const allList = Array.from(candidates.values());
  const contentTags = allList
    .filter((c) => c.isContent)
    .sort((a, b) => b.confidence - a.confidence);
  const behaviorTags = allList
    .filter((c) => !c.isContent)
    .sort((a, b) => b.confidence - a.confidence);

  // Mặc định: nhãn nội dung làm primary_tag; ngoại lệ: bỏ trống/làm ẩu <5s khi độ tin cậy nội dung thấp
  let primaryCandidate: CandidateTag | undefined = contentTags[0] ?? behaviorTags[0];
  if (
    candidates.has('beh_rushed_or_blank') &&
    (!contentTags[0] || contentTags[0].confidence < 0.75)
  ) {
    primaryCandidate = candidates.get('beh_rushed_or_blank');
  }

  if (!primaryCandidate) {
    // Fallback an toàn tuyệt đối
    primaryCandidate = {
      id: part <= 4 ? 'lc_p34_slow_preread' : part === 7 ? 'rc_p7_guessing' : 'rc_vocab_context',
      confidence: 0.55,
      reason: 'Chưa đủ dữ liệu phân tích sâu — cần giáo viên kiểm tra lại',
      subSkill: `Kỹ năng Part ${part}`,
      isContent: true,
    };
  }

  const orderedSelected: CandidateTag[] = [primaryCandidate];
  for (const c of [...contentTags, ...behaviorTags]) {
    if (orderedSelected.length >= 3) break;
    if (!orderedSelected.some((x) => x.id === c.id)) {
      orderedSelected.push(c);
    }
  }

  const error_tags = orderedSelected.map((c) => c.id);
  const primary_tag = primaryCandidate.id;
  const sub_skill =
    primaryCandidate.subSkill ||
    contentTags[0]?.subSkill ||
    ERROR_TAXONOMY[primary_tag].shortLabel;

  // Độ tin cậy tổng thể lấy theo nhãn nội dung mạnh nhất (hoặc primaryCandidate)
  const rawConf = contentTags[0]?.confidence ?? primaryCandidate.confidence;
  const auto_confidence = Number(Math.max(0.45, Math.min(0.98, rawConf)).toFixed(2));
  const auto_tag_reason = orderedSelected
    .slice(0, 2)
    .map((c) => c.reason)
    .join('; ');

  return {
    error_tags,
    primary_tag,
    sub_skill,
    auto_confidence,
    auto_tag_reason,
  };
}
