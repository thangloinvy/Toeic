import type { UpsertStructureClinicInput } from '../types';

export const SEED_IN_THE_BEST_INTERESTS_OF: UpsertStructureClinicInput = {
  title: 'Phòng khám Cấu trúc #01 · be in the (best) interests of',
  target_structure: 'be in the (best) interests of',
  track: 'ielts',
  cefr_or_band: 'IELTS Band 6.5 - 7.5+',
  status: 'published',
  target_class_ids: [],
  assigned_student_ids: [],
  teacher_personal_note:
    'Thầy thấy em rất chịu khó đưa cụm ăn điểm IELTS vào bài, nhưng hiện đang bị dịch từng chữ tiếng Việt sang nên thừa động từ hoặc dùng bị động gượng gạo. Em đọc kỹ phần Soi lỗi X-Ray rồi luyện 4 chặng để làm chủ hoàn toàn cụm này nhé!',
  due_at: null,
  theory_guide: {
    core_meaning_vi:
      'be in the (best) interests of [Ai đó] = be beneficial for [Ai đó] (mang lại lợi ích tốt nhất cho ai). Lưu ý: Ưu tiên dùng số nhiều "interests" khi đi với người/tổ chức.',
    core_register_note_vi:
      'Vì bản thân cụm "be in the (best) interests of" ĐÃ mang sẵn nghĩa "có lợi cho" rồi, tuyệt đối KHÔNG thêm "is beneficial" hay "is good for" phía sau kẻo bị lặp nghĩa và dư động từ.',
    formulas: [
      {
        id: 'formula-1-it-dummy',
        label: 'Mẫu 1 · Chủ ngữ giả "It" (Phổ biến nhất IELTS Task 2)',
        formula_pattern:
          'It is in the (best) interests of + [Người/Tổ chức quyết định] + to + V (chủ động)',
        tokens: [
          { text: 'It is', role: 'verb' },
          { text: 'in the (best) interests of', role: 'anchor' },
          { text: '[Người / Tổ chức quyết định]', role: 'beneficiary' },
          { text: 'to + V (chủ động)', role: 'verb' },
        ],
        usage_note_vi:
          'Đối tượng đứng ngay sau "of" phải là chủ thể thực hiện hành động "to V" (nhà tuyển dụng, chính phủ, nhà trường...).',
        good_example_en:
          'It is in the best interests of employers to provide staff with free health checks.',
        good_example_vi:
          'Việc cung cấp khám sức khỏe miễn phí cho nhân viên mang lại lợi ích tốt nhất cho chính các nhà tuyển dụng.',
      },
      {
        id: 'formula-2-ving-subject',
        label: 'Mẫu 2 · Dùng "V-ing" làm Chủ ngữ (Bỏ "It")',
        formula_pattern:
          '[V-ing + O] + is in the (best) interests of + [Người hưởng lợi]',
        tokens: [
          { text: '[V-ing + O]', role: 'subject' },
          { text: 'is', role: 'verb' },
          { text: 'in the (best) interests of', role: 'anchor' },
          { text: '[Người hưởng lợi]', role: 'beneficiary' },
        ],
        usage_note_vi:
          'Khi muốn nhấn mạnh NGƯỜI HƯỞNG LỢI ở cuối câu (employees, students, citizens...), hãy đưa hành động V-ing lên làm chủ ngữ đầu câu — tránh viết bị động "to be provided" gượng gạo.',
        good_example_en:
          'Providing free health checks is in the best interests of employees.',
        good_example_vi:
          'Việc được khám sức khỏe miễn phí mang lại lợi ích thiết thực nhất cho nhân viên.',
      },
      {
        id: 'formula-3-adverbial',
        label: 'Mẫu 3 · Cụm trạng ngữ chỉ mục đích đầu câu (Không "It is", có dấu phẩy)',
        formula_pattern:
          'In the interest(s) of + [Danh từ trừu tượng: safety / public health / fairness], S + V',
        tokens: [
          { text: 'In the interest(s) of', role: 'anchor' },
          { text: '[Danh từ trừu tượng]', role: 'beneficiary' },
          { text: ',', role: 'punctuation' },
          { text: 'S + V', role: 'subject' },
        ],
        usage_note_vi:
          'Mở đầu câu bằng "In the interest(s) of + [mục tiêu chung]" (vì lợi ích của sự an toàn/sức khỏe cộng đồng/công bằng), nhớ có dấu phẩy ngăn cách trước mệnh đề chính S + V.',
        good_example_en:
          'In the interest of public health, fast food advertisements should be restricted.',
        good_example_vi:
          'Vì lợi ích sức khỏe cộng đồng, quảng cáo đồ ăn nhanh nên bị hạn chế.',
      },
    ],
    xray_mistakes: [
      {
        id: 'xray-1',
        wrong_sentence:
          'It is in the interest of employees to be provided with free health checks.',
        highlight_trap: 'of employees to be provided with',
        why_wrong_vi:
          'Lỗi lệch chủ thể hành động & dùng bị động dịch từng chữ từ tiếng Việt ("vì lợi ích của nhân viên để được cung cấp..."). Sau "of" trong mẫu "It is in the best interests of [X] to V", [X] nên là người chủ động làm hành động đó; nếu [X] là người hưởng lợi thì đổi V-ing làm chủ ngữ.',
        fixed_sentence:
          'It is in the best interests of employers to provide staff with free health checks.',
        alternative_fixed_sentence:
          'Providing free health checks is in the best interests of employees.',
      },
      {
        id: 'xray-2',
        wrong_sentence:
          'It is in the interest of education is beneficial for government.',
        highlight_trap: 'interest of education is beneficial',
        why_wrong_vi:
          'Mắc 3 lỗi chồng lên nhau: (1) Lặp nghĩa 2 lần "có lợi" (in the interest of + is beneficial); (2) Chắp vá 2 động từ chính (is ... is) trong cùng một mệnh đề; (3) Đặt nhầm vật trừu tượng "education" vào vị trí người hưởng lợi thay vì "the government".',
        fixed_sentence:
          'It is in the best interests of the government to invest heavily in education.',
        alternative_fixed_sentence:
          'Investing heavily in education is in the best interests of both students and the economy.',
      },
    ],
    concept_check_questions: [
      {
        id: 'cc-1',
        question_vi:
          'Vì sao câu "It is in the best interests of citizens is beneficial for health." bị sai ngữ pháp & lặp nghĩa?',
        options: [
          'Vì cụm "be in the best interests of" đã có nghĩa "có lợi cho", thêm "is beneficial" vừa lặp nghĩa vừa làm thừa 2 động từ "is ... is".',
          'Vì từ "interests" không bao giờ đi với giới từ "of".',
          'Vì sau "It is" bắt buộc phải dùng "for + V-ing".',
        ],
        correct_index: 0,
        explanation_vi:
          'Chuẩn xác! Bản thân "be in the best interests of" = "be beneficial for", nên theo sau chỉ dùng "to + V nguyên mẫu", không bao giờ kèm thêm "is beneficial".',
      },
      {
        id: 'cc-2',
        question_vi:
          'Muốn nói "Việc khám sức khỏe miễn phí có lợi cho nhân viên (employees)" tự nhiên chuẩn IELTS nhất, cách viết nào đúng?',
        options: [
          'It is in the best interests of employees to be provided with free health checks.',
          'Providing free health checks is in the best interests of employees.',
          'In the best interests of employees is provide free health checks.',
        ],
        correct_index: 1,
        explanation_vi:
          'Tuyệt vời! Khi người hưởng lợi là "employees", ta đưa "Providing free health checks" (V-ing) lên làm chủ ngữ đầu câu (Mẫu 2) thì câu gọn, tự nhiên và không bị bị động gượng.',
      },
    ],
  },
  practice_steps: {
    inline_choices: [
      {
        id: 'ic-1',
        prompt_before: 'It is in the best interests of employers',
        prompt_after: 'a supportive and safe working environment.',
        options: ['to create', 'creating', 'is beneficial to create', 'to be created'],
        correct_option: 'to create',
        explanation_vi:
          'Áp dụng Mẫu 1: It is in the best interests of [employers] + to + V (chủ động) -> "to create".',
      },
      {
        id: 'ic-2',
        prompt_before: '',
        prompt_after: 'is in the best interests of both students and parents.',
        options: [
          'Reducing unnecessary homework',
          'It reduces unnecessary homework',
          'To be reduced unnecessary homework',
          'In the interest of reducing homework',
        ],
        correct_option: 'Reducing unnecessary homework',
        explanation_vi:
          'Phía sau đã có động từ chính "is in the best interests of", nên phía trước cần 1 cụm danh động từ (V-ing) làm chủ ngữ (Mẫu 2).',
      },
      {
        id: 'ic-3',
        prompt_before: 'In the interest of',
        prompt_after: ', single-use plastic bags should be banned nationwide.',
        options: [
          'environmental protection',
          'is environmental protection',
          'protect the environment',
          'to be protected',
        ],
        correct_option: 'environmental protection',
        explanation_vi:
          'Áp dụng Mẫu 3: "In the interest(s) of + [Danh từ trừu tượng], S + V" -> dùng cụm danh từ "environmental protection".',
      },
      {
        id: 'ic-4',
        prompt_before: 'Investing heavily in public transport is',
        prompt_after: 'local commuters.',
        options: [
          'in the best interests of',
          'in the best interests of beneficial for',
          'in interest to',
          'interests of good for',
        ],
        correct_option: 'in the best interests of',
        explanation_vi:
          'Không thêm "beneficial for" hay "good for" vì cụm này đã mang trọn nghĩa "có lợi nhất cho" rồi.',
      },
    ],
    chunk_orderings: [
      {
        id: 'co-1',
        instruction_vi:
          'Sắp xếp các mảnh sau thành câu hoàn chỉnh theo Mẫu 1 (Chủ ngữ giả "It"):',
        chunks: [
          'It is',
          'in the best interests of',
          'local authorities',
          'to expand',
          'public green spaces.',
        ],
        correct_sentence:
          'It is in the best interests of local authorities to expand public green spaces.',
        explanation_vi:
          'Trật tự chuẩn Mẫu 1: It is + in the best interests of + [chủ thể quyết định: local authorities] + to + V [to expand ...].',
      },
      {
        id: 'co-2',
        instruction_vi:
          'Sắp xếp các mảnh sau thành câu hoàn chỉnh theo Mẫu 2 (V-ing làm Chủ ngữ):',
        chunks: [
          'Offering flexible working hours',
          'is',
          'in the best interests of',
          'young parents.',
        ],
        correct_sentence:
          'Offering flexible working hours is in the best interests of young parents.',
        explanation_vi:
          'Trật tự chuẩn Mẫu 2: [V-ing + O] + is + in the best interests of + [người hưởng lợi].',
      },
    ],
    error_fixes: [
      {
        id: 'ef-1',
        wrong_sentence:
          'It is in the interest of students to be given more practical career advice.',
        trap_hint_vi:
          'Bẫy bị động gượng ("students to be given"). Hãy đổi thành "schools to give..." (Mẫu 1) hoặc đưa "Giving..." lên đầu câu (Mẫu 2).',
        reference_answers: [
          'It is in the best interests of schools to give students more practical career advice.',
          'Giving students more practical career advice is in the best interests of students.',
          'Offering students more practical career advice is in their best interests.',
        ],
        explanation_vi:
          'Khi chuyển sang chủ động ("schools to give...") hoặc đưa V-ing làm chủ ngữ ("Giving ... is in the best interests of..."), câu hết hoàn toàn cảm giác dịch từng chữ.',
      },
      {
        id: 'ef-2',
        wrong_sentence:
          'It is in the interest of public health is beneficial for city residents.',
        trap_hint_vi:
          'Bẫy kép: Dư 2 động từ "is ... is" + lặp nghĩa "is beneficial for". Hãy chọn Mẫu 1 (city councils to improve...) hoặc Mẫu 2 (Improving...).',
        reference_answers: [
          'It is in the best interests of city residents to protect public health.',
          'Protecting public health is in the best interests of city residents.',
          'It is in the best interests of the government to invest in public health for city residents.',
        ],
        explanation_vi:
          'Đã bỏ "is beneficial for" để hết lặp nghĩa và giữ đúng 1 động từ chính duy nhất.',
      },
      {
        id: 'ef-3',
        wrong_sentence:
          'In the interest of road safety is all drivers must wear seatbelts.',
        trap_hint_vi:
          'Mẫu 3 là cụm trạng ngữ đầu câu, KHÔNG có động từ "is" ở giữa — chỉ cần dùng dấu phẩy (,) ngăn cách trước "all drivers..."!',
        reference_answers: [
          'In the interest of road safety, all drivers must wear seatbelts.',
          'In the interests of road safety, all drivers must wear seatbelts.',
        ],
        explanation_vi:
          'Với Mẫu 3: "In the interest(s) of [Danh từ], [Mệnh đề chính S + V]" -> bỏ "is" và thay bằng dấu phẩy.',
      },
    ],
    production_prompts: [
      {
        id: 'prod-1',
        topic_label: 'Chủ đề 1 · Sức khỏe & Phúc lợi người lao động',
        context_vi:
          'Viết 1 câu tiếng Anh bày tỏ rằng việc doanh nghiệp/nhà tuyển dụng chi trả khám sức khỏe định kỳ (hoặc giảm giờ làm thêm) mang lại lợi ích lâu dài cho cả công ty hoặc nhân viên.',
        required_hint_en:
          'Gợi ý áp dụng Mẫu 1 (It is in the best interests of employers to...) hoặc Mẫu 2 (Providing/Reducing... is in the best interests of...).',
        must_include_any: [
          'in the best interests of',
          'in the interest of',
          'in the interests of',
          'in the best interest of',
        ],
        sample_answer_en:
          'It is in the best interests of companies to offer regular mental health support so staff remain productive.',
      },
      {
        id: 'prod-2',
        topic_label: 'Chủ đề 2 · Đầu tư Giáo dục / Bảo vệ Môi trường',
        context_vi:
          'Viết 1 câu tiếng Anh cho bài IELTS Task 2 nói rằng chính phủ đầu tư mạnh vào giáo dục công (hoặc giao thông xanh) là có lợi cho tương lai quốc gia / người dân.',
        required_hint_en:
          'Nhớ tuyệt đối KHÔNG viết "is beneficial", KHÔNG lặp 2 chữ "is ... is", và giữ thể chủ động tự nhiên!',
        must_include_any: [
          'in the best interests of',
          'in the interest of',
          'in the interests of',
          'in the best interest of',
        ],
        sample_answer_en:
          'Investing heavily in public education is in the best interests of the nation as a whole.',
      },
    ],
  },
  trap_rules: {
    must_include_any: [
      'in the best interests of',
      'in the interests of',
      'in the interest of',
      'in the best interest of',
    ],
    forbidden_words_or_phrases: [
      {
        pattern: 'beneficial',
        reason_vi:
          "Cụm 'be in the best interests of' ĐÃ có nghĩa là 'có lợi cho' rồi — em bỏ 'is beneficial' đi để không bị lặp nghĩa nhé!",
      },
      {
        pattern: 'good for',
        reason_vi:
          "Cụm 'be in the best interests of' ĐÃ bao hàm nghĩa 'tốt cho' rồi — em bỏ 'good for' đi kẻo lặp ý và dư động từ nhé!",
      },
      {
        pattern: 'advantageous',
        reason_vi:
          "Không ghép thêm 'advantageous' sau 'in the best interests of' để tránh lặp nghĩa học thuật nhé!",
      },
      {
        pattern: 'helpful for',
        reason_vi:
          "Bản thân 'be in the best interests of' đã mang nghĩa 'có lợi/hữu ích cho' — bỏ 'helpful for' em nhé!",
      },
    ],
    forbid_double_be_verb: true,
    forbid_passive_infinitive: true,
    min_words: 10,
  },
};

