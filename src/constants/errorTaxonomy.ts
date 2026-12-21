export type ErrorTagDimension =
  | 'root_cause'
  | 'distractor_trap'
  | 'behavior_signal';

export type ErrorTagCategory =
  | 'part1'
  | 'part2'
  | 'part34'
  | 'reading_p56'
  | 'reading_p7'
  | 'ielts'
  | 'thptqg'
  | 'behavior';

export type ErrorTagId =
  // =========================================================================
  // PART 1 (Mô tả tranh) — Tầng 1: Nguyên nhân gốc | Tầng 2: Bẫy phương án sai
  // =========================================================================
  | 'p1_wrong_action_gesture'
  | 'p1_wrong_location_state'
  | 'p1_passive_being_confusion'
  | 'p1_key_vocab'
  | 'p1_trap_similar_sound'
  | 'p1_trap_absent_object'
  | 'p1_trap_right_noun_wrong_verb'

  // =========================================================================
  // PART 2 (Hỏi – Đáp ngắn) — Tầng 1: Nguyên nhân gốc | Tầng 2: Bẫy phương án sai
  // =========================================================================
  | 'p2_wh_misheard'
  | 'p2_speech_act_mismatch'
  | 'p2_complex_stem_type'
  | 'p2_indirect_response'
  | 'p2_key_vocab_phrasal'
  | 'trap_lexical_echo'
  | 'trap_similar_sound'
  | 'trap_topic_association'
  | 'trap_tense_pronoun_shift'
  | 'trap_inappropriate_yes_no'
  | 'trap_polite_pleaser_rush'

  // =========================================================================
  // PART 3 & PART 4 / IELTS LISTENING
  // =========================================================================
  | 'p34_paraphrase_miss'
  | 'p34_missed_opening'
  | 'p34_lost_track_ending'
  | 'p34_wrong_speaker'
  | 'p34_weak_prereading'
  | 'p34_graphic_or_implied'
  | 'p34_trap_verbatim_word'
  | 'p34_trap_contrast_pivot'
  | 'p34_trap_cross_matching'

  // =========================================================================
  // READING PART 5 & PART 6 — Ngữ pháp & Từ vựng
  // =========================================================================
  | 'p56_word_form'
  | 'p56_verb_tense_voice'
  | 'p56_clause_participle'
  | 'p56_conj_prep'
  | 'p56_pronoun_relative'
  | 'p56_vocab_context'
  | 'p56_collocation_phrasal'
  | 'p6_sentence_insert'
  | 'p56_trap_one_word_trick'
  | 'p56_trap_confusable_words'

  // =========================================================================
  // READING PART 7 / IELTS & THPT QG Đọc hiểu
  // =========================================================================
  | 'p7_main_idea'
  | 'p7_scanning_miss'
  | 'p7_paraphrase_miss'
  | 'p7_not_true_question'
  | 'p7_inference_insert'
  | 'p7_cross_passage_link'
  | 'p7_trap_verbatim_distortion'
  | 'p7_trap_over_inference'
  | 'p7_trap_half_true'

  // =========================================================================
  // IELTS & THPT QG Chuyên biệt
  // =========================================================================
  | 'ielts_false_vs_ng'
  | 'ielts_gap_spelling_plural'
  | 'ielts_word_limit_exceeded'
  | 'thpt_arrangement_flow'

  // =========================================================================
  // TÍN HIỆU HÀNH VI TỰ ĐỘNG (Chỉ đọc — KHÔNG trộn vào bảng thẻ ngôn ngữ)
  // =========================================================================
  | 'beh_changed_right_wrong'
  | 'beh_lucky_guess'
  | 'beh_blank'
  | 'beh_multi_replay'
  | 'beh_slow_processing'
  | 'beh_rushed_reading';

export interface ErrorTagMeta {
  id: ErrorTagId;
  label: string;
  shortLabel: string;
  hint: string;
  dimension: ErrorTagDimension;
  category: ErrorTagCategory;
  parts: number[];
  applicableParts: number[];
  colorToken: string;
  severityWeight: number;
}

export const ERROR_CATEGORY_META: Record<
  ErrorTagCategory,
  { id: ErrorTagCategory; label: string; order: number }
> = {
  part1: { id: 'part1', label: 'Part 1 · Mô tả tranh', order: 1 },
  part2: { id: 'part2', label: 'Part 2 · Hỏi – Đáp ngắn', order: 2 },
  part34: { id: 'part34', label: 'Part 3–4 · Hội thoại & Bài nói dài', order: 3 },
  reading_p56: {
    id: 'reading_p56',
    label: 'Reading Part 5–6 · Ngữ pháp & Từ vựng',
    order: 4,
  },
  reading_p7: {
    id: 'reading_p7',
    label: 'Reading Part 7 · Đọc hiểu đoạn văn',
    order: 5,
  },
  ielts: {
    id: 'ielts',
    label: 'IELTS · Dạng bài chuyên biệt',
    order: 6,
  },
  thptqg: {
    id: 'thptqg',
    label: 'THPT Quốc gia · Form 40 câu',
    order: 7,
  },
  behavior: {
    id: 'behavior',
    label: 'Tín hiệu hành vi tự động',
    order: 99,
  },
};

