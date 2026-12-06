import type {
  AssignmentFolderRecord,
  AssignmentRecord,
  QuestionRecord,
  VocabCardRecord,
  VocabLibraryRecord,
} from '../types';

export const DAY02_FOLDER_ID = 'fld-w1-day02';
export const DAY02_FOLDER_NAME = 'Tuần 1 - Day 02';

export interface Day02VocabSeedItem {
  word: string;
  part_of_speech: string;
  common_trap_meaning: string;
  toeic_meaning: string;
  example_sentence: string;
  tags: string[];
}

export const DAY02_VOCAB_ITEMS: Day02VocabSeedItem[] = [
  {
    word: 'sign up',
    part_of_speech: 'v',
    common_trap_meaning: "biển báo hướng lên trên (nhầm danh từ 'sign' là biển hiệu)",
    toeic_meaning: "đăng ký tham gia (= write one's name down / register)",
    example_sentence: 'Would you like to sign up for the company retreat?',
    tags: ['Day 02', 'ETS 2022 T1'],
  },
  {
    word: 'avoid',
    part_of_speech: 'v',
    common_trap_meaning: "khoảng trống / vô hiệu (nhầm sang từ 'void')",
    toeic_meaning: 'tránh, né tránh không dùng hoặc không làm gì',
    example_sentence: "I'm trying to avoid sugar.",
    tags: ['Day 02', 'ETS 2022 T1'],
  },
  {
    word: 'renewal',
    part_of_speech: 'n',
    common_trap_meaning: "làm mới lại (nhầm từ loại sang động từ/tính từ 'renewed')",
    toeic_meaning: 'sự gia hạn (tạp chí, hợp đồng, thẻ thành viên)',
    example_sentence:
      'To receive renewals, please be sure the appropriate box is checked on the magazine order form.',
    tags: ['Day 02', 'ETS 2022 T1'],
  },
  {
    word: 'equipment',
    part_of_speech: 'n',
    common_trap_meaning: 'máy móc nhà máy cỡ lớn (không liên tưởng đến đồ văn phòng)',
    toeic_meaning: 'trang thiết bị, dụng cụ cần thiết (máy tính, tai nghe...)',
    example_sentence:
      "Today's students work with sophisticated equipment, much of which did not exist in our early days.",
    tags: ['Day 02', 'ETS 2022 T1'],
  },
  {
    word: 'alteration',
    part_of_speech: 'n',
    common_trap_meaning: "sự thay thế người khác (nhầm với 'alternative')",
    toeic_meaning: 'sự chỉnh sửa (đặc biệt là sửa quần áo/vest cho vừa vặn)',
    example_sentence: 'By the way, any alterations needed for the suit are included in the price.',
    tags: ['Day 02', 'ETS 2022 T1'],
  },
  {
    word: 'establish',
    part_of_speech: 'v',
    common_trap_meaning: "ổn định bàn ghế (nhìn nhầm sang 'stable / table')",
    toeic_meaning: 'thành lập, sáng lập (= found / set up)',
    example_sentence:
      'JATA was originally established as a vocational school for agriculture.',
    tags: ['Day 02', 'ETS 2022 T1'],
  },
];

export const DAY01_PATCH_SCRIPTS = {
  Q22_SCRIPT:
    "W-Br: Who's doing the product demonstration this afternoon?\nM-Au: (A) That bus station is closed, sorry.\n(B) I'm leaving for New York at lunchtime.\n(C) Let me show you a few more.",
  Q12_SCRIPT:
    "M-Cn: How often do I have to submit my time sheet?\nW-Br: (A) Five sheets of paper.\n(B) You need to do it once a week.\n(C) No, I don't usually wear a watch.",
} as const;

export interface Day02AssignmentQuestionSeed {
  id: string;
  order_index: number;
  part: QuestionRecord['part'];
  group_id?: string | null;
  source_label: string;
  passage_text?: string | null;
  audio_url?: string | null;
  audio_script?: string | null;
  question_text: string;
  options: Record<string, string>;
  correct_option: string;
  explanation: string;
  evidence_sentence?: string | null;
}

export interface Day02AssignmentSeed {
  id: string;
  code: string;
  title: string;
  type: AssignmentRecord['type'];
  status: 'published';
  time_limit_minutes: number;
  max_audio_replays: number | null;
  pre_read_seconds: number | null;
  show_result_immediately: boolean;
  questions: Day02AssignmentQuestionSeed[];
}

