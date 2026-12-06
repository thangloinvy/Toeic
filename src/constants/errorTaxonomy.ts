export type ErrorTagCategory =
  | 'behavior'
  | 'listening'
  | 'reading_grammar'
  | 'reading_vocab'
  | 'reading_comprehension'
  | 'ielts'
  | 'thptqg';

export type ErrorTagId =
  // 1. Nhóm Hành vi làm bài (Behavioral Telemetry)
  | 'beh_lucky_guess'
  | 'beh_changed_right_wrong'
  | 'beh_rushed_or_blank'
  | 'beh_slow_processing'
  | 'beh_multi_replay'
  // 2. Nhóm Listening (Part 1–4)
  // PART 1 (3 nguyên nhân gốc)
  | 'lc_p1_passive_being'
  | 'lc_p1_similar_sound'
  | 'lc_p1_wrong_verb_prep'
  // PART 2 (6 nguyên nhân gốc)
  | 'lc_p2_exact_repeat'
  | 'lc_p2_similar_sound'
  | 'lc_p2_wh_yesno_trap'
  | 'lc_p2_wh_type_mismatch'
  | 'lc_p2_missed_indirect'
  | 'lc_p2_topic_or_polarity'
  | 'lc_p2_pragmatic_mismatch'
  | 'lc_p2_double_trap_tense_echo'
  // PART 3 & PART 4 (7 nguyên nhân gốc)
  | 'lc_p34_wrong_speaker'
  | 'lc_p34_contrast_reversal'
  | 'lc_p34_script_word_trap'
  | 'lc_p34_paraphrase_miss'
  | 'lc_p34_missed_opening_8s'
  | 'lc_p34_lost_track_ending'
  | 'lc_p34_graphic_or_implied'
  // 3. Nhóm Reading – Ngữ pháp & Cấu trúc (Part 5–6)
  | 'rc_p56_broken_trick'
  | 'rc_p56_word_form'
  | 'rc_p56_chunking_svo'
  | 'rc_p56_conj_prep'
  | 'rc_p56_verb_tense_voice'
  | 'rc_p56_pronoun'
  | 'rc_p6_sentence_insert'
  // 4. Nhóm Reading – Từ vựng (Part 5–7)
  | 'rc_vocab_polysemy'
  | 'rc_vocab_context'
  // 5. Nhóm Reading – Đọc hiểu (Part 7)
  | 'rc_p7_guessing'
  | 'rc_p7_paraphrase'
  | 'rc_p7_not_question'
  | 'rc_p7_synonym'
  | 'rc_p7_sentence_pos'
  | 'rc_p7_main_idea'
  // 6. Nhóm IELTS (Reading & Listening)
  | 'ielts_false_vs_ng'
  | 'ielts_gap_spelling_plural'
  | 'ielts_word_limit_exceeded'
  | 'ielts_matching_paraphrase'
  // 7. Nhóm THPT Quốc gia 40 câu
  | 'thpt_arrangement_flow'
  | 'thpt_clause_participle'
  | 'thpt_collocation_phrasal'
  | 'thpt_paraphrase_underline'
  | 'thpt_sentence_insert_roman';

export interface ErrorTagMeta {
  id: ErrorTagId;
  label: string;
  shortLabel: string;
  category: ErrorTagCategory;
  parts: number[];
  colorToken: string; // Tailwind badge class string
  severityWeight: number; // 1.0 .. 1.5
}

export const ERROR_CATEGORY_META: Record<
  ErrorTagCategory,
  { id: ErrorTagCategory; label: string; order: number }
> = {
  behavior: { id: 'behavior', label: 'Hành vi làm bài', order: 1 },
  listening: { id: 'listening', label: 'Listening (Part 1–4)', order: 2 },
  reading_grammar: {
    id: 'reading_grammar',
    label: 'Ngữ pháp & Cấu trúc (Part 5–6)',
    order: 3,
  },
  reading_vocab: {
    id: 'reading_vocab',
    label: 'Từ vựng (Part 5–7)',
    order: 4,
  },
  reading_comprehension: {
    id: 'reading_comprehension',
    label: 'Đọc hiểu (Part 7)',
    order: 5,
  },
  ielts: {
    id: 'ielts',
    label: 'IELTS (Reading & Listening)',
    order: 6,
  },
  thptqg: {
    id: 'thptqg',
    label: 'THPT Quốc gia (Form mới)',
    order: 7,
  },
};