export const ERROR_TAXONOMY: Record<ErrorTagId, ErrorTagMeta> = {
  // =========================================================================
  // PART 1 (Mô tả tranh)
  // =========================================================================
  p1_wrong_action_gesture: {
    id: 'p1_wrong_action_gesture',
    label: 'Sai hành động / cử chỉ của người',
    shortLabel: 'Sai hành động/cử chỉ',
    hint: 'Nhầm động tác tay, ánh nhìn hoặc hoạt động chính của nhân vật trong tranh',
    dimension: 'root_cause',
    category: 'part1',
    parts: [1],
    applicableParts: [1],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.2,
  },
  p1_wrong_location_state: {
    id: 'p1_wrong_location_state',
    label: 'Sai vị trí / trạng thái sự vật',
    shortLabel: 'Sai vị trí/trạng thái',
    hint: 'Nhầm giới từ không gian (on/next to/above) hoặc trạng thái tĩnh',
    dimension: 'root_cause',
    category: 'part1',
    parts: [1],
    applicableParts: [1],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.2,
  },
  p1_passive_being_confusion: {
    id: 'p1_passive_being_confusion',
    label: 'Nhầm bị động tiếp diễn (be being V3)',
    shortLabel: 'Bị động being V3',
    hint: 'Tranh tả vật giữ nguyên trạng thái nhưng chọn câu có "is/are being + V3"',
    dimension: 'root_cause',
    category: 'part1',
    parts: [1],
    applicableParts: [1],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.3,
  },
  p1_key_vocab: {
    id: 'p1_key_vocab',
    label: 'Hổng từ vựng tả tranh',
    shortLabel: 'Hổng từ tả tranh',
    hint: 'Chưa biết danh từ đồ vật hoặc động từ tả cảnh quen thuộc của Part 1',
    dimension: 'root_cause',
    category: 'part1',
    parts: [1],
    applicableParts: [1],
    colorToken: 'bg-purple-50 text-purple-900 border-purple-200',
    severityWeight: 1.2,
  },
  p1_trap_similar_sound: {
    id: 'p1_trap_similar_sound',
    label: 'Bẫy đồng âm / cận âm',
    shortLabel: 'Đồng âm / cận âm',
    hint: 'Nghe nhầm từ phát âm gần giống nhau (pouring ↔ pulling, sweeping ↔ sleeping)',
    dimension: 'distractor_trap',
    category: 'part1',
    parts: [1],
    applicableParts: [1],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.2,
  },
  p1_trap_absent_object: {
    id: 'p1_trap_absent_object',
    label: 'Nhắc tới vật/người không có trong tranh',
    shortLabel: 'Vật/người không có',
    hint: 'Câu sai chèn thêm danh từ nghe hợp bối cảnh nhưng không xuất hiện trong ảnh',
    dimension: 'distractor_trap',
    category: 'part1',
    parts: [1],
    applicableParts: [1],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.2,
  },
  p1_trap_right_noun_wrong_verb: {
    id: 'p1_trap_right_noun_wrong_verb',
    label: 'Đúng danh từ nhưng sai động từ / giới từ',
    shortLabel: 'Đúng danh từ, sai V/giới từ',
    hint: 'Nghe thấy đúng tên đồ vật/người trong tranh rồi chọn bừa dù động từ mô tả sai',
    dimension: 'distractor_trap',
    category: 'part1',
    parts: [1],
    applicableParts: [1],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.25,
  },

  // =========================================================================
  // PART 2 (Hỏi – Đáp ngắn)
  // =========================================================================
  p2_wh_misheard: {
    id: 'p2_wh_misheard',
    label: 'Nghe nhầm / Lỡ từ để hỏi đầu câu',
    shortLabel: 'Lỡ/nhầm từ để hỏi Wh-',
    hint: 'Nhầm Who / Where / When / Why / How / What ở 1.5 giây đầu câu hỏi',
    dimension: 'root_cause',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.3,
  },
  p2_speech_act_mismatch: {
    id: 'p2_speech_act_mismatch',
    label: 'Nhầm chức năng giao tiếp câu hỏi',
    shortLabel: 'Nhầm chức năng câu hỏi',
    hint: "Hỏi sở hữu/thông tin 'Do you have...?' ↔ Nhầm sang nhờ vả/đề nghị, hoặc ngược lại",
    dimension: 'root_cause',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.4,
  },
  p2_complex_stem_type: {
    id: 'p2_complex_stem_type',
    label: 'Lúng túng dạng câu hỏi đặc biệt',
    shortLabel: 'Câu hỏi đặc biệt (Or/Phủ định/Đuôi)',
    hint: "Câu lựa chọn (A or B), câu phủ định (Didn't/Isn't), câu hỏi đuôi hoặc trần thuật",
    dimension: 'root_cause',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-purple-50 text-purple-900 border-purple-200',
    severityWeight: 1.35,
  },
  p2_indirect_response: {
    id: 'p2_indirect_response',
    label: 'Chưa nhận ra câu trả lời gián tiếp / vòng vo',
    shortLabel: 'Trả lời gián tiếp',
    hint: "Đáp án đúng dạng 'I'm not sure / Check the schedule / Ask...' hoặc Paraphrase ngầm",
    dimension: 'root_cause',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.4,
  },
  p2_key_vocab_phrasal: {
    id: 'p2_key_vocab_phrasal',
    label: 'Hổng từ vựng / Cụm động từ then chốt',
    shortLabel: 'Hổng từ vựng / Phrasal verb',
    hint: 'Không nắm nghĩa cụm động từ hoặc từ khóa (sign up, turn down, company retreat...)',
    dimension: 'root_cause',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
    severityWeight: 1.3,
  },
  trap_lexical_echo: {
    id: 'trap_lexical_echo',
    label: 'Bẫy lặp từ / cùng gốc khác nghĩa',
    shortLabel: 'Lặp từ / cùng gốc khác nghĩa',
    hint: 'Lặp nguyên từ hoặc gốc từ trong câu hỏi nhưng khác nghĩa/từ loại (sign up ↔ the sign)',
    dimension: 'distractor_trap',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.3,
  },
  trap_similar_sound: {
    id: 'trap_similar_sound',
    label: 'Bẫy từ đồng âm / cận âm',
    shortLabel: 'Đồng âm / cận âm',
    hint: 'Phát âm gần giống đánh lừa tai nghe (copy ↔ coffee, retire ↔ tire)',
    dimension: 'distractor_trap',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.3,
  },
  trap_topic_association: {
    id: 'trap_topic_association',
    label: 'Bẫy từ liên tưởng cùng chủ đề',
    shortLabel: 'Liên tưởng cùng chủ đề',
    hint: 'Nghe từ khóa rồi chọn từ cùng trường nghĩa nhưng sai logic trả lời',
    dimension: 'distractor_trap',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.2,
  },
  trap_tense_pronoun_shift: {
    id: 'trap_tense_pronoun_shift',
    label: 'Bẫy lệch thì / sai chủ ngữ – đại từ',
    shortLabel: 'Lệch thì / sai đại từ',
    hint: 'Hỏi hiện tại/tương lai (Would/Will) chọn quá khứ (liked it), hoặc hỏi he đáp they',
    dimension: 'distractor_trap',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.3,
  },
  trap_inappropriate_yes_no: {
    id: 'trap_inappropriate_yes_no',
    label: 'Bẫy Yes/No cho câu Wh- hoặc lựa chọn Or',
    shortLabel: 'Bẫy Yes/No cho Wh-/Or',
    hint: 'Thói quen nghe câu hỏi liền chọn đáp án mở đầu bằng Yes/No',
    dimension: 'distractor_trap',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.35,
  },
  trap_polite_pleaser_rush: {
    id: 'trap_polite_pleaser_rush',
    label: "Bẫy 'đáp án vạn năng' chốt vội ở (A)/(B)",
    shortLabel: 'Chốt vội câu lịch sự (A)/(B)',
    hint: "Chốt vội câu lịch sự quen tai ('OK, no problem / Sure') trước khi nghe hết phương án C",
    dimension: 'distractor_trap',
    category: 'part2',
    parts: [2],
    applicableParts: [2],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.25,
  },

  // =========================================================================
  // PART 3 & PART 4 / IELTS LISTENING
  // =========================================================================
  p34_paraphrase_miss: {
    id: 'p34_paraphrase_miss',
    label: 'Chưa bắt kịp Paraphrase (từ đồng nghĩa)',
    shortLabel: 'Chưa bắt kịp Paraphrase',
    hint: 'Đáp án đúng diễn đạt lại ý bằng cụm đồng nghĩa khác hoàn toàn từ trong băng',
    dimension: 'root_cause',
    category: 'part34',
    parts: [3, 4],
    applicableParts: [3, 4],
    colorToken: 'bg-purple-50 text-purple-900 border-purple-200',
    severityWeight: 1.35,
  },
  p34_missed_opening: {
    id: 'p34_missed_opening',
    label: 'Lỡ thông tin ngay đầu băng',
    shortLabel: 'Lỡ thông tin đầu băng',
    hint: 'Mất thông tin 25% đầu đoạn (câu hỏi nghề nghiệp, địa điểm, lý do cuộc gọi)',
    dimension: 'root_cause',
    category: 'part34',
    parts: [3, 4],
    applicableParts: [3, 4],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.3,
  },
  p34_lost_track_ending: {
    id: 'p34_lost_track_ending',
    label: 'Mất tập trung / Trôi thông tin đoạn cuối',
    shortLabel: 'Trôi thông tin đoạn cuối',
    hint: 'Đuối nhịp về cuối đoạn thoại (câu hỏi hành động tiếp theo: do next / offer)',
    dimension: 'root_cause',
    category: 'part34',
    parts: [3, 4],
    applicableParts: [3, 4],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.25,
  },
  p34_wrong_speaker: {
    id: 'p34_wrong_speaker',
    label: 'Nhầm ý giữa 2 người nói (Nam ↔ Nữ)',
    shortLabel: 'Nhầm người nói (Nam ↔ Nữ)',
    hint: 'Câu hỏi hỏi về người Nữ nhưng chọn thông tin do người Nam phát biểu (hoặc ngược lại)',
    dimension: 'root_cause',
    category: 'part34',
    parts: [3],
    applicableParts: [3],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.35,
  },
  p34_weak_prereading: {
    id: 'p34_weak_prereading',
    label: 'Chưa đọc trước câu hỏi & từ khóa',
    shortLabel: 'Đọc trước 8s chưa kịp',
    hint: 'Không kịp gạch từ khóa hỏi trong khoảng nghỉ 8 giây trước khi băng chạy',
    dimension: 'root_cause',
    category: 'part34',
    parts: [3, 4],
    applicableParts: [3, 4],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.25,
  },
  p34_graphic_or_implied: {
    id: 'p34_graphic_or_implied',
    label: 'Sai câu Ngụ ý (Imply) / Bảng biểu (Graphic)',
    shortLabel: 'Câu Ngụ ý / Bảng biểu',
    hint: 'Chưa kết hợp kịp dữ liệu nhìn trên bảng/sơ đồ với manh mối phát âm, hoặc hiểu nhầm câu trích dẫn',
    dimension: 'root_cause',
    category: 'part34',
    parts: [3, 4],
    applicableParts: [3, 4],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.3,
  },
  p34_trap_verbatim_word: {
    id: 'p34_trap_verbatim_word',
    label: 'Bẫy nghe sao khoanh vậy (lặp từ nguyên văn sai ý)',
    shortLabel: 'Bẫy lặp từ nguyên văn',
    hint: 'Đáp án sai nhại y nguyên từ nghe được trong băng nhưng bóp méo chủ thể/ngữ cảnh',
    dimension: 'distractor_trap',
    category: 'part34',
    parts: [3, 4],
    applicableParts: [3, 4],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.3,
  },
  p34_trap_contrast_pivot: {
    id: 'p34_trap_contrast_pivot',
    label: 'Bẫy đổi ý phút chót (but / actually / however)',
    shortLabel: 'Bẫy đổi ý (but/actually)',
    hint: 'Chọn thông tin xuất hiện trước từ nối đảo chiều; quyết định cuối cùng đã đổi ngay sau đó',
    dimension: 'distractor_trap',
    category: 'part34',
    parts: [3, 4],
    applicableParts: [3, 4],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.35,
  },
  p34_trap_cross_matching: {
    id: 'p34_trap_cross_matching',
    label: 'Bẫy ghép chéo thông tin (đúng số liệu, sai đối tượng)',
    shortLabel: 'Bẫy ghép chéo đối tượng',
    hint: 'Số liệu/ngày giờ có xuất hiện trong băng nhưng thuộc về hạng mục/nhân vật khác',
    dimension: 'distractor_trap',
    category: 'part34',
    parts: [3, 4],
    applicableParts: [3, 4],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.25,
  },

  // =========================================================================
  // READING PART 5 & PART 6 — Ngữ pháp & Từ vựng
  // =========================================================================
  p56_word_form: {
    id: 'p56_word_form',
    label: 'Từ loại (Word Form)',
    shortLabel: 'Từ loại (Word Form)',
    hint: 'Nhầm vị trí và đuôi Danh từ / Động từ / Tính từ / Trạng từ trong cụm',
    dimension: 'root_cause',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.2,
  },
  p56_verb_tense_voice: {
    id: 'p56_verb_tense_voice',
    label: 'Chia thì / Chủ động – Bị động',
    shortLabel: 'Thì & Chủ động/Bị động',
    hint: 'Nhầm thì thời gian, hòa hợp chủ-vị số ít/số nhiều hoặc dạng V-ed/be+V3',
    dimension: 'root_cause',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
    severityWeight: 1.25,
  },
  p56_clause_participle: {
    id: 'p56_clause_participle',
    label: 'Rút gọn mệnh đề / Phân từ (V-ing / V3)',
    shortLabel: 'Rút gọn / Phân từ',
    hint: 'Nhầm động từ chính của câu với cụm rút gọn mệnh đề quan hệ hoặc phân từ',
    dimension: 'root_cause',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.35,
  },
  p56_conj_prep: {
    id: 'p56_conj_prep',
    label: 'Liên từ vs. Giới từ',
    shortLabel: 'Liên từ vs Giới từ',
    hint: 'Chưa phân biệt phía sau ô trống là mệnh đề (S+V) hay cụm danh từ / V-ing',
    dimension: 'root_cause',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
    severityWeight: 1.25,
  },
  p56_pronoun_relative: {
    id: 'p56_pronoun_relative',
    label: 'Đại từ / Mệnh đề quan hệ',
    shortLabel: 'Đại từ / MĐQH',
    hint: 'Nhầm đại từ nhân xưng, tân ngữ, sở hữu, phản thân hoặc đại từ quan hệ',
    dimension: 'root_cause',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.15,
  },
  p56_vocab_context: {
    id: 'p56_vocab_context',
    label: 'Từ vựng theo ngữ cảnh',
    shortLabel: 'Từ vựng ngữ cảnh',
    hint: 'Chọn sai nghĩa từ vựng học thuật / công sở hoặc từ đa nghĩa TOEIC',
    dimension: 'root_cause',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.25,
  },
  p56_collocation_phrasal: {
    id: 'p56_collocation_phrasal',
    label: 'Collocation / Cụm động từ',
    shortLabel: 'Collocation / Cụm từ',
    hint: 'Chưa thuộc kết hợp từ cố định hoặc giới từ đi kèm động từ/tính từ',
    dimension: 'root_cause',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.2,
  },
  p6_sentence_insert: {
    id: 'p6_sentence_insert',
    label: 'Điền câu theo mạch liên kết đoạn (Part 6)',
    shortLabel: 'Điền câu mạch đoạn P6',
    hint: 'Chưa nối được từ quy chiếu (this, however, therefore) với câu trước và câu sau',
    dimension: 'root_cause',
    category: 'reading_p56',
    parts: [6],
    applicableParts: [6],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.3,
  },
  p56_trap_one_word_trick: {
    id: 'p56_trap_one_word_trick',
    label: 'Mẹo nhìn 1 từ trước–sau (bỏ qua khung S–V–O)',
    shortLabel: 'Mẹo nhìn 1 từ (bỏ S-V-O)',
    hint: 'Áp dụng mẹo máy móc nhìn sát 1 từ cạnh chỗ trống, bị cụm giới từ nhiễu đánh lừa',
    dimension: 'distractor_trap',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.5,
  },
  p56_trap_confusable_words: {
    id: 'p56_trap_confusable_words',
    label: 'Nhầm cặp từ hình thức gần giống',
    shortLabel: 'Cặp từ dễ nhầm mặt chữ',
    hint: 'Nhầm các cặp dễ gây nhiễu (economical/economic, late/lately, beside/besides...)',
    dimension: 'distractor_trap',
    category: 'reading_p56',
    parts: [5, 6],
    applicableParts: [5, 6],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.25,
  },

  // =========================================================================
  // READING PART 7 / IELTS & THPT QG READING
  // =========================================================================
  p7_main_idea: {
    id: 'p7_main_idea',
    label: 'Sai câu Ý chính / Mục đích',
    shortLabel: 'Ý chính / Mục đích',
    hint: 'Chưa tóm được mục đích tổng thể của email, thông báo hoặc bài báo',
    dimension: 'root_cause',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
    severityWeight: 1.2,
  },
  p7_scanning_miss: {
    id: 'p7_scanning_miss',
    label: 'Dò sai vùng thông tin (Scanning)',
    shortLabel: 'Dò sai vùng thông tin',
    hint: 'Không định vị đúng đoạn/dòng chứa bằng chứng trong văn bản dài',
    dimension: 'root_cause',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.25,
  },
  p7_paraphrase_miss: {
    id: 'p7_paraphrase_miss',
    label: 'Không nhận ra cặp Paraphrase',
    shortLabel: 'Chưa nhận ra Paraphrase',
    hint: 'Chưa nối được cụm từ trong bài với cách diễn đạt lại tương đương ở đáp án đúng',
    dimension: 'root_cause',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-purple-50 text-purple-900 border-purple-200',
    severityWeight: 1.35,
  },
  p7_not_true_question: {
    id: 'p7_not_true_question',
    label: 'Sai câu phủ định (NOT / TRUE)',
    shortLabel: 'Câu phủ định (NOT/TRUE)',
    hint: 'Đảo ngược yêu cầu câu hỏi phủ định hoặc soát sót 1 trong 3 dữ kiện đúng',
    dimension: 'root_cause',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.3,
  },
  p7_inference_insert: {
    id: 'p7_inference_insert',
    label: 'Sai câu Suy luận / Chèn câu [I]–[IV]',
    shortLabel: 'Suy luận / Chèn câu',
    hint: 'Chưa suy ra được hàm ý logic hoặc mạch nối khi chèn câu vào đoạn [1]–[4] / [I]–[IV]',
    dimension: 'root_cause',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.3,
  },
  p7_cross_passage_link: {
    id: 'p7_cross_passage_link',
    label: 'Lỗi nối thông tin chéo nhiều đoạn',
    shortLabel: 'Nối chéo nhiều đoạn',
    hint: 'Đáp án cần tổng hợp manh mối từ 2–3 văn bản (Double/Triple Passage) nhưng chỉ đọc 1 đoạn',
    dimension: 'root_cause',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.35,
  },
  p7_trap_verbatim_distortion: {
    id: 'p7_trap_verbatim_distortion',
    label: 'Bẫy lặp từ nguyên văn nhưng bóp méo ý',
    shortLabel: 'Lặp từ nguyên văn sai ý',
    hint: 'Đáp án sai bốc nguyên từ khóa trong bài đọc rồi ghép vào chủ thể/hành động khác',
    dimension: 'distractor_trap',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.4,
  },
  p7_trap_over_inference: {
    id: 'p7_trap_over_inference',
    label: 'Bẫy suy diễn quá đà (Không có trong bài)',
    shortLabel: 'Suy diễn quá đà',
    hint: 'Tự suy đoán theo kinh nghiệm đời thường thay vì bám sát thông tin có thật trong văn bản',
    dimension: 'distractor_trap',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.35,
  },
  p7_trap_half_true: {
    id: 'p7_trap_half_true',
    label: 'Bẫy thông tin đúng một nửa, sai một nửa',
    shortLabel: 'Đúng một nửa, sai một nửa',
    hint: 'Vế đầu khớp bài đọc nhưng vế sau chèn chi tiết sai lệch (thời gian, số lượng, điều kiện)',
    dimension: 'distractor_trap',
    category: 'reading_p7',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.3,
  },

  // =========================================================================
  // IELTS & THPT QG Chuyên biệt
  // =========================================================================
  ielts_false_vs_ng: {
    id: 'ielts_false_vs_ng',
    label: 'Nhầm FALSE/NO với NOT GIVEN',
    shortLabel: 'False/No vs Not Given',
    hint: 'Chưa phân biệt thông tin trái ngược văn bản với thông tin không được nhắc tới',
    dimension: 'root_cause',
    category: 'ielts',
    parts: [7],
    applicableParts: [7],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.35,
  },
  ielts_gap_spelling_plural: {
    id: 'ielts_gap_spelling_plural',
    label: 'Sai chính tả / Số ít–nhiều Gap-fill',
    shortLabel: 'Chính tả / Số ít–nhiều Gap',
    hint: 'Nghe/đọc đúng từ nhưng gõ sai chính tả hoặc thiếu đuôi -s/-es',
    dimension: 'root_cause',
    category: 'ielts',
    parts: [3, 4, 6, 7],
    applicableParts: [3, 4, 6, 7],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.3,
  },
  ielts_word_limit_exceeded: {
    id: 'ielts_word_limit_exceeded',
    label: 'Vượt giới hạn số từ (Word Limit)',
    shortLabel: 'Vượt giới hạn số từ',
    hint: 'Điền dư số từ so với quy định (NO MORE THAN TWO WORDS / ONE WORD ONLY)',
    dimension: 'root_cause',
    category: 'ielts',
    parts: [3, 4, 6, 7],
    applicableParts: [3, 4, 6, 7],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.25,
  },
  thpt_arrangement_flow: {
    id: 'thpt_arrangement_flow',
    label: 'Sai mạch sắp xếp hội thoại / thư / đoạn văn a–e',
    shortLabel: 'Sắp xếp mạch a–e',
    hint: 'Chưa nối được mạch logic chào hỏi, liên từ và đại từ quy chiếu giữa các lượt a–e',
    dimension: 'root_cause',
    category: 'thptqg',
    parts: [6],
    applicableParts: [6],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.25,
  },

  // =========================================================================
  // TÍN HIỆU HÀNH VI TỰ ĐỘNG (Chỉ đọc từ Telemetry bài nộp)
  // =========================================================================
  beh_changed_right_wrong: {
    id: 'beh_changed_right_wrong',
    label: 'Đổi đáp án (Đúng → Sai)',
    shortLabel: 'Đổi Đúng → Sai',
    hint: 'Ban đầu chọn đáp án đúng nhưng sau đó đổi sang phương án sai',
    dimension: 'behavior_signal',
    category: 'behavior',
    parts: [1, 2, 3, 4, 5, 6, 7],
    applicableParts: [1, 2, 3, 4, 5, 6, 7],
    colorToken: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    severityWeight: 1.3,
  },
  beh_lucky_guess: {
    id: 'beh_lucky_guess',
    label: 'Học sinh tích Không chắc / Khoanh đại',
    shortLabel: 'Khoanh đại',
    hint: 'Học sinh tự gắn cờ Không chắc chắn khi làm bài',
    dimension: 'behavior_signal',
    category: 'behavior',
    parts: [1, 2, 3, 4, 5, 6, 7],
    applicableParts: [1, 2, 3, 4, 5, 6, 7],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.35,
  },
  beh_blank: {
    id: 'beh_blank',
    label: 'Bỏ trống chưa chọn đáp án',
    shortLabel: 'Bỏ trống',
    hint: 'Không chọn bất kỳ đáp án nào trước khi nộp bài',
    dimension: 'behavior_signal',
    category: 'behavior',
    parts: [1, 2, 3, 4, 5, 6, 7],
    applicableParts: [1, 2, 3, 4, 5, 6, 7],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.25,
  },
  beh_multi_replay: {
    id: 'beh_multi_replay',
    label: 'Nghe lại nhiều lần (≥2 lượt)',
    shortLabel: 'Nghe lại ≥2x',
    hint: 'Học sinh phải bấm nghe lại audio từ 2 lần trở lên',
    dimension: 'behavior_signal',
    category: 'behavior',
    parts: [1, 2, 3, 4],
    applicableParts: [1, 2, 3, 4],
    colorToken: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    severityWeight: 1.15,
  },
  beh_slow_processing: {
    id: 'beh_slow_processing',
    label: 'Xử lý chậm (quá chuẩn Reading)',
    shortLabel: 'Xử lý chậm',
    hint: 'Chỉ áp dụng cho câu Reading (Part 5–7) vượt ngưỡng giây chuẩn',
    dimension: 'behavior_signal',
    category: 'behavior',
    parts: [5, 6, 7],
    applicableParts: [5, 6, 7],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.2,
  },
  beh_rushed_reading: {
    id: 'beh_rushed_reading',
    label: 'Khoanh quá vội Reading (<5s)',
    shortLabel: 'Khoanh vội Reading',
    hint: 'Chỉ áp dụng cho câu Reading (Part 5–7) trả lời trong dưới 4–5 giây',
    dimension: 'behavior_signal',
    category: 'behavior',
    parts: [5, 6, 7],
    applicableParts: [5, 6, 7],
    colorToken: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    severityWeight: 1.2,
  },
};