export const DAY02_ASSIGNMENTS: Day02AssignmentSeed[] = [
  // GÓI 1: B2-01-P5-Walls (7 câu)
  {
    id: 'asg-b2-01-p5-walls',
    code: 'B2-01-P5-Walls',
    title: 'B2-01-P5-Walls · Part 5: 4 Bức tường ngữ pháp (ETS 2022 T1)',
    type: 'weakness_drill',
    status: 'published',
    time_limit_minutes: 4,
    max_audio_replays: null,
    pre_read_seconds: null,
    show_result_immediately: true,
    questions: [
      {
        id: 'q-b2-01-01',
        order_index: 1,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q107',
        question_text:
          'Because of transportation ------- due to winter weather, some conference participants may arrive late.',
        options: {
          A: 'are delayed',
          B: 'to delay',
          C: 'delays',
          D: 'had delayed',
        },
        correct_option: 'C',
        explanation:
          "Bức tường 2 (Giới từ + Cụm Danh từ): Sau giới từ 'Because of' bắt buộc là cụm danh từ → 'transportation delays' (sự chậm trễ giao thông), kết thúc trước cụm 'due to winter weather'. Cấm chọn động từ chia thì (A, D) hay to-V (B).",
      },
      {
        id: 'q-b2-01-02',
        order_index: 2,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q113',
        question_text:
          'After ------- the neighborhood, Mr. Park decided not to move his cafe to Thomasville.',
        options: {
          A: 'evaluation',
          B: 'evaluate',
          C: 'evaluating',
          D: 'evaluated',
        },
        correct_option: 'C',
        explanation:
          "Bức tường 2 (Giới từ + V-ing): Sau giới từ 'After' có tân ngữ 'the neighborhood' đứng ngay phía sau nên dùng dạng chủ động V-ing → 'evaluating' (sau khi đánh giá khu phố). Cấm chọn 'evaluated'.",
      },
      {
        id: 'q-b2-01-03',
        order_index: 3,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q106',
        question_text: 'The factory is ------- located near the train station.',
        options: {
          A: 'regularly',
          B: 'conveniently',
          C: 'brightly',
          D: 'collectively',
        },
        correct_option: 'B',
        explanation:
          "Bức tường 4 (be + Adv + V3/ed): Cụm cố định TOEIC 'be conveniently located near...' (nằm ở vị trí thuận tiện gần nhà ga).",
      },
      {
        id: 'q-b2-01-04',
        order_index: 4,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q108',
        question_text:
          'Proper maintenance of your heating equipment ensures that small issues can be fixed ------- they become big ones.',
        options: {
          A: 'as a result',
          B: 'in addition',
          C: 'although',
          D: 'before',
        },
        correct_option: 'D',
        explanation:
          "Bức tường 2 (Liên từ + S–V): Phía sau là mệnh đề 'they become big ones'. Xét nghĩa: bảo trì đúng cách đảm bảo sự cố nhỏ được sửa TRƯỚC KHI chúng trở thành sự cố lớn → 'before'.",
      },
      {
        id: 'q-b2-01-05',
        order_index: 5,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q116',
        question_text:
          'Conference attendees will share accommodations ------- they submit a special request for a single room.',
        options: {
          A: 'even',
          B: 'unless',
          C: 'similarly',
          D: 'also',
        },
        correct_option: 'B',
        explanation:
          "Bức tường 2 (Liên từ nối 2 mệnh đề): Cần một liên từ nối 2 mệnh đề 'attendees will share...' và 'they submit...'. Trong 4 phương án chỉ có (B) 'unless' (trừ khi) là liên từ.",
      },
      {
        id: 'q-b2-01-06',
        order_index: 6,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q103',
        question_text:
          'Since we had a recent rate change, expect ------- next electricity bill to be slightly lower.',
        options: {
          A: 'you',
          B: 'yours',
          C: 'yourself',
          D: 'your',
        },
        correct_option: 'D',
        explanation:
          "Đại từ sở hữu: Trước cụm danh từ 'next electricity bill' cần tính từ sở hữu → 'your'.",
      },
      {
        id: 'q-b2-01-07',
        order_index: 7,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q111',
        question_text:
          'Payments made ------- 4:00 P.M. will be processed on the following business day.',
        options: {
          A: 'later',
          B: 'after',
          C: 'than',
          D: 'often',
        },
        correct_option: 'B',
        explanation:
          "Giới từ chỉ thời gian: Trước mốc giờ '4:00 P.M.' cần giới từ → 'after 4:00 P.M.' (các khoản thanh toán thực hiện sau 4 giờ chiều).",
      },
    ],
  },

  // GÓI 2: B2-02-P7-Evidence (3 câu)
  {
    id: 'asg-b2-02-p7-evidence',
    code: 'B2-02-P7-Evidence',
    title: 'B2-02-P7-Evidence · Part 7: Đối chiếu bằng chứng (ETS 2022 T1 Q156–158)',
    type: 'weakness_drill',
    status: 'published',
    time_limit_minutes: 4,
    max_audio_replays: null,
    pre_read_seconds: null,
    show_result_immediately: true,
    questions: [
      {
        id: 'q-b2-02-01',
        order_index: 1,
        part: 7,
        group_id: 'ETS2022-T1-P7-156-158',
        source_label: 'ETS 2022 - Test 1 - Q156',
        passage_text:
          "Monorail Coming to Sudbury\n\n(4 Feb.)—Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city's commercial district to the airport. — [1] —. Funding for the system is drawn from a combination of public agencies and private investors. — [2] —. Ticket sales for the monorail will also provide a new source of revenue for the city. — [3] —. Construction is slated to begin in early June and is expected to be completed within four years. — [4] —.",
        question_text: 'What kind of business most likely is Saenger, Inc.?',
        options: {
          A: 'A construction firm',
          B: 'A real estate agency',
          C: 'A cargo-handling company',
          D: 'A financial services provider',
        },
        correct_option: 'A',
        evidence_sentence:
          "Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city's commercial district to the airport.",
        explanation:
          "Paraphrase: 'selected ... to build a monorail system' (được chọn để xây dựng hệ thống tàu điện một ray) → Saenger, Inc. là 'A construction firm' (công ty xây dựng).",
      },
      {
        id: 'q-b2-02-02',
        order_index: 2,
        part: 7,
        group_id: 'ETS2022-T1-P7-156-158',
        source_label: 'ETS 2022 - Test 1 - Q157',
        passage_text:
          "Monorail Coming to Sudbury\n\n(4 Feb.)—Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city's commercial district to the airport. — [1] —. Funding for the system is drawn from a combination of public agencies and private investors. — [2] —. Ticket sales for the monorail will also provide a new source of revenue for the city. — [3] —. Construction is slated to begin in early June and is expected to be completed within four years. — [4] —.",
        question_text: 'What is indicated about the monorail?',
        options: {
          A: 'It needs more funding from investors.',
          B: 'It will take years to finish.',
          C: 'It was proposed by airport officials.',
          D: 'It offers discounted tickets to city residents.',
        },
        correct_option: 'B',
        evidence_sentence:
          'Construction is slated to begin in early June and is expected to be completed within four years.',
        explanation:
          "Paraphrase: 'expected to be completed within four years' (dự kiến hoàn thành trong vòng 4 năm) = 'It will take years to finish'. Bẫy (A) lặp chữ 'funding / investors' nhưng bài chỉ nói vốn đến từ đâu chứ không nói thiếu vốn.",
      },
      {
        id: 'q-b2-02-03',
        order_index: 3,
        part: 7,
        group_id: 'ETS2022-T1-P7-156-158',
        source_label: 'ETS 2022 - Test 1 - Q158',
        passage_text:
          "Monorail Coming to Sudbury\n\n(4 Feb.)—Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city's commercial district to the airport. — [1] —. Funding for the system is drawn from a combination of public agencies and private investors. — [2] —. Ticket sales for the monorail will also provide a new source of revenue for the city. — [3] —. Construction is slated to begin in early June and is expected to be completed within four years. — [4] —.",
        question_text:
          'In which of the positions marked [1], [2], [3], and [4] does the following sentence best belong?\n"Along the way, the line will stop at nine stations."',
        options: {
          A: '[1]',
          B: '[2]',
          C: '[3]',
          D: '[4]',
        },
        correct_option: 'A',
        evidence_sentence:
          "Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city's commercial district to the airport.",
        explanation:
          "Cụm 'Along the way' (dọc theo tuyến đường) nối trực tiếp với câu ngay trước [1] đang mô tả lộ trình nối từ khu thương mại tới sân bay. Các vị trí [2], [3], [4] đều đã chuyển sang chủ đề vốn, doanh thu và tiến độ.",
      },
    ],
  },

  // GÓI 3: B2-03-P2-RealETS (6 câu)
  {
    id: 'asg-b2-03-p2-realets',
    code: 'B2-03-P2-RealETS',
    title: 'B2-03-P2-RealETS · Part 2: Bẫy lặp từ, Cận âm & Gián tiếp (ETS 2022 T1)',
    type: 'weakness_drill',
    status: 'published',
    time_limit_minutes: 5,
    max_audio_replays: 1,
    pre_read_seconds: null,
    show_result_immediately: true,
    questions: [
      {
        id: 'q-b2-03-01',
        order_index: 1,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q19',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'C',
        audio_url: null,
        audio_script:
          "M-Au: Could you check to see if that monitor is plugged in?\nM-Cn: (A) I didn't send them yet.\n(B) A longer power cord.\n(C) Do you want me to check them all?",
        explanation:
          "Câu nhờ vả 'Could you check...?' → (C) đáp lại gián tiếp bằng cách hỏi lại xác nhận phạm vi thực hiện ('Bạn có muốn tôi kiểm tra tất cả chúng không?'). Bẫy (B) liên tưởng chủ đề 'plugged in' ↔ 'power cord'.",
      },
      {
        id: 'q-b2-03-02',
        order_index: 2,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q23',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'A',
        audio_url: null,
        audio_script:
          "M-Cn: Your presentation's being reviewed at today's managers' meeting.\nW-Br: (A) I didn't have much time to complete it.\n(B) Next slide, please.\n(C) That movie had great reviews.",
        explanation:
          "Câu trần thuật thông báo bài thuyết trình sắp được xem xét → (A) phản hồi tự nhiên ('Tôi không có nhiều thời gian để hoàn thiện nó'). Bẫy (B) liên tưởng 'presentation' ↔ 'slide', bẫy (C) lặp gốc từ 'reviewed' ↔ 'reviews'.",
      },
      {
        id: 'q-b2-03-03',
        order_index: 3,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q24',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'B',
        audio_url: null,
        audio_script:
          "W-Br: Don't you carry these shoes in red?\nM-Au: (A) I'll lift from this end.\n(B) There's a new shipment coming tomorrow.\n(C) I have time to read it now.",
        explanation:
          "Câu hỏi phủ định ('carry' ở cửa hàng = có bán/có sẵn mẫu) → (B) trả lời gián tiếp báo hết hàng hôm nay, ngày mai có lô hàng mới về. Bẫy (A) nhầm nghĩa 'carry' = 'lift' (nhấc/bê), bẫy (C) đồng âm 'red' ↔ 'read'.",
      },
      {
        id: 'q-b2-03-04',
        order_index: 4,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q25',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'C',
        audio_url: null,
        audio_script:
          "W-Am: Would you like to have lunch with the clients?\nM-Cn: (A) About a three-hour flight.\n(B) The first stage of the project.\n(C) Sure, we can go to the café downstairs.",
        explanation:
          "Lời mời 'Would you like...' (KHÔNG có 'or') → (C) đồng ý kèm gợi ý địa điểm ăn trưa. Bẫy (A) cận âm 'clients' ↔ 'flight'.",
      },
      {
        id: 'q-b2-03-05',
        order_index: 5,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q26',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'C',
        audio_url: null,
        audio_script:
          "M-Au: How about hiring an event planner to organize the holiday party?\nW-Br: (A) I think it's on the lower shelf.\n(B) Sure, I'd love to attend.\n(C) There's not much money in the budget.",
        explanation:
          "Câu đề xuất 'How about hiring...?' → (C) từ chối gián tiếp bằng lý do ngân sách không còn nhiều tiền. Bẫy (B) 'Sure, I'd love to attend' là bẫy liên tưởng 'party' ↔ 'attend' (người nói đang bàn thuê người tổ chức chứ không phải mời dự tiệc).",
      },
      {
        id: 'q-b2-03-06',
        order_index: 6,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q28',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'A',
        audio_url: null,
        audio_script:
          "W-Am: David trained the interns to use the company database, didn't he?\nM-Cn: (A) Actually, it was Hillary.\n(B) An internal audit.\n(C) He's good company.",
        explanation:
          "Câu hỏi đuôi xác nhận thông tin ('didn't he?') → (A) đính chính bằng từ đảo chiều 'Actually, it was Hillary'. Bẫy (B) cận âm 'interns' ↔ 'internal', bẫy (C) lặp từ khác nghĩa 'company' (công ty vs bạn đồng hành).",
      },
    ],
  },

  // GÓI 4: B2-04-P3-8sLock (6 câu)
  {
    id: 'asg-b2-04-p3-8slock',
    code: 'B2-04-P3-8sLock',
    title: 'B2-04-P3-8sLock · Part 3: Đọc trước 8s & Paraphrase (ETS 2022 T1 Q38–43)',
    type: 'weakness_drill',
    status: 'published',
    time_limit_minutes: 6,
    max_audio_replays: 1,
    pre_read_seconds: 12,
    show_result_immediately: true,
    questions: [
      {
        id: 'q-b2-04-01',
        order_index: 1,
        part: 3,
        group_id: 'ETS2022-T1-P3-38-40',
        source_label: 'ETS 2022 - Test 1 - Q38',
        audio_url: null,
        audio_script:
          "M-Cn: Welcome to Business Suit Outlet. How can I help you?\nW-Br: Hello. I'm interviewing for a job next week, and I wanted to buy a new suit.\nM-Cn: Congratulations! Do you have anything particular in mind?\nW-Br: Well, there's one in your display window that looks nice. But I don't really like the color...\nM-Cn: That one only comes in black. But we do have suits in other colors that are fashionable and appropriate for business.\nW-Br: OK. I can only spend 150 dollars, and I'd like a style similar to the one in the window.\nM-Cn: Let me show you some suits in that price range. By the way, any alterations needed for the suit are included in the price.",
        question_text: 'What does the woman need a suit for?',
        options: {
          A: 'A job interview',
          B: 'A fashion show',
          C: 'A family celebration',
          D: 'A television appearance',
        },
        correct_option: 'A',
        evidence_sentence:
          "Hello. I'm interviewing for a job next week, and I wanted to buy a new suit.",
        explanation:
          "Thông tin nằm ngay đầu băng (25% đầu): 'I'm interviewing for a job next week' = 'A job interview'.",
      },
      {
        id: 'q-b2-04-02',
        order_index: 2,
        part: 3,
        group_id: 'ETS2022-T1-P3-38-40',
        source_label: 'ETS 2022 - Test 1 - Q39',
        audio_url: null,
        audio_script:
          "M-Cn: Welcome to Business Suit Outlet. How can I help you?\nW-Br: Hello. I'm interviewing for a job next week, and I wanted to buy a new suit.\nM-Cn: Congratulations! Do you have anything particular in mind?\nW-Br: Well, there's one in your display window that looks nice. But I don't really like the color...\nM-Cn: That one only comes in black. But we do have suits in other colors that are fashionable and appropriate for business.\nW-Br: OK. I can only spend 150 dollars, and I'd like a style similar to the one in the window.\nM-Cn: Let me show you some suits in that price range. By the way, any alterations needed for the suit are included in the price.",
        question_text: 'What does the woman dislike about a suit on display?',
        options: {
          A: 'The fabric',
          B: 'The price',
          C: 'The style',
          D: 'The color',
        },
        correct_option: 'D',
        evidence_sentence:
          "Well, there's one in your display window that looks nice. But I don't really like the color...",
        explanation:
          "Bẫy đảo chiều nhẹ sau chữ 'But': bộ vest trên tủ kính trông đẹp, NHƯNG cô ấy không thích màu sắc ('don't really like the color').",
      },
      {
        id: 'q-b2-04-03',
        order_index: 3,
        part: 3,
        group_id: 'ETS2022-T1-P3-38-40',
        source_label: 'ETS 2022 - Test 1 - Q40',
        audio_url: null,
        audio_script:
          "M-Cn: Welcome to Business Suit Outlet. How can I help you?\nW-Br: Hello. I'm interviewing for a job next week, and I wanted to buy a new suit.\nM-Cn: Congratulations! Do you have anything particular in mind?\nW-Br: Well, there's one in your display window that looks nice. But I don't really like the color...\nM-Cn: That one only comes in black. But we do have suits in other colors that are fashionable and appropriate for business.\nW-Br: OK. I can only spend 150 dollars, and I'd like a style similar to the one in the window.\nM-Cn: Let me show you some suits in that price range. By the way, any alterations needed for the suit are included in the price.",
        question_text: 'What does the man say that the price includes?',
        options: {
          A: 'Some accessories',
          B: 'Alterations',
          C: 'Sales tax',
          D: 'Delivery',
        },
        correct_option: 'B',
        evidence_sentence:
          'By the way, any alterations needed for the suit are included in the price.',
        explanation:
          "Thông tin nằm ở câu cuối đoạn băng: 'any alterations needed for the suit are included in the price' (mọi chỉnh sửa quần áo đều đã tính trong giá).",
      },
      {
        id: 'q-b2-04-04',
        order_index: 4,
        part: 3,
        group_id: 'ETS2022-T1-P3-41-43',
        source_label: 'ETS 2022 - Test 1 - Q41',
        audio_url: null,
        audio_script:
          "W-Br: Ellenville Public Library. How can I help you?\nM-Cn: Hi, I'm calling from the company Grover and James. We're interested in filming a scene for a movie in the lobby of the library. Its historic architecture is just what we're looking for.\nW-Br: Well... we actually had a film shoot in our library last year. And the thing is... they said it would take one day and it ended up taking three. I'm concerned that will happen again.\nM-Cn: I understand, but this is a very short scene.\nW-Br: Well, we have a board meeting here next week. I could give you ten minutes at the beginning to give us the details.",
        question_text: 'What kind of a business does the man most likely work for?',
        options: {
          A: 'A legal consulting firm',
          B: 'An architecture firm',
          C: 'A film production company',
          D: 'A book publishing company',
        },
        correct_option: 'C',
        evidence_sentence:
          "We're interested in filming a scene for a movie in the lobby of the library.",
        explanation:
          "Thông tin đầu băng: người nam muốn quay cảnh phim ('filming a scene for a movie') → 'A film production company'. Cẩn thận bẫy từ nguyên văn (B) lặp chữ 'architecture'.",
      },
      {
        id: 'q-b2-04-05',
        order_index: 5,
        part: 3,
        group_id: 'ETS2022-T1-P3-41-43',
        source_label: 'ETS 2022 - Test 1 - Q42',
        audio_url: null,
        audio_script:
          "W-Br: Ellenville Public Library. How can I help you?\nM-Cn: Hi, I'm calling from the company Grover and James. We're interested in filming a scene for a movie in the lobby of the library. Its historic architecture is just what we're looking for.\nW-Br: Well... we actually had a film shoot in our library last year. And the thing is... they said it would take one day and it ended up taking three. I'm concerned that will happen again.\nM-Cn: I understand, but this is a very short scene.\nW-Br: Well, we have a board meeting here next week. I could give you ten minutes at the beginning to give us the details.",
        question_text: 'What does the woman say she is concerned about?',
        options: {
          A: 'The length of a project',
          B: 'The cost of an order',
          C: 'The opinion of the public',
          D: 'The skills of some workers',
        },
        correct_option: 'A',
        evidence_sentence:
          "And the thing is... they said it would take one day and it ended up taking three. I'm concerned that will happen again.",
        explanation:
          "Paraphrase: năm ngoái nói quay 1 ngày nhưng kéo dài thành 3 ngày → lo ngại về thời lượng/độ dài dự án ('The length of a project').",
      },
      {
        id: 'q-b2-04-06',
        order_index: 6,
        part: 3,
        group_id: 'ETS2022-T1-P3-41-43',
        source_label: 'ETS 2022 - Test 1 - Q43',
        audio_url: null,
        audio_script:
          "W-Br: Ellenville Public Library. How can I help you?\nM-Cn: Hi, I'm calling from the company Grover and James. We're interested in filming a scene for a movie in the lobby of the library. Its historic architecture is just what we're looking for.\nW-Br: Well... we actually had a film shoot in our library last year. And the thing is... they said it would take one day and it ended up taking three. I'm concerned that will happen again.\nM-Cn: I understand, but this is a very short scene.\nW-Br: Well, we have a board meeting here next week. I could give you ten minutes at the beginning to give us the details.",
        question_text: 'What does the woman agree to let the man do?',
        options: {
          A: 'Submit an application',
          B: 'Speak at a meeting',
          C: 'Review some books',
          D: 'Measure a space',
        },
        correct_option: 'B',
        evidence_sentence:
          'Well, we have a board meeting here next week. I could give you ten minutes at the beginning to give us the details.',
        explanation:
          "Paraphrase ở câu cuối băng: cho 10 phút đầu cuộc họp hội đồng để trình bày chi tiết ('give you ten minutes ... to give us the details') = 'Speak at a meeting'.",
      },
    ],
  },

  // GÓI 5: B2-05-MiniTest-Exit (10 câu)
  {
    id: 'asg-b2-05-minitest-exit',
    code: 'B2-05-MiniTest-Exit',
    title: 'B2-05-MiniTest-Exit · Mini-Test chốt Buổi 2 (ETS 2022 T1 – 10 câu)',
    type: 'mini_test',
    status: 'published',
    time_limit_minutes: 7,
    max_audio_replays: 1,
    pre_read_seconds: null,
    show_result_immediately: true,
    questions: [
      {
        id: 'q-b2-05-01',
        order_index: 1,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q27',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'A',
        audio_url: null,
        audio_script:
          "M-Cn: Isn't that carmaker planning to start exporting electric cars?\nW-Am: (A) Yes, I've heard that's the plan.\n(B) A ticket to next year's car show.\n(C) Congratulations on your promotion!",
        explanation:
          "Câu hỏi phủ định xác nhận thông tin ('Isn't that carmaker planning...?') → (A) xác nhận đúng kế hoạch. Bẫy (B) lặp từ 'car/cars'.",
      },
      {
        id: 'q-b2-05-02',
        order_index: 2,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q30',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'B',
        audio_url: null,
        audio_script:
          "W-Am: Have you arranged a ride to take us to the convention center, or should I?\nM-Au: (A) Unfortunately, there isn't an extra bag.\n(B) I don't have the phone number for the taxi service.\n(C) We've accepted credit cards before.",
        explanation:
          "Câu hỏi lựa chọn có 'or' ('Have you arranged a ride..., or should I?') → (B) trả lời gián tiếp rằng mình chưa đặt được vì không có số hãng taxi (tức nhờ người kia đặt giúp).",
      },
      {
        id: 'q-b2-05-03',
        order_index: 3,
        part: 2,
        source_label: 'ETS 2022 - Test 1 - Q31',
        question_text: 'Listen to the question and choose the best response.',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_option: 'C',
        audio_url: null,
        audio_script:
          "M-Cn: These purchases should have been entered on your expense report.\nW-Br: (A) No thanks, I don't need anything from the store.\n(B) The entrance is on Thirty-First Street.\n(C) I thought I had until Friday to do that.",
        explanation:
          "Câu trần thuật nhắc nhở lẽ ra đã phải nhập chi phí vào báo cáo → (C) giải thích lý do chưa nhập ('Tôi tưởng mình có hạn đến tận thứ Sáu'). Bẫy (A) liên tưởng 'purchases' ↔ 'store', bẫy (B) cận âm/cùng gốc 'entered' ↔ 'entrance'.",
      },
      {
        id: 'q-b2-05-04',
        order_index: 4,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q102',
        question_text: 'Income levels are rising in the ------- and surrounding areas.',
        options: { A: 'family', B: 'world', C: 'company', D: 'city' },
        correct_option: 'D',
        explanation:
          "Từ vựng ngữ cảnh: 'in the city and surrounding areas' (trong thành phố và các khu vực lân cận).",
      },
      {
        id: 'q-b2-05-05',
        order_index: 5,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q104',
        question_text:
          'Hotel guests have a lovely view of the ocean ------- the south-facing windows.',
        options: { A: 'up', B: 'except', C: 'onto', D: 'through' },
        correct_option: 'D',
        explanation:
          "Giới từ ngữ cảnh: ngắm khung cảnh đại dương QUA những khung cửa sổ hướng nam → 'through the south-facing windows'.",
      },
      {
        id: 'q-b2-05-06',
        order_index: 6,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q110',
        question_text:
          'The Copley Corporation is frequently ------- as a company that employs workers from all over the world.',
        options: {
          A: 'recognized',
          B: 'permitted',
          C: 'prepared',
          D: 'controlled',
        },
        correct_option: 'A',
        explanation:
          "Collocation TOEIC: 'be recognized as...' (được công nhận/biết đến là một công ty tuyển nhân viên từ khắp thế giới).",
      },
      {
        id: 'q-b2-05-07',
        order_index: 7,
        part: 7,
        group_id: 'ETS2022-T1-P7-168-171',
        source_label: 'ETS 2022 - Test 1 - Q168',
        passage_text:
          "March 29\n\nDr. Maritza Geerlings\nPoseidonstraat 392\nParamaribo\nSuriname\n\nDear Dr. Geerlings,\n\nI am writing to thank you for your years of service on the faculty of the Jamaican Agricultural Training Academy (JATA) and to let you know about some exciting developments. As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management. Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today's students work with sophisticated equipment, much of which did not exist in our early days.\n\nTo reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology. As a result, a new institutional logo will be adopted. All students and faculty members, both current and former, are invited to participate in a logo design contest. Information about the contest will be forthcoming.\n\nThe renaming ceremony and the introduction of the new logo will take place at 11 A.M. on 1 June, the twentieth anniversary of the institution. We hope you will be able to join us.\n\nSincerely,\nAudley Bartlett\nVice President for Academic Affairs,\nJamaican Agricultural Training Academy",
        question_text: 'What is one purpose of the letter?',
        options: {
          A: 'To announce a name change',
          B: 'To honor distinguished alumni',
          C: 'To suggest revisions to a curriculum',
          D: "To list an individual's accomplishments",
        },
        correct_option: 'A',
        evidence_sentence:
          'To reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology.',
        explanation:
          "Paraphrase: 'approved a proposal ... to rename the institution' = 'To announce a name change' (thông báo đổi tên trường).",
      },
      {
        id: 'q-b2-05-08',
        order_index: 8,
        part: 7,
        group_id: 'ETS2022-T1-P7-168-171',
        source_label: 'ETS 2022 - Test 1 - Q169',
        passage_text:
          "March 29\n\nDr. Maritza Geerlings\nPoseidonstraat 392\nParamaribo\nSuriname\n\nDear Dr. Geerlings,\n\nI am writing to thank you for your years of service on the faculty of the Jamaican Agricultural Training Academy (JATA) and to let you know about some exciting developments. As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management. Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today's students work with sophisticated equipment, much of which did not exist in our early days.\n\nTo reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology. As a result, a new institutional logo will be adopted. All students and faculty members, both current and former, are invited to participate in a logo design contest. Information about the contest will be forthcoming.\n\nThe renaming ceremony and the introduction of the new logo will take place at 11 A.M. on 1 June, the twentieth anniversary of the institution. We hope you will be able to join us.\n\nSincerely,\nAudley Bartlett\nVice President for Academic Affairs,\nJamaican Agricultural Training Academy",
        question_text:
          'The word "established" in paragraph 1, line 3, is closest in meaning to',
        options: {
          A: 'affected',
          B: 'founded',
          C: 'confirmed',
          D: 'settled',
        },
        correct_option: 'B',
        evidence_sentence:
          'As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management.',
        explanation:
          "Từ đồng nghĩa ngữ cảnh: 'originally established as a vocational school' (ban đầu được thành lập như một trường dạy nghề) → 'established' = 'founded' (thành lập).",
      },
      {
        id: 'q-b2-05-09',
        order_index: 9,
        part: 7,
        group_id: 'ETS2022-T1-P7-168-171',
        source_label: 'ETS 2022 - Test 1 - Q170',
        passage_text:
          "March 29\n\nDr. Maritza Geerlings\nPoseidonstraat 392\nParamaribo\nSuriname\n\nDear Dr. Geerlings,\n\nI am writing to thank you for your years of service on the faculty of the Jamaican Agricultural Training Academy (JATA) and to let you know about some exciting developments. As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management. Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today's students work with sophisticated equipment, much of which did not exist in our early days.\n\nTo reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology. As a result, a new institutional logo will be adopted. All students and faculty members, both current and former, are invited to participate in a logo design contest. Information about the contest will be forthcoming.\n\nThe renaming ceremony and the introduction of the new logo will take place at 11 A.M. on 1 June, the twentieth anniversary of the institution. We hope you will be able to join us.\n\nSincerely,\nAudley Bartlett\nVice President for Academic Affairs,\nJamaican Agricultural Training Academy",
        question_text: 'What is suggested about Dr. Geerlings?',
        options: {
          A: "She plans to attend JATA's anniversary celebration.",
          B: 'She has taught courses in cybersecurity.',
          C: "She can take part in JATA's logo design contest.",
          D: "She served on JATA's Board of Trustees.",
        },
        correct_option: 'C',
        evidence_sentence:
          'All students and faculty members, both current and former, are invited to participate in a logo design contest.',
        explanation:
          "Suy luận từ 2 chi tiết: (1) Dr. Geerlings là giảng viên của trường ('years of service on the faculty'), (2) 'All students and faculty members, both current and former, are invited to participate in a logo design contest' → cô ấy có thể tham gia cuộc thi thiết kế logo ('take part in' = 'participate in').",
      },
      {
        id: 'q-b2-05-10',
        order_index: 10,
        part: 7,
        group_id: 'ETS2022-T1-P7-168-171',
        source_label: 'ETS 2022 - Test 1 - Q171',
        passage_text:
          "March 29\n\nDr. Maritza Geerlings\nPoseidonstraat 392\nParamaribo\nSuriname\n\nDear Dr. Geerlings,\n\nI am writing to thank you for your years of service on the faculty of the Jamaican Agricultural Training Academy (JATA) and to let you know about some exciting developments. As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management. Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today's students work with sophisticated equipment, much of which did not exist in our early days.\n\nTo reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology. As a result, a new institutional logo will be adopted. All students and faculty members, both current and former, are invited to participate in a logo design contest. Information about the contest will be forthcoming.\n\nThe renaming ceremony and the introduction of the new logo will take place at 11 A.M. on 1 June, the twentieth anniversary of the institution. We hope you will be able to join us.\n\nSincerely,\nAudley Bartlett\nVice President for Academic Affairs,\nJamaican Agricultural Training Academy",
        question_text: 'What is NOT indicated about JATA in the letter?',
        options: {
          A: 'Its professors live on campus.',
          B: 'Its students have access to modern equipment.',
          C: 'It will be twenty years old on June 1.',
          D: 'It is attended by international students.',
        },
        correct_option: 'A',
        evidence_sentence:
          "Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today's students work with sophisticated equipment, much of which did not exist in our early days.",
        explanation:
          "Câu hỏi NOT: Loại (B) vì có 'sophisticated equipment', loại (C) vì có '1 June, the twentieth anniversary', loại (D) vì có 'students from across the Americas and Europe'. Chi tiết không hề được nhắc đến là (A) giáo sư sống trong khuôn viên trường.",
      },
    ],
  },

  // GÓI 6: HW2-01-Mixed-ETS (9 câu)
  {
    id: 'asg-hw2-01-mixed-ets',
    code: 'HW2-01-Mixed-ETS',
    title: 'HW2-01-Mixed-ETS · BTVN: Part 5 Từ vựng + Part 3 Đọc trước 10s (ETS 2022 T1)',
    type: 'micro_homework',
    status: 'published',
    time_limit_minutes: 9,
    max_audio_replays: 1,
    pre_read_seconds: 10,
    show_result_immediately: true,
    questions: [
      {
        id: 'q-hw2-01-01',
        order_index: 1,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q112',
        question_text:
          'Greenfiddle Water Treatment hires engineers who have ------- mathematics skills.',
        options: {
          A: 'adjusted',
          B: 'advanced',
          C: 'eager',
          D: 'faithful',
        },
        correct_option: 'B',
        explanation:
          "Collocation TOEIC: 'advanced mathematics skills' (kỹ năng toán học nâng cao).",
      },
      {
        id: 'q-hw2-01-02',
        order_index: 2,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q118',
        question_text:
          'Donations to the Natusi Wildlife Reserve rise when consumers feel ------- about the economy.',
        options: {
          A: 'careful',
          B: 'helpful',
          C: 'confident',
          D: 'durable',
        },
        correct_option: 'C',
        explanation:
          "Từ vựng ngữ cảnh: 'feel confident about the economy' (cảm thấy tự tin/lạc quan về nền kinh tế) nên đóng góp cho quỹ tăng lên.",
      },
      {
        id: 'q-hw2-01-03',
        order_index: 3,
        part: 5,
        source_label: 'ETS 2022 - Test 1 - Q128',
        question_text:
          "Mr. Tanaka's team worked ------- for months to secure a lucrative government contract.",
        options: {
          A: 'readily',
          B: 'diligently',
          C: 'curiously',
          D: 'extremely',
        },
        correct_option: 'B',
        explanation:
          "Collocation trạng từ: 'work diligently' (làm việc chăm chỉ, miệt mài trong nhiều tháng để giành hợp đồng chính phủ).",
      },
      {
        id: 'q-hw2-01-04',
        order_index: 4,
        part: 3,
        group_id: 'ETS2022-T1-P3-44-46',
        source_label: 'ETS 2022 - Test 1 - Q44',
        audio_url: null,
        audio_script:
          "M-Au: Excuse me, I'm looking for Axel Schmidt's painting titled The Tulips.\nW-Am: Unfortunately, his paintings aren't on display. But it's just temporary—we're putting new flooring in that gallery. If you come back in a couple of weeks, the floors will be done, and you can see all of Schmidt's artwork.\nM-Au: Oh, that's too bad. I really wanted to see that painting.\nW-Am: I'm sorry about that. But we sell items featuring that painting in the gift shop. You could buy a souvenir so you could enjoy The Tulips every day!",
        question_text: 'Who most likely is Axel Schmidt?',
        options: {
          A: 'A store manager',
          B: 'A construction worker',
          C: 'A journalist',
          D: 'An artist',
        },
        correct_option: 'D',
        evidence_sentence:
          "Excuse me, I'm looking for Axel Schmidt's painting titled The Tulips.",
        explanation:
          "Thông tin đầu băng: người nam hỏi bức tranh ('painting titled The Tulips') của Axel Schmidt → ông ấy là họa sĩ ('An artist').",
      },
      {
        id: 'q-hw2-01-05',
        order_index: 5,
        part: 3,
        group_id: 'ETS2022-T1-P3-44-46',
        source_label: 'ETS 2022 - Test 1 - Q45',
        audio_url: null,
        audio_script:
          "M-Au: Excuse me, I'm looking for Axel Schmidt's painting titled The Tulips.\nW-Am: Unfortunately, his paintings aren't on display. But it's just temporary—we're putting new flooring in that gallery. If you come back in a couple of weeks, the floors will be done, and you can see all of Schmidt's artwork.\nM-Au: Oh, that's too bad. I really wanted to see that painting.\nW-Am: I'm sorry about that. But we sell items featuring that painting in the gift shop. You could buy a souvenir so you could enjoy The Tulips every day!",
        question_text: 'What renovation does the woman mention?',
        options: {
          A: 'Some walls are being painted.',
          B: 'Some floors are being replaced.',
          C: 'Some windows are being installed.',
          D: 'Some light fixtures are being repaired.',
        },
        correct_option: 'B',
        evidence_sentence:
          "But it's just temporary—we're putting new flooring in that gallery.",
        explanation:
          "Paraphrase: 'we're putting new flooring' = 'Some floors are being replaced' (đang thay sàn mới).",
      },
      {
        id: 'q-hw2-01-06',
        order_index: 6,
        part: 3,
        group_id: 'ETS2022-T1-P3-44-46',
        source_label: 'ETS 2022 - Test 1 - Q46',
        audio_url: null,
        audio_script:
          "M-Au: Excuse me, I'm looking for Axel Schmidt's painting titled The Tulips.\nW-Am: Unfortunately, his paintings aren't on display. But it's just temporary—we're putting new flooring in that gallery. If you come back in a couple of weeks, the floors will be done, and you can see all of Schmidt's artwork.\nM-Au: Oh, that's too bad. I really wanted to see that painting.\nW-Am: I'm sorry about that. But we sell items featuring that painting in the gift shop. You could buy a souvenir so you could enjoy The Tulips every day!",
        question_text: 'What does the woman encourage the man to do?',
        options: {
          A: 'Visit a gift shop',
          B: 'Send a package',
          C: 'Wait for a bus',
          D: 'Take a photograph',
        },
        correct_option: 'A',
        evidence_sentence:
          'But we sell items featuring that painting in the gift shop. You could buy a souvenir so you could enjoy The Tulips every day!',
        explanation:
          "Thông tin cuối băng: gợi ý mua đồ lưu niệm có in bức tranh đó ở cửa hàng quà tặng → 'Visit a gift shop' (ôn luôn từ 'feature' = có/in hình đặc trưng).",
      },
      {
        id: 'q-hw2-01-07',
        order_index: 7,
        part: 3,
        group_id: 'ETS2022-T1-P3-56-58',
        source_label: 'ETS 2022 - Test 1 - Q56',
        audio_url: null,
        audio_script:
          "M-Au: I have a question about a customer's prescription—he's... oh, I'm sorry. I see you're busy.\nW-Am: I don't have much to do.\nM-Au: His doctor prescribed a 30-day supply of this allergy medication, but I noticed we only have enough on the shelf for fifteen days.\nW-Am: Our weekly delivery arrives early tomorrow morning. Go ahead and give him the fifteen, and ask him to please come back for the rest. It's allergy season, so we're selling a lot of that medicine.\nM-Au: Then maybe we should increase the number of bottles in our next order from the distributor.",
        question_text:
          'What does the woman imply when she says, "I don\'t have much to do"?',
        options: {
          A: 'She has time to help.',
          B: 'She plans to leave work early.',
          C: 'Her computer is not working.',
          D: 'She has not received an assignment.',
        },
        correct_option: 'A',
        evidence_sentence:
          "I have a question about a customer's prescription—he's... oh, I'm sorry. I see you're busy. I don't have much to do.",
        explanation:
          "Câu hỏi ngụ ý (Implied Meaning): Người nam xin lỗi vì tưởng cô ấy đang bận ('I see you're busy'), cô ấy đáp 'Tôi không có nhiều việc lắm đâu' để ngụ ý rằng cô ấy rảnh và có thể giúp ('She has time to help').",
      },
      {
        id: 'q-hw2-01-08',
        order_index: 8,
        part: 3,
        group_id: 'ETS2022-T1-P3-56-58',
        source_label: 'ETS 2022 - Test 1 - Q57',
        audio_url: null,
        audio_script:
          "M-Au: I have a question about a customer's prescription—he's... oh, I'm sorry. I see you're busy.\nW-Am: I don't have much to do.\nM-Au: His doctor prescribed a 30-day supply of this allergy medication, but I noticed we only have enough on the shelf for fifteen days.\nW-Am: Our weekly delivery arrives early tomorrow morning. Go ahead and give him the fifteen, and ask him to please come back for the rest. It's allergy season, so we're selling a lot of that medicine.\nM-Au: Then maybe we should increase the number of bottles in our next order from the distributor.",
        question_text: 'What does the man notice about some medication?',
        options: {
          A: 'It needs to be refrigerated.',
          B: 'It has expired.',
          C: 'The dosage has changed.',
          D: 'The supply is limited.',
        },
        correct_option: 'D',
        evidence_sentence:
          'His doctor prescribed a 30-day supply of this allergy medication, but I noticed we only have enough on the shelf for fifteen days.',
        explanation:
          "Paraphrase: đơn kê 30 ngày nhưng trên kệ chỉ đủ 15 ngày ('only have enough on the shelf for fifteen days') = 'The supply is limited' (lượng hàng tồn kho bị hạn chế).",
      },
      {
        id: 'q-hw2-01-09',
        order_index: 9,
        part: 3,
        group_id: 'ETS2022-T1-P3-56-58',
        source_label: 'ETS 2022 - Test 1 - Q58',
        audio_url: null,
        audio_script:
          "M-Au: I have a question about a customer's prescription—he's... oh, I'm sorry. I see you're busy.\nW-Am: I don't have much to do.\nM-Au: His doctor prescribed a 30-day supply of this allergy medication, but I noticed we only have enough on the shelf for fifteen days.\nW-Am: Our weekly delivery arrives early tomorrow morning. Go ahead and give him the fifteen, and ask him to please come back for the rest. It's allergy season, so we're selling a lot of that medicine.\nM-Au: Then maybe we should increase the number of bottles in our next order from the distributor.",
        question_text: 'What does the man suggest doing in the future?',
        options: {
          A: 'Installing some shelves',
          B: 'Confirming with a doctor',
          C: 'Increasing an order amount',
          D: 'Recommending a different medication',
        },
        correct_option: 'C',
        evidence_sentence:
          'Then maybe we should increase the number of bottles in our next order from the distributor.',
        explanation:
          "Paraphrase ở câu cuối băng: 'increase the number of bottles in our next order' = 'Increasing an order amount' (tăng số lượng đặt hàng).",
      },
    ],
  },
];

