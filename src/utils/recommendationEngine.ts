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
  SubmissionAnswerRecord,
  SubmissionRecord,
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
  // 1. Behavioral Telemetry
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
  beh_rushed_or_blank: {
    weaknessTitle: 'Làm quá vội (<5s) hoặc để trống câu hỏi',
    recommendedDrillTitle: 'Drill ổn định nhịp làm bài & chống bỏ trống',
    recommendedDrillType:
      'Làm 10 câu đúng nhịp tối thiểu 12–25s/câu, tuyệt đối không bỏ trống bất kỳ câu nào trước khi nộp',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Kiểm tra xem học sinh bị cuốn theo đồng hồ hay bỏ sót câu cuối trang; nhắc dùng thanh nhảy số câu trước khi nộp.',
    studentQuickTip:
      'Đọc trọn cả câu rồi mới khoanh và luôn rà lại thanh số câu còn trống trước khi bấm nộp bài.',
    studentActionKind: 'self_practice_drill',
  },
  beh_slow_processing: {
    weaknessTitle: 'Xử lý chậm, dễ bị kẹt thời gian',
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

  // 2. Listening (Part 1–4)
  // Part 1
  lc_p1_passive_being: {
    weaknessTitle: 'Part 1 · Bẫy bị động hành động (is being + V3) vs Trạng thái',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Bị động đang diễn ra vs Trạng thái',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 tập trung phân biệt is/are being + V3 (đang có người thực hiện) với is/has been + V3 (trạng thái vật)',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Cho học sinh kiểm tra có người trong tranh hay không trước khi nghe và gạch chân cấu trúc "being + V3" trong Audio Script.',
    studentQuickTip:
      'Tranh chỉ có vật, không có người → loại ngay các câu có "is/are being + V3" (đang được ai đó làm).',
    studentActionKind: 'self_practice_drill',
  },
  lc_p1_similar_sound: {
    weaknessTitle: 'Part 1 · Sập bẫy phát âm gần giống (Cận âm)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Phân biệt cặp từ cận âm',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 chứa cặp từ dễ nhầm âm (walking/working, filing/piling, copy/coffee), đối chiếu phát âm với Audio Script',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Bật Audio Script sau khi làm để chỉ rõ cặp từ cận âm khiến học sinh nghe nhầm và lưu ngay vào Flashcard SRS.',
    studentQuickTip:
      'Nghe kỹ nguyên âm và âm cuối của động từ (VD: walking vs working) kết hợp đối chiếu hành động thực tế trong tranh.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p1_wrong_verb_prep: {
    weaknessTitle: 'Part 1 · Đúng vật thể nhưng sai động từ / giới từ vị trí',
    recommendedDrillTitle: 'Drill vá lỗi: Part 1 – Động từ & Giới từ vị trí',
    recommendedDrillType:
      'Luyện 6 tranh Part 1 rà soát đầy đủ 3 thành phần Chủ ngữ + Động từ + Giới từ vị trí (on/under/against/next to)',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Nhắc học sinh không dừng nghe ngay khi nghe trúng tên đồ vật — phải kiểm tra nốt động từ và giới từ vị trí phía sau.',
    studentQuickTip:
      'Nghe trúng tên đồ vật trong tranh chưa đủ — hãy kiểm tra xem động từ và giới từ vị trí (on/under/next to) có đúng không.',
    studentActionKind: 'self_practice_drill',
  },

  // Part 2
  lc_p2_exact_repeat: {
    weaknessTitle: 'Part 2 · Sập bẫy lặp lại từ / cùng gốc từ của câu hỏi',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Chống bẫy lặp từ',
    recommendedDrillType:
      'Drill 10 câu Part 2 (1 lượt nghe), áp dụng quy tắc nghe lặp từ hoặc cùng gốc từ với câu hỏi → loại ngay 80% khả năng là bẫy',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Mở Audio Script có tô đỏ cặp từ lặp để học sinh thấy rõ bẫy và rèn phản xạ loại trừ ngay khi nghe lặp nguyên chữ.',
    studentQuickTip:
      'Nghe thấy đáp án lặp lại nguyên từ (hoặc cùng gốc từ) vừa xuất hiện trong câu hỏi Part 2 → cảnh giác cao độ, 80% là bẫy!',
    studentActionKind: 'self_practice_drill',
  },
  lc_p2_similar_sound: {
    weaknessTitle: 'Part 2 · Sập bẫy từ phát âm gần giống (Đồng âm / Cận âm)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Chống bẫy đồng âm & cận âm',
    recommendedDrillType:
      'Drill 10 câu Part 2 (1 lượt nghe), tập quy tắc nghe phát âm na ná câu hỏi (cabinet/cabins, copy/coffee, filing/tiles) → loại ngay 80% là bẫy',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Chỉ ra cặp từ cận âm được tô đỏ trên Audio Script và cho học sinh đọc to phân biệt âm tiết của cả 2 từ.',
    studentQuickTip:
      'Từ nghe na ná âm trong câu hỏi Part 2 (như cabinet–cabins) gần như chắc chắn là bẫy — hãy tập trung vào nghĩa cả câu.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p2_wh_yesno_trap: {
    weaknessTitle: 'Part 2 · Chọn Yes/No cho câu hỏi Wh- hoặc câu lựa chọn Or',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Loại thẳng Yes/No cho câu Wh-',
    recommendedDrillType:
      'Drill 10 câu Part 2 tập trung bắt 2 từ đầu câu hỏi (Wh-word / Or), loại trừ lập tức mọi đáp án mở đầu bằng Yes/No/Sure',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Luyện nghe ngắt quãng 1.5 giây đầu câu hỏi để học sinh nhận diện ngay nhóm Wh- hoặc Or và gạch thẳng đáp án Yes/No.',
    studentQuickTip:
      'Câu hỏi bắt đầu bằng Who/Where/When/Why/How hoặc câu lựa chọn "A or B?" KHÔNG BAO GIỜ trả lời bằng Yes hoặc No.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p2_wh_type_mismatch: {
    weaknessTitle: 'Part 2 · Nghe nhầm từ để hỏi (Wh- Mismatch)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Bắt chuẩn 2 từ đầu câu hỏi',
    recommendedDrillType:
      'Drill 10 câu Part 2 tập trung bắt 2 từ đầu câu hỏi (Wh-word + Trợ động từ), loại trừ thẳng các đáp án lệch loại thông tin (hỏi Why chọn Where/When)',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Cho học sinh đọc lại từ để hỏi trong Audio Script và luyện phân biệt nhanh Where (địa điểm) – When (thời gian) – Why (lý do) – Who (người).',
    studentQuickTip:
      'Tập trung tuyệt đối vào 2 từ đầu tiên của câu hỏi; giữ đúng loại thông tin cần tìm trong đầu suốt 3 đáp án A–B–C.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p2_missed_indirect: {
    weaknessTitle: 'Part 2 · Chưa nhận ra câu trả lời gián tiếp / vòng vo',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Câu trả lời gián tiếp',
    recommendedDrillType:
      'Drill 8–10 câu Part 2 trả lời gián tiếp ("I haven\'t checked", "Ask Sarah", "Must be approved first"), áp dụng chiến thuật loại 2 câu sai chắc chắn',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Tổng hợp các mẫu trả lời gián tiếp kinh điển của ETS và tập phản xạ loại 2 câu sai thay vì chờ câu trả lời thẳng.',
    studentQuickTip:
      'Đừng đợi câu trả lời trực diện! Hãy loại 2 câu chắc chắn sai (lặp từ / sai Wh-) — câu hợp ngữ cảnh nhất sẽ là đáp án đúng.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p2_topic_or_polarity: {
    weaknessTitle: 'Part 2 · Bẫy từ liên tưởng chủ đề / Câu hỏi phủ định-đuôi',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Câu hỏi phủ định, đuôi & trần thuật',
    recommendedDrillType:
      'Drill 10 câu Part 2 gồm câu hỏi phủ định (Isn\'t...?), câu hỏi đuôi (..., right?) và câu trần thuật, tập bắt ý chính thay vì bắt từ rời cùng chủ đề',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Luyện nghe ngữ điệu câu trần thuật và nhắc quy tắc Yes/No trong tiếng Anh chỉ phụ thuộc vào sự thật (khẳng định = Yes, phủ định = No).',
    studentQuickTip:
      'Với câu hỏi phủ định/đuôi, hãy bỏ qua "not" và trả lời theo sự thật: Có làm → Yes, Không làm → No.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p2_pragmatic_mismatch: {
    weaknessTitle: 'Part 2 · Nhầm chức năng giao tiếp câu hỏi (Hỏi tình trạng vs Nhờ vả)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Khóa 3 từ đầu & Chức năng giao tiếp',
    recommendedDrillType:
      'Drill 10 câu Part 2 đối chiếu câu hỏi tình trạng/sở hữu ("Do you have...?", "Is there...?") với câu nhờ vả ("Can/Could you...?") để loại bẫy câu nhận lời vạn năng ("No problem", "Right away")',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Tập cho học sinh bắt chết 3 từ mở đầu câu hỏi và nhận diện bẫy "đáp án vạn năng nghe thuận tai" đặt ở (A)/(B).',
    studentQuickTip:
      'Câu hỏi "Do you have...?" hỏi ĐÃ CÓ hay CHƯA, không phải câu nhờ làm việc — gặp đáp án "OK, no problem / Right away" là bẫy lệch chức năng giao tiếp!',
    studentActionKind: 'self_practice_drill',
  },
  lc_p2_double_trap_tense_echo: {
    weaknessTitle: 'Part 2 · Dính bẫy kép (Sai chức năng câu lựa chọn Or + Lặp từ lệch thì)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 2 – Bắt từ nối "or" & Soi thì động từ',
    recommendedDrillType:
      'Drill 10 câu Part 2 chứa lựa chọn ẩn trong lời mời ("Would you like A or B?") và các đáp án lặp gốc từ ở thì quá khứ ("Yes, I liked it")',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Luyện nghe nhận diện liên từ "or" không nhấn trọng âm ở giữa câu "Would you like..." và tập loại bỏ đáp án lệch thì quá khứ + đại từ it/them.',
    studentQuickTip:
      'Nghe "Would you like..." nhớ chờ xem có "or" ở giữa câu không! Có "or" thì gạch thẳng mọi đáp án Yes/No, đồng thời soi bẫy lặp từ quá khứ (-ed).',
    studentActionKind: 'self_practice_drill',
  },

  // Part 3 & Part 4
  lc_p34_wrong_speaker: {
    weaknessTitle: 'Part 3 · Nghe nhầm người nói (hỏi Nữ lại lấy ý của Nam)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3 – Phân biệt đúng người nói Nam/Nữ',
    recommendedDrillType:
      'Luyện 3 cụm Part 3 có phân vai Nam/Nữ rõ ràng, yêu cầu khoanh tròn chữ "man / woman" trong câu hỏi ngay trong 8 giây đọc trước',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Mở Audio Script đã gắn nhãn người nói mục tiêu để học sinh thấy rõ mình vừa chọn nhầm lời của người kia.',
    studentQuickTip:
      'Trong 8 giây đọc trước câu hỏi Part 3, hãy luôn khoanh tròn chữ "man" hay "woman" để chỉ lọc thông tin từ đúng giọng đó.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p34_contrast_reversal: {
    weaknessTitle: 'Part 3–4 · Dính bẫy đảo chiều (chọn ý trước "but / actually / instead")',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Chống bẫy đảo chiều kế hoạch',
    recommendedDrillType:
      'Luyện 3 cụm Part 3–4 chứa tình huống thay đổi kế hoạch/sự cố; không chốt đáp án trước khi nghe qua từ đảo chiều (but, actually, however, instead)',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Chỉ ra từ nối đảo chiều được tô cam trong Audio Script để học sinh thấy kế hoạch ban đầu luôn bị thay đổi ngay sau đó.',
    studentQuickTip:
      'Nghe thấy thông tin khớp đáp án vẫn phải nghe thêm 1 câu nữa! Khi có "but / actually / however / instead", đáp án thật nằm PHÍA SAU.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p34_script_word_trap: {
    weaknessTitle: 'Part 3–4 · Dính bẫy từ nguyên văn trong Audio Script',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Tránh bẫy từ nguyên văn & Học Paraphrase',
    recommendedDrillType:
      'Luyện đối chiếu cặp từ Spoken (trong Script) ↔ Written (trong đáp án) qua 3 cụm Part 3–4 và nạp cụm paraphrase mới vào Flashcard SRS',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Bật Audio Script có tô đỏ từ nguyên văn bẫy và bôi đen lưu ngay cặp từ Spoken ↔ Written vào Kho Từ vựng SRS.',
    studentQuickTip:
      'Đáp án chép nguyên xi 1–2 từ vừa nghe trong băng rất hay là bẫy — hãy kiểm tra xem cả câu có đúng với ý câu hỏi không.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p34_paraphrase_miss: {
    weaknessTitle: 'Part 3–4 · Không bắt được Paraphrase giữa Script và Đáp án đúng',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Nhận diện Paraphrase Nghe',
    recommendedDrillType:
      'Luyện đối chiếu cặp từ Spoken (trong Script) ↔ Written (trong đáp án đúng) qua 3 cụm Part 3–4 và ôn lại các cụm đồng nghĩa trong Flashcard SRS',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Mở Audio Script, gạch chân câu bằng chứng và bôi đen lưu ngay các cặp từ đồng nghĩa Spoken ↔ Written vào Kho Từ vựng SRS.',
    studentQuickTip:
      'Đáp án đúng ở Part 3–4 thường diễn đạt lại ý bằng từ đồng nghĩa (VD: add new engineers → hire team members) thay vì lặp nguyên văn.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p34_missed_opening_8s: {
    weaknessTitle: 'Part 3–4 · Lỡ thông tin đầu băng (25% đầu) do đọc câu hỏi chậm',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Luyện đọc trước 8–10 giây',
    recommendedDrillType:
      'Luyện 3 cụm Part 3–4 bật sẵn tính năng Hẹn giờ che câu hỏi 8–10 giây (pre_read_seconds) để ép tốc độ đọc lướt từ khóa trước khi băng chạy',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Bấm "Tạo ngay bài Drill vá lỗi này" (tự động bật sẵn pre_read_seconds = 10s) để ép học sinh chỉ đọc từ khóa câu hỏi thay vì dịch cả 12 đáp án.',
    studentQuickTip:
      'Trong 8 giây nghỉ, chỉ đọc nhanh từ khóa 3 câu hỏi (Ai? Ở đâu? Làm gì?) — tuyệt đối không cố dịch hết 12 đáp án trước khi băng chạy.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p34_lost_track_ending: {
    weaknessTitle: 'Part 3–4 · Mất dấu ở đoạn cuối / Câu hỏi hành động tiếp theo',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Bắt thông tin cuối đoạn băng',
    recommendedDrillType:
      'Luyện 3 cụm Part 3–4 tập trung giữ nhịp đến câu cuối cùng (câu hỏi hành động tiếp theo / yêu cầu / đề nghị ở 25% cuối đoạn băng)',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Kiểm tra xem học sinh có bị kẹt ở câu 2 khiến bỏ lỡ câu 3 cuối băng không; tập kỹ năng bỏ qua câu lỡ để đón câu cuối.',
    studentQuickTip:
      'Câu hỏi thứ 3 trong cụm thường nằm ở 2 câu cuối cùng của bài nghe — nghe thấy từ "next / I\'ll / could you / let me" hãy tập trung tối đa.',
    studentActionKind: 'self_practice_drill',
  },
  lc_p34_graphic_or_implied: {
    weaknessTitle: 'Part 3–4 · Câu hỏi bảng biểu (Graphic) hoặc Ngụ ý ("...")',
    recommendedDrillTitle: 'Drill vá lỗi: Part 3–4 – Bảng biểu & Câu hỏi Ngụ ý',
    recommendedDrillType:
      'Luyện riêng cụm câu hỏi bảng biểu (đọc tên 2 cột trục trước khi nghe) và câu hỏi trích dẫn ngụ ý (nghe kỹ câu ngay trước câu trích dẫn)',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Với bảng biểu: hướng dẫn đối chiếu chéo 2 cột; với câu ngụ ý: bật Audio Script nghe lại ngữ điệu câu trước và sau câu trích dẫn.',
    studentQuickTip:
      'Bảng biểu: nhìn sẵn tên 2 cột để gióng ngang khi băng đọc cột còn lại. Câu ngụ ý: nghe ngữ cảnh ngay trước câu trong ngoặc kép.',
    studentActionKind: 'self_practice_drill',
  },

  // 3. Reading – Grammar & Structure (Part 5–6)
  rc_p56_broken_trick: {
    weaknessTitle: 'Part 5–6 · Sập bẫy mẹo nhìn 1 từ trước–sau',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Phá bẫy mẹo nhìn 1 từ',
    recommendedDrillType:
      'Làm thêm 10 câu Part 5 dạng Từ loại & Cụm giới từ bẫy (danh từ ghép N+N, be + adv + V3, after + V-ing), giới hạn 25s/câu',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Mở Preview bật công cụ Visual Chunking tô cụm giới từ nhiễu và chỉ rõ vì sao mẹo nhìn 1 từ sát chỗ trống bị sai.',
    studentQuickTip:
      'Gặp giới từ (because of, after, of...) hãy đọc trọn cụm đến hết dấu phẩy/động từ, cấm chỉ nhìn 1 từ sát chỗ trống.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p56_word_form: {
    weaknessTitle: 'Part 5–6 · Nhầm vị trí Từ loại (Word Form)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Từ loại (N / Adj / Adv / V)',
    recommendedDrillType:
      'Làm 10 câu Part 5 cùng gốc từ (Word Form), xác định rõ cấu trúc cụm danh từ và vị trí bổ nghĩa của trạng từ',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Cho học sinh phân loại nhanh hậu tố (-tion/-ment, -al/-ive, -ly) và xác định từ loại đứng ngay sau chỗ trống.',
    studentQuickTip:
      'Luôn nhìn cả từ đứng TRƯỚC lẫn từ đứng SAU chỗ trống để biết chỗ trống đang cần N, Adj hay Adv.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p56_chunking_svo: {
    weaknessTitle: 'Part 5–6 · Tách sai khung câu S–V–O',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Tách cụm S–V–O',
    recommendedDrillType:
      'Làm 8 câu Part 5 câu dài có nhiều cụm giới từ/mệnh đề quan hệ, tập gạch bỏ cụm phụ để lộ Chủ ngữ & Động từ chính',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Dùng Visual Chunking tô xanh Chủ ngữ, đỏ Động từ chính và xám cụm giới từ nhiễu ngay trên màn hình chữa bài.',
    studentQuickTip:
      'Gạch bỏ tạm các cụm bắt đầu bằng of/in/on/for/with trong đầu để nhìn rõ Chủ ngữ chính và Động từ chính của câu.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p56_conj_prep: {
    weaknessTitle: 'Part 5–6 · Nhầm Liên từ & Giới từ',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Liên từ vs Giới từ',
    recommendedDrillType:
      'Làm 10 câu Part 5 chuyên phân biệt Although/Despite, Because/Because of, While/During và trạng từ nối',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Lập bảng 2 cột đối chiếu Liên từ (+ S + V) và Giới từ (+ Cụm N / V-ing) rồi kiểm tra học sinh tìm động từ chia thì phía sau.',
    studentQuickTip:
      'Nhìn phía sau chỗ trống: có động từ chia thì (S+V) → chọn Liên từ; chỉ có cụm danh từ/V-ing → chọn Giới từ.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p56_verb_tense_voice: {
    weaknessTitle: 'Part 5–6 · Sai Thì / Dạng động từ / Câu bị động',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Thì & Dạng Động từ',
    recommendedDrillType:
      'Làm 10 câu Part 5 chia động từ: xác định câu đã có động từ chính chưa, dấu hiệu thời gian và tân ngữ phía sau (chủ/bị động)',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Rà soát quy trình 3 bước: (1) Đếm động từ chính → (2) Kiểm tra tân ngữ sau chỗ trống (chủ/bị động) → (3) Xem mốc thời gian.',
    studentQuickTip:
      'Sau chỗ trống không có tân ngữ (hoặc gặp giới từ by/in/at) thường là bị động; luôn kiểm tra xem câu đã có động từ chính chưa.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p56_pronoun: {
    weaknessTitle: 'Part 5–6 · Nhầm Đại từ & Tính từ sở hữu',
    recommendedDrillTitle: 'Drill vá lỗi: Part 5–6 – Đại từ (Pronouns)',
    recommendedDrillType:
      'Làm 8 câu Part 5 phân biệt Đại từ nhân xưng, Tính từ sở hữu, Đại từ sở hữu và Đại từ phản thân',
    suggestedTimeMinutes: 4,
    teacherActionHint:
      'Ôn nhanh bảng 5 cột Đại từ và nhấn mạnh dấu hiệu đại từ phản thân (-self/-selves) khi Chủ ngữ và Tân ngữ là cùng 1 đối tượng.',
    studentQuickTip:
      'Trước danh từ chọn tính từ sở hữu (his/their); cuối câu đứng sau "by" nhấn mạnh tự làm chọn đại từ phản thân (-self).',
    studentActionKind: 'self_practice_drill',
  },
  rc_p6_sentence_insert: {
    weaknessTitle: 'Part 6 · Chọn sai câu điền theo mạch đoạn văn',
    recommendedDrillTitle: 'Drill vá lỗi: Part 6 – Điền câu theo ngữ cảnh',
    recommendedDrillType:
      'Làm 2 đoạn Part 6 (8 câu), tập trung đọc kỹ 1 câu trước và 1 câu sau chỗ trống để bắt từ nối đại từ (this, they, however)',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Hướng dẫn học sinh khoanh tròn các từ quy chiếu (this, these, such, however) ở câu sau chỗ trống để tìm câu nối khớp mạch.',
    studentQuickTip:
      'Luôn đọc cả câu TRƯỚC lẫn câu SAU chỗ trống; chú ý các từ nối như this, they, also, however để ghép mạch.',
    studentActionKind: 'self_practice_drill',
  },

  // 4. Reading – Vocab (Part 5–7)
  rc_vocab_polysemy: {
    weaknessTitle: 'Từ đa nghĩa TOEIC (Ép nghĩa phổ thông)',
    recommendedDrillTitle: 'Drill vá lỗi: Từ đa nghĩa công sở TOEIC',
    recommendedDrillType:
      'Ôn ngay bộ Flashcard SRS chiều Việt + Ảnh → Anh (15 từ) và làm 8 câu Part 5 chuyên bẫy từ đa nghĩa',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Mở mục Từ vựng SRS kiểm tra miệng 5 phút đầu giờ (chiều Việt → Anh) các từ đa nghĩa vừa sai và gắn ảnh/GIF minh họa.',
    studentQuickTip:
      'Gặp từ quen (address, reserve, account, board...) trong ngữ cảnh công sở, hãy nhớ nghĩa TOEIC thay vì nghĩa phổ thông ở trường.',
    studentActionKind: 'open_vocab_srs',
  },
  rc_vocab_context: {
    weaknessTitle: 'Thiếu vốn từ vựng ngữ cảnh & Collocation',
    recommendedDrillTitle: 'Drill vá lỗi: Từ vựng ngữ cảnh & Collocation',
    recommendedDrillType:
      'Ôn Flashcard SRS 10 phút + chơi 1 ván Thiên thạch (Gravity) hoặc Ghép thẻ (Match) để khắc sâu cụm từ cố định',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Duyệt các từ học sinh đề xuất trong tab Chờ duyệt từ HS và giao thêm nhóm từ cùng chủ đề từ Kho Từ vựng chung.',
    studentQuickTip:
      'Học từ theo cả cụm collocation (VD: meet a deadline, file a complaint) và ôn đều bằng Flashcard + Game mỗi ngày 5 phút.',
    studentActionKind: 'open_vocab_game',
  },

  // 5. Reading – Comprehension (Part 7)
  rc_p7_guessing: {
    weaknessTitle: 'Part 7 · Đoán bừa / Suy diễn theo từ quen',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Đối chiếu bằng chứng trực tiếp',
    recommendedDrillType:
      'Làm 2 đoạn Part 7 (6 câu) với kỷ luật bắt buộc chỉ chọn đáp án khi chỉ đúng được 1 câu bằng chứng trong bài',
    suggestedTimeMinutes: 10,
    teacherActionHint:
      'Dùng màn hình Split-Screen + Evidence Highlight để yêu cầu học sinh đọc to câu bằng chứng ở cột trái trước khi chốt đáp án.',
    studentQuickTip:
      'Không suy diễn theo kiến thức ngoài đời — mọi đáp án đúng Part 7 đều có đúng 1 câu bằng chứng nằm trực tiếp trong đoạn văn.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p7_paraphrase: {
    weaknessTitle: 'Part 7 · Chưa nhận diện nhanh bẫy Paraphrasing',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Săn cặp từ Paraphrase',
    recommendedDrillType:
      'Làm 2 đoạn Part 7 (6 câu) và ghi chú lại các cặp từ đồng nghĩa giữa đoạn văn và đáp án đúng',
    suggestedTimeMinutes: 10,
    teacherActionHint:
      'Bôi đen lưu các cặp từ paraphrase đắt giá (VD: complimentary = free of charge) ngay từ phần giải thích sang Kho SRS.',
    studentQuickTip:
      'Đáp án dùng lại y hệt chữ trong bài hay là bẫy đánh tráo ý; hãy tìm phương án diễn đạt lại bằng từ đồng nghĩa.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p7_not_question: {
    weaknessTitle: 'Part 7 · Mất nhiều thời gian ở câu phủ định (NOT / TRUE)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Chiến thuật câu hỏi NOT',
    recommendedDrillType:
      'Làm 5 câu Part 7 dạng NOT/TRUE, luyện kỹ năng quét từ khóa danh từ riêng/con số để loại nhanh 3 đáp án có nhắc trong bài',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Hướng dẫn học sinh khoanh chữ NOT thật to và dùng phương pháp quét danh sách liệt kê (bullet points / dấu phẩy) để gạch 3 ý đúng.',
    studentQuickTip:
      'Với câu hỏi NOT, tìm đoạn liệt kê có dấu phẩy hoặc gạch đầu dòng trong bài — 3 đáp án sai thường nằm gọn ở đó.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p7_synonym: {
    weaknessTitle: 'Part 7 · Chọn sai từ đồng nghĩa ngữ cảnh (closest in meaning)',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Từ đồng nghĩa trong ngữ cảnh',
    recommendedDrillType:
      'Làm 5 câu "closest in meaning" bằng cách thay lần lượt 4 đáp án trực tiếp vào vị trí từ gốc trong câu văn để kiểm tra độ mượt',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Nhắc học sinh không dịch nghĩa đầu tiên nảy ra trong đầu mà bắt buộc đọc cả câu chứa từ đó trong đoạn văn.',
    studentQuickTip:
      'Đem từng đáp án A–D thế trực tiếp vào đúng câu chứa từ in đậm trong bài để xem từ nào giữ nguyên nghĩa câu.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p7_sentence_pos: {
    weaknessTitle: 'Part 7 · Chọn sai vị trí điền câu [1]–[4]',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Điền câu vị trí [1]–[4]',
    recommendedDrillType:
      'Làm 4 câu vị trí [1]–[4], tập trung phân tích đại từ/từ nối (this, these, however, in addition) trong câu cần chèn',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Chỉ cho học sinh tìm "móc nối" (danh từ đã nhắc ở câu trước hoặc từ chuyển ý) thay vì đọc lại toàn bộ bài từ đầu.',
    studentQuickTip:
      'Đọc kỹ từ nối (this, they, however, instead) trong câu cần chèn — nó luôn bám sát ý của câu đứng ngay trước vị trí đúng.',
    studentActionKind: 'self_practice_drill',
  },
  rc_p7_main_idea: {
    weaknessTitle: 'Part 7 · Xác định lệch Ý chính & Mục đích văn bản',
    recommendedDrillTitle: 'Drill vá lỗi: Part 7 – Quét nhanh Ý chính & Mục đích',
    recommendedDrillType:
      'Làm 6 câu hỏi mục đích/ý chính Part 7, ưu tiên đọc Tiêu đề (Subject/Title) và 2–3 câu đầu tiên của văn bản',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Nhắc học sinh tránh chọn đáp án chỉ là chi tiết nhỏ ở cuối đoạn khi trả lời câu hỏi purpose/mainly about.',
    studentQuickTip:
      'Đọc kỹ dòng Subject/Tiêu đề và 2 câu đầu tiên — mục đích chính của email/thông báo TOEIC luôn nằm ngay đoạn mở đầu.',
    studentActionKind: 'self_practice_drill',
  },

  // 6. IELTS Reading & Listening
  ielts_false_vs_ng: {
    weaknessTitle: 'IELTS · Nhầm FALSE/NO với NOT GIVEN',
    recommendedDrillTitle: 'Drill IELTS: Phân biệt FALSE vs NOT GIVEN',
    recommendedDrillType:
      'Luyện 6–8 câu TFNG/YNNG tập trung đối chiếu mệnh đề phủ định trái nghĩa (FALSE) với thông tin hoàn toàn vắng mặt (NOT GIVEN)',
    suggestedTimeMinutes: 10,
    teacherActionHint:
      'Yêu cầu học sinh gạch chân từ khóa hạn định (all, never, only, increase) trước khi kết luận FALSE hay NOT GIVEN.',
    studentQuickTip:
      'Nếu bài viết nói điều NGƯỢC LẠI với câu hỏi → FALSE/NO. Nếu bài viết KHÔNG NÓI GÌ về yếu tố so sánh/chi tiết đó → NOT GIVEN.',
    studentActionKind: 'self_practice_drill',
  },
  ielts_gap_spelling_plural: {
    weaknessTitle: 'IELTS · Sai chính tả / Số ít–nhiều Gap-fill',
    recommendedDrillTitle: 'Drill IELTS: Gap-fill chính tả & ngữ pháp ô trống',
    recommendedDrillType:
      'Luyện điền từ nguyên mẫu đúng chính tả, kiểm tra mạo từ a/an và đuôi số nhiều (-s/-es) trước khi xác nhận',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Nhắc học sinh dự đoán loại từ (N/V/Adj/Number) và kiểm tra xem trước chỗ trống đã có a/the/many chưa.',
    studentQuickTip:
      'Đọc kỹ câu trước và sau ô trống để chốt danh từ số ít/số nhiều, sau đó rà lại từng chữ cái vì IELTS không châm chước sai chính tả.',
    studentActionKind: 'self_practice_drill',
  },
  ielts_word_limit_exceeded: {
    weaknessTitle: 'IELTS · Vượt giới hạn số từ (Word Limit)',
    recommendedDrillTitle: 'Drill IELTS: Rút gọn đáp án đúng chuẩn Word Limit',
    recommendedDrillType:
      'Luyện gạch bỏ mạo từ/tính từ thừa để khớp quy tắc ONE WORD ONLY / NO MORE THAN TWO WORDS',
    suggestedTimeMinutes: 5,
    teacherActionHint:
      'Tập cho học sinh thói quen đọc chữ in hoa giới hạn từ trước khi đọc câu hỏi.',
    studentQuickTip:
      'Chú ý viền cảnh báo cam: khi đề ghi ONE WORD ONLY, tuyệt đối bỏ mạo từ the/a/an và chỉ giữ danh từ/động từ lõi.',
    studentActionKind: 'self_practice_drill',
  },
  ielts_matching_paraphrase: {
    weaknessTitle: 'IELTS · Bẫy Paraphrase Matching Headings/Info',
    recommendedDrillTitle: 'Drill IELTS: Matching Headings & Paraphrase',
    recommendedDrillType:
      'Luyện tìm topic sentence của mỗi đoạn văn và đối chiếu danh sách Headings bằng từ đồng nghĩa thay vì khớp từ giống nhau',
    suggestedTimeMinutes: 10,
    teacherActionHint:
      'Hướng dẫn học sinh tóm tắt 1 câu ý chính cho từng đoạn trước khi nhìn sang bảng Headings i–x.',
    studentQuickTip:
      'Đáp án Matching đúng thường dùng từ đồng nghĩa (paraphrase), tránh bẫy tiêu đề chỉ lặp lại 1 từ vựng nhỏ trong đoạn.',
    studentActionKind: 'self_practice_drill',
  },

  // 7. THPT Quốc gia 40 câu
  thpt_arrangement_flow: {
    weaknessTitle: 'THPT QG · Sắp xếp mạch hội thoại/thư/đoạn văn',
    recommendedDrillTitle: 'Drill THPT QG: Sắp xếp a–b–c–d–e theo mạch liên kết',
    recommendedDrillType:
      'Luyện bắt cặp câu mở đầu – câu đáp và các từ nối liên kết (First, In addition, However, Therefore) trong 5 câu sắp xếp',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Dạy học sinh kỹ thuật tìm câu mở đầu độc lập và ghép cặp hỏi–đáp trước khi loại đáp án nhiễu A/B/C/D.',
    studentQuickTip:
      'Tìm câu chào/giới thiệu chủ đề làm câu #1 và kiểm tra đại từ quy chiếu (this, that, they) để nối cặp câu dính liền.',
    studentActionKind: 'self_practice_drill',
  },
  thpt_clause_participle: {
    weaknessTitle: 'THPT QG · Rút gọn mệnh đề / Mệnh đề phân từ',
    recommendedDrillTitle: 'Drill THPT QG: Đọc điền mệnh đề dài & mệnh đề quan hệ',
    recommendedDrillType:
      'Luyện 5 câu đục lỗ mệnh đề hoàn chỉnh: phân biệt chủ động (V-ing) vs bị động (V3/ed), đại từ quan hệ và mạch logic',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Phân tích cấu trúc S–V của câu gốc trước chỗ trống xem thiếu chủ ngữ, thiếu động từ chia thì hay thiếu mệnh đề bổ nghĩa.',
    studentQuickTip:
      'Kiểm tra xem câu chứa chỗ trống đã có Động từ chính chia thì chưa; nếu có rồi thì chỗ trống thường là mệnh đề quan hệ hoặc rút gọn V-ing/V3.',
    studentActionKind: 'self_practice_drill',
  },
  thpt_collocation_phrasal: {
    weaknessTitle: 'THPT QG · Collocation / Cụm động từ tờ rơi',
    recommendedDrillTitle: 'Drill THPT QG: Đọc điền Tờ rơi & Thông báo (6 câu)',
    recommendedDrillType:
      'Ôn nhanh trật tự cụm danh từ (OSASCOMP), V-ing/to-V, collocation cố định và cụm động từ hay ra trong tờ rơi quảng cáo',
    suggestedTimeMinutes: 6,
    teacherActionHint:
      'Tổng hợp các cặp collocation & phrasal verb xuất hiện trong tờ rơi vào bộ Flashcard SRS cho học sinh ôn cuối ngày.',
    studentQuickTip:
      'Với bài đọc điền tờ rơi, xác định nhanh 4 dạng quen: trật tự từ, rút gọn mệnh đề, giới từ cố định và cụm động từ.',
    studentActionKind: 'open_vocab_srs',
  },
  thpt_paraphrase_underline: {
    weaknessTitle: 'THPT QG · Paraphrase câu gạch chân & đọc hiểu',
    recommendedDrillTitle: 'Drill THPT QG: Paraphrase câu gạch chân & Từ quy chiếu',
    recommendedDrillType:
      'Luyện đối chiếu từng vế câu gạch chân (S + V + điều kiện/tương phản) để chọn câu diễn đạt lại sát nghĩa nhất',
    suggestedTimeMinutes: 8,
    teacherActionHint:
      'Cho học sinh tách câu gạch chân thành 2 vế và loại các đáp án đảo ngược nghĩa hoặc thêm thông tin không có.',
    studentQuickTip:
      'Khi làm câu "closest in meaning" cho câu gạch chân, kiểm tra đủ 3 yếu tố: Chủ thể – Hành động – Quan hệ logic (nhưng/vì/nếu).',
    studentActionKind: 'self_practice_drill',
  },
  thpt_sentence_insert_roman: {
    weaknessTitle: 'THPT QG · Chèn câu vị trí [I]–[IV]',
    recommendedDrillTitle: 'Drill THPT QG: Xác định vị trí chèn câu [I]–[IV]',
    recommendedDrillType:
      'Luyện đọc câu cần chèn để tìm manh mối từ nối/đại từ (This trend, However, In contrast) và khớp mạch giữa câu trước–sau mốc [I]–[IV]',
    suggestedTimeMinutes: 7,
    teacherActionHint:
      'Hướng dẫn học sinh đọc kẹp 2 câu trước và sau từng mốc [I], [II], [III], [IV] để kiểm tra độ trôi chảy.',
    studentQuickTip:
      'Gạch chân đại từ/từ nối ngay đầu câu cần chèn (it, they, such, however) rồi ướm vào đúng chỗ mà ý trước vừa nhắc tới đối tượng đó.',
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
  if (item.part === 1) return 'lc_p1_passive_being';
  if (item.part === 2) return 'lc_p2_missed_indirect';
  if (item.part === 3 || item.part === 4) return 'lc_p34_missed_opening_8s';
  if (item.part === 7) return 'rc_p7_guessing';
  return 'rc_vocab_context';
}

export function rankStudentWeaknesses(
  errorItems: ErrorBankRecord[],
  limit = 5
): RankedWeaknessItem[] {
  const active = errorItems.filter((e) => e.status !== 'mastered');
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
      (it) => (it.last_time_spent_seconds ?? 0) > 0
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

    const weight = ERROR_TAXONOMY[grp.tag]?.severityWeight ?? 1.0;
    const baseScore =
      activeErrorCount * 20 +
      totalWrongRepeats * 8 +
      luckyGuessCount * 10 +
      recent7DaysCount * 12 +
      slowOverrunCount * 8;
    const priorityScore = Math.round(baseScore * weight);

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
      prescription: PRESCRIPTION_MAP[grp.tag],
    });
  });

  return ranked
    .sort(
      (a, b) =>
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
