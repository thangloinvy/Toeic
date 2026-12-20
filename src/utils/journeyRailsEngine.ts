import type {
  AssignmentRecord,
  ComputedJourneyRailView,
  ErrorBankRecord,
  JourneyGateCheckState,
  JourneyGateNumber,
  JourneyRailDefinition,
  JourneyRailGateSpec,
  JourneySignalInputs,
  PinnedWeeklyGoalView,
  StudentJourneyRailRecord,
  StudentTrackId,
  SubmissionRecord,
  TeacherJourneySuggestion,
} from '../types';
import type { StudentGoalInput, StudentTrackGoalItem } from './studentGoalProfile';

const DAY_MS = 24 * 60 * 60 * 1000;
const STALL_WINDOW_DAYS = 14;
const ACTIVE_WINDOW_DAYS = 14;

function clampGate(val: number): JourneyGateNumber {
  if (!Number.isFinite(val)) return 1;
  return Math.max(1, Math.min(5, Math.round(val))) as JourneyGateNumber;
}

function snapHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

function formatOne(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : value.toFixed(1);
}

function buildHalfPointStops(
  baseline: number,
  target: number,
  minFloor: number,
  maxCeil: number,
  defaultSpan: number
): [string, string, string, string, string] {
  const safeTarget = Math.min(maxCeil, Math.max(minFloor + 0.5, snapHalf(target)));
  const rawBase =
    Number.isFinite(baseline) && baseline > 0 && baseline < safeTarget
      ? snapHalf(baseline)
      : Math.max(minFloor, snapHalf(safeTarget - defaultSpan));
  const safeBase = Math.max(minFloor, Math.min(safeTarget - 0.5, rawBase));
  const span = safeTarget - safeBase;

  const rawPoints = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    snapHalf(safeBase + span * t)
  );
  // Ensure strictly non-decreasing and exact endpoints
  rawPoints[0] = safeBase;
  rawPoints[4] = safeTarget;
  for (let i = 1; i < 4; i++) {
    rawPoints[i] = Math.max(rawPoints[i - 1], Math.min(safeTarget, rawPoints[i]));
  }
  return [
    formatOne(rawPoints[0]),
    formatOne(rawPoints[1]),
    formatOne(rawPoints[2]),
    formatOne(rawPoints[3]),
    formatOne(rawPoints[4]),
  ];
}

function buildToeicScoreStops(
  targetShare: number
): [string, string, string, string, string] {
  const cap = 495;
  const safeTarget = Math.min(cap, Math.max(150, Math.round(targetShare / 5) * 5));
  const safeBase = Math.max(100, Math.min(safeTarget - 100, Math.round((safeTarget * 0.48) / 25) * 25));
  const span = safeTarget - safeBase;
  const snap25 = (n: number) => Math.min(cap, Math.round(n / 25) * 25);
  const pts = [
    safeBase,
    snap25(safeBase + span * 0.25),
    snap25(safeBase + span * 0.5),
    snap25(safeBase + span * 0.75),
    safeTarget,
  ];
  for (let i = 1; i < 4; i++) {
    pts[i] = Math.max(pts[i - 1], Math.min(safeTarget, pts[i]));
  }
  return [String(pts[0]), String(pts[1]), String(pts[2]), String(pts[3]), String(pts[4])];
}

function buildCefrStops(
  currentLabel: string | null | undefined,
  targetLabel: string | null | undefined
): [string, string, string, string, string] | null {
  const levels = ['A1', 'A1+', 'A2', 'A2+', 'B1', 'B1+', 'B2', 'B2+', 'C1'];
  const text = `${targetLabel ?? ''}`.toUpperCase();
  const matchTarget = text.match(/\b(A1|A2|B1|B2|C1)\+?(?!\w)/);
  if (!matchTarget) return null;

  const targetIdx = Math.max(2, levels.indexOf(matchTarget[0]));
  const curMatch = `${currentLabel ?? ''}`.toUpperCase().match(/\b(A1|A2|B1|B2|C1)\+?(?!\w)/);
  const curIdx = curMatch ? levels.indexOf(curMatch[0]) : -1;
  const startIdx =
    curIdx >= 0 && curIdx < targetIdx
      ? Math.max(0, Math.min(curIdx, targetIdx - 4))
      : Math.max(0, targetIdx - 4);

  const stops: string[] = [];
  for (let i = 0; i < 5; i++) {
    const idx = Math.round(startIdx + ((targetIdx - startIdx) * i) / 4);
    stops.push(levels[Math.min(levels.length - 1, Math.max(0, idx))]);
  }
  return [stops[0], stops[1], stops[2], stops[3], stops[4]];
}

function makeGates(
  stops: [string, string, string, string, string],
  titles: [string, string, string, string, string],
  micros: [
    [string, string, string],
    [string, string, string],
    [string, string, string],
    [string, string, string],
    [string, string, string],
  ]
): [
  JourneyRailGateSpec,
  JourneyRailGateSpec,
  JourneyRailGateSpec,
  JourneyRailGateSpec,
  JourneyRailGateSpec,
] {
  return [
    { gate: 1, stopLabel: stops[0], shortTitle: titles[0], microGoalLabels: micros[0] },
    { gate: 2, stopLabel: stops[1], shortTitle: titles[1], microGoalLabels: micros[1] },
    { gate: 3, stopLabel: stops[2], shortTitle: titles[2], microGoalLabels: micros[2] },
    { gate: 4, stopLabel: stops[3], shortTitle: titles[3], microGoalLabels: micros[3] },
    { gate: 5, stopLabel: stops[4], shortTitle: titles[4], microGoalLabels: micros[4] },
  ];
}