export function buildDay02DemoBundle(huyStudentId: string): {
  folder: AssignmentFolderRecord;
  assignments: AssignmentRecord[];
  questions: QuestionRecord[];
  vocabLibrary: VocabLibraryRecord[];
  vocabCards: VocabCardRecord[];
} {
  const nowIso = '2026-12-06T21:00:00.000Z';

  const folder: AssignmentFolderRecord = {
    id: DAY02_FOLDER_ID,
    name: DAY02_FOLDER_NAME,
    parent_id: 'fld-stage1',
    color: 'indigo',
    sort_order: 20,
    created_at: nowIso,
  };

  const assignments: AssignmentRecord[] = DAY02_ASSIGNMENTS.map((pkg, idx) => ({
    id: pkg.id,
    code: pkg.code,
    title: pkg.title,
    type: pkg.type,
    status: pkg.status,
    folder_id: folder.id,
    track: 'toeic',
    module_type: 'standard_exam',
    assigned_student_ids: [huyStudentId],
    time_limit_minutes: pkg.time_limit_minutes,
    show_result_immediately: pkg.show_result_immediately,
    max_audio_replays: pkg.max_audio_replays,
    pre_read_seconds: pkg.pre_read_seconds,
    student_id: huyStudentId,
    created_at: new Date(Date.parse(nowIso) + idx * 60_000).toISOString(),
  }));

  const questions: QuestionRecord[] = DAY02_ASSIGNMENTS.flatMap((pkg) =>
    pkg.questions.map((q) => ({
      ...q,
      options: {
        A: q.options.A ?? '',
        B: q.options.B ?? '',
        C: q.options.C ?? '',
        D: q.options.D ?? '',
      },
      assignment_id: pkg.id,
      audio_url: q.audio_url ?? null,
    }))
  );

  const vocabLibrary: VocabLibraryRecord[] = DAY02_VOCAB_ITEMS.map((v, idx) => ({
    id: `vlib-day02-0${idx + 1}`,
    word: v.word,
    word_normalized: v.word.trim().toLowerCase(),
    part_of_speech: v.part_of_speech,
    common_trap_meaning: v.common_trap_meaning,
    toeic_meaning: v.toeic_meaning,
    example_sentence: v.example_sentence,
    tags: v.tags,
    created_at: nowIso,
    updated_at: nowIso,
  }));

  const vocabCards: VocabCardRecord[] = DAY02_VOCAB_ITEMS.map((v, idx) => ({
    id: `vc-huy-day02-0${idx + 1}`,
    library_id: `vlib-day02-0${idx + 1}`,
    student_id: huyStudentId,
    word: v.word,
    part_of_speech: v.part_of_speech,
    common_trap_meaning: v.common_trap_meaning,
    toeic_meaning: v.toeic_meaning,
    example_sentence: v.example_sentence,
    source_label: 'ETS 2022 T1 · Day 02',
    cohort: 'recent',
    status: 'approved',
    requested_by: 'teacher',
    next_review_at: '2026-12-06',
    mastery_level: 1,
    created_at: nowIso,
  }));

  return { folder, assignments, questions, vocabLibrary, vocabCards };
}