export const ALL_ERROR_TAG_IDS: ErrorTagId[] = Object.keys(
  ERROR_TAXONOMY
) as ErrorTagId[];

export function isKnownErrorTagId(tag: string): tag is ErrorTagId {
  return Object.prototype.hasOwnProperty.call(ERROR_TAXONOMY, tag);
}

export function getTagDimension(
  tagIdOrCustom: string
): ErrorTagDimension | 'custom' {
  const norm = normalizeLegacyTag(tagIdOrCustom);
  if (isKnownErrorTagId(norm)) {
    return ERROR_TAXONOMY[norm].dimension;
  }
  return 'custom';
}

export function isBehaviorSignalTag(tagIdOrCustom: string): boolean {
  return getTagDimension(tagIdOrCustom) === 'behavior_signal';
}

export function isRootCauseTag(tagIdOrCustom: string): boolean {
  return getTagDimension(tagIdOrCustom) === 'root_cause';
}

export function isDistractorTrapTag(tagIdOrCustom: string): boolean {
  return getTagDimension(tagIdOrCustom) === 'distractor_trap';
}

export function isLinguisticTag(tagIdOrCustom: string): boolean {
  const dim = getTagDimension(tagIdOrCustom);
  return dim === 'root_cause' || dim === 'distractor_trap' || dim === 'custom';
}