export function buildTrackRailDefinitions(
  track: StudentTrackId,
  goal: StudentTrackGoalItem
): JourneyRailDefinition[] {
  if (track === 'ielts') {
    const targetBand = goal.targetNumeric ?? 6.5;
    const baseBand = goal.baselineNumeric ?? Math.max(3.5, targetBand - 2.0);
    // All 4 skills share the same overall baseline -> target scale so leading skills visibly pull ahead
    const sharedStops = buildHalfPointStops(baseBand, targetBand, 3.5, 9.0, 2.0);
    const lStops = sharedStops;
    const rStops = sharedStops;
    const wStops = sharedStops;
    const sStops = sharedStops;

    return [
      {
        railKey: 'listening',
        label: 'Listening',
        shortLabel: 'L',
        gates: makeGates(
          lStops,
          [
            'Bắt từ khóa Part 1',
            'Điền thông tin ngắn Part 1–2',
            'Bám signposting Part 3–4 & MCQ',
            'Xử lý bẫy paraphrase dài',
            'Ổn định tốc độ đề thật',
          ],
          [
            ['Nghe chính xác tên, số, ngày tháng', 'Nắm dạng từ cần điền vào chỗ trống', 'Hoàn thành 1 bài Part 1 trọn vẹn'],
            ['Xác định trước loại thông tin cần nghe', 'Không sập bẫy sửa lại ý (correction)', 'Chữa xong lỗi chính tả & số ít/nhiều'],
            ['Theo kịp từ nối chuyển ý Part 4', 'Loại trừ đáp án nhiễu ở MCQ dài', 'Hoàn thành 2 bài nghe liên tiếp'],
            ['Nhận diện paraphrase trong phương án', 'Giữ tập trung hết 40 câu bấm giờ', 'Giảm lặp lại lỗi nghe hụt từ khóa'],
            ['Đạt mục tiêu ở bài kiểm tra độc lập', 'Phân tích nhanh bẫy còn sót', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
      {
        railKey: 'reading',
        label: 'Reading',
        shortLabel: 'R',
        gates: makeGates(
          rStops,
          [
            'Tìm thông tin trực tiếp (Scanning)',
            'Paraphrase & T/F/NG cơ bản',
            'Phân biệt sâu FALSE vs. NOT GIVEN',
            'Quản lý thời gian 3 Passage',
            'Ổn định tốc độ & độ chính xác',
          ],
          [
            ['Xác định đúng từ khóa câu hỏi', 'Đọc hiểu ý chính từng đoạn ngắn', 'Hoàn thành 1 bài đọc mở rộng / ngắn'],
            ['Nhận ra cụm paraphrase phổ biến', 'Tìm câu bằng chứng trước khi chọn', 'Hoàn thành 1 bộ T/F/NG cơ bản'],
            ['Phân biệt rõ từ cực đoan (only, always)', 'Làm chắc Heading & Summary Completion', 'Chữa hết câu sai lặp lại'],
            ['Hoàn thành 3 Passage đúng 60 phút', 'Cải thiện WPM kèm hiểu bài >= 70%', 'Không bỏ lỡ câu dễ ở Passage 1–2'],
            ['Đạt mục tiêu ở đề đọc độc lập', 'Giữ vững phương pháp gạch bằng chứng', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
      {
        railKey: 'writing',
        label: 'Writing',
        shortLabel: 'W',
        gates: makeGates(
          wStops,
          [
            'Cấu trúc câu & ý chính rõ ràng',
            'Chuẩn Overview T1 & Thesis T2',
            'Phát triển đoạn có luận cứ mạch lạc',
            'Nâng cấp từ nối & ngữ pháp đa dạng',
            'Ổn định band mục tiêu đúng giờ',
          ],
          [
            ['Đủ độ dài tối thiểu cho bài viết', 'Diễn đạt câu đơn/câu ghép rõ nghĩa', 'Nộp nháp 1 và đọc nhận xét GV'],
            ['Task 1 có Overview nêu xu hướng chính', 'Task 2 có Thesis trả lời trực tiếp đề', 'Sửa xong lỗi theo nhận xét nháp 1'],
            ['Mỗi đoạn thân bài có topic sentence rõ', 'Đưa ví dụ cụ thể hỗ trợ luận điểm', 'Kiểm soát lỗi chia thì & số ít/nhiều'],
            ['Dùng tự nhiên câu phức & collocation', 'Hạn chế tối đa lỗi ngữ pháp nặng', 'Đảm bảo mạch liên kết giữa các đoạn'],
            ['Viết trọn bộ đúng khung 60 phút', 'Đạt 3/3 tiêu chí Micro-Rubric GV', 'Duy trì ổn định qua 2 bài chấm'],
          ]
        ),
      },
      {
        railKey: 'speaking',
        label: 'Speaking',
        shortLabel: 'S',
        gates: makeGates(
          sStops,
          [
            'Phản xạ trả lời tròn câu Part 1',
            'Nói liền mạch 2 phút Part 2',
            'Mở rộng ý & ví dụ tự nhiên',
            'Đa dạng cấu trúc & ngữ điệu rõ',
            'Tự tin ổn định ở cả 3 Part',
          ],
          [
            ['Trả lời Part 1 dài 2–3 câu trở lên', 'Không ngập ngừng quá lâu khi mở đầu', 'Nộp 1 bản ghi âm luyện tập'],
            ['Chuẩn bị dàn ý 1 phút cho Cue Card', 'Nói hết ít nhất 1p30–2p không ngắt', 'Sửa lỗi phát âm GV đã ghi chú'],
            ['Dùng từ nối tự nhiên khi chuyển ý', 'Giải thích lý do trong Part 3', 'Luyện shadowing tăng độ trôi chảy'],
            ['Kết hợp linh hoạt thì quá khứ/tương lai', 'Dùng collocation tự nhiên theo chủ đề', 'Kiểm soát lỗi trọng âm & đuôi từ'],
            ['Hoàn thành mock speaking đủ 3 Part', 'Đạt 3/3 tiêu chí Micro-Rubric GV', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
    ];
  }

  if (track === 'toeic') {
    const targetTotal = goal.targetNumeric ?? 600;
    const lTarget = Math.min(495, Math.round((targetTotal * 0.52) / 5) * 5);
    const rTarget = Math.min(495, Math.round((targetTotal * 0.48) / 5) * 5);
    const lStops = buildToeicScoreStops(lTarget);
    const rStops = buildToeicScoreStops(rTarget);

    return [
      {
        railKey: 'listening',
        label: 'Listening (Part 1–4)',
        shortLabel: 'L',
        gates: makeGates(
          lStops,
          [
            'Bắt âm & tranh Part 1',
            'Phản xạ hỏi–đáp Part 2',
            'Nắm ý chính hội thoại Part 3',
            'Bám ý & bẫy paraphrase Part 4',
            'Ổn định tốc độ 100 câu',
          ],
          [
            ['Nhận diện động từ chính ở Part 1', 'Nghe đúng từ để hỏi (Wh-) Part 2', 'Hoàn thành 1 bài nghe ngắn'],
            ['Loại bẫy lặp từ đồng âm ở Part 2', 'Tránh bẫy câu hỏi gián tiếp', 'Chữa xong lỗi nghe cũ'],
            ['Đọc trước câu hỏi Part 3 kịp nhịp', 'Bắt thông tin người nói / mục đích', 'Hoàn thành 2 bài Part 3'],
            ['Theo kịp bài nói dài Part 4', 'Nhận ra cụm paraphrase trong đáp án', 'Giữ nhịp chuyển câu không bị rơi'],
            ['Đạt điểm mục tiêu bài nghe độc lập', 'Phân tích nhanh câu bẫy cuối', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
      {
        railKey: 'reading',
        label: 'Reading (Part 7)',
        shortLabel: 'R',
        gates: makeGates(
          rStops,
          [
            'Đọc hiểu email/thông báo đơn',
            'Tìm chi tiết & đối chiếu thông tin',
            'Xử lý đoạn kép & suy luận nhẹ',
            'Quản lý giờ Part 7 không bỏ đuôi',
            'Ổn định tốc độ đề hoàn chỉnh',
          ],
          [
            ['Nắm mục đích chính của đoạn văn đơn', 'Tìm nhanh ngày giờ, tên riêng, số tiền', 'Hoàn thành 1 bộ đọc ngắn'],
            ['Gạch được câu bằng chứng khi chọn', 'Nắm câu hỏi NOT/TRUE chính xác', 'Chữa kỹ câu sai về paraphrase'],
            ['Kết nối thông tin giữa 2–3 đoạn', 'Suy luận đúng ngữ cảnh công sở', 'Tăng dần WPM không giảm hiểu bài'],
            ['Hoàn thành kịp giờ không khoanh bừa', 'Cân bằng thời gian Part 5–6–7', 'Giảm lỗi đọc lướt sót từ phủ định'],
            ['Đạt điểm mục tiêu đề đọc độc lập', 'Giữ vững tốc độ làm bài', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
      {
        railKey: 'grammar_vocab',
        label: 'Ngữ pháp & Từ vựng (Part 5–6)',
        shortLabel: 'P5-6',
        gates: makeGates(
          ['Nền tảng', 'Nhận diện', 'Tăng tốc', 'Chắc bẫy', 'Đích'],
          [
            'Từ loại & vị trí cơ bản',
            'Chia thì, bị động & giới từ',
            'Liên từ, mệnh đề quan hệ & collocation',
            'Điền câu Part 6 & tối ưu 30s/câu',
            'Chắc điểm nền để dồn giờ Part 7',
          ],
          [
            ['Nhận ra đuôi danh/động/tính/trạng từ', 'Ôn đều thẻ từ vựng đến hạn', 'Làm 1 bài ngắn Part 5'],
            ['Chọn đúng thì & dạng động từ', 'Phân biệt in/on/at & cụm giới từ', 'Sửa xong câu sai đã giao'],
            ['Nắm liên từ nối câu & giới từ tương đương', 'Học cụm từ công sở hay gặp', 'Hoàn thành 2 bài drill liên tiếp'],
            ['Chọn đúng câu điền vào đoạn Part 6', 'Hoàn thành 30 câu trong <= 12 phút', 'Xóa sạch điểm yếu lặp lại'],
            ['Đạt độ chính xác mục tiêu độc lập', 'Không mất điểm câu nhận biết', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
    ];
  }

  if (track === 'thptqg') {
    const targetScore = goal.targetNumeric ?? 8.5;
    const baseScore = goal.baselineNumeric ?? Math.max(4.0, targetScore - 2.5);
    const stops = buildHalfPointStops(baseScore, targetScore, 3.0, 10.0, 2.5);

    return [
      {
        railKey: 'grammar_structure',
        label: 'Ngữ pháp & Cấu trúc',
        shortLabel: 'NP',
        gates: makeGates(
          stops,
          [
            'Nắm chắc từ loại & chia thì',
            'Mệnh đề, câu điều kiện & rút gọn',
            'Cụm động từ, giới từ & liên từ',
            'Cấu trúc khó & bẫy diễn đạt',
            'Ổn định điểm tối đa phần cấu trúc',
          ],
          [
            ['Nhận diện chủ ngữ, động từ chính', 'Hoàn thành 1 bài Phòng khám cấu trúc', 'Chữa kỹ lỗi sai cơ bản'],
            ['Phân biệt rút gọn V-ing / V3 / to-V', 'Nắm câu bị động & tường thuật', 'Làm xong phiếu sửa lỗi'],
            ['Tích lũy cụm collocation hay ra thi', 'Phân biệt các liên từ dễ nhầm', 'Đạt độ chính xác ổn định'],
            ['Xử lý câu hỏi bẫy sắc thái & đảo ngữ', 'Rút ngắn thời gian làm mỗi câu', 'Giảm hẳn lỗi lặp lại'],
            ['Đạt mục tiêu trong đề độc lập', 'Không mất điểm ở câu nhận biết', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
      {
        railKey: 'reading_cloze',
        label: 'Đọc điền & Đọc hiểu',
        shortLabel: 'ĐH',
        gates: makeGates(
          stops,
          [
            'Đọc hiểu ý chính đoạn ngắn',
            'Sắp xếp câu & điền từ ngữ cảnh',
            'Xử lý từ vựng & câu hỏi suy luận',
            'Bám sát đoạn dài & chèn câu',
            'Ổn định tốc độ & tránh bẫy',
          ],
          [
            ['Tìm đúng đại từ quy chiếu & từ khóa', 'Hoàn thành 1 bài đọc mở rộng', 'Ghi nhớ từ mới từ bài đọc'],
            ['Sắp xếp mạch logic đoạn hội thoại/thư', 'Chọn đúng liên từ ở bài đục lỗ', 'Chỉ ra câu bằng chứng khi chọn'],
            ['Đoán nghĩa từ theo ngữ cảnh đoạn', 'Phân biệt thông tin đúng vs. suy diễn', 'Hoàn thành 2 bài đọc liên tiếp'],
            ['Làm chắc câu chèn câu & tóm tắt đoạn', 'Cải thiện WPM kèm hiểu bài', 'Chữa hết lỗi suy diễn quá đà'],
            ['Đạt mục tiêu phần đọc độc lập', 'Giữ vững tốc độ làm bài', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
      {
        railKey: 'exam_mastery',
        label: 'Giải đề & Chiến thuật',
        shortLabel: 'Đề',
        gates: makeGates(
          stops,
          [
            'Làm quen cấu trúc đề mới',
            'Phân bổ thời gian hợp lý 50 phút',
            'Kiểm soát lỗi ẩu & rà soát đáp án',
            'Chinh phục nhóm câu phân hóa',
            'Sẵn sàng tâm lý phòng thi',
          ],
          [
            ['Hoàn thành 1 đề đúng thời gian', 'Không bỏ trống câu nào', 'Xem lại nhận xét giáo viên'],
            ['Cân đối giờ giữa đọc điền & đọc hiểu', 'Đánh dấu câu khó để quay lại sau', 'Hoàn thành bài sửa lỗi'],
            ['Tránh sai ngu câu dễ/trung bình', 'Đạt độ chính xác cải thiện rõ', 'Thực hiện 2 đề gần nhau'],
            ['Xử lý ổn nhóm câu vận dụng cao', 'Giữ vững nhịp thở cuối giờ', 'Kiểm tra ổn định qua đề mới'],
            ['Đạt mục tiêu qua đề độc lập', 'Tâm lý vững vàng, kiểm soát giờ tốt', 'Duy trì ổn định qua 2 lần Check'],
          ]
        ),
      },
    ];
  }

  // Communication track
  const cefrStops = buildCefrStops(goal.currentLabel, goal.targetLabel);
  const stops: [string, string, string, string, string] = cefrStops ?? [
    'Nền tảng',
    'Cơ bản',
    'Phản xạ',
    'Tự tin',
    'Mục tiêu',
  ];

  return [
    {
      railKey: 'listening_reflex',
      label: 'Nghe phản xạ',
      shortLabel: 'Nghe',
      gates: makeGates(
        stops,
        [
          'Nghe hiểu câu ngắn tốc độ chậm',
          'Bắt ý hội thoại sinh hoạt quen thuộc',
          'Hiểu nối âm & tốc độ tự nhiên',
          'Nắm sắc thái & tình huống thực tế',
          'Nghe linh hoạt không cần dịch thầm',
        ],
        [
          ['Nghe đúng từ khóa tình huống quen thuộc', 'Hoàn thành 1 bài video/nghe ngắn', 'Ôn lại câu nghe bị hụt'],
          ['Hiểu câu hỏi–đáp hàng ngày không cần sub', 'Bắt kịp thông tin quan trọng trong bài', 'Luyện shadowing câu mẫu'],
          ['Làm quen nối âm & trọng âm câu', 'Tóm tắt được ý chính sau 1 lần nghe', 'Hoàn thành 2 bài nghe liên tiếp'],
          ['Hiểu cách diễn đạt tự nhiên/thành ngữ nhẹ', 'Theo kịp hội thoại nhóm tốc độ thật', 'Giảm phụ thuộc vào phụ đề'],
          ['Đạt yêu cầu bài nghe thực tế GV giao', 'Phản hồi tự nhiên sau khi nghe', 'Duy trì ổn định qua 2 lần Check'],
        ]
      ),
    },
    {
      railKey: 'speaking_fluency',
      label: 'Nói trôi chảy',
      shortLabel: 'Nói',
      gates: makeGates(
        stops,
        [
          'Giới thiệu & trả lời mẫu câu ngắn',
          'Duy trì hội thoại chủ đề quen thuộc',
          'Kể chuyện & giải thích ý tự nhiên',
          'Thảo luận linh hoạt trong công việc/đời sống',
          'Giao tiếp tự tin, phát âm rõ ràng',
        ],
        [
          ['Nói rõ ràng từng câu đơn giản', 'Nộp 1 bản ghi âm luyện nói', 'Chú ý sửa âm cuối theo góp ý'],
          ['Phản xạ nhanh trong 3 giây đầu', 'Biết hỏi lại & duy trì lượt nói', 'Luyện 1 tình huống nhập vai'],
          ['Nối ý mượt mà không dịch từng từ', 'Mở rộng câu bằng lý do/ví dụ', 'Hoàn thành 2 bài ghi âm liên tiếp'],
          ['Giữ nhịp tự nhiên khi đổi chủ đề', 'Dùng ngữ điệu nhấn nhá rõ ý', 'Đạt 3/3 tiêu chí Micro-Rubric GV'],
          ['Hoàn thành tình huống thực tế trôi chảy', 'Tự sửa lỗi nhỏ khi đang nói', 'Duy trì ổn định qua 2 lần Check'],
        ]
      ),
    },
    {
      railKey: 'practical_vocab',
      label: 'Từ vựng & Mẫu câu ứng dụng',
      shortLabel: 'Từ vựng',
      gates: makeGates(
        stops,
        [
          'Cụm chào hỏi & sinh hoạt cốt lõi',
          'Mẫu câu hỏi–đáp theo chủ đề',
          'Collocation tự nhiên trong giao tiếp',
          'Diễn đạt lại linh hoạt (Paraphrase)',
          'Phản xạ cụm từ đúng ngữ cảnh',
        ],
        [
          ['Ôn đều thẻ từ vựng đến hạn', 'Dùng được mẫu câu chào hỏi/giới thiệu', 'Ghi chú cụm từ mới từ video'],
          ['Ghi nhớ cụm từ theo tình huống thật', 'Đặt câu nói trực tiếp với từ mới', 'Hoàn thành bài ôn phản xạ'],
          ['Dùng cụm động từ & collocation quen thuộc', 'Tránh ghép từ kiểu dịch từng chữ', 'Hoàn thành 2 buổi ôn đều'],
          ['Biết đổi cách nói khi quên 1 từ', 'Chọn sắc thái lịch sự / thân mật phù hợp', 'Chữa sạch từ hay dùng sai'],
          ['Vận dụng tự nhiên trong bài nói thật', 'Tự mở rộng vốn cụm theo mục tiêu', 'Duy trì ổn định qua 2 lần Check'],
        ]
      ),
    },
  ];
}

function parseNumericFromLabel(label: string | null | undefined): number | null {
  if (!label) return null;
  const m = label.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function matchValueToGate(
  value: number | null | undefined,
  stops: [string, string, string, string, string]
): JourneyGateNumber {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 1;
  const nums = stops.map((s) => parseNumericFromLabel(s));
  if (nums.some((n) => n === null)) return 1;
  const numericStops = nums as number[];
  let bestGate: JourneyGateNumber = 1;
  for (let i = 0; i < numericStops.length; i++) {
    if (value >= numericStops[i] - 0.01) {
      bestGate = (i + 1) as JourneyGateNumber;
    }
  }
  return bestGate;
}

export function inferInitialGateForRail(
  track: StudentTrackId,
  railKey: string,
  goal: StudentTrackGoalItem,
  student: StudentGoalInput | null | undefined,
  definitions: readonly JourneyRailDefinition[]
): JourneyGateNumber {
  const def = definitions.find((d) => d.railKey === railKey);
  if (!def) return 1;
  const stops = def.gates.map((g) => g.stopLabel) as [string, string, string, string, string];

  if (track === 'ielts') {
    const skillVal =
      railKey === 'listening'
        ? goal.ieltsSkills?.listening
        : railKey === 'reading'
          ? goal.ieltsSkills?.reading
          : railKey === 'writing'
            ? goal.ieltsSkills?.writing
            : goal.ieltsSkills?.speaking;
    return matchValueToGate(skillVal ?? goal.currentNumeric, stops);
  }

  if (track === 'toeic') {
    const curL = student?.track_targets?.toeic?.current_l ?? student?.current_listening ?? 0;
    const curR = student?.track_targets?.toeic?.current_r ?? student?.current_reading ?? 0;
    if (railKey === 'listening') return matchValueToGate(curL > 0 ? curL : null, stops);
    if (railKey === 'reading') return matchValueToGate(curR > 0 ? curR : null, stops);
    if (curR > 0) {
      const rDef = definitions.find((d) => d.railKey === 'reading');
      if (rDef) {
        return matchValueToGate(
          curR,
          rDef.gates.map((g) => g.stopLabel) as [string, string, string, string, string]
        );
      }
    }
    return 1;
  }

  if (track === 'thptqg') {
    return matchValueToGate(goal.currentNumeric, stops);
  }

  // Communication track
  const targetCefr = buildCefrStops(goal.currentLabel, goal.targetLabel);
  if (targetCefr && goal.currentLabel) {
    const curUpper = goal.currentLabel.toUpperCase();
    const idx = targetCefr.findIndex((s) => curUpper.includes(s));
    if (idx >= 0) return clampGate(idx + 1);
  }
  return 1;
}

function normalizeTag(tag: string | null | undefined): string {
  return String(tag ?? '').trim();
}

function inferPartFromTitle(title: string | null | undefined): number {
  const m = String(title ?? '').match(/\bpart\s*([1-7])\b/i);
  return m ? Number(m[1]) : 0;
}

function errorBelongsToRail(
  err: ErrorBankRecord,
  track: StudentTrackId,
  railKey: string,
  assignmentMap: Map<string, AssignmentRecord>
): boolean {
  const asg = err.assignment_id ? assignmentMap.get(err.assignment_id) : undefined;
  const asgTrack = asg?.track;
  if (asgTrack && asgTrack !== 'speed_reading' && asgTrack !== track) {
    return false;
  }
  const part = Number(err.part || inferPartFromTitle(asg?.title) || 0);
  const srcLower = `${err.source_label ?? ''} ${asg?.title ?? ''}`.toLowerCase();

  if (track === 'toeic') {
    if (railKey === 'listening') return part >= 1 && part <= 4;
    if (railKey === 'grammar_vocab') return part === 5 || part === 6;
    if (railKey === 'reading') return part === 7;
  }

  if (track === 'ielts') {
    if (railKey === 'listening') {
      return (part >= 1 && part <= 4) || /listen|nghe|audio/.test(srcLower);
    }
    if (railKey === 'reading') {
      return part === 7 || /read|đọc|t\/f\/ng|passage|heading/.test(srcLower);
    }
    if (railKey === 'writing') return /writ|viết|task 1|task 2|essay/.test(srcLower);
    if (railKey === 'speaking') return /speak|nói|cue card|shadow/.test(srcLower);
  }

  if (track === 'thptqg') {
    if (railKey === 'grammar_structure') {
      return part === 5 || /ngữ pháp|grammar|clinic|cấu trúc|từ loại/.test(srcLower);
    }
    if (railKey === 'reading_cloze') {
      return part === 6 || part === 7 || /đọc|reading|cloze|đục lỗ|sắp xếp/.test(srcLower);
    }
    if (railKey === 'exam_mastery') {
      return /full|mock|đề|tổng hợp|test/.test(srcLower);
    }
  }

  if (track === 'communication') {
    if (railKey === 'listening_reflex') {
      return (part >= 1 && part <= 4) || /listen|nghe|video/.test(srcLower);
    }
    if (railKey === 'speaking_fluency') return /speak|nói|shadow|phát âm/.test(srcLower);
    if (railKey === 'practical_vocab') return /vocab|từ vựng|paraphrase|cụm/.test(srcLower);
  }

  return false;
}

function submissionBelongsToRail(
  sub: SubmissionRecord,
  track: StudentTrackId,
  railKey: string,
  assignmentMap: Map<string, AssignmentRecord>
): boolean {
  const asg = assignmentMap.get(sub.assignment_id);
  if (!asg) return false;
  if (asg.track && asg.track !== 'speed_reading' && asg.track !== track) return false;
  const part = inferPartFromTitle(asg.title);
  const titleLower = (asg.title ?? '').toLowerCase();

  if (track === 'toeic') {
    if (railKey === 'listening') return part >= 1 && part <= 4;
    if (railKey === 'grammar_vocab') return part === 5 || part === 6;
    if (railKey === 'reading') return part === 7;
  }

  if (track === 'ielts') {
    if (railKey === 'listening') return (part >= 1 && part <= 4) || /listen|nghe/.test(titleLower);
    if (railKey === 'reading') return part === 7 || /read|đọc|passage/.test(titleLower);
    return false;
  }

  if (track === 'thptqg') {
    if (railKey === 'grammar_structure') return part === 5 || /ngữ pháp|grammar|cấu trúc/.test(titleLower);
    if (railKey === 'reading_cloze') return part === 6 || part === 7 || /đọc|reading|cloze/.test(titleLower);
    if (railKey === 'exam_mastery') return asg.type === 'full_test' || asg.type === 'mini_test' || /đề|test|mock/.test(titleLower);
  }

  if (track === 'communication') {
    if (railKey === 'listening_reflex') return (part >= 1 && part <= 4) || /listen|nghe|video/.test(titleLower);
    if (railKey === 'practical_vocab') return /vocab|từ vựng|paraphrase/.test(titleLower);
  }

  return false;
}

function toMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function computeJourneyRailViews(params: {
  track: StudentTrackId;
  goal: StudentTrackGoalItem;
  student: StudentGoalInput | null | undefined;
  records: readonly StudentJourneyRailRecord[];
  signals?: JourneySignalInputs;
}): {
  rails: ComputedJourneyRailView[];
  pinnedGoal: PinnedWeeklyGoalView | null;
  latestTeacherUpdateAt: string | null;
} {
  const { track, goal, student, records, signals } = params;
  const nowMs = signals?.nowMs ?? Date.now();
  const defs = buildTrackRailDefinitions(track, goal);
  const trackRecords = records.filter((r) => r.track === track);
  const recordMap = new Map(trackRecords.map((r) => [r.rail_key, r]));
  const assignments = signals?.assignments ?? [];
  const assignmentMap = new Map(assignments.map((a) => [a.id, a]));
  const submissions = signals?.submissions ?? [];
  const errorBank = signals?.errorBank ?? [];
  const writingSubs = signals?.writingSubmissions ?? [];
  const speakingSubs = signals?.speakingSubmissions ?? [];
  const speedAttempts = signals?.speedReadingAttempts ?? [];

  let latestTeacherUpdateAt: string | null = null;
  let latestTeacherUpdateMs = -1;
  let pinnedGoal: PinnedWeeklyGoalView | null = null;
  let pinnedMs = -1;

  for (const r of trackRecords) {
    const updMs = toMs(r.updated_at);
    if (updMs !== null && updMs > latestTeacherUpdateMs) {
      latestTeacherUpdateMs = updMs;
      latestTeacherUpdateAt = r.updated_at;
    }
    const goalText = (r.pinned_weekly_goal ?? '').trim();
    if (goalText) {
      const pMs = toMs(r.pinned_updated_at ?? r.updated_at) ?? 0;
      if (pMs >= pinnedMs) {
        pinnedMs = pMs;
        const railDef = defs.find((d) => d.railKey === r.rail_key);
        pinnedGoal = {
          track,
          railKey: r.rail_key,
          railLabel: railDef?.label ?? r.rail_key,
          goalText,
          actionType: r.pinned_action_type ?? null,
          actionId: r.pinned_action_id ?? null,
          actionLabel: r.pinned_action_label ?? null,
          updatedAt: r.pinned_updated_at ?? r.updated_at,
        };
      }
    }
  }

  const rails: ComputedJourneyRailView[] = defs.map((def) => {
    const record = recordMap.get(def.railKey) ?? null;
    const currentGate: JourneyGateNumber = record
      ? clampGate(record.current_gate)
      : inferInitialGateForRail(track, def.railKey, goal, student, defs);
    const gateSpec = def.gates[currentGate - 1];

    const railErrors = errorBank.filter((e) =>
      errorBelongsToRail(e, track, def.railKey, assignmentMap)
    );
    const unresolvedErrors = railErrors.filter((e) => e.status !== 'mastered');
    const totalErrorCount = railErrors.length;
    const unresolvedErrorCount = unresolvedErrors.length;
    const masteredCount = totalErrorCount - unresolvedErrorCount;
    const errorClearancePct =
      totalErrorCount > 0 ? Math.round((masteredCount / totalErrorCount) * 100) : 100;

    // Dominant error tag among unresolved
    const tagCounts = new Map<string, number>();
    for (const err of unresolvedErrors) {
      const tags = Array.isArray(err.error_tags) ? err.error_tags : [];
      for (const raw of tags) {
        const tag = normalizeTag(raw);
        if (!tag) continue;
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    let dominantErrorTag: string | null = null;
    let dominantErrorCount = 0;
    for (const [tag, count] of tagCounts.entries()) {
      if (count > dominantErrorCount) {
        dominantErrorTag = tag;
        dominantErrorCount = count;
      }
    }

    const railSubs = submissions.filter((s) =>
      submissionBelongsToRail(s, track, def.railKey, assignmentMap)
    );
    const recentSubMsCutoff = nowMs - ACTIVE_WINDOW_DAYS * DAY_MS;
    let recentSubmissionCount = railSubs.filter((s) => {
      const t = toMs(s.submitted_at ?? s.started_at);
      return t !== null && t >= recentSubMsCutoff;
    }).length;

    let pendingReviewCount = 0;
    let latestActivityMs = -1;
    const bumpActivity = (iso: string | null | undefined) => {
      const ms = toMs(iso);
      if (ms !== null && ms > latestActivityMs) latestActivityMs = ms;
    };

    for (const s of railSubs) bumpActivity(s.submitted_at ?? s.started_at);
    for (const e of railErrors) bumpActivity(e.updated_at ?? e.created_at);

    if (def.railKey === 'writing') {
      const recentW = writingSubs.filter((w) => {
        const t = toMs(w.updated_at ?? w.draft1_submitted_at);
        return t !== null && t >= recentSubMsCutoff;
      });
      recentSubmissionCount += recentW.length;
      pendingReviewCount = writingSubs.filter(
        (w) => w.workflow_status === 'submitted_pending'
      ).length;
      for (const w of writingSubs) bumpActivity(w.updated_at ?? w.draft1_submitted_at);
    }

    if (def.railKey === 'speaking' || def.railKey === 'speaking_fluency') {
      const recentS = speakingSubs.filter((sp) => {
        const t = toMs(sp.updated_at ?? sp.latest_submitted_at);
        return t !== null && t >= recentSubMsCutoff;
      });
      recentSubmissionCount += recentS.length;
      pendingReviewCount = speakingSubs.filter(
        (sp) => sp.workflow_status === 'submitted_pending'
      ).length;
      for (const sp of speakingSubs) bumpActivity(sp.updated_at ?? sp.latest_submitted_at);
    }

    if (def.railKey === 'reading' || def.railKey === 'reading_cloze') {
      const recentSr = speedAttempts.filter((a) => {
        const t = toMs(a.created_at);
        return t !== null && t >= recentSubMsCutoff;
      });
      recentSubmissionCount += recentSr.length;
      for (const a of speedAttempts) bumpActivity(a.created_at);
    }

    const extraPracticeCount =
      def.railKey === 'writing'
        ? signals?.writingCompletedCount ?? writingSubs.length
        : def.railKey === 'speaking' || def.railKey === 'speaking_fluency'
          ? signals?.speakingCompletedCount ?? speakingSubs.length
          : def.railKey === 'reading' || def.railKey === 'reading_cloze'
            ? (signals?.readingCompletedCount ?? 0) + speedAttempts.length
            : def.railKey === 'grammar_structure'
              ? signals?.clinicCompletedCount ?? 0
              : 0;

    // Auto sub-steps from REAL student work (no fake inflation)
    const step1 = recentSubmissionCount >= 1 || extraPracticeCount >= 1;
    const step2 =
      recentSubmissionCount >= 2 ||
      extraPracticeCount >= 2 ||
      (totalErrorCount > 0 && masteredCount >= 1);
    const step3 =
      (totalErrorCount > 0 && errorClearancePct >= 80 && (recentSubmissionCount >= 1 || masteredCount >= 2)) ||
      (totalErrorCount === 0 && (recentSubmissionCount >= 3 || extraPracticeCount >= 3));
    const autoMicroGoals: [boolean, boolean, boolean] = [step1, step2, step3];
    const autoSubSteps = (
      (step1 ? 1 : 0) +
      (step2 ? 1 : 0) +
      (step3 ? 1 : 0)
    ) as 0 | 1 | 2 | 3;

    const teacherMicroGoals: [boolean, boolean, boolean] = record?.micro_goals
      ? [
          Boolean(record.micro_goals[0]),
          Boolean(record.micro_goals[1]),
          Boolean(record.micro_goals[2]),
        ]
      : [false, false, false];
    const teacherCheckedCount = (
      (teacherMicroGoals[0] ? 1 : 0) +
      (teacherMicroGoals[1] ? 1 : 0) +
      (teacherMicroGoals[2] ? 1 : 0)
    ) as 0 | 1 | 2 | 3;

    const effectiveSubSteps = Math.min(3, Math.max(teacherCheckedCount, autoSubSteps)) as
      | 0
      | 1
      | 2
      | 3;

    const hasSkillBaseline =
      (track === 'ielts' &&
        typeof (
          def.railKey === 'listening'
            ? goal.ieltsSkills?.listening
            : def.railKey === 'reading'
              ? goal.ieltsSkills?.reading
              : def.railKey === 'writing'
                ? goal.ieltsSkills?.writing
                : goal.ieltsSkills?.speaking
        ) === 'number' &&
        Number(
          def.railKey === 'listening'
            ? goal.ieltsSkills?.listening
            : def.railKey === 'reading'
              ? goal.ieltsSkills?.reading
              : def.railKey === 'writing'
                ? goal.ieltsSkills?.writing
                : goal.ieltsSkills?.speaking
        ) > 0) ||
      (track === 'toeic' &&
        ((def.railKey === 'listening' && (student?.current_listening ?? 0) > 0) ||
          (def.railKey === 'reading' && (student?.current_reading ?? 0) > 0)));

    const hasMeasuredEvidence =
      Boolean(record) ||
      railSubs.length > 0 ||
      railErrors.length > 0 ||
      extraPracticeCount > 0 ||
      hasSkillBaseline;

    const daysSinceProgress =
      latestActivityMs > 0
        ? Math.max(0, Math.floor((nowMs - latestActivityMs) / DAY_MS))
        : null;

    // Gate check state
    const c1Ms = toMs(record?.gate_check_1_passed_at);
    const c2PassMs = toMs(record?.gate_check_2_passed_at);
    const c2FailMs = toMs(record?.gate_check_2_failed_at);
    let gateCheckState: JourneyGateCheckState = 'none';
    if (currentGate >= 5 && c2PassMs !== null) {
      gateCheckState = 'mastered';
    } else if (c2FailMs !== null && (c1Ms === null || c2FailMs >= c1Ms)) {
      gateCheckState = 'check_2_failed';
    } else if (c1Ms !== null && c2PassMs === null) {
      const daysSinceC1 = (nowMs - c1Ms) / DAY_MS;
      gateCheckState = daysSinceC1 >= 3 && daysSinceC1 <= 14 ? 'consistency_due' : 'check_1_passed';
    } else if (effectiveSubSteps >= 3 && errorClearancePct >= 80 && currentGate < 5) {
      gateCheckState = 'ready_check_1';
    }

    return {
      track,
      railKey: def.railKey,
      label: def.label,
      shortLabel: def.shortLabel,
      definition: def,
      record,
      currentGate,
      gateSpec,
      teacherMicroGoals,
      autoMicroGoals,
      autoSubSteps,
      effectiveSubSteps,
      dominantErrorTag,
      dominantErrorCount,
      unresolvedErrorCount,
      totalErrorCount,
      errorClearancePct,
      recentSubmissionCount,
      pendingReviewCount,
      hasMeasuredEvidence,
      daysSinceProgress,
      gateCheckState,
      lastUpdatedAt: record?.updated_at ?? null,
    };
  });

  return { rails, pinnedGoal, latestTeacherUpdateAt };
}

function isRuleDismissed(
  ruleKey: string,
  records: readonly StudentJourneyRailRecord[],
  nowMs: number
): boolean {
  for (const r of records) {
    const expIso = r.dismissed_rules?.[ruleKey];
    if (!expIso) continue;
    const expMs = toMs(expIso);
    if (expMs !== null && expMs > nowMs) return true;
  }
  return false;
}

export function evaluateJourneySuggestions(params: {
  track: StudentTrackId;
  rails: readonly ComputedJourneyRailView[];
  records: readonly StudentJourneyRailRecord[];
  signals?: JourneySignalInputs;
}): TeacherJourneySuggestion[] {
  const { track, rails, records, signals } = params;
  const nowMs = signals?.nowMs ?? Date.now();
  const trackRecords = records.filter((r) => r.track === track);
  const speedAttempts = signals?.speedReadingAttempts ?? [];
  const suggestions: TeacherJourneySuggestion[] = [];
  const seenKeys = new Set<string>();

  const push = (item: TeacherJourneySuggestion) => {
    if (seenKeys.has(item.ruleKey)) return;
    if (isRuleDismissed(item.ruleKey, trackRecords, nowMs)) return;
    seenKeys.add(item.ruleKey);
    suggestions.push(item);
  };

  const studentActiveElsewhere = rails.some((r) => r.recentSubmissionCount > 0);

  for (const rail of rails) {
    // Rule 1: Error Spike (hardened small-N guard: count >= 3 AND ratio >= 35%)
    if (
      rail.dominantErrorTag &&
      rail.dominantErrorCount >= 3 &&
      rail.unresolvedErrorCount > 0 &&
      rail.dominantErrorCount / rail.unresolvedErrorCount >= 0.35
    ) {
      const pct = Math.round((rail.dominantErrorCount / rail.unresolvedErrorCount) * 100);
      push({
        ruleKey: `error_spike:${track}:${rail.railKey}:${rail.dominantErrorTag}`,
        ruleId: 'error_spike',
        priority: 'high',
        railKey: rail.railKey,
        railLabel: rail.label,
        headline: `Lỗi "${rail.dominantErrorTag}" lặp ${rail.dominantErrorCount} câu (${pct}%)`,
        rationale: `Đang có ${rail.dominantErrorCount}/${rail.unresolvedErrorCount} lỗi chưa gỡ cùng nhãn "${rail.dominantErrorTag}". Nên tạm dừng full test và giao 1 bài drill ngắn để xử lý tận gốc.`,
        suggestedWeeklyGoal: `${rail.label}: gỡ dứt điểm dạng "${rail.dominantErrorTag}" bằng 1 bài sửa lỗi ngắn.`,
        recommendedActionType: 'error_redo',
      });
    }

    // Rule 2: Gate Ready for Check 1
    if (rail.gateCheckState === 'ready_check_1' && rail.currentGate < 5) {
      push({
        ruleKey: `gate_ready:${track}:${rail.railKey}:${rail.currentGate}`,
        ruleId: 'gate_ready',
        priority: 'high',
        railKey: rail.railKey,
        railLabel: rail.label,
        headline: `Đủ điều kiện mở Gate Check 1 (${rail.gateSpec.stopLabel})`,
        rationale: `Học sinh đã hoàn thành 3/3 bước nhỏ và xóa ${rail.errorClearancePct}% lỗi tồn đọng. Có thể xếp 1 bài kiểm tra độc lập bấm giờ trong buổi tới.`,
        suggestedWeeklyGoal: `${rail.label}: tự tin hoàn thành bài kiểm tra mốc Cổng ${rail.currentGate}.`,
        recommendedActionType: 'exam',
      });
    }

    // Rule 3: Consistency Due (Check 2 window 3-14 days after Check 1) or Check 2 failed
    if (rail.gateCheckState === 'consistency_due' && rail.currentGate < 5) {
      push({
        ruleKey: `consistency_due:${track}:${rail.railKey}:${rail.currentGate}`,
        ruleId: 'consistency_due',
        priority: 'high',
        railKey: rail.railKey,
        railLabel: rail.label,
        headline: `Đến hạn Gate Check 2 xác nhận ổn định`,
        rationale: `Đã qua Check 1 từ 3–14 ngày trước. Giao 1 đề độc lập khác để xác nhận độ ổn định trước khi mở khóa Cổng ${rail.currentGate + 1}.`,
        suggestedWeeklyGoal: `${rail.label}: giữ phong độ qua bài kiểm tra xác nhận để lên Cổng ${rail.currentGate + 1}.`,
        recommendedActionType: 'exam',
      });
    } else if (rail.gateCheckState === 'check_2_failed' && rail.currentGate < 5) {
      push({
        ruleKey: `consistency_due_fail:${track}:${rail.railKey}:${rail.currentGate}`,
        ruleId: 'consistency_due',
        priority: 'high',
        railKey: rail.railKey,
        railLabel: rail.label,
        headline: `Cần sửa lại sau khi chưa đạt Check 2`,
        rationale: `Kết quả kiểm tra xác nhận chưa ổn định. Gợi ý chữa kỹ lỗi ở bài vừa rồi trước khi mở lượt Check 2 tiếp theo.`,
        suggestedWeeklyGoal: `${rail.label}: ôn chắc các câu vừa nhầm rồi thử lại mốc Cổng ${rail.currentGate}.`,
        recommendedActionType: 'error_redo',
      });
    }

    // Rule 4: Stall Alert (distinguishes Stuck vs. Inactive)
    if (rail.daysSinceProgress !== null && rail.daysSinceProgress >= STALL_WINDOW_DAYS) {
      if (rail.unresolvedErrorCount >= 2 && rail.totalErrorCount >= 2) {
        push({
          ruleKey: `stall_stuck:${track}:${rail.railKey}`,
          ruleId: 'stall_stuck',
          priority: 'medium',
          railKey: rail.railKey,
          railLabel: rail.label,
          headline: `Đứng yên ${rail.daysSinceProgress} ngày (còn ${rail.unresolvedErrorCount} lỗi mở)`,
          rationale: `Kỹ năng này chưa có tiến triển trong ${rail.daysSinceProgress} ngày và vẫn còn lỗi chưa gỡ. Nên kiểm tra xem tốc độ đọc hay từ vựng nền đang kéo lùi.`,
          suggestedWeeklyGoal: `${rail.label}: quay lại gỡ gọn ${Math.min(5, rail.unresolvedErrorCount)} lỗi cũ để lấy lại đà.`,
          recommendedActionType: 'error_redo',
        });
      } else if (studentActiveElsewhere) {
        push({
          ruleKey: `stall_inactive:${track}:${rail.railKey}`,
          ruleId: 'stall_inactive',
          priority: 'low',
          railKey: rail.railKey,
          railLabel: rail.label,
          headline: `Chưa luyện gần đây (${rail.daysSinceProgress} ngày)`,
          rationale: `Học sinh vẫn đang hoạt động ở kỹ năng khác nhưng chưa có bài ${rail.label} trong ${rail.daysSinceProgress} ngày qua.`,
          suggestedWeeklyGoal: `${rail.label}: duy trì nhịp 1 bài luyện ngắn trong tuần này.`,
          recommendedActionType:
            rail.railKey === 'writing'
              ? 'writing'
              : rail.railKey === 'speaking' || rail.railKey === 'speaking_fluency'
                ? 'speaking'
                : 'assignments',
        });
      }
    }

    // Rule 5: Speed vs Accuracy (hardened: requires >= 2 attempts)
    if (
      (rail.railKey === 'reading' || rail.railKey === 'reading_cloze') &&
      speedAttempts.length >= 2
    ) {
      const recent = [...speedAttempts]
        .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
        .slice(0, 3);
      const validWpm = recent.map((a) => Number(a.wpm_score ?? a.pacer_max_wpm ?? 0)).filter((v) => v > 0);
      const validAcc = recent
        .map((a) => {
          const total = Number(a.comprehension_total ?? 0);
          return total > 0 ? (Number(a.comprehension_correct ?? 0) / total) * 100 : null;
        })
        .filter((v): v is number => v !== null);
      if (validWpm.length >= 2 && validAcc.length >= 2) {
        const avgWpm = Math.round(validWpm.reduce((s, n) => s + n, 0) / validWpm.length);
        const avgAcc = Math.round(validAcc.reduce((s, n) => s + n, 0) / validAcc.length);
        if (avgWpm >= 150 && avgAcc < 65) {
          push({
            ruleKey: `speed_vs_accuracy:${track}:${rail.railKey}`,
            ruleId: 'speed_vs_accuracy',
            priority: 'high',
            railKey: rail.railKey,
            railLabel: rail.label,
            headline: `Đọc nhanh (${avgWpm} WPM) nhưng độ hiểu thấp (${avgAcc}%)`,
            rationale: `Qua ${recent.length} lượt đọc gần nhất, tốc độ đã tốt nhưng mất điểm vì đọc lướt sót từ khóa giới hạn. Nên giảm áp lực giờ và yêu cầu chỉ ra bằng chứng.`,
            suggestedWeeklyGoal: `${rail.label}: đọc chậm lại một nhịp, luôn gạch chân câu bằng chứng trước khi chọn.`,
            recommendedActionType: 'speed_reading',
          });
        }
      }
    }

    // Rule 7: Writing / Speaking ready for Teacher Micro-Rubric Check
    if (
      (rail.railKey === 'writing' ||
        rail.railKey === 'speaking' ||
        rail.railKey === 'speaking_fluency') &&
      rail.pendingReviewCount >= 2
    ) {
      push({
        ruleKey: `ws_ready_check:${track}:${rail.railKey}`,
        ruleId: 'ws_ready_check',
        priority: 'medium',
        railKey: rail.railKey,
        railLabel: rail.label,
        headline: `Có ${rail.pendingReviewCount} bài chờ GV chấm Micro-Rubric`,
        rationale: `Học sinh đã hoàn thành đủ số bài tối thiểu cho ${rail.label}. Sẵn sàng tích nhanh 3 tiêu chí Đạt/Chưa đạt ngay bên dưới.`,
        suggestedWeeklyGoal: `${rail.label}: hoàn thiện 1 bản sửa theo góp ý mới nhất của thầy/cô.`,
        recommendedActionType: rail.railKey === 'writing' ? 'writing' : 'speaking',
      });
    }
  }

  // Rule 6: Skill Imbalance (requires >= 2 rails with measured evidence & gap >= 2 gates)
  const measuredRails = rails.filter((r) => r.hasMeasuredEvidence);
  if (measuredRails.length >= 2) {
    let maxRail = measuredRails[0];
    let minRail = measuredRails[0];
    for (const r of measuredRails) {
      if (r.currentGate > maxRail.currentGate) maxRail = r;
      if (r.currentGate < minRail.currentGate) minRail = r;
    }
    if (maxRail.currentGate - minRail.currentGate >= 2) {
      push({
        ruleKey: `skill_imbalance:${track}:${minRail.railKey}`,
        ruleId: 'skill_imbalance',
        priority: 'high',
        railKey: minRail.railKey,
        railLabel: minRail.label,
        headline: `Độ lệch lớn: ${maxRail.shortLabel} Cổng ${maxRail.currentGate} vs ${minRail.shortLabel} Cổng ${minRail.currentGate}`,
        rationale: `${minRail.label} đang tụt ${maxRail.currentGate - minRail.currentGate} cổng so với điểm mạnh ${maxRail.label}. Gợi ý dồn thêm thời lượng tự học tuần này cho ${minRail.label}.`,
        suggestedWeeklyGoal: `Ưu tiên ${minRail.label}: dành thêm thời gian để bắt kịp ${maxRail.label}.`,
        recommendedActionType:
          minRail.railKey === 'writing'
            ? 'writing'
            : minRail.railKey === 'speaking' || minRail.railKey === 'speaking_fluency'
              ? 'speaking'
              : minRail.railKey === 'reading' || minRail.railKey === 'reading_cloze'
                ? 'reading'
                : 'assignments',
      });
    }
  }

  const order: Record<'high' | 'medium' | 'low', number> = { high: 0, medium: 1, low: 2 };
  return suggestions.sort((a, b) => order[a.priority] - order[b.priority]);
}

export function buildJourneyZaloSummary(params: {
  studentName: string;
  goalBadge: string;
  rails: readonly ComputedJourneyRailView[];
  pinnedGoal: PinnedWeeklyGoalView | null;
}): string {
  const { studentName, goalBadge, rails, pinnedGoal } = params;
  const lines: string[] = [
    `BẢN ĐỒ HÀNH TRÌNH ${goalBadge.toUpperCase()} — ${studentName}`,
    '',
  ];
  for (const r of rails) {
    lines.push(
      `• ${r.label}: Cổng ${r.currentGate}/5 (${r.gateSpec.stopLabel}) — ${r.gateSpec.shortTitle}`
    );
  }
  if (pinnedGoal?.goalText) {
    lines.push('');
    lines.push(`Mốc nhỏ tuần này: "${pinnedGoal.goalText}"`);
  }
  return lines.join('\n');
}