export const ERROR_TAXONOMY: Record<ErrorTagId, ErrorTagMeta> = {
  // 1. Behavioral Telemetry
  beh_lucky_guess: {
    id: 'beh_lucky_guess',
    label: 'Khoanh đại / Không chắc',
    shortLabel: 'Khoanh đại',
    category: 'behavior',
    parts: [1, 2, 3, 4, 5, 6, 7],
    colorToken: 'bg-amber-50 text-amber-900 border-amber-300',
    severityWeight: 1.35,
  },
  beh_changed_right_wrong: {
    id: 'beh_changed_right_wrong',
    label: 'Đổi đáp án (Đúng → Sai)',
    shortLabel: 'Đổi Đúng → Sai',
    category: 'behavior',
    parts: [1, 2, 3, 4, 5, 6, 7],
    colorToken: 'bg-rose-50 text-rose-800 border-rose-300',
    severityWeight: 1.3,
  },
  beh_rushed_or_blank: {
    id: 'beh_rushed_or_blank',
    label: 'Làm ẩu (<5s) / Bỏ trống',
    shortLabel: 'Làm ẩu / Bỏ trống',
    category: 'behavior',
    parts: [1, 2, 3, 4, 5, 6, 7],
    colorToken: 'bg-orange-50 text-orange-800 border-orange-300',
    severityWeight: 1.25,
  },
  beh_slow_processing: {
    id: 'beh_slow_processing',
    label: 'Xử lý chậm (quá giờ chuẩn)',
    shortLabel: 'Xử lý chậm',
    category: 'behavior',
    parts: [5, 6, 7],
    colorToken: 'bg-amber-50 text-amber-800 border-amber-200',
    severityWeight: 1.2,
  },
  beh_multi_replay: {
    id: 'beh_multi_replay',
    label: 'Nghe lại nhiều lần (≥2 lượt)',
    shortLabel: 'Nghe lại ≥2x',
    category: 'behavior',
    parts: [1, 2, 3, 4],
    colorToken: 'bg-sky-50 text-sky-800 border-sky-200',
    severityWeight: 1.15,
  },

  // 2. Listening (Part 1–4)
  // Part 1
  lc_p1_passive_being: {
    id: 'lc_p1_passive_being',
    label: 'Part 1 · Bẫy bị động hành động (is being + V3) vs Trạng thái',
    shortLabel: 'P1 Bị động being',
    category: 'listening',
    parts: [1],
    colorToken: 'bg-cyan-50 text-cyan-900 border-cyan-300',
    severityWeight: 1.2,
  },
  lc_p1_similar_sound: {
    id: 'lc_p1_similar_sound',
    label: 'Part 1 · Bẫy phát âm gần giống (Cận âm)',
    shortLabel: 'P1 Cận âm',
    category: 'listening',
    parts: [1],
    colorToken: 'bg-sky-50 text-sky-900 border-sky-300',
    severityWeight: 1.2,
  },
  lc_p1_wrong_verb_prep: {
    id: 'lc_p1_wrong_verb_prep',
    label: 'Part 1 · Đúng vật thể nhưng sai động từ / giới từ vị trí',
    shortLabel: 'P1 Sai động từ/vị trí',
    category: 'listening',
    parts: [1],
    colorToken: 'bg-teal-50 text-teal-900 border-teal-300',
    severityWeight: 1.15,
  },

  // Part 2
  lc_p2_exact_repeat: {
    id: 'lc_p2_exact_repeat',
    label: 'Part 2 · Dính bẫy lặp lại từ / cùng gốc từ của câu hỏi',
    shortLabel: 'P2 Bẫy lặp từ',
    category: 'listening',
    parts: [2],
    colorToken: 'bg-rose-50 text-rose-900 border-rose-300',
    severityWeight: 1.3,
  },
  lc_p2_similar_sound: {
    id: 'lc_p2_similar_sound',
    label: 'Part 2 · Dính bẫy từ phát âm gần giống (Đồng âm / Cận âm)',
    shortLabel: 'P2 Bẫy cận âm',
    category: 'listening',
    parts: [2],
    colorToken: 'bg-sky-50 text-sky-900 border-sky-300',
    severityWeight: 1.3,
  },
  lc_p2_wh_yesno_trap: {
    id: 'lc_p2_wh_yesno_trap',
    label: 'Part 2 · Chọn Yes/No cho câu hỏi Wh- (hoặc câu lựa chọn Or)',
    shortLabel: 'P2 Bẫy Yes/No',
    category: 'listening',
    parts: [2],
    colorToken: 'bg-orange-50 text-orange-900 border-orange-300',
    severityWeight: 1.35,
  },
  lc_p2_wh_type_mismatch: {
    id: 'lc_p2_wh_type_mismatch',
    label: 'Part 2 · Nghe nhầm từ để hỏi (VD: hỏi Why chọn Where/When)',
    shortLabel: 'P2 Nhầm từ để hỏi',
    category: 'listening',
    parts: [2],
    colorToken: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    severityWeight: 1.25,
  },
  lc_p2_missed_indirect: {
    id: 'lc_p2_missed_indirect',
    label: 'Part 2 · Không nhận ra câu trả lời gián tiếp / vòng vo',
    shortLabel: 'P2 Trả lời gián tiếp',
    category: 'listening',
    parts: [2],
    colorToken: 'bg-blue-50 text-blue-900 border-blue-300',
    severityWeight: 1.4,
  },
  lc_p2_topic_or_polarity: {
    id: 'lc_p2_topic_or_polarity',
    label: 'Part 2 · Bẫy từ liên tưởng cùng chủ đề / Câu hỏi phủ định-đuôi',
    shortLabel: 'P2 Liên tưởng/Phủ định',
    category: 'listening',
    parts: [2],
    colorToken: 'bg-cyan-50 text-cyan-900 border-cyan-200',
    severityWeight: 1.15,
  },
  lc_p2_pragmatic_mismatch: {
    id: 'lc_p2_pragmatic_mismatch',
    label: 'Part 2 · Nhầm chức năng giao tiếp câu hỏi (Sở hữu/Thông tin vs Nhờ vả)',
    shortLabel: 'P2 Nhầm chức năng giao tiếp',
    category: 'listening',
    parts: [2],
    colorToken: 'bg-violet-50 text-violet-900 border-violet-300',
    severityWeight: 1.4,
  },
  lc_p2_double_trap_tense_echo: {
    id: 'lc_p2_double_trap_tense_echo',
    label: 'Part 2 · Dính bẫy kép (Sai chức năng câu hỏi + Lặp gốc từ lệch thì)',
    shortLabel: 'P2 Bẫy kép Lặp từ & Lệch thì',
    category: 'listening',
    parts: [2],
    colorToken: 'bg-rose-100 text-rose-950 border-rose-400',
    severityWeight: 1.45,
  },

  // Part 3 & Part 4
  lc_p34_wrong_speaker: {
    id: 'lc_p34_wrong_speaker',
    label: 'Part 3 · Nghe nhầm người nói (hỏi Nữ lại lấy ý của Nam)',
    shortLabel: 'P3 Nhầm người nói',
    category: 'listening',
    parts: [3],
    colorToken: 'bg-fuchsia-50 text-fuchsia-900 border-fuchsia-300',
    severityWeight: 1.35,
  },
  lc_p34_contrast_reversal: {
    id: 'lc_p34_contrast_reversal',
    label: 'Part 3–4 · Dính bẫy đảo chiều (chọn ý trước "but/actually/instead")',
    shortLabel: 'P3–4 Bẫy đảo chiều',
    category: 'listening',
    parts: [3, 4],
    colorToken: 'bg-amber-50 text-amber-900 border-amber-300',
    severityWeight: 1.35,
  },
  lc_p34_script_word_trap: {
    id: 'lc_p34_script_word_trap',
    label: 'Part 3–4 · Dính bẫy từ nguyên văn trong script',
    shortLabel: 'P3–4 Bẫy từ nguyên văn',
    category: 'listening',
    parts: [3, 4],
    colorToken: 'bg-rose-50 text-rose-900 border-rose-300',
    severityWeight: 1.3,
  },
  lc_p34_paraphrase_miss: {
    id: 'lc_p34_paraphrase_miss',
    label: 'Part 3–4 · Không bắt được Paraphrase giữa Script và Đáp án đúng',
    shortLabel: 'P3–4 Paraphrase',
    category: 'listening',
    parts: [3, 4],
    colorToken: 'bg-purple-50 text-purple-900 border-purple-300',
    severityWeight: 1.3,
  },
  lc_p34_missed_opening_8s: {
    id: 'lc_p34_missed_opening_8s',
    label: 'Part 3–4 · Lỡ thông tin đầu băng (25% đầu) do đọc câu hỏi chậm',
    shortLabel: 'P3–4 Lỡ đầu băng 8s',
    category: 'listening',
    parts: [3, 4],
    colorToken: 'bg-violet-50 text-violet-900 border-violet-300',
    severityWeight: 1.3,
  },
  lc_p34_lost_track_ending: {
    id: 'lc_p34_lost_track_ending',
    label: 'Part 3–4 · Mất dấu ở đoạn cuối / Câu hỏi hành động tiếp theo',
    shortLabel: 'P3–4 Mất đoạn cuối',
    category: 'listening',
    parts: [3, 4],
    colorToken: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    severityWeight: 1.25,
  },
  lc_p34_graphic_or_implied: {
    id: 'lc_p34_graphic_or_implied',
    label: 'Part 3–4 · Câu hỏi bảng biểu (Graphic) hoặc Ngụ ý ("...")',
    shortLabel: 'P3–4 Bảng biểu/Ngụ ý',
    category: 'listening',
    parts: [3, 4],
    colorToken: 'bg-pink-50 text-pink-900 border-pink-300',
    severityWeight: 1.25,
  },

  // 3. Reading – Grammar & Structure (Part 5–6)
  rc_p56_broken_trick: {
    id: 'rc_p56_broken_trick',
    label: 'Part 5–6 · Mẹo hỏng (nhìn 1 từ trước–sau)',
    shortLabel: 'Mẹo hỏng P5–6',
    category: 'reading_grammar',
    parts: [5, 6],
    colorToken: 'bg-rose-100 text-rose-900 border-rose-300',
    severityWeight: 1.5,
  },
  rc_p56_word_form: {
    id: 'rc_p56_word_form',
    label: 'Part 5–6 · Từ loại (Word Form)',
    shortLabel: 'Từ loại P5–6',
    category: 'reading_grammar',
    parts: [5, 6],
    colorToken: 'bg-blue-50 text-blue-800 border-blue-200',
    severityWeight: 1.2,
  },
  rc_p56_chunking_svo: {
    id: 'rc_p56_chunking_svo',
    label: 'Part 5–6 · Tách sai cụm S–V–O',
    shortLabel: 'Tách cụm S–V–O',
    category: 'reading_grammar',
    parts: [5, 6],
    colorToken: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    severityWeight: 1.35,
  },
  rc_p56_conj_prep: {
    id: 'rc_p56_conj_prep',
    label: 'Part 5–6 · Liên từ & Giới từ',
    shortLabel: 'Liên từ/Giới từ',
    category: 'reading_grammar',
    parts: [5, 6],
    colorToken: 'bg-teal-50 text-teal-800 border-teal-200',
    severityWeight: 1.25,
  },
  rc_p56_verb_tense_voice: {
    id: 'rc_p56_verb_tense_voice',
    label: 'Part 5–6 · Thì / Dạng động từ / Bị động',
    shortLabel: 'Thì & Dạng V',
    category: 'reading_grammar',
    parts: [5, 6],
    colorToken: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    severityWeight: 1.2,
  },
  rc_p56_pronoun: {
    id: 'rc_p56_pronoun',
    label: 'Part 5–6 · Đại từ (Pronouns)',
    shortLabel: 'Đại từ',
    category: 'reading_grammar',
    parts: [5, 6],
    colorToken: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    severityWeight: 1.1,
  },
  rc_p6_sentence_insert: {
    id: 'rc_p6_sentence_insert',
    label: 'Part 6 · Điền cả câu theo ngữ cảnh',
    shortLabel: 'P6 Điền câu',
    category: 'reading_grammar',
    parts: [6],
    colorToken: 'bg-violet-50 text-violet-900 border-violet-300',
    severityWeight: 1.25,
  },

  // 4. Reading – Vocab (Part 5–7)
  rc_vocab_polysemy: {
    id: 'rc_vocab_polysemy',
    label: 'Từ đa nghĩa (Ép nghĩa phổ thông)',
    shortLabel: 'Từ đa nghĩa',
    category: 'reading_vocab',
    parts: [5, 6, 7],
    colorToken: 'bg-amber-100 text-amber-950 border-amber-300',
    severityWeight: 1.35,
  },
  rc_vocab_context: {
    id: 'rc_vocab_context',
    label: 'Từ vựng ngữ cảnh / Collocation',
    shortLabel: 'Từ vựng ngữ cảnh',
    category: 'reading_vocab',
    parts: [5, 6, 7],
    colorToken: 'bg-yellow-50 text-yellow-900 border-yellow-300',
    severityWeight: 1.15,
  },

  // 5. Reading – Comprehension (Part 7)
  rc_p7_guessing: {
    id: 'rc_p7_guessing',
    label: 'Part 7 · Đoán bừa / Suy diễn theo từ quen',
    shortLabel: 'P7 Đoán bừa',
    category: 'reading_comprehension',
    parts: [7],
    colorToken: 'bg-rose-100 text-rose-900 border-rose-300',
    severityWeight: 1.45,
  },
  rc_p7_paraphrase: {
    id: 'rc_p7_paraphrase',
    label: 'Part 7 · Bẫy Paraphrasing',
    shortLabel: 'P7 Paraphrase',
    category: 'reading_comprehension',
    parts: [7],
    colorToken: 'bg-purple-50 text-purple-900 border-purple-300',
    severityWeight: 1.3,
  },
  rc_p7_not_question: {
    id: 'rc_p7_not_question',
    label: 'Part 7 · Câu hỏi phủ định (NOT / TRUE)',
    shortLabel: 'P7 Câu NOT',
    category: 'reading_comprehension',
    parts: [7],
    colorToken: 'bg-orange-50 text-orange-900 border-orange-300',
    severityWeight: 1.25,
  },
  rc_p7_synonym: {
    id: 'rc_p7_synonym',
    label: 'Part 7 · Từ đồng nghĩa ngữ cảnh (closest in meaning)',
    shortLabel: 'P7 Đồng nghĩa',
    category: 'reading_comprehension',
    parts: [7],
    colorToken: 'bg-amber-50 text-amber-900 border-amber-300',
    severityWeight: 1.15,
  },
  rc_p7_sentence_pos: {
    id: 'rc_p7_sentence_pos',
    label: 'Part 7 · Điền câu vào vị trí [1]–[4]',
    shortLabel: 'P7 Vị trí [1]–[4]',
    category: 'reading_comprehension',
    parts: [7],
    colorToken: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    severityWeight: 1.2,
  },
  rc_p7_main_idea: {
    id: 'rc_p7_main_idea',
    label: 'Part 7 · Ý chính & Mục đích văn bản',
    shortLabel: 'P7 Ý chính',
    category: 'reading_comprehension',
    parts: [7],
    colorToken: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    severityWeight: 1.15,
  },

  // 6. IELTS Reading & Listening
  ielts_false_vs_ng: {
    id: 'ielts_false_vs_ng',
    label: 'IELTS · Nhầm FALSE/NO với NOT GIVEN',
    shortLabel: 'IELTS False vs NG',
    category: 'ielts',
    parts: [7],
    colorToken: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    severityWeight: 1.35,
  },
  ielts_gap_spelling_plural: {
    id: 'ielts_gap_spelling_plural',
    label: 'IELTS · Sai chính tả / Số ít–nhiều Gap-fill',
    shortLabel: 'IELTS Chính tả Gap',
    category: 'ielts',
    parts: [3, 4, 6, 7],
    colorToken: 'bg-rose-50 text-rose-900 border-rose-300',
    severityWeight: 1.3,
  },
  ielts_word_limit_exceeded: {
    id: 'ielts_word_limit_exceeded',
    label: 'IELTS · Vượt giới hạn số từ (Word Limit)',
    shortLabel: 'IELTS Vượt số từ',
    category: 'ielts',
    parts: [3, 4, 6, 7],
    colorToken: 'bg-orange-50 text-orange-900 border-orange-300',
    severityWeight: 1.25,
  },
  ielts_matching_paraphrase: {
    id: 'ielts_matching_paraphrase',
    label: 'IELTS · Bẫy Paraphrase Matching Headings/Info',
    shortLabel: 'IELTS Matching',
    category: 'ielts',
    parts: [7],
    colorToken: 'bg-amber-50 text-amber-900 border-amber-300',
    severityWeight: 1.3,
  },

  // 7. THPT Quốc gia 40 câu
  thpt_arrangement_flow: {
    id: 'thpt_arrangement_flow',
    label: 'THPT QG · Sắp xếp mạch hội thoại/thư/đoạn văn',
    shortLabel: 'THPT Sắp xếp a–e',
    category: 'thptqg',
    parts: [6],
    colorToken: 'bg-cyan-50 text-cyan-900 border-cyan-300',
    severityWeight: 1.25,
  },
  thpt_clause_participle: {
    id: 'thpt_clause_participle',
    label: 'THPT QG · Rút gọn mệnh đề / Mệnh đề phân từ',
    shortLabel: 'THPT Mệnh đề',
    category: 'thptqg',
    parts: [6],
    colorToken: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    severityWeight: 1.3,
  },
  thpt_collocation_phrasal: {
    id: 'thpt_collocation_phrasal',
    label: 'THPT QG · Collocation / Cụm động từ tờ rơi',
    shortLabel: 'THPT Collocation',
    category: 'thptqg',
    parts: [5, 6],
    colorToken: 'bg-teal-50 text-teal-900 border-teal-300',
    severityWeight: 1.2,
  },
  thpt_paraphrase_underline: {
    id: 'thpt_paraphrase_underline',
    label: 'THPT QG · Paraphrase câu gạch chân',
    shortLabel: 'THPT Paraphrase',
    category: 'thptqg',
    parts: [7],
    colorToken: 'bg-purple-50 text-purple-900 border-purple-300',
    severityWeight: 1.3,
  },
  thpt_sentence_insert_roman: {
    id: 'thpt_sentence_insert_roman',
    label: 'THPT QG · Chèn câu vị trí [I]–[IV]',
    shortLabel: 'THPT Chèn [I]–[IV]',
    category: 'thptqg',
    parts: [7],
    colorToken: 'bg-blue-50 text-blue-900 border-blue-300',
    severityWeight: 1.25,
  },
};