const DIRECT_LEGACY_ID_MAP: Record<string, ErrorTagId> = {
  // Part 1 cũ
  lc_p1_action_state: 'p1_wrong_action_gesture',
  lc_p1_passive_being: 'p1_passive_being_confusion',
  lc_p1_similar_sound: 'p1_trap_similar_sound',
  lc_p1_wrong_verb_prep: 'p1_trap_right_noun_wrong_verb',

  // Part 2 cũ
  lc_p2_sound_repeat: 'trap_similar_sound',
  lc_p2_exact_repeat: 'trap_lexical_echo',
  lc_p2_similar_sound: 'trap_similar_sound',
  lc_p2_wh_yesno_trap: 'trap_inappropriate_yes_no',
  lc_p2_wh_mismatch: 'p2_wh_misheard',
  lc_p2_wh_type_mismatch: 'p2_wh_misheard',
  lc_p2_indirect: 'p2_indirect_response',
  lc_p2_missed_indirect: 'p2_indirect_response',
  lc_p2_pragmatic_mismatch: 'p2_speech_act_mismatch',
  lc_p2_topic_or_polarity: 'trap_topic_association',
  lc_p2_double_trap_tense_echo: 'p2_complex_stem_type',

  // Part 3 & 4 cũ
  lc_p34_wrong_speaker: 'p34_wrong_speaker',
  lc_p34_contrast_reversal: 'p34_trap_contrast_pivot',
  lc_p34_script_word_trap: 'p34_trap_verbatim_word',
  lc_p34_paraphrase: 'p34_paraphrase_miss',
  lc_p34_paraphrase_miss: 'p34_paraphrase_miss',
  lc_p34_slow_preread: 'p34_missed_opening',
  lc_p34_missed_opening_8s: 'p34_missed_opening',
  lc_p34_lost_track_ending: 'p34_lost_track_ending',
  lc_p34_graphic: 'p34_graphic_or_implied',
  lc_p34_implied: 'p34_graphic_or_implied',
  lc_p34_graphic_or_implied: 'p34_graphic_or_implied',

  // Reading Part 5 & 6 cũ
  rc_p56_broken_trick: 'p56_trap_one_word_trick',
  rc_p56_word_form: 'p56_word_form',
  rc_p56_chunking_svo: 'p56_clause_participle',
  rc_p56_conj_prep: 'p56_conj_prep',
  rc_p56_verb_tense_voice: 'p56_verb_tense_voice',
  rc_p56_pronoun: 'p56_pronoun_relative',
  rc_p6_sentence_insert: 'p6_sentence_insert',
  rc_vocab_polysemy: 'p56_vocab_context',
  rc_vocab_context: 'p56_collocation_phrasal',

  // Reading Part 7 cũ
  rc_p7_guessing: 'p7_trap_over_inference',
  rc_p7_paraphrase: 'p7_paraphrase_miss',
  rc_p7_not_question: 'p7_not_true_question',
  rc_p7_synonym: 'p7_paraphrase_miss',
  rc_p7_sentence_pos: 'p7_inference_insert',
  rc_p7_main_idea: 'p7_main_idea',

  // IELTS & THPT cũ
  ielts_matching_paraphrase: 'p7_paraphrase_miss',
  thpt_clause_participle: 'p56_clause_participle',
  thpt_collocation_phrasal: 'p56_collocation_phrasal',
  thpt_paraphrase_underline: 'p7_paraphrase_miss',
  thpt_sentence_insert_roman: 'p7_inference_insert',

  // Behavioral cũ
  beh_rushed_or_blank: 'beh_blank',
};

