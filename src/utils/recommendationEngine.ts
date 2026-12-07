import {
  ERROR_TAXONOMY,
  ErrorTagId,
  getTagLabel,
  isKnownErrorTagId,
  normalizeLegacyTag,
} from '../constants/errorTaxonomy';
import {
  ErrorBankRecord,
  QuestionRecord,
  StudentTagMasteryRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TagMasteryStatus,
  ToeicPart,
} from '../types';

export type PartHealthLevel =
  | 'critical'
  | 'weak'
  | 'developing'
  | 'strong'
  | 'no_data';

export type StudentActionKind =
  | 'self_practice_drill'
  | 'open_vocab_srs'
  | 'open_vocab_game'
  | 'open_pending_assignment';

export interface PrescriptionMeta {
  weaknessTitle: string;
  recommendedDrillTitle: string;
  recommendedDrillType: string;
  suggestedTimeMinutes: number;
  teacherActionHint: string;
  studentQuickTip: string;
  studentActionKind: StudentActionKind;
}

export const PRESCRIPTION_MAP: Record<ErrorTagId, PrescriptionMeta> = {
  // Tín hiệu hành vi tự động
  beh_lucky_guess: {
    weaknessTitle: 'Tâm lý khoanh đại / Chưa chắc chắn đáp án',
    recommendedDrillTitle: 'Drill vá lỗi: Xử lý câu hay khoanh đại',
    recommendedDrillType:
      'Làm lại 8–10 câu từng đánh dấu Không chắc, yêu cầu gạch loại trừ tối thiểu 2 đáp án sai trước khi chọn',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Hỏi ngược học sinh lý do loại trừ từng đáp án A–D trong buổi chữa 1-1 để xóa thói quen chọn theo cảm tính.',
    studentQuickTip:
      'Khi phân vân, hãy gạch bỏ 2 đáp án chắc chắn sai trước thay vì chọn theo cảm giác.',
    studentActionKind: 'self_practice_drill',
  },
  beh_changed_right_wrong: {
    weaknessTitle: 'Hay đổi đáp án phút chót (Đúng → Sai)',
    recommendedDrillTitle: 'Drill rèn bản lĩnh chốt đáp án',
    recommendedDrillType:
      'Làm 10 câu từng đổi Đúng → Sai với quy tắc chỉ được đổi khi tìm thấy bằng chứng ngữ pháp/từ vựng rõ ràng',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Phân tích lại suy luận ban đầu của học sinh (vốn đã đúng) và chỉ ra tín hiệu nhiễu đã khiến em đổi ý.',
    studentQuickTip:
      'Chỉ đổi đáp án khi em chỉ ra được lỗi sai cụ thể của lựa chọn ban đầu; nếu không, hãy tin cảm nhận đầu tiên.',
    studentActionKind: 'self_practice_drill',
  },
  beh_blank: {
    weaknessTitle: 'Bỏ trống chưa chọn đáp án trước khi nộp bài',
    recommendedDrillTitle: 'Drill ổn định nhịp làm bài & chống bỏ trống',
    recommendedDrillType:
      'Làm 10 câu đúng nhịp và rà lại thanh nhảy số câu để tuyệt đối không bỏ trống câu nào',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Kiểm tra xem học sinh bị cuốn theo đồng hồ hay bỏ sót câu cuối trang; nhắc dùng thanh nhảy số câu trước khi nộp.',
    studentQuickTip:
      'Luôn rà lại thanh nhảy số câu trước khi bấm Nộp bài để đảm bảo không bỏ sót câu nào.',
    studentActionKind: 'self_practice_drill',
  },
  beh_rushed_reading: {
    weaknessTitle: 'Khoanh quá vội câu Reading (<5s)',
    recommendedDrillTitle: 'Drill đọc đủ khung câu Reading',
    recommendedDrillType:
      'Làm 10 câu Reading tối thiểu 12–25s/câu, gạch tách cụm trước khi chốt đáp án',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Kiểm tra lại lý do học sinh khoanh dưới 5s (đọc lướt hay đoán vội để kịp giờ).',
    studentQuickTip:
      'Đọc trọn cả câu Reading rồi mới khoanh để tránh bẫy nhìn 1 từ.',
    studentActionKind: 'self_practice_drill',
  },
  beh_slow_processing: {
    weaknessTitle: 'Xử lý chậm, dễ bị kẹt thời gian Reading',
    recommendedDrillTitle: 'Drill tăng tốc độ phản xạ (Timed Sprint)',
    recommendedDrillType:
      'Làm 12 câu Part 5 giới hạn 5 phút (25s/câu) hoặc 2 đoạn Part 7 giới hạn 6 phút để ép tốc độ quét thông tin',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Bật đồng hồ bấm giờ từng câu trong buổi học, luyện kỹ năng bỏ qua cụm giới từ nhiễu để giảm thời gian xuống <28s/câu.',
    studentQuickTip:
      'Nếu một câu Part 5 quá 30 giây chưa ra, đánh dấu cờ rồi đi tiếp để không mất điểm ở câu dễ phía sau.',
    studentActionKind: 'self_practice_drill',
  },
  beh_multi_replay: {
    weaknessTitle: 'Phụ thuộc nghe lại nhiều lần (≥2 lượt)',
    recommendedDrillTitle: 'Drill nghe 1 lượt chuẩn phòng thi (Max 1 Replay)',
    recommendedDrillType:
      'Làm 9 câu Listening với giới hạn tối đa 1 lần nghe để rèn phản xạ bắt từ khóa ngay lần đầu',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Cấu hình max_audio_replays = 1 trong bài giao mới và cho học sinh shadowing lại đoạn Transcript bị hụt.',
    studentQuickTip:
      'Tập trung bắt từ khóa ngay lần nghe đầu tiên; lỡ 1 câu hãy lập tức chuyển mắt sang câu tiếp theo.',
    studentActionKind: 'self_practice_drill',
  },

  // Part 1
  p1_wrong_action_gesture: {
    weaknessTitle: 'Part 1 · Sai hành động / cử chỉ của người',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Động từ tả hành động',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 có người, tập trung bắt đúng động từ chính V-ing khớp cử chỉ tay/mắt',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Mở Audio Script gạch chân động từ hành động của từng phương án và đối chiếu trực tiếp với tranh.',
    studentQuickTip:
      'Nhìn kỹ nhân vật đang làm gì (cầm, chỉ, gõ, nhìn) trước khi audio chạy để loại ngay động từ sai.',
    studentActionKind: 'self_practice_drill',
  },
  p1_wrong_location_state: {
    weaknessTitle: 'Part 1 · Sai vị trí / trạng thái sự vật',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Vị trí & Giới từ không gian',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 tả vật/cảnh, kiểm tra kỹ giới từ (on/under/against/next to/between) và trạng thái tĩnh',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Cho học sinh liệt kê trước vị trí các đồ vật nổi bật bằng giới từ tiếng Anh trước khi nghe.',
    studentQuickTip:
      'Với tranh đồ vật, nghe thật kỹ giới từ chỉ vị trí đặt sau động từ.',
    studentActionKind: 'self_practice_drill',
  },
  p1_passive_being_confusion: {
    weaknessTitle: 'Part 1 · Nhầm bị động tiếp diễn (be being V3)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Bị động đang diễn ra vs Trạng thái',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 phân biệt is/are being + V3 (đang có người làm) với is/has been + V3 (trạng thái)',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Cho học sinh kiểm tra có người trong tranh hay không trước khi nghe và gạch chân cấu trúc "being + V3".',
    studentQuickTip:
      'Tranh chỉ có vật, không có người → loại ngay câu có "is/are being + V3".',
    studentActionKind: 'self_practice_drill',
  },
  p1_key_vocab: {
    weaknessTitle: 'Part 1 · Hổng từ vựng tả tranh',
    recommendedDrillTitle: 'Drill vá lỗi: Từ vựng cốt lõi Part 1',
    recommendedDrillType:
      'Ôn bộ Flashcard SRS danh từ & động từ tả tranh Part 1 kết hợp làm lại 6 tranh mẫu',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Lưu các từ vựng tả đồ vật/hành động vừa sai vào Kho Flashcard SRS cho học sinh ôn cuối ngày.',
    studentQuickTip:
      'Ghi nhớ theo cụm hành động (hang on the wall, lean against, stack boxes...).',
    studentActionKind: 'open_vocab_srs',
  },
  p1_trap_similar_sound: {
    weaknessTitle: 'Part 1 · Bẫy đồng âm / cận âm',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Phân biệt cặp từ cận âm',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 chứa cặp từ dễ nhầm âm (walking/working, pouring/pulling, sweeping/sleeping)',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Bật Audio Script chỉ rõ cặp từ cận âm khiến học sinh nghe nhầm và đọc đối chiếu âm tiết.',
    studentQuickTip:
      'Nghe kỹ nguyên âm và âm cuối của động từ kết hợp đối chiếu hành động thực tế trong tranh.',
    studentActionKind: 'self_practice_drill',
  },
  p1_trap_absent_object: {
    weaknessTitle: 'Part 1 · Nhắc tới vật/người không có trong tranh',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Soát vật thể có thật trong ảnh',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 rà soát danh từ xuất hiện trong câu để gạch bỏ đáp án nhắc vật không có',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Nhắc học sinh quan sát bao quát toàn khung ảnh trong 3 giây trước khi nghe để biết những vật nào không tồn tại.',
    studentQuickTip:
      'Chỉ cần nghe thấy 1 danh từ không hề có trong ảnh, gạch bỏ ngay phương án đó.',
    studentActionKind: 'self_practice_drill',
  },
  p1_trap_right_noun_wrong_verb: {
    weaknessTitle: 'Part 1 · Đúng danh từ nhưng sai động từ / giới từ',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Động từ & Giới từ đi kèm',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 rà soát đầy đủ Chủ ngữ + Động từ + Giới từ vị trí',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Nhắc học sinh không dừng nghe ngay khi trúng tên đồ vật — phải kiểm tra nốt động từ và giới từ phía sau.',
    studentQuickTip:
      'Nghe trúng tên đồ vật trong tranh chưa đủ — hãy kiểm tra xem động từ và giới từ vị trí có đúng không.',
    studentActionKind: 'self_practice_drill',
  },

  // Part 2
  p2_wh_misheard: {
    weaknessTitle: 'Part 2 · Nghe nhầm / Lỡ từ để hỏi đầu câu',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Khóa 2 từ đầu câu hỏi Wh-',
    recommendedDrillType:
      'Drill 10 câu Part 2 (1 lượt nghe), tập khóa chặt Who/Where/When/Why/How trong 1.5 giây đầu tiên',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Luyện nghe ngắt quãng 1.5 giây đầu câu hỏi để học sinh bắt chính xác từ để hỏi và loại các phương án lệch loại thông tin.',
    studentQuickTip:
      'Tập trung tuyệt đối vào 2 từ đầu tiên của câu hỏi; giữ đúng loại thông tin cần tìm suốt 3 đáp án A–B–C.',
    studentActionKind: 'self_practice_drill',
  },
  p2_speech_act_mismatch: {
    weaknessTitle: 'Part 2 · Nhầm chức năng giao tiếp câu hỏi',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Phân biệt Sở hữu/Thông tin vs Nhờ vả',
    recommendedDrillType:
      'Drill 10 câu Part 2 đối chiếu câu hỏi tình trạng ("Do you have...?") với câu nhờ vả ("Can/Could you...?")',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Tập khóa 3 từ mở đầu câu hỏi để phân biệt ý hỏi thông tin/sở hữu với lời nhờ làm việc.',
    studentQuickTip:
      'Câu hỏi "Do you have...?" hỏi ĐÃ CÓ hay CHƯA, không phải nhờ vả — gặp đáp án "OK, no problem" thường là bẫy.',
    studentActionKind: 'self_practice_drill',
  },
  p2_complex_stem_type: {
    weaknessTitle: 'Part 2 · Lúng túng dạng câu hỏi đặc biệt (Or / Phủ định / Đuôi / Trần thuật)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Câu hỏi lựa chọn, phủ định & đuôi',
    recommendedDrillType:
      'Drill 10 câu Part 2 gồm câu A or B, câu phủ định (Isn\'t/Didn\'t), câu hỏi đuôi và câu trần thuật',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Luyện nhận diện liên từ "or" không nhấn trọng âm ở giữa câu và quy tắc trả lời câu hỏi phủ định/đuôi theo sự thật.',
    studentQuickTip:
      'Nghe "Would you like..." nhớ chờ xem có "or" ở giữa câu không; với câu phủ định/đuôi hãy bỏ "not" để hiểu nghĩa gốc.',
    studentActionKind: 'self_practice_drill',
  },
  p2_indirect_response: {
    weaknessTitle: 'Part 2 · Chưa nhận ra câu trả lời gián tiếp / vòng vo',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Câu trả lời gián tiếp',
    recommendedDrillType:
      'Drill 8–10 câu Part 2 trả lời gián tiếp ("I\'m not sure", "Check the schedule", "Ask Sarah"), áp dụng loại trừ 2 câu sai',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Tổng hợp các mẫu trả lời gián tiếp kinh điển của ETS và tập phản xạ loại 2 câu sai thay vì chờ câu trả lời thẳng.',
    studentQuickTip:
      'Đừng đợi câu trả lời trực diện! Hãy loại 2 câu chắc chắn sai — phương án gián tiếp hợp ngữ cảnh còn lại là đáp án đúng.',
    studentActionKind: 'self_practice_drill',
  },
  p2_key_vocab_phrasal: {
    weaknessTitle: 'Part 2 · Hổng từ vựng / Cụm động từ then chốt',
    recommendedDrillTitle: 'Drill vá lỗi: Cụm động từ & Từ khóa Part 2',
    recommendedDrillType:
      'Ôn Flashcard SRS các cụm động từ hay gài bẫy nghĩa (sign up, turn down, pick up...) và làm lại 8 câu Part 2',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Ghi chú lại cụm động từ trọng tâm trong câu hỏi và lưu ngay cùng Paraphrase ở đáp án đúng vào SRS.',
    studentQuickTip:
      'Nghe trọn cụm động từ (như "sign up") thay vì tách lẻ 1 từ ("sign") để không sập bẫy nghĩa đen.',
    studentActionKind: 'open_vocab_srs',
  },
  trap_lexical_echo: {
    weaknessTitle: 'Part 2 · Bẫy lặp từ / cùng gốc khác nghĩa',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Chống bẫy lặp từ',
    recommendedDrillType:
      'Drill 10 câu Part 2 rèn phản xạ gạch bỏ phương án lặp nguyên từ hoặc cùng gốc từ nhưng khác nghĩa/từ loại',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Mở Audio Script có tô đỏ cặp từ lặp để học sinh thấy rõ cách ETS đánh tráo nghĩa và từ loại.',
    studentQuickTip:
      'Nghe thấy đáp án lặp lại từ hoặc âm gốc vừa nghe trong câu hỏi Part 2 → cảnh giác cao độ, 80% là bẫy!',
    studentActionKind: 'self_practice_drill',
  },
  trap_similar_sound: {
    weaknessTitle: 'Part 2 · Bẫy từ đồng âm / cận âm',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Chống bẫy đồng âm & cận âm',
    recommendedDrillType:
      'Drill 10 câu Part 2 chứa cặp từ phát âm gần giống (copy/coffee, retire/tire, cabinet/cabins)',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Chỉ ra cặp từ cận âm trên Audio Script và cho học sinh đọc to phân biệt âm tiết của cả 2 từ.',
    studentQuickTip:
      'Từ nghe na ná âm trong câu hỏi Part 2 gần như chắc chắn là bẫy — hãy nghe nghĩa cả câu.',
    studentActionKind: 'self_practice_drill',
  },
  trap_topic_association: {
    weaknessTitle: 'Part 2 · Bẫy từ liên tưởng cùng chủ đề',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Loại bẫy liên tưởng ngữ cảnh',
    recommendedDrillType:
      'Drill 10 câu Part 2 lọc ra đáp án chứa từ cùng trường nghĩa (office/desk, flight/airport) nhưng không trả lời đúng ý hỏi',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Hướng dẫn học sinh kiểm tra đáp án có trả lời đúng mục đích câu hỏi không thay vì thấy từ quen chủ đề là chọn.',
    studentQuickTip:
      'Đừng chọn chỉ vì nghe thấy từ cùng chủ đề — hãy hỏi ngược lại xem câu đó có trả lời cho ý người hỏi hay không.',
    studentActionKind: 'self_practice_drill',
  },
  trap_tense_pronoun_shift: {
    weaknessTitle: 'Part 2 · Bẫy lệch thì / sai chủ ngữ – đại từ',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Soi thì & Đại từ phản hồi',
    recommendedDrillType:
      'Drill 10 câu Part 2 đối chiếu thì hiện tại/tương lai ở câu hỏi với đáp án lừa ở quá khứ hoặc lệch đại từ (he ↔ they)',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Chỉ ra dấu hiệu lệch thì (liked it, yesterday) và đại từ quy chiếu sai đối tượng ngay trên Audio Script.',
    studentQuickTip:
      'Kiểm tra nhanh thì động từ (-ed / yesterday) và chủ ngữ (he/she/they) — lệch pha với câu hỏi thì loại ngay!',
    studentActionKind: 'self_practice_drill',
  },
  trap_inappropriate_yes_no: {
    weaknessTitle: 'Part 2 · Bẫy Yes/No cho câu Wh- hoặc lựa chọn Or',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Loại thẳng Yes/No cho Wh-/Or',
    recommendedDrillType:
      'Drill 10 câu Part 2 tập loại trừ tức thì mọi phương án mở đầu Yes/No/Sure khi câu hỏi là Wh- hoặc A or B',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Luyện nhận diện nhóm Wh- và từ nối "or" để học sinh gạch thẳng đáp án Yes/No ngay lập tức.',
    studentQuickTip:
      'Câu hỏi Wh- hoặc câu lựa chọn "A or B?" KHÔNG BAO GIỜ trả lời bằng Yes hoặc No.',
    studentActionKind: 'self_practice_drill',
  },
  trap_polite_pleaser_rush: {
    weaknessTitle: "Part 2 · Bẫy 'đáp án vạn năng' chốt vội ở (A)/(B)",
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Nghe hết (A)(B)(C), tránh chốt vội',
    recommendedDrillType:
      'Drill 10 câu Part 2 có câu nhận lời quen tai ở (A)/(B) để rèn thói quen nghe đủ cả 3 đáp án mới chọn',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Nhắc học sinh giữ tay khỏi chuột ở phương án (A)/(B) khi gặp câu lịch sự quen tai cho tới khi nghe hết (C).',
    studentQuickTip:
      'Đừng chốt vội khi nghe "OK / Sure / No problem" ở (A) hoặc (B) — luôn nghe hết (C) rồi mới quyết định.',
    studentActionKind: 'self_practice_drill',
  },

  // Part 3 & 4
  p34_paraphrase_miss: {
    weaknessTitle: 'Part 3–4 · Chưa bắt kịp Paraphrase (từ đồng nghĩa)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Nhận diện Paraphrase Nghe',
    recommendedDrillType:
      'Luyện đối chiếu cặp từ Spoken (trong Script) ↔ Written (trong đáp án đúng) qua 3 cụm Part 3–4',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Mở Audio Script gạch chân câu bằng chứng và lưu các cặp đồng nghĩa Spoken ↔ Written vào Kho SRS.',
    studentQuickTip:
      'Đáp án đúng ở Part 3–4 thường diễn đạt lại ý bằng từ đồng nghĩa thay vì lặp nguyên văn.',
    studentActionKind: 'self_practice_drill',
  },
  p34_missed_opening: {
    weaknessTitle: 'Part 3–4 · Lỡ thông tin ngay đầu băng',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Bắt thông tin đầu đoạn băng',
    recommendedDrillType:
      'Luyện 3 cụm Part 3–4 bật sẵn hẹn giờ đọc trước 10s để đón ngay 2 câu thoại mở đầu',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Tập học sinh chỉ đọc từ khóa câu hỏi trong 8s trước khi băng chạy để sẵn sàng nghe từ câu đầu tiên.',
    studentQuickTip:
      'Ngay khi giọng đọc giới thiệu "Questions X through Y", mắt phải chốt xong từ khóa câu đầu để đón đầu băng.',
    studentActionKind: 'self_practice_drill',
  },
  p34_lost_track_ending: {
    weaknessTitle: 'Part 3–4 · Mất tập trung / Trôi thông tin đoạn cuối',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Bắt thông tin cuối đoạn băng',
    recommendedDrillType:
      'Luyện 3 cụm Part 3–4 giữ nhịp đến 2 câu cuối cùng (câu hỏi hành động tiếp theo / đề nghị)',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Nhắc học sinh bỏ qua ngay câu bị lỡ giữa đoạn để không mất luôn câu cuối cùng.',
    studentQuickTip:
      'Câu hỏi thứ 3 thường nằm ở 2 câu cuối — nghe thấy "next / I\'ll / let me / why don\'t" hãy tập trung tối đa.',
    studentActionKind: 'self_practice_drill',
  },
  p34_wrong_speaker: {
    weaknessTitle: 'Part 3 · Nhầm ý giữa 2 người nói (Nam ↔ Nữ)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3 – Phân biệt đúng người nói Nam/Nữ',
    recommendedDrillType:
      'Luyện 3 cụm Part 3 yêu cầu khoanh tròn chữ "man / woman" ngay trong 8 giây đọc trước',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Mở Audio Script chỉ rõ lời thoại thuộc về nhân vật Nam hay Nữ so với yêu cầu câu hỏi.',
    studentQuickTip:
      'Luôn khoanh tròn "man" hay "woman" ở câu hỏi trong 8s đọc trước để lọc đúng giọng.',
    studentActionKind: 'self_practice_drill',
  },
  p34_weak_prereading: {
    weaknessTitle: 'Part 3–4 · Chưa đọc trước câu hỏi & từ khóa',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Kỹ thuật gạch từ khóa trong 8s',
    recommendedDrillType:
      'Luyện 3 cụm Part 3–4 giới hạn thời gian đọc trước 8–10 giây chỉ đọc thân 3 câu hỏi, không dịch 12 đáp án',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Bật chế độ pre_read_seconds = 10s để luyện tốc độ quét nhanh 3 câu hỏi trước khi audio phát.',
    studentQuickTip:
      'Trong 8s nghỉ chỉ cần nhớ 3 ý chính (Ai? Cần gì? Làm gì tiếp?), không cố đọc hết 12 đáp án.',
    studentActionKind: 'self_practice_drill',
  },
  p34_graphic_or_implied: {
    weaknessTitle: 'Part 3–4 · Sai câu Ngụ ý (Imply) / Bảng biểu (Graphic)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Bảng biểu & Câu hỏi Ngụ ý',
    recommendedDrillType:
      'Luyện riêng cụm câu bảng biểu (nhìn tên 2 cột trục) và câu trích dẫn ngụ ý (nghe ngữ cảnh ngay trước câu nói)',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Với bảng biểu: đối chiếu chéo 2 cột; với câu ngụ ý: bật Audio Script nghe lại câu trước câu trích dẫn.',
    studentQuickTip:
      'Bảng biểu: nhìn cột bị hỏi rồi nghe cột còn lại để gióng ngang. Ngụ ý: nghe kỹ câu ngay trước câu trích dẫn.',
    studentActionKind: 'self_practice_drill',
  },
  p34_trap_verbatim_word: {
    weaknessTitle: 'Part 3–4 · Bẫy nghe sao khoanh vậy (lặp từ nguyên văn sai ý)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Tránh bẫy lặp từ nguyên văn',
    recommendedDrillType:
      'Luyện đối chiếu đáp án bẫy lặp nguyên chữ trong script với đáp án đúng paraphrase qua 3 cụm Part 3–4',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Tô đỏ từ nguyên văn bị dùng làm bẫy trong Script và lưu cặp từ paraphrase vào SRS.',
    studentQuickTip:
      'Thấy đáp án chép y hệt 1–2 từ vừa nghe trong băng phải kiểm tra kỹ xem có bị bóp méo chủ thể/ý nghĩa không.',
    studentActionKind: 'self_practice_drill',
  },
  p34_trap_contrast_pivot: {
    weaknessTitle: 'Part 3–4 · Bẫy đổi ý phút chót (but / actually / however)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Bẫy đảo chiều kế hoạch',
    recommendedDrillType:
      'Luyện 3 cụm Part 3–4 chứa thay đổi kế hoạch sau từ nối tương phản (but, actually, however, instead)',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Tô cam từ nối đảo chiều trong Script để học sinh thấy quyết định cuối cùng nằm ở vế sau.',
    studentQuickTip:
      'Khi nghe "but / actually / however / instead", ý trước đó gần như chắc chắn bị hủy — đáp án đúng nằm PHÍA SAU.',
    studentActionKind: 'self_practice_drill',
  },
  p34_trap_cross_matching: {
    weaknessTitle: 'Part 3–4 · Bẫy ghép chéo thông tin (đúng số liệu, sai đối tượng)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Ghép đúng số liệu & đối tượng',
    recommendedDrillType:
      'Luyện 3 cụm Part 3–4 có nhiều mốc thời gian/giá cả/tên người để rèn đối chiếu đúng cặp',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Ghi chú trên Script từng cặp Đối tượng ↔ Số liệu để học sinh thấy lỗi ghép chéo.',
    studentQuickTip:
      'Nghe thấy con số/ngày giờ quen đừng khoanh vội nếu chưa chắc nó gắn với đúng người/vật đang được hỏi.',
    studentActionKind: 'self_practice_drill',
  },

  // Reading Part 5 & 6
  p56_word_form: {
    weaknessTitle: 'Part 5–6 · Từ loại (Word Form)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Từ loại (N / Adj / Adv / V)',
    recommendedDrillType:
      'Làm 10 câu Part 5 cùng gốc từ, xác định cấu trúc cụm danh từ và vị trí bổ nghĩa của trạng từ',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Phân loại nhanh hậu tố (-tion/-ment, -al/-ive, -ly) và kiểm tra từ đứng ngay sau chỗ trống.',
    studentQuickTip:
      'Luôn nhìn cả từ đứng TRƯỚC lẫn từ đứng SAU chỗ trống để biết cần N, Adj hay Adv.',
    studentActionKind: 'self_practice_drill',
  },
  p56_verb_tense_voice: {
    weaknessTitle: 'Part 5–6 · Chia thì / Chủ động – Bị động',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Thì & Chủ động/Bị động',
    recommendedDrillType:
      'Làm 10 câu Part 5 chia động từ: kiểm tra hòa hợp chủ-vị, tân ngữ phía sau và dấu hiệu thời gian',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Rà 3 bước: Đếm động từ chính → Xét tân ngữ sau chỗ trống (chủ/bị động) → Xem mốc thời gian.',
    studentQuickTip:
      'Sau chỗ trống không có tân ngữ (hoặc gặp by/in/at) thường là bị động.',
    studentActionKind: 'self_practice_drill',
  },
  p56_clause_participle: {
    weaknessTitle: 'Part 5–6 · Rút gọn mệnh đề / Phân từ (V-ing / V3)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Tách cụm S–V–O & Rút gọn mệnh đề',
    recommendedDrillType:
      'Làm 8 câu Part 5 câu dài, gạch bỏ cụm phụ để tìm động từ chính và phân biệt phân từ V-ing / V3',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Dùng Visual Chunking tô Chủ ngữ, Động từ chính và cụm giới từ nhiễu ngay trên câu sai.',
    studentQuickTip:
      'Gạch bỏ các cụm giới từ (of/in/along with...) để thấy Chủ ngữ chính và kiểm tra câu đã có Động từ chính chưa.',
    studentActionKind: 'self_practice_drill',
  },
  p56_conj_prep: {
    weaknessTitle: 'Part 5–6 · Liên từ vs. Giới từ',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Liên từ vs Giới từ',
    recommendedDrillType:
      'Làm 10 câu Part 5 chuyên phân biệt Although/Despite, Because/Because of, While/During',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Đối chiếu cấu trúc phía sau chỗ trống: Mệnh đề (S+V) dùng Liên từ; Cụm N / V-ing dùng Giới từ.',
    studentQuickTip:
      'Nhìn sau chỗ trống: có S+V chia thì → Liên từ; chỉ có cụm danh từ / V-ing → Giới từ.',
    studentActionKind: 'self_practice_drill',
  },
  p56_pronoun_relative: {
    weaknessTitle: 'Part 5–6 · Đại từ / Mệnh đề quan hệ',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Đại từ & Mệnh đề quan hệ',
    recommendedDrillType:
      'Làm 8 câu Part 5 phân biệt Đại từ nhân xưng, Sở hữu, Phản thân (-self) và Đại từ quan hệ (who/which/whose)',
    suggestedTimeMinutes: 4,
    teacherActionHint:
      'Ôn nhanh bảng 5 cột Đại từ và cách chọn whose + N vs which + V.',
    studentQuickTip:
      'Trước danh từ chọn tính từ sở hữu (his/their/whose); chủ ngữ và tân ngữ cùng đối tượng chọn -self.',
    studentActionKind: 'self_practice_drill',
  },
  p56_vocab_context: {
    weaknessTitle: 'Part 5–6 · Từ vựng theo ngữ cảnh',
    recommendedDrillTitle: 'Drill vá lỗi: Từ vựng ngữ cảnh & Từ đa nghĩa TOEIC',
    recommendedDrillType:
      'Ôn bộ Flashcard SRS chiều Việt → Anh (15 từ) và làm lại 8 câu từ vựng Part 5',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Kiểm tra nhanh nghĩa công sở TOEIC của các từ đa nghĩa vừa sai và lưu vào Flashcard SRS.',
    studentQuickTip:
      'Gặp từ quen (address, reserve, account, board...) hãy ưu tiên nghĩa công sở trong TOEIC.',
    studentActionKind: 'open_vocab_srs',
  },
  p56_collocation_phrasal: {
    weaknessTitle: 'Part 5–6 · Collocation / Cụm động từ',
    recommendedDrillTitle: 'Drill vá lỗi: Collocation & Cụm động từ công sở',
    recommendedDrillType:
      'Ôn Flashcard SRS 10 phút + chơi 1 ván Ghép thẻ (Match) để nhớ cụm từ kết hợp cố định',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Ghi chú nguyên cụm Collocation (VD: meet a deadline, subject to, look forward to + V-ing) vào Kho Từ vựng.',
    studentQuickTip:
      'Học theo cả cụm kết hợp từ và ôn đều bằng Flashcard + Game mỗi ngày 5 phút.',
    studentActionKind: 'open_vocab_game',
  },
  p6_sentence_insert: {
    weaknessTitle: 'Part 6 · Điền câu theo mạch liên kết đoạn',
    recommendedDrillTitle: 'Drill vá lỗi: Part 6 – Điền câu theo mạch đoạn',
    recommendedDrillType:
      'Làm 2 đoạn Part 6 (8 câu), tập đọc kỹ 1 câu trước và 1 câu sau chỗ trống để bắt từ nối',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Khoanh tròn các từ quy chiếu (this, these, such, however) ở câu sau chỗ trống để tìm câu khớp mạch.',
    studentQuickTip:
      'Luôn đọc cả câu TRƯỚC lẫn câu SAU chỗ trống; chú ý các từ quy chiếu this/they/however.',
    studentActionKind: 'self_practice_drill',
  },
  p56_trap_one_word_trick: {
    weaknessTitle: 'Part 5–6 · Mẹo nhìn 1 từ trước–sau (bỏ qua khung S–V–O)',
    recommendedDrillTitle: 'Drill vá lỗi: Phá bẫy mẹo nhìn 1 từ trước–sau',
    recommendedDrillType:
      'Làm 10 câu Part 5 có cụm giới từ bẫy (along with, because of + N, N + N), giới hạn 25s/câu',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Dùng Visual Chunking tô cụm giới từ nhiễu để chỉ rõ vì sao nhìn 1 từ sát chỗ trống bị sai.',
    studentQuickTip:
      'Đọc trọn cụm từ giới từ tới hết động từ chính — tuyệt đối không chỉ nhìn 1 từ ngay sát chỗ trống.',
    studentActionKind: 'self_practice_drill',
  },
  p56_trap_confusable_words: {
    weaknessTitle: 'Part 5–6 · Nhầm cặp từ hình thức gần giống',
    recommendedDrillTitle: 'Drill vá lỗi: Phân biệt cặp từ dễ nhầm mặt chữ',
    recommendedDrillType:
      'Ôn nhanh bảng cặp từ dễ nhầm (economic/economical, late/lately, beside/besides) và làm 8 câu luyện tập',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Ghi chú trực tiếp cặp từ gây nhiễu vào SRS kèm câu ví dụ phân biệt rõ nghĩa.',
    studentQuickTip:
      'Chú ý hậu tố và nghĩa khác biệt của các từ có cùng gốc chữ cái gần nhau.',
    studentActionKind: 'open_vocab_srs',
  },

  // Reading Part 7
  p7_main_idea: {
    weaknessTitle: 'Part 7 · Sai câu Ý chính / Mục đích',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Quét nhanh Ý chính & Mục đích',
    recommendedDrillType:
      'Làm 6 câu purpose / mainly about Part 7, tập đọc Tiêu đề và 2–3 câu đầu tiên của đoạn',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Nhắc học sinh tránh chọn chi tiết nhỏ cuối đoạn cho câu hỏi mục đích tổng quát.',
    studentQuickTip:
      'Đọc kỹ dòng Subject/Tiêu đề và 2 câu đầu tiên — mục đích email/thông báo luôn nằm ở phần mở đầu.',
    studentActionKind: 'self_practice_drill',
  },
  p7_scanning_miss: {
    weaknessTitle: 'Part 7 · Dò sai vùng thông tin (Scanning)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Định vị từ khóa & Đọc đối chiếu',
    recommendedDrillType:
      'Làm 2 đoạn Part 7 tập gạch chân từ khóa câu hỏi trước khi quét tìm đúng đoạn chứa thông tin',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Dùng màn hình Highlight để yêu cầu học sinh chỉ đúng dòng bằng chứng trước khi chốt đáp án.',
    studentQuickTip:
      'Gạch từ khóa danh từ riêng / ngày giờ / hành động ở câu hỏi rồi quét theo đoạn văn.',
    studentActionKind: 'self_practice_drill',
  },
  p7_paraphrase_miss: {
    weaknessTitle: 'Part 7 · Không nhận ra cặp Paraphrase',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Săn cặp từ Paraphrase',
    recommendedDrillType:
      'Làm 2 đoạn Part 7 (6 câu) và ghi chú lại các cặp từ đồng nghĩa giữa đoạn văn và đáp án đúng',
    suggestedTimeMinutes: 10,
    teacherActionHint:
      'Lưu các cặp từ paraphrase đắt giá (VD: display badge = place ID card) vào Kho SRS.',
    studentQuickTip:
      'Đáp án đúng hiếm khi chép nguyên văn — hãy tìm phương án diễn đạt lại bằng từ đồng nghĩa.',
    studentActionKind: 'self_practice_drill',
  },
  p7_not_true_question: {
    weaknessTitle: 'Part 7 · Sai câu phủ định (NOT / TRUE)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Chiến thuật câu hỏi NOT / TRUE',
    recommendedDrillType:
      'Làm 5 câu Part 7 dạng NOT/TRUE, quét nhanh các danh sách liệt kê để loại 3 ý có trong bài',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Nhắc học sinh khoanh chữ NOT thật to và đối chiếu từng phương án A–D vào đoạn liệt kê.',
    studentQuickTip:
      'Với câu hỏi NOT, tìm đoạn liệt kê có dấu phẩy hoặc gạch đầu dòng — 3 ý đúng thường nằm gọn ở đó.',
    studentActionKind: 'self_practice_drill',
  },
  p7_inference_insert: {
    weaknessTitle: 'Part 7 · Sai câu Suy luận / Chèn câu [I]–[IV]',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Suy luận logic & Điền câu vị trí',
    recommendedDrillType:
      'Làm 4 câu suy luận hoặc vị trí [1]–[4] / [I]–[IV], tập soi từ nối đại từ quy chiếu',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Hướng dẫn tìm mốc nối đại từ (this, these, however) kẹp giữa câu trước và câu sau vị trí chèn.',
    studentQuickTip:
      'Đọc kỹ từ nối ở câu cần chèn để khớp chặt với câu đứng ngay trước nó.',
    studentActionKind: 'self_practice_drill',
  },
  p7_cross_passage_link: {
    weaknessTitle: 'Part 7 · Lỗi nối thông tin chéo nhiều đoạn',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 Double/Triple – Nối chéo văn bản',
    recommendedDrillType:
      'Làm 2 cụm Double/Triple Passage tập hợp manh mối từ tên/mã/ngày ở đoạn 1 sang đoạn 2–3',
    suggestedTimeMinutes: 10,
    teacherActionHint:
      'Đánh dấu màu khác nhau cho 2 manh mối nằm ở 2 đoạn văn bản để học sinh thấy điểm giao nhau.',
    studentQuickTip:
      'Gặp câu Double/Triple Passage có tên người/mã sản phẩm/ngày tháng, hãy mang dữ kiện đó sang bảng/email còn lại đối chiếu.',
    studentActionKind: 'self_practice_drill',
  },
  p7_trap_verbatim_distortion: {
    weaknessTitle: 'Part 7 · Bẫy lặp từ nguyên văn nhưng bóp méo ý',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Nhận diện bẫy ghép từ nguyên văn',
    recommendedDrillType:
      'Làm 2 đoạn Part 7 tập kiểm tra lại chủ ngữ & động từ của đáp án dùng từ giống hệt trong bài',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Chỉ rõ cho học sinh thấy đáp án bẫy chép từ khóa nhưng ghép sai đối tượng/điều kiện.',
    studentQuickTip:
      'Thấy đáp án dùng lại y hệt chữ trong bài đọc, phải kiểm tra kỹ xem ý cả câu có bị bẻ lái không.',
    studentActionKind: 'self_practice_drill',
  },
  p7_trap_over_inference: {
    weaknessTitle: 'Part 7 · Bẫy suy diễn quá đà (Không có trong bài)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Kỷ luật bám sát bằng chứng',
    recommendedDrillType:
      'Làm 2 đoạn Part 7 bắt buộc tìm đúng 1 câu bằng chứng trực tiếp trước khi chốt đáp án',
    suggestedTimeMinutes: 10,
    teacherActionHint:
      'Yêu cầu học sinh đọc to câu bằng chứng trong đoạn văn trước khi chấp nhận đáp án.',
    studentQuickTip:
      'Không suy diễn theo thói quen ngoài đời — mọi đáp án đúng đều có bằng chứng rõ trong bài.',
    studentActionKind: 'self_practice_drill',
  },
  p7_trap_half_true: {
    weaknessTitle: 'Part 7 · Bẫy thông tin đúng một nửa, sai một nửa',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Kiểm tra trọn vẹn cả câu đáp án',
    recommendedDrillType:
      'Làm 6 câu Part 7 tập tách đáp án thành 2 vế (chủ thể + chi tiết thời gian/số lượng) để soát bẫy nửa đúng',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Nhắc học sinh đọc đến chữ cuối cùng của phương án, không dừng lại khi thấy vế đầu đúng.',
    studentQuickTip:
      'Đọc hết 100% câu đáp án — chỉ cần 1 chi tiết nhỏ ở cuối sai với bài đọc là phải loại ngay.',
    studentActionKind: 'self_practice_drill',
  },

  // IELTS & THPT QG
  ielts_false_vs_ng: {
    weaknessTitle: 'IELTS · Nhầm FALSE/NO với NOT GIVEN',
    recommendedDrillTitle: 'Drill IELTS: Phân biệt FALSE vs NOT GIVEN',
    recommendedDrillType:
      'Luyện 6–8 câu TFNG/YNNG tập trung đối chiếu mệnh đề phủ định trái nghĩa (FALSE) với thông tin vắng mặt (NOT GIVEN)',
    suggestedTimeMinutes: 10,
    teacherActionHint:
      'Yêu cầu học sinh gạch chân từ khóa hạn định (all, never, only, increase) trước khi kết luận FALSE hay NOT GIVEN.',
    studentQuickTip:
      'Nếu bài viết nói điều NGƯỢC LẠI → FALSE/NO. Nếu bài viết KHÔNG NÓI GÌ về chi tiết/so sánh đó → NOT GIVEN.',
    studentActionKind: 'self_practice_drill',
  },
  ielts_gap_spelling_plural: {
    weaknessTitle: 'IELTS · Sai chính tả / Số ít–nhiều Gap-fill',
    recommendedDrillTitle: 'Drill IELTS: Gap-fill chính tả & ngữ pháp ô trống',
    recommendedDrillType:
      'Luyện điền từ nguyên mẫu đúng chính tả, kiểm tra mạo từ a/an và đuôi số nhiều (-s/-es)',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Nhắc học sinh dự đoán loại từ (N/V/Adj/Number) và kiểm tra trước chỗ trống có a/the/many chưa.',
    studentQuickTip:
      'Rà từng chữ cái và đuôi -s/-es vì IELTS không châm chước lỗi chính tả.',
    studentActionKind: 'self_practice_drill',
  },
  ielts_word_limit_exceeded: {
    weaknessTitle: 'IELTS · Vượt giới hạn số từ (Word Limit)',
    recommendedDrillTitle: 'Drill IELTS: Rút gọn đáp án đúng chuẩn Word Limit',
    recommendedDrillType:
      'Luyện gạch bỏ mạo từ/tính từ thừa để khớp quy tắc ONE WORD ONLY / NO MORE THAN TWO WORDS',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Tập cho học sinh thói quen đọc dòng chữ in hoa giới hạn số từ trước khi đọc câu hỏi.',
    studentQuickTip:
      'Khi đề ghi ONE WORD ONLY, bỏ mạo từ the/a/an và chỉ giữ từ lõi.',
    studentActionKind: 'self_practice_drill',
  },
  thpt_arrangement_flow: {
    weaknessTitle: 'THPT QG · Sai mạch sắp xếp hội thoại/thư/đoạn văn a–e',
    recommendedDrillTitle: 'Drill THPT QG: Sắp xếp a–b–c–d–e theo mạch liên kết',
    recommendedDrillType:
      'Luyện bắt cặp câu mở đầu – câu đáp và các từ nối liên kết (First, However, Therefore) trong 5 câu sắp xếp',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Dạy kỹ thuật tìm câu mở đầu độc lập và ghép cặp hỏi–đáp trước khi loại đáp án nhiễu.',
    studentQuickTip:
      'Tìm câu chào/giới thiệu làm câu #1 và soi đại từ quy chiếu (this, that, they) để nối cặp liền kề.',
    studentActionKind: 'self_practice_drill',
  },
};