export const ALL_ERROR_TAG_IDS: ErrorTagId[] = Object.keys(
  ERROR_TAXONOMY
) as ErrorTagId[];

export function isKnownErrorTagId(tag: string): tag is ErrorTagId {
  return Object.prototype.hasOwnProperty.call(ERROR_TAXONOMY, tag);
}

/**
 * Ánh xạ tương thích ngược cho các chuỗi nhãn tiếng Việt cũ đã lưu trong DB
 * (VD: "Mẹo hỏng (nhìn 1 từ trước–sau)" -> 'rc_p56_broken_trick').
 * Nếu là nhãn tự nhập tùy chỉnh của giáo viên không thuộc từ điển, giữ nguyên chuỗi gốc.
 */
export function normalizeLegacyTag(
  rawTag: string,
  part?: number
): ErrorTagId | string {
  const clean = (rawTag ?? '').trim();
  if (!clean) return '';
  if (isKnownErrorTagId(clean)) return clean;

  // Ánh xạ tương thích ngược cho các mã Listening ID phiên bản cũ
  const LEGACY_LISTENING_ID_MAP: Record<string, ErrorTagId> = {
    lc_p1_action_state: 'lc_p1_passive_being',
    lc_p2_sound_repeat: 'lc_p2_similar_sound',
    lc_p2_indirect: 'lc_p2_missed_indirect',
    lc_p2_wh_mismatch: 'lc_p2_wh_type_mismatch',
    lc_p34_slow_preread: 'lc_p34_missed_opening_8s',
    lc_p34_paraphrase: 'lc_p34_paraphrase_miss',
    lc_p34_graphic: 'lc_p34_graphic_or_implied',
    lc_p34_implied: 'lc_p34_graphic_or_implied',
  };
  if (LEGACY_LISTENING_ID_MAP[clean]) {
    return LEGACY_LISTENING_ID_MAP[clean];
  }

  const lower = clean.toLowerCase();
  if (lower.includes('mẹo hỏng') || lower.includes('nhìn 1 từ')) {
    return 'rc_p56_broken_trick';
  }
  if (lower.includes('tách sai cụm') || lower.includes('s–v–o') || lower.includes('s-v-o')) {
    return 'rc_p56_chunking_svo';
  }
  if (lower.includes('từ đa nghĩa')) {
    return 'rc_vocab_polysemy';
  }
  if (lower.includes('đoán bừa part 7') || lower.includes('suy diễn')) {
    return 'rc_p7_guessing';
  }
  if (lower.includes('lặp từ')) {
    return 'lc_p2_exact_repeat';
  }
  if (lower.includes('đồng âm') || lower.includes('cận âm')) {
    return part === 1 ? 'lc_p1_similar_sound' : 'lc_p2_similar_sound';
  }
  if (lower.includes('đọc chậm 8s') || lower.includes('đọc câu hỏi chậm') || lower.includes('lỡ thông tin đầu')) {
    return 'lc_p34_missed_opening_8s';
  }
  if (lower.includes('đảo chiều')) {
    return 'lc_p34_contrast_reversal';
  }
  if (lower.includes('nhầm người nói')) {
    return 'lc_p34_wrong_speaker';
  }
  if (lower.includes('paraphras')) {
    return part && part <= 4 ? 'lc_p34_paraphrase_miss' : 'rc_p7_paraphrase';
  }
  if (lower.includes('thiếu giờ') || lower.includes('xử lý chậm')) {
    return 'beh_slow_processing';
  }
  if (lower.includes('khoanh đại') || lower.includes('không chắc')) {
    return 'beh_lucky_guess';
  }
  if (lower.includes('đổi đáp án')) {
    return 'beh_changed_right_wrong';
  }
  if (lower.includes('bỏ trống') || lower.includes('làm ẩu')) {
    return 'beh_rushed_or_blank';
  }
  if (lower.includes('gián tiếp')) {
    return 'lc_p2_missed_indirect';
  }
  if (lower.includes('từ loại') || lower.includes('word form')) {
    return 'rc_p56_word_form';
  }
  if (lower.includes('liên từ') || lower.includes('giới từ')) {
    return 'rc_p56_conj_prep';
  }
  if (lower.includes('đại từ') || lower.includes('pronoun')) {
    return 'rc_p56_pronoun';
  }
  if (lower.includes('bị động') || lower.includes('dạng động từ')) {
    return part === 1 ? 'lc_p1_passive_being' : 'rc_p56_verb_tense_voice';
  }

  return clean;
}

export function normalizeErrorTagList(
  tags: readonly string[] | null | undefined,
  part?: number
): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const norm = normalizeLegacyTag(t, part);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

export function getTagLabel(tagIdOrCustom: string): string {
  const norm = normalizeLegacyTag(tagIdOrCustom);
  if (isKnownErrorTagId(norm)) {
    return ERROR_TAXONOMY[norm].label;
  }
  return tagIdOrCustom;
}

export function getTagShortLabel(tagIdOrCustom: string): string {
  const norm = normalizeLegacyTag(tagIdOrCustom);
  if (isKnownErrorTagId(norm)) {
    return ERROR_TAXONOMY[norm].shortLabel;
  }
  return tagIdOrCustom;
}

export function getTagColorToken(tagIdOrCustom: string): string {
  const norm = normalizeLegacyTag(tagIdOrCustom);
  if (isKnownErrorTagId(norm)) {
    return ERROR_TAXONOMY[norm].colorToken;
  }
  return 'bg-slate-100 text-slate-700 border-slate-300';
}

export function getTagsForPart(part: number): ErrorTagMeta[] {
  return ALL_ERROR_TAG_IDS.map((id) => ERROR_TAXONOMY[id]).filter((meta) =>
    meta.parts.includes(part)
  );
}