const DOUBLE_TRAP_EXPANSION: ErrorTagId[] = [
  'p2_complex_stem_type',
  'trap_inappropriate_yes_no',
  'trap_lexical_echo',
  'trap_tense_pronoun_shift',
];

function isNegativeOrTagOrChoiceStem(questionText?: string | null): boolean {
  const txt = (questionText ?? '').toLowerCase();
  if (!txt) return false;
  return (
    /\b(?:isn't|aren't|wasn't|weren't|didn't|doesn't|don't|won't|wouldn't|can't|couldn't|haven't|hasn't|hadn't|shouldn't)\b/i.test(
      txt
    ) ||
    /,\s*(?:isn't|aren't|didn't|doesn't|don't|won't|can't|haven't|will|did|is|are|do|does|has|have)\s+(?:it|he|she|they|we|you|there)\b/i.test(
      txt
    ) ||
    /\bor\b/i.test(txt)
  );
}

/**
 * Ánh xạ 1 nhãn cũ hoặc ID legacy về chuẩn MECE mới.
 * Trả về 1 ID đơn chuẩn (nếu muốn bung bẫy kép thành mảng đa thẻ, dùng `normalizeAndMigrateLegacyTags`).
 */
export function normalizeLegacyTag(
  rawTag: string,
  part?: number,
  context?: { questionText?: string | null }
): ErrorTagId | string {
  const clean = (rawTag ?? '').trim();
  if (!clean) return '';

  // Bảo vệ nghiêm ngặt: câu Listening (Part 1–4) tuyệt đối không mang nhãn tốc độ Reading
  if (typeof part === 'number' && part <= 4) {
    if (clean === 'beh_slow_processing' || clean === 'beh_rushed_reading') {
      return '';
    }
  }

  if (isKnownErrorTagId(clean)) return clean;

  if (clean === 'lc_p2_topic_or_polarity') {
    return isNegativeOrTagOrChoiceStem(context?.questionText)
      ? 'p2_complex_stem_type'
      : 'trap_topic_association';
  }

  if (DIRECT_LEGACY_ID_MAP[clean]) {
    const mapped = DIRECT_LEGACY_ID_MAP[clean];
    if (typeof part === 'number' && part <= 4 && (mapped === 'beh_slow_processing' || mapped === 'beh_rushed_reading')) {
      return '';
    }
    return mapped;
  }

  const lower = clean.toLowerCase();

  // Tách thẻ gộp cũ Part 2
  if (lower.includes('bẫy kép') || (lower.includes('sai chức năng') && lower.includes('lệch thì'))) {
    return 'p2_complex_stem_type';
  }
  if (lower.includes('liên tưởng cùng chủ đề') && lower.includes('phủ định')) {
    return isNegativeOrTagOrChoiceStem(context?.questionText)
      ? 'p2_complex_stem_type'
      : 'trap_topic_association';
  }

  if (lower.includes('mẹo hỏng') || lower.includes('nhìn 1 từ')) {
    return 'p56_trap_one_word_trick';
  }
  if (lower.includes('tách sai cụm') || lower.includes('s–v–o') || lower.includes('s-v-o')) {
    return 'p56_clause_participle';
  }
  if (lower.includes('từ đa nghĩa')) {
    return 'p56_vocab_context';
  }
  if (lower.includes('đoán bừa part 7') || lower.includes('suy diễn')) {
    return 'p7_trap_over_inference';
  }
  if (lower.includes('chốt vội') || lower.includes('vạn năng')) {
    return 'trap_polite_pleaser_rush';
  }
  if (lower.includes('lệch thì') || lower.includes('sai chủ ngữ')) {
    return 'trap_tense_pronoun_shift';
  }
  if (lower.includes('nhầm chức năng giao tiếp')) {
    return 'p2_speech_act_mismatch';
  }
  if (lower.includes('nhầm từ để hỏi') || lower.includes('lỡ từ để hỏi')) {
    return 'p2_wh_misheard';
  }
  if (lower.includes('chọn yes/no') || lower.includes('bẫy yes/no')) {
    return 'trap_inappropriate_yes_no';
  }
  if (lower.includes('lặp từ')) {
    if (part === 3 || part === 4) return 'p34_trap_verbatim_word';
    if (part === 7) return 'p7_trap_verbatim_distortion';
    return 'trap_lexical_echo';
  }
  if (lower.includes('đồng âm') || lower.includes('cận âm')) {
    return part === 1 ? 'p1_trap_similar_sound' : 'trap_similar_sound';
  }
  if (lower.includes('đọc chậm 8s') || lower.includes('đọc câu hỏi chậm') || lower.includes('lỡ thông tin đầu')) {
    return 'p34_missed_opening';
  }
  if (lower.includes('đảo chiều')) {
    return 'p34_trap_contrast_pivot';
  }
  if (lower.includes('nhầm người nói')) {
    return 'p34_wrong_speaker';
  }
  if (lower.includes('paraphras')) {
    if (part === 3 || part === 4) return 'p34_paraphrase_miss';
    return 'p7_paraphrase_miss';
  }
  if (lower.includes('thiếu giờ') || lower.includes('xử lý chậm')) {
    return typeof part === 'number' && part <= 4 ? '' : 'beh_slow_processing';
  }
  if (lower.includes('làm ẩu')) {
    return typeof part === 'number' && part <= 4 ? '' : 'beh_rushed_reading';
  }
  if (lower.includes('bỏ trống')) {
    return 'beh_blank';
  }
  if (lower.includes('khoanh đại') || lower.includes('không chắc')) {
    return 'beh_lucky_guess';
  }
  if (lower.includes('đổi đáp án')) {
    return 'beh_changed_right_wrong';
  }
  if (lower.includes('nghe lại')) {
    return 'beh_multi_replay';
  }
  if (lower.includes('gián tiếp')) {
    return 'p2_indirect_response';
  }
  if (lower.includes('từ loại') || lower.includes('word form')) {
    return 'p56_word_form';
  }
  if (lower.includes('liên từ') || lower.includes('giới từ')) {
    return 'p56_conj_prep';
  }
  if (lower.includes('đại từ') || lower.includes('pronoun')) {
    return 'p56_pronoun_relative';
  }
  if (lower.includes('bị động') || lower.includes('dạng động từ')) {
    return part === 1 ? 'p1_passive_being_confusion' : 'p56_verb_tense_voice';
  }

  return clean;
}