export const CLINIC_AI_PROMPT_TEMPLATE = `Hãy tạo cho tôi 1 bài "Phòng khám Cấu trúc 4 chặng" (JSON chuẩn) cho học sinh Việt Nam luyện viết IELTS/TOEIC về cấu trúc: [ĐIỀN CẤU TRÚC TẠI ĐÂY, VD: play a pivotal role in / be attributed to / not only... but also].

Yêu cầu trả về DUY NHẤT 1 khối JSON hợp lệ đúng cấu trúc sau:
{
  "title": "Phòng khám Cấu trúc · [Tên cấu trúc]",
  "target_structure": "[cụm cấu trúc chính]",
  "track": "ielts",
  "cefr_or_band": "Band 6.5 - 7.5+",
  "theory_guide": {
    "core_meaning_vi": "[Phương trình nghĩa cốt lõi dễ nhớ bằng tiếng Việt]",
    "core_register_note_vi": "[Lưu ý tránh lỗi dịch word-by-word hoặc lặp nghĩa]",
    "formulas": [
      {
        "id": "f1",
        "label": "Mẫu 1 · ...",
        "formula_pattern": "...",
        "usage_note_vi": "...",
        "good_example_en": "...",
        "good_example_vi": "..."
      }
    ],
    "xray_mistakes": [
      {
        "id": "x1",
        "wrong_sentence": "...",
        "highlight_trap": "...",
        "why_wrong_vi": "...",
        "fixed_sentence": "..."
      }
    ],
    "concept_check_questions": [
      {
        "id": "cc1",
        "question_vi": "...",
        "options": ["Đáp án A", "Đáp án B", "Đáp án C"],
        "correct_index": 0,
        "explanation_vi": "..."
      },
      {
        "id": "cc2",
        "question_vi": "...",
        "options": ["Đáp án A", "Đáp án B"],
        "correct_index": 1,
        "explanation_vi": "..."
      }
    ]
  },
  "practice_steps": {
    "inline_choices": [
      {
        "id": "ic1",
        "prompt_before": "...",
        "prompt_after": "...",
        "options": ["A", "B", "C"],
        "correct_option": "A",
        "explanation_vi": "..."
      }
    ],
    "chunk_orderings": [
      {
        "id": "co1",
        "instruction_vi": "Sắp xếp cụm từ thành câu hoàn chỉnh:",
        "chunks": ["...", "...", "..."],
        "correct_sentence": "...",
        "explanation_vi": "..."
      }
    ],
    "error_fixes": [
      {
        "id": "ef1",
        "wrong_sentence": "...",
        "trap_hint_vi": "...",
        "reference_answers": ["..."],
        "explanation_vi": "..."
      }
    ],
    "production_prompts": [
      {
        "id": "p1",
        "topic_label": "...",
        "context_vi": "...",
        "required_hint_en": "...",
        "sample_answer_en": "..."
      }
    ]
  },
  "trap_rules": {
    "must_include_any": ["[cụm cấu trúc]"],
    "forbidden_words_or_phrases": [
      { "pattern": "[từ dễ bị lặp nghĩa]", "reason_vi": "[Lời giải thích nhẹ nhàng]" }
    ],
    "forbid_double_be_verb": true,
    "forbid_passive_infinitive": false,
    "min_words": 8
  }
}`;