export interface PartHealthScore {
  part: ToeicPart;
  totalAnswered: number;
  correctCount: number;
  luckyGuessCount: number;
  effectiveAccuracy: number; // 0..100
  avgTimeSeconds: number;
  activeErrorCount: number;
  healthScore: number; // 0..100
  level: PartHealthLevel;
}

export interface RankedWeaknessItem {
  key: string; // `${part}::${tag}`
  part: ToeicPart;
  tag: ErrorTagId;
  tagLabel: string;
  priorityScore: number;
  activeErrorCount: number;
  totalWrongRepeats: number;
  luckyGuessCount: number;
  recent7DaysCount: number;
  slowOverrunCount: number;
  avgTimeSeconds: number;
  errorBankIds: string[];
  masteryStatus?: TagMasteryStatus;
  isRelapsed?: boolean;
  prescription: PrescriptionMeta;
}

export interface PartStatInput {
  part: ToeicPart;
  total_answered: number;
  correct_count: number;
  lucky_guess_count: number;
  lucky_guess_correct_count?: number;
  avg_time_seconds: number;
  total_time_seconds?: number;
}

const TARGET_SECONDS_BY_PART: Partial<Record<ToeicPart, number>> = {
  5: 28,
  6: 30,
  7: 55,
};

export function computePartStatsFromWorkspace(
  submissions: SubmissionRecord[],
  submissionAnswers: SubmissionAnswerRecord[],
  questions: QuestionRecord[],
  studentId?: string
): PartStatInput[] {
  const validSubIds = new Set(
    submissions
      .filter((s) => !studentId || s.student_id === studentId)
      .map((s) => s.id)
  );
  const qById = new Map<string, QuestionRecord>();
  for (const q of questions) qById.set(q.id, q);

  const buckets = new Map<
    ToeicPart,
    {
      total: number;
      correct: number;
      lucky: number;
      luckyCorrect: number;
      timeSum: number;
    }
  >();

  for (const ans of submissionAnswers) {
    if (!validSubIds.has(ans.submission_id)) continue;
    const q = qById.get(ans.question_id);
    if (!q) continue;
    const b = buckets.get(q.part) ?? {
      total: 0,
      correct: 0,
      lucky: 0,
      luckyCorrect: 0,
      timeSum: 0,
    };
    b.total += 1;
    if (ans.is_correct) b.correct += 1;
    if (ans.is_lucky_guess) {
      b.lucky += 1;
      if (ans.is_correct) b.luckyCorrect += 1;
    }
    b.timeSum += Math.max(0, ans.time_spent_seconds ?? 0);
    buckets.set(q.part, b);
  }

  return ([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((part) => {
    const b = buckets.get(part);
    if (!b || b.total === 0) {
      return {
        part,
        total_answered: 0,
        correct_count: 0,
        lucky_guess_count: 0,
        lucky_guess_correct_count: 0,
        avg_time_seconds: 0,
        total_time_seconds: 0,
      };
    }
    return {
      part,
      total_answered: b.total,
      correct_count: b.correct,
      lucky_guess_count: b.lucky,
      lucky_guess_correct_count: b.luckyCorrect,
      avg_time_seconds: Math.round(b.timeSum / b.total),
      total_time_seconds: b.timeSum,
    };
  });
}

export function computePartHealthScores(
  partStats: PartStatInput[],
  errorItems: ErrorBankRecord[]
): PartHealthScore[] {
  const statByPart = new Map<ToeicPart, PartStatInput>();
  for (const st of partStats) statByPart.set(st.part, st);

  const activeErrorCountByPart = new Map<ToeicPart, number>();
  for (const err of errorItems) {
    if (err.status === 'mastered') continue;
    activeErrorCountByPart.set(
      err.part,
      (activeErrorCountByPart.get(err.part) ?? 0) + 1
    );
  }

  return ([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((part) => {
    const st = statByPart.get(part);
    const activeErr = activeErrorCountByPart.get(part) ?? 0;

    if (!st || st.total_answered === 0) {
      return {
        part,
        totalAnswered: 0,
        correctCount: 0,
        luckyGuessCount: 0,
        effectiveAccuracy: 0,
        avgTimeSeconds: 0,
        activeErrorCount: activeErr,
        healthScore: 0,
        level: 'no_data',
      };
    }

    // Câu đúng do khoanh đại chỉ tính 50% năng lực thực
    const luckyCorrect =
      st.lucky_guess_correct_count !== undefined
        ? st.lucky_guess_correct_count
        : Math.min(st.correct_count, st.lucky_guess_count);
    const effectiveCorrect = Math.max(0, st.correct_count - luckyCorrect * 0.5);
    const effectiveAccuracy = Math.round(
      (effectiveCorrect / st.total_answered) * 100
    );

    const targetSec = TARGET_SECONDS_BY_PART[part];
    let timePenalty = 0;
    if (targetSec && st.avg_time_seconds > targetSec) {
      const overrunRatio = (st.avg_time_seconds - targetSec) / targetSec;
      timePenalty = Math.min(15, Math.round(overrunRatio * 15));
    }

    const healthScore = Math.max(
      0,
      Math.min(100, Math.round(effectiveAccuracy - timePenalty))
    );

    let level: PartHealthLevel;
    if (healthScore < 50) level = 'critical';
    else if (healthScore < 70) level = 'weak';
    else if (healthScore < 85) level = 'developing';
    else level = 'strong';

    return {
      part,
      totalAnswered: st.total_answered,
      correctCount: st.correct_count,
      luckyGuessCount: st.lucky_guess_count,
      effectiveAccuracy,
      avgTimeSeconds: Math.round(st.avg_time_seconds),
      activeErrorCount: activeErr,
      healthScore,
      level,
    };
  });
}

function resolvePrimaryKnownTag(item: ErrorBankRecord): ErrorTagId {
  const rawPrimary = item.primary_tag || item.error_tags?.[0] || '';
  const norm = normalizeLegacyTag(rawPrimary, item.part);
  if (isKnownErrorTagId(norm)) return norm;

  // Fallback theo từng Part nếu thẻ cũ chưa có primary_tag chuẩn
  if (item.part === 1) return 'p1_passive_being_confusion';
  if (item.part === 2) return 'p2_indirect_response';
  if (item.part === 3 || item.part === 4) return 'p34_missed_opening';
  if (item.part === 7) return 'p7_trap_over_inference';
  return 'p56_collocation_phrasal';
}

export function rankStudentWeaknesses(
  errorItems: ErrorBankRecord[],
  limit = 5,
  tagMasteries?: StudentTagMasteryRecord[]
): RankedWeaknessItem[] {
  const masteryByTag = new Map<ErrorTagId, StudentTagMasteryRecord>();
  const relapsedTagSet = new Set<ErrorTagId>();
  for (const m of tagMasteries ?? []) {
    masteryByTag.set(m.tag_id, m);
    if (m.status === 'relapsed') relapsedTagSet.add(m.tag_id);
  }

  const active = errorItems.filter(
    (e) =>
      e.status !== 'mastered' ||
      (e.primary_tag && isKnownErrorTagId(e.primary_tag)
        ? relapsedTagSet.has(e.primary_tag)
        : false)
  );
  if (active.length === 0) return [];

  const nowMs = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  const groups = new Map<
    string,
    {
      part: ToeicPart;
      tag: ErrorTagId;
      items: ErrorBankRecord[];
    }
  >();

  for (const item of active) {
    const tag = resolvePrimaryKnownTag(item);
    const key = `${item.part}::${tag}`;
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(key, { part: item.part, tag, items: [item] });
    }
  }

  const ranked: RankedWeaknessItem[] = [];
  groups.forEach((grp, key) => {
    const activeErrorCount = grp.items.length;
    const totalWrongRepeats = grp.items.reduce(
      (sum, it) => sum + Math.max(0, (it.wrong_count ?? 1) - 1),
      0
    );
    const luckyGuessCount = grp.items.filter(
      (it) =>
        Boolean(it.last_is_lucky_guess) ||
        (it.error_tags ?? []).some(
          (t) => normalizeLegacyTag(t, it.part) === 'beh_lucky_guess'
        )
    ).length;
    const recent7DaysCount = grp.items.filter((it) => {
      const ts = new Date(it.updated_at || it.created_at).getTime();
      return !Number.isNaN(ts) && nowMs - ts <= sevenDaysMs;
    }).length;
    const slowOverrunCount = grp.items.filter((it) => {
      if (it.part <= 4) return false;
      const sec = it.last_time_spent_seconds ?? 0;
      return (
        (it.part === 5 && sec > 35) ||
        (it.part === 7 && sec > 90) ||
        (it.error_tags ?? []).some(
          (t) => normalizeLegacyTag(t, it.part) === 'beh_slow_processing'
        )
      );
    }).length;

    const timedItems = grp.items.filter(
      (it) => it.part >= 5 && (it.last_time_spent_seconds ?? 0) > 0
    );
    const avgTimeSeconds =
      timedItems.length > 0
        ? Math.round(
            timedItems.reduce(
              (s, it) => s + (it.last_time_spent_seconds ?? 0),
              0
            ) / timedItems.length
          )
        : 0;

    const masteryRec = masteryByTag.get(grp.tag);
    const isRelapsed =
      masteryRec?.status === 'relapsed' ||
      grp.items.some((it) => it.status === 'relapsed');
    const masteryStatus: TagMasteryStatus | undefined =
      masteryRec?.status ??
      (isRelapsed
        ? 'relapsed'
        : grp.items.every((it) => it.status === 'resolved')
          ? 'resolved_only'
          : undefined);

    const weight = ERROR_TAXONOMY[grp.tag]?.severityWeight ?? 1.0;
    const baseScore =
      activeErrorCount * 20 +
      totalWrongRepeats * 8 +
      luckyGuessCount * 10 +
      recent7DaysCount * 12 +
      slowOverrunCount * 8;
    const priorityScore = Math.round(baseScore * weight) + (isRelapsed ? 5000 : 0);

    ranked.push({
      key,
      part: grp.part,
      tag: grp.tag,
      tagLabel: getTagLabel(grp.tag),
      priorityScore,
      activeErrorCount,
      totalWrongRepeats,
      luckyGuessCount,
      recent7DaysCount,
      slowOverrunCount,
      avgTimeSeconds,
      errorBankIds: grp.items.map((it) => it.id),
      masteryStatus,
      isRelapsed,
      prescription: PRESCRIPTION_MAP[grp.tag],
    });
  });

  return ranked
    .sort(
      (a, b) =>
        Number(Boolean(b.isRelapsed)) - Number(Boolean(a.isRelapsed)) ||
        b.priorityScore - a.priorityScore ||
        b.activeErrorCount - a.activeErrorCount
    )
    .slice(0, limit);
}

export function buildZaloPracticePlanText(
  studentName: string,
  rankedWeaknesses: RankedWeaknessItem[]
): string {
  const top3 = rankedWeaknesses.slice(0, 3);
  if (top3.length === 0) {
    return `Chào ${studentName}, hiện tại em không còn câu yếu tồn đọng nào cần vá lỗi! Tuần này em tiếp tục duy trì ôn Flashcard SRS và luyện đề tăng tốc nhé.`;
  }

  const lines = [
    `KẾ HOẠCH LUYỆN TẬP TUẦN NÀY — ${studentName.toUpperCase()}`,
    `Dựa trên dữ liệu lỗi sai & tốc độ làm bài gần nhất, 3 điểm ưu tiên cần cải thiện ngay:`,
    '',
  ];

  top3.forEach((w, idx) => {
    lines.push(
      `${idx + 1}. ${w.prescription.weaknessTitle} (Còn ${w.activeErrorCount} câu chưa khắc phục${
        w.luckyGuessCount > 0 ? `, ${w.luckyGuessCount} câu khoanh đại` : ''
      })`
    );
    lines.push(`   • Dạng bài nên luyện: ${w.prescription.recommendedDrillType}`);
    lines.push(`   • Mẹo nhớ nhanh: ${w.prescription.studentQuickTip}`);
  });

  lines.push('');
  lines.push(
    'Em vào Cổng Học sinh (/student) → tab "Phân tích & Gợi ý" để tự luyện lại các câu yếu này nhé!'
  );
  return lines.join('\n');
}