/**
 * Tương thích ngược hoàn toàn + bung các thẻ ghép tạp/bẫy kép cũ thành tổ hợp thẻ thành phần MECE sạch.
 */
export function normalizeAndMigrateLegacyTags(
  rawTags: readonly string[] | null | undefined,
  context?: {
    part?: number;
    questionText?: string | null;
    explanation?: string | null;
  }
): string[] {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const part = context?.part;

  const pushUnique = (id: string) => {
    if (!id) return;
    if (typeof part === 'number' && part <= 4) {
      if (id === 'beh_slow_processing' || id === 'beh_rushed_reading') return;
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  };

  for (const raw of rawTags) {
    const clean = (raw ?? '').trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();

    // Tách thẻ gộp cũ "Dính bẫy kép (Sai chức năng + Lặp gốc từ lệch thì)" -> 4 thẻ sạch
    if (
      clean === 'lc_p2_double_trap_tense_echo' ||
      lower.includes('dính bẫy kép') ||
      (lower.includes('sai chức năng') && lower.includes('lệch thì'))
    ) {
      for (const expanded of DOUBLE_TRAP_EXPANSION) {
        pushUnique(expanded);
      }
      continue;
    }

    // Thẻ gộp cũ beh_rushed_or_blank trên Listening -> chỉ giữ beh_blank nếu thực sự bỏ trống (hoặc bỏ nhãn thời gian)
    if (clean === 'beh_rushed_or_blank' && typeof part === 'number' && part <= 4) {
      pushUnique('beh_blank');
      continue;
    }
    if (clean === 'beh_rushed_or_blank' && typeof part === 'number' && part >= 5) {
      pushUnique('beh_rushed_reading');
      continue;
    }

    const norm = normalizeLegacyTag(clean, part, context);
    if (norm) pushUnique(norm);
  }

  return out;
}

export function normalizeErrorTagList(
  tags: readonly string[] | null | undefined,
  part?: number,
  context?: { questionText?: string | null; explanation?: string | null }
): string[] {
  return normalizeAndMigrateLegacyTags(tags, {
    part,
    questionText: context?.questionText,
    explanation: context?.explanation,
  });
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

export function getTagHint(tagIdOrCustom: string): string {
  const norm = normalizeLegacyTag(tagIdOrCustom);
  if (isKnownErrorTagId(norm)) {
    return ERROR_TAXONOMY[norm].hint;
  }
  return '';
}

export function getTagColorToken(tagIdOrCustom: string): string {
  const norm = normalizeLegacyTag(tagIdOrCustom);
  if (isKnownErrorTagId(norm)) {
    return ERROR_TAXONOMY[norm].colorToken;
  }
  return 'bg-fc-workspace text-fc-text border-fc-control';
}

/**
 * Trả về các thẻ NGÔN NGỮ (Root Cause + Distractor Trap) lọc cứng theo đúng Part,
 * TUYỆT ĐỐI loại bỏ thẻ hành vi / thời gian (`beh_*`).
 */
export function getTagsForPart(part: number): ErrorTagMeta[] {
  return ALL_ERROR_TAG_IDS.map((id) => ERROR_TAXONOMY[id]).filter(
    (meta) =>
      meta.dimension !== 'behavior_signal' &&
      meta.category !== 'ielts' &&
      meta.category !== 'thptqg' &&
      meta.applicableParts.includes(part)
  );
}

/**
 * Trả về 2 tầng MECE (Nguyên nhân gốc + Bẫy phương án sai) lọc đúng Part đang chấm.
 */
export function getPartTagGroups(part: number): {
  rootCauses: ErrorTagMeta[];
  distractorTraps: ErrorTagMeta[];
  rootCauseHeading: string;
  trapHeading: string;
} {
  const partTags = getTagsForPart(part);
  const rootCauses = partTags.filter((m) => m.dimension === 'root_cause');
  const distractorTraps = partTags.filter((m) => m.dimension === 'distractor_trap');

  const rootCauseHeading =
    part === 1
      ? 'Lỗ hổng Nghe & Quan sát tranh Part 1'
      : part === 2
      ? 'Lỗ hổng Nghe & Hiểu câu hỏi Part 2'
      : part === 3 || part === 4
      ? `Lỗ hổng Nghe hiểu & Theo mạch Part ${part}`
      : part === 5 || part === 6
      ? `Kiến thức Ngữ pháp & Từ vựng Part ${part}`
      : 'Kỹ năng Đọc hiểu & Định vị bằng chứng Part 7';

  const trapHeading =
    part <= 4
      ? 'Có thể chọn nhiều bẫy kết hợp'
      : 'Mẹo hỏng & Bẫy nhiễu dễ mắc phải';

  return {
    rootCauses,
    distractorTraps,
    rootCauseHeading,
    trapHeading,
  };
}
