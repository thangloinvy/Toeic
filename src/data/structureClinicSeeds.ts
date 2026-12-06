import type {
  ClinicConceptPoolQuestion,
  ClinicErrorFixItem,
  ClinicPracticeSteps,
  ClinicProductionPrompt,
  ClinicTheoryGuide,
  UpsertStructureClinicInput,
} from '../types';
import {
  isInteractiveErrorFixItem,
  parseMarkedErrorSentence,
} from '../utils/sentenceTrapValidator';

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
        ink_style: 'auto',
        wrong_sentence:
          'It is in the interest of employees to be provided with free health checks.',
        highlight_trap: 'of employees to be provided with',
        wrong_marks: [
          { text: 'interest', style: 'circle' },
          { text: 'employees to be provided', style: 'wavy' },
        ],
        fixed_marks: [
          { text: 'best interests', style: 'underline' },
          { text: 'employers to provide staff', style: 'underline' },
        ],
        diff_pairs: [
          { from: 'interest', to: 'best interests' },
          {
            from: 'employees',
            from_note: 'người nhận',
            to: 'employers',
            to_note: 'chủ thể quyết định',
          },
          {
            from: 'to be provided',
            from_note: 'bị động',
            to: 'to provide staff',
            to_note: 'chủ động',
          },
        ],
        why_wrong_vi:
          'Lỗi lệch chủ thể hành động & dùng bị động dịch từng chữ từ tiếng Việt ("vì lợi ích của nhân viên để được cung cấp..."). Sau "of" trong mẫu "It is in the best interests of [X] to V", [X] nên là người chủ động làm hành động đó; nếu [X] là người hưởng lợi thì đổi V-ing làm chủ ngữ.',
        fixed_sentence:
          'It is in the best interests of employers to provide staff with free health checks.',
        alternative_fixed_sentence:
          'Providing free health checks is in the best interests of employees.',
      },
      {
        id: 'xray-2',
        ink_style: 'auto',
        wrong_sentence:
          'It is in the interest of education is beneficial for government.',
        highlight_trap: 'interest of education is beneficial',
        wrong_marks: [
          { text: 'interest', style: 'circle' },
          { text: 'education', style: 'wavy' },
          { text: 'is beneficial', style: 'strike' },
        ],
        fixed_marks: [
          { text: 'best interests', style: 'underline' },
          { text: 'the government to invest heavily in education', style: 'underline' },
        ],
        diff_pairs: [
          { from: 'interest', to: 'best interests' },
          {
            from: 'education',
            from_note: 'vật trừu tượng',
            to: 'the government',
            to_note: 'người hưởng lợi',
          },
          {
            from: 'is beneficial',
            from_note: 'lặp nghĩa',
            to: 'to invest heavily in education',
            to_note: 'to + V',
            is_delete: true,
          },
        ],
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
    concept_check_pool: [
      // ===================== CONSTRUCT 1: agent_alignment (4 questions) =====================
      {
        id: 'pool-agent-1',
        construct_id: 'agent_alignment',
        construct_label_vi: '1. Chủ thể hành động & Thể chủ động',
        theory_section_hint: 'formulas',
        prompt_vi:
          'Tình huống: "Chính quyền thành phố nên mở rộng công viên xanh cho cư dân." Câu nào dùng đúng bản chất chủ thể hành động của cấu trúc?',
        scenario_en: 'City councils / expand green parks / urban residents',
        options: [
          'It is in the best interests of urban residents to be expanded green parks.',
          'Expanding green parks is in the best interests of urban residents.',
          'It is in the best interests of green parks to expand urban residents.',
          'Expanding urban residents is in the best interests of city councils.',
        ],
        correct_index: 1,
        option_feedback_vi: [
          'Vi phạm bẫy dịch bị động word-by-word ("to be expanded green parks"): sau "of [cư dân]" không đi với "to be + V3/ed" vì cư dân là người hưởng lợi chứ không tự mở rộng mình.',
          'Chuẩn xác! Khi đưa người hưởng lợi (urban residents) ra cuối câu, ta đặt hành động [Expanding green parks] làm chủ ngữ V-ing đầu câu (Mẫu 2).',
          'Sai ngữ nghĩa: "green parks" là sự vật, không phải người hay tổ chức ra quyết định hay hưởng lợi để đứng sau "of".',
          'Đảo ngược hoàn toàn nghĩa gốc: "Expanding urban residents" biến thành mở rộng cư dân chứ không phải công viên.',
        ],
      },
      {
        id: 'pool-agent-2',
        construct_id: 'agent_alignment',
        construct_label_vi: '1. Chủ thể hành động & Thể chủ động',
        theory_section_hint: 'xray_mistakes',
        prompt_vi:
          'Tình huống: "Nhà trường nên giảm bớt áp lực thi cử để học sinh phát triển toàn diện." Chọn câu diễn đạt chuẩn tự nhiên nhất:',
        scenario_en: 'Schools / reduce exam pressure / students',
        options: [
          'It is in the best interests of schools to reduce excessive exam pressure for students.',
          'It is in the best interests of students to be reduced excessive exam pressure.',
          'Schools to reduce exam pressure is in the best interests of students.',
          'Reducing students is in the best interests of excessive exam pressure.',
        ],
        correct_index: 0,
        option_feedback_vi: [
          'Hoàn toàn chuẩn! "schools" là chủ thể trực tiếp thực hiện hành động chủ động "to reduce", đúng cấu trúc It is in the best interests of [Chủ thể quyết định] + to V.',
          'Sai lỗi bị động gượng ("students to be reduced ..."): bị ảnh hưởng bởi cách nghĩ tiếng Việt "có lợi cho học sinh để được giảm thi cử".',
          'Sai ngữ pháp chủ ngữ: "Schools to reduce..." không thể đứng làm danh từ chủ ngữ trước "is" — cần dùng "Reducing..." (V-ing) hoặc chủ ngữ giả "It is...".',
          'Sai logic ngữ nghĩa nghiêm trọng: "Reducing students" có nghĩa là giảm số lượng học sinh.',
        ],
      },
      {
        id: 'pool-agent-3',
        construct_id: 'agent_alignment',
        construct_label_vi: '1. Chủ thể hành động & Thể chủ động',
        theory_section_hint: 'formulas',
        prompt_vi:
          'Tình huống: "Các bệnh viện cần nâng cấp thiết bị chẩn đoán cho bệnh nhân." Phương án nào KHÔNG mắc lỗi lệch chủ thể hoặc bị động?',
        scenario_en: 'Hospitals / upgrade diagnostic equipment / patients',
        options: [
          'It is in the best interests of patients to be upgraded modern diagnostic equipment.',
          'Modern diagnostic equipment is in the best interests of hospitals to be upgraded.',
          'Upgrading diagnostic equipment is in the best interests of patients.',
          'Patients are in the best interests of hospitals to upgrade diagnostic equipment.',
        ],
        correct_index: 2,
        option_feedback_vi: [
          'Mắc bẫy dịch từng chữ từ tiếng Việt sang bị động ("patients to be upgraded...") — bệnh nhân không tự nâng cấp mình được.',
          'Đặt sai đối tượng vào vị trí hưởng lợi ("diagnostic equipment") và kẹt cấu trúc bị động gượng phía sau.',
          'Chuẩn xác! Hành động V-ing "Upgrading diagnostic equipment" làm chủ ngữ, đi cùng người hưởng lợi "patients" ở cuối câu.',
          'Sai ngữ pháp thành ngữ: chủ ngữ phải là "It" hoặc hành động V-ing ("Upgrading..."), không dùng người làm chủ ngữ của "be in the best interests of".',
        ],
      },
      {
        id: 'pool-agent-4',
        construct_id: 'agent_alignment',
        construct_label_vi: '1. Chủ thể hành động & Thể chủ động',
        theory_section_hint: 'xray_mistakes',
        prompt_vi:
          'Tình huống: "Cha mẹ nên giới hạn thời gian dùng màn hình của trẻ nhỏ vào buổi tối." Câu nào đúng cấu trúc?',
        scenario_en: 'Parents / limit evening screen time / young children',
        options: [
          'Young children to be limited screen time is in the best interests of parents.',
          'It is in the best interests of young children to be limited evening screen time.',
          'It is in the best interests of parents to limit their children’s evening screen time.',
          'It is in the best interests of screen time to limit young children at night.',
        ],
        correct_index: 2,
        option_feedback_vi: [
          'Dùng cụm "Young children to be limited..." vừa sai thể bị động vừa sai cụm danh động từ làm chủ ngữ.',
          'Lỗi bị động dịch thẳng từ tiếng Việt ("trẻ em được giới hạn"): vì "young children" là người thụ hưởng chứ không tự thực hiện động tác giới hạn.',
          'Chính xác! "parents" là người chủ động ra quyết định và làm hành động "to limit", khớp hoàn hảo với Mẫu 1.',
          'Sai đối tượng: "screen time" là vật vô tri, không phải chủ thể ra quyết định hay hưởng lợi.',
        ],
      },

      // ===================== CONSTRUCT 2: clause_and_redundancy (4 questions) =====================
      {
        id: 'pool-clause-1',
        construct_id: 'clause_and_redundancy',
        construct_label_vi: '2. Khung 1 động từ & Chống lặp nghĩa',
        theory_section_hint: 'core_meaning',
        prompt_vi:
          'Trong bài viết về trợ giá giao thông công cộng, câu nào sạch lỗi lặp nghĩa và giữ đúng 1 động từ chính?',
        scenario_en: 'Subsidizing public transit / city dwellers',
        options: [
          'Subsidizing public transit is in the best interests of city dwellers.',
          'Subsidizing public transit is in the best interests of city dwellers is very beneficial.',
          'It is in the best interests of city dwellers is good for subsidizing public transit.',
          'In the best interests of city dwellers to subsidize public transit is helpful.',
        ],
        correct_index: 0,
        option_feedback_vi: [
          'Chuẩn xác! Chỉ có một động từ chính "is", và bản thân "in the best interests of" đã mang đủ nghĩa "có lợi nhất cho".',
          'Mắc bẫy kép: vừa dư 2 động từ chính (is ... is) trong cùng 1 câu vừa lặp nghĩa thừa "is very beneficial".',
          'Mắc lỗi chắp 2 động từ (is ... is good for) và đảo lộn chủ ngữ giả "It" với cụm "good for".',
          'Thiếu chủ ngữ chính hợp lệ trước "is helpful" và lặp nghĩa vì "in the best interests of" đã có nghĩa "helpful/beneficial" rồi.',
        ],
      },
      {
        id: 'pool-clause-2',
        construct_id: 'clause_and_redundancy',
        construct_label_vi: '2. Khung 1 động từ & Chống lặp nghĩa',
        theory_section_hint: 'core_meaning',
        prompt_vi:
          'Đánh giá nhóm câu sau về việc đào tạo kỹ năng số cho lực lượng lao động — câu nào viết đúng ngữ pháp IELTS?',
        scenario_en: 'Corporations / fund digital skills training / workforce',
        options: [
          'It is in the best interests of corporations is advantageous to fund digital training.',
          'Corporations in the best interests of digital training to fund their staff.',
          'In the best interests of corporations to fund digital training.',
          'It is in the best interests of corporations to fund digital training for staff.',
        ],
        correct_index: 3,
        option_feedback_vi: [
          'Dư động từ chính ("is ... is advantageous") và lặp nghĩa vì "in the best interests of" vốn đã mang nghĩa "advantageous".',
          'Câu cụt thiếu động từ chính hoàn chỉnh ("Corporations in the best interests..." không tạo thành mệnh đề).',
          'Mất chủ ngữ giả "It" và động từ chính "is" ở đầu câu — biến cả câu thành một mảnh cụm từ chưa hoàn chỉnh (fragment).',
          'Chính xác! Chủ ngữ giả "It is" + in the best interests of [corporations] + to fund... đảm bảo đúng khung 1 động từ chính.',
        ],
      },
      {
        id: 'pool-clause-3',
        construct_id: 'clause_and_redundancy',
        construct_label_vi: '2. Khung 1 động từ & Chống lặp nghĩa',
        theory_section_hint: 'xray_mistakes',
        prompt_vi:
          'Câu nào dùng chuẩn thành ngữ cho ý "Cấp học bổng cho sinh viên khó khăn mang lại lợi ích lâu dài cho xã hội"?',
        scenario_en: 'Granting scholarships / disadvantaged students / society',
        options: [
          'Granting scholarships to disadvantaged students is in the best interests of society.',
          'Granting scholarships is in the best interests of society plays a beneficial role.',
          'It is in the best interests of granting scholarships is good for society.',
          'It is in the best interests of society good for granting scholarships.',
        ],
        correct_index: 0,
        option_feedback_vi: [
          'Chuẩn xác! Cụm danh động từ chủ ngữ dài đi với động từ chia số ít "is" duy nhất và kết thúc gọn bằng "of society".',
          'Dính lỗi ghép 2 động từ chính không liên kết (is ... plays) và lặp nghĩa thừa "beneficial".',
          'Vừa sai đối tượng sau "of" ("granting scholarships" là hành động, không phải người hưởng lợi), vừa dư động từ "is ... is good for".',
          'Vẫn nhồi thêm tính từ "good for" gây lặp nghĩa thừa và sai ngữ pháp sau danh từ "society".',
        ],
      },
      {
        id: 'pool-clause-4',
        construct_id: 'clause_and_redundancy',
        construct_label_vi: '2. Khung 1 động từ & Chống lặp nghĩa',
        theory_section_hint: 'core_meaning',
        prompt_vi:
          'Trong đoạn văn về bảo mật dữ liệu người dùng, lựa chọn nào KHÔNG bị dư động từ hay lặp nghĩa?',
        scenario_en: 'Tech firms / strengthen user data protection',
        options: [
          'It is in the best interests of tech firms strengthen user data protection.',
          'It is in the best interests of tech firms to strengthen user data protection.',
          'It is in the best interests of tech firms is helpful to protect user data.',
          'Strengthening user data is in the best interests of tech firms are beneficial.',
        ],
        correct_index: 1,
        option_feedback_vi: [
          'Thiếu "to" trước động từ nguyên mẫu ("to strengthen"): sau cụm tính/giới từ "in the best interests of [Ai đó]" buộc phải dùng "to V".',
          'Chuẩn xác! Đúng cấu trúc It is in the best interests of [tech firms] + to strengthen..., súc tích và không thừa từ.',
          'Thừa động từ "is helpful" chèn giữa cụm danh từ và động từ "to protect", đồng thời lặp nghĩa.',
          'Mắc 2 lỗi: sai chia động từ và nhồi thêm cụm lặp nghĩa "are beneficial".',
        ],
      },

      // ===================== CONSTRUCT 3: purpose_vs_beneficiary (4 questions) =====================
      {
        id: 'pool-purpose-1',
        construct_id: 'purpose_vs_beneficiary',
        construct_label_vi: '3. Phân biệt Trạng ngữ Mục đích vs. Chủ ngữ giả',
        theory_section_hint: 'formulas',
        prompt_vi:
          'Muốn nhấn mạnh mục tiêu trừu tượng ngay đầu câu ("Vì sự minh bạch tài chính, các tổ chức công nên công khai ngân sách"), câu nào đúng?',
        scenario_en: 'Financial transparency / public institutions should publish budgets',
        options: [
          'It is in the interest of financial transparency, public institutions should publish budgets.',
          'In the interest of financial transparency, public institutions should publish their budgets.',
          'In the interest of financial transparency is public institutions should publish budgets.',
          'Publishing budgets is in the interest of financial transparency should be required.',
        ],
        correct_index: 1,
        option_feedback_vi: [
          'Lỗi ghép 2 mệnh đề độc lập bằng dấu phẩy (Comma Splice): đã có "It is..." ở đầu thì không được phẩy rồi viết tiếp một mệnh đề mới.',
          'Chính xác! Áp dụng Mẫu 3: "In the interest of + [Danh từ trừu tượng], S + V" (không có "It is", có dấu phẩy ngăn cách gọn gàng).',
          'Cụm trạng ngữ đầu câu không bao giờ có động từ "is" nối sang mệnh đề chính — hãy bỏ chữ "is" và thay bằng dấu phẩy.',
          'Chắp vá lộn xộn hai vị ngữ ("is ... should be required") khiến câu gãy cấu trúc.',
        ],
      },
      {
        id: 'pool-purpose-2',
        construct_id: 'purpose_vs_beneficiary',
        construct_label_vi: '3. Phân biệt Trạng ngữ Mục đích vs. Chủ ngữ giả',
        theory_section_hint: 'formulas',
        prompt_vi:
          'Tình huống: "Vì sự công bằng trong thi cử, điện thoại bị cấm trong phòng thi." Chọn câu áp dụng đúng Mẫu 3:',
        scenario_en: 'Exam fairness / mobile phones must be banned in test rooms',
        options: [
          'In the interest of exam fairness is mobile phones must be banned.',
          'It is in the interest of exam fairness to mobile phones must be banned.',
          'In the interests of exam fairness, mobile phones must be banned in test rooms.',
          'Exam fairness is in the best interests of mobile phones must be banned.',
        ],
        correct_index: 2,
        option_feedback_vi: [
          'Thừa chữ "is" sau cụm trạng ngữ mở đầu câu — khi có S + V phía sau, ta chỉ dùng dấu phẩy.',
          'Nhầm giữa Mẫu 1 ("It is ... to V") và Mẫu 3 ("In the interest of N, S + V"): sau "to" không thể đặt cả mệnh đề "mobile phones must...".',
          'Hoàn hảo! Cụm trạng ngữ mục đích "In the interests of [N trừu tượng]," đứng trước mệnh đề chính đầy đủ S + V.',
          'Lắp sai chủ ngữ và chèn 2 động từ chính không liên kết trong cùng một câu.',
        ],
      },
      {
        id: 'pool-purpose-3',
        construct_id: 'purpose_vs_beneficiary',
        construct_label_vi: '3. Phân biệt Trạng ngữ Mục đích vs. Chủ ngữ giả',
        theory_section_hint: 'formulas',
        prompt_vi:
          'Trong ngữ cảnh hàng không ("Vì an toàn bay, mọi hành lý đều phải qua máy soi"), câu nào dùng đúng ngữ pháp?',
        scenario_en: 'Aviation safety / all luggage undergoes strict screening',
        options: [
          'In the interest of aviation safety, all luggage undergoes strict screening.',
          'In the interest of aviation safety all luggage to undergo strict screening.',
          'It is in the best interests of aviation safety to undergo strict screening.',
          'It is in the interest of aviation safety is all luggage undergoes screening.',
        ],
        correct_index: 0,
        option_feedback_vi: [
          'Chuẩn xác! Cụm "In the interest of aviation safety," đóng vai trò trạng ngữ chỉ mục đích, theo sau là mệnh đề chính S + V hoàn chỉnh.',
          'Động từ chính phía sau lại để dạng "to undergo" khiến mệnh đề chính bị thiếu động từ chia thì.',
          'Dùng "aviation safety" làm chủ thể thực hiện "to undergo screening" là vô lý về nghĩa (an toàn không thể đi qua máy soi).',
          'Nhầm lẫn ghép cả "It is..." lẫn "...is all luggage..." làm câu có tới 3 động từ chia thì.',
        ],
      },
      {
        id: 'pool-purpose-4',
        construct_id: 'purpose_vs_beneficiary',
        construct_label_vi: '3. Phân biệt Trạng ngữ Mục đích vs. Chủ ngữ giả',
        theory_section_hint: 'formulas',
        prompt_vi:
          'Khi nào em phải dùng "It is in the best interests of ... to V" thay vì "In the interest of ..., S + V"?',
        scenario_en: 'Comparing Pattern 1 vs Pattern 3 in real writing',
        options: [
          'Khi câu KHÔNG có mệnh đề S + V riêng phía sau, mà cần nói [Ai đó/Tổ chức] làm hành động "to V" ngay trong cùng một mệnh đề.',
          'Khi muốn dùng cả "beneficial" phía sau cho câu dài hơn.',
          'Khi phía sau là một dấu phẩy ngăn cách với một mệnh đề hoàn chỉnh khác.',
          'Hai mẫu giống hệt nhau nên thêm hay bỏ "It is" lúc nào cũng được.',
        ],
        correct_index: 0,
        option_feedback_vi: [
          'Chính xác tuyệt đối! Mẫu 1 là 1 câu hoàn chỉnh có chủ ngữ giả "It is"; còn Mẫu 3 là cụm trạng ngữ mở đầu nên bắt buộc phải có mệnh đề S + V riêng phía sau dấu phẩy.',
          'Không bao giờ được thêm "beneficial" sau cấu trúc này dù dùng Mẫu 1 hay Mẫu 3.',
          'Ngược lại! Khi sau dấu phẩy đã có mệnh đề S + V riêng, ta phải bỏ "It is" để dùng Mẫu 3 (cụm trạng ngữ), tránh lỗi Comma Splice.',
          'Rất nguy hiểm nếu nghĩ vậy: bỏ "It is" mà thiếu S + V sẽ thành câu cụt; thêm "It is" mà có thêm ", S + V" sẽ thành lỗi ghép câu sai ngữ pháp.',
        ],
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
          'It is in the best interests of students to be given more practical career advice.',
        marked_sentence:
          '[A: It is] in [B: the best interests] of [C: students to be given] more [D: practical career advice].',
        sentence_parts: parseMarkedErrorSentence(
          '[A: It is] in [B: the best interests] of [C: students to be given] more [D: practical career advice].'
        ),
        error_option: 'C',
        accepted_replacements: [
          'schools to give',
          'schools to give students',
          'schools to provide',
          'schools to provide students',
          'schools to offer',
          'schools to offer students',
          'universities to give',
          'universities to give students',
          'universities to provide',
          'universities to provide students',
          'teachers to give',
          'teachers to give students',
          'teachers to provide',
          'teachers to offer',
          'educators to give',
          'educators to provide',
        ],
        replacement_regex:
          '^(?:the\\s+)?(?:schools?|universities|university|colleges?|teachers?|educators?|institutions?|counselors?|mentors?|parents?|companies|employers?)\\s+to\\s+(?:give|provide|offer)(?:\\s+(?:students|them))?$',
        distractor_notes: {
          A: 'Phần (A) "It is" là chủ ngữ giả chuẩn xác mở đầu Mẫu 1.',
          B: 'Phần (B) "the best interests" đã dùng số nhiều "interests" đi sau "in" là hoàn toàn chuẩn.',
          D: 'Phần (D) "practical career advice" là cụm danh từ không đếm được chuẩn xác (advice không có -s).',
        },
        subtle_hint_vi:
          "Hãy kiểm tra động từ sau 'of [Ai đó]' đang ở dạng chủ động hay bị động dịch từng chữ từ tiếng Việt.",
        trap_hint_vi:
          "Hãy kiểm tra động từ sau 'of [Ai đó]' đang ở dạng chủ động hay bị động dịch từng chữ từ tiếng Việt.",
        reference_answers: [
          'It is in the best interests of schools to give students more practical career advice.',
          'It is in the best interests of universities to provide students more practical career advice.',
        ],
        explanation_vi:
          'Sau "of" trong Mẫu 1 phải là chủ thể chủ động thực hiện hành động ("schools to give / provide..."), tránh dịch bị động gượng kiểu "students to be given".',
      },
      {
        id: 'ef-2',
        wrong_sentence:
          'It is in the best interests of the government is beneficial to invest heavily in public education.',
        marked_sentence:
          '[A: It is] in [B: the best interests] of [C: the government] [D: is beneficial to invest] heavily in public education.',
        sentence_parts: parseMarkedErrorSentence(
          '[A: It is] in [B: the best interests] of [C: the government] [D: is beneficial to invest] heavily in public education.'
        ),
        error_option: 'D',
        accepted_replacements: ['to invest'],
        distractor_notes: {
          A: 'Phần (A) "It is" là động từ chính duy nhất hợp lệ cho chủ ngữ giả đầu câu.',
          B: 'Phần (B) "the best interests" đúng chuẩn ngữ pháp số nhiều và collocation.',
          C: 'Phần (C) "the government" là chủ thể có quyền quyết định đầu tư giáo dục, đặt sau "of" rất chuẩn.',
        },
        subtle_hint_vi:
          "Đầu câu đã có 'It is in the best interests of...' rồi — hãy tìm chỗ bị dư thêm động từ chính và lặp lại nghĩa 'có lợi'.",
        trap_hint_vi:
          "Đầu câu đã có 'It is in the best interests of...' rồi — hãy tìm chỗ bị dư thêm động từ chính và lặp lại nghĩa 'có lợi'.",
        reference_answers: [
          'It is in the best interests of the government to invest heavily in public education.',
        ],
        explanation_vi:
          'Cụm "be in the best interests of" đã mang nghĩa "có lợi cho", nên không bao giờ gắn thêm "is beneficial" (vừa lặp nghĩa vừa thừa động từ chính "is ... is"); chỉ dùng "to invest".',
      },
      {
        id: 'ef-3',
        wrong_sentence:
          'Offering flexible working hours it is in the best interests of both companies and working parents.',
        marked_sentence:
          '[A: Offering] flexible working hours [B: it is in] [C: the best interests] of [D: both companies and working parents].',
        sentence_parts: parseMarkedErrorSentence(
          '[A: Offering] flexible working hours [B: it is in] [C: the best interests] of [D: both companies and working parents].'
        ),
        error_option: 'B',
        accepted_replacements: ['is in'],
        distractor_notes: {
          A: 'Phần (A) "Offering" là danh động từ (V-ing) mở đầu cụm chủ ngữ rất tự nhiên cho Mẫu 2.',
          C: 'Phần (C) "the best interests" dùng đúng dạng số nhiều chuẩn học thuật.',
          D: 'Phần (D) "both companies and working parents" là đối tượng hưởng lợi đúng nghĩa sau "of".',
        },
        subtle_hint_vi:
          'Khi cụm V-ing đứng đầu câu đã đóng vai trò làm chủ ngữ chính, hãy kiểm tra xem có từ nào bị lặp vai trò chủ ngữ không.',
        trap_hint_vi:
          'Khi cụm V-ing đứng đầu câu đã đóng vai trò làm chủ ngữ chính, hãy kiểm tra xem có từ nào bị lặp vai trò chủ ngữ không.',
        reference_answers: [
          'Offering flexible working hours is in the best interests of both companies and working parents.',
        ],
        explanation_vi:
          'Khi đưa cụm V-ing "Offering flexible working hours" lên làm chủ ngữ (Mẫu 2), ta nối thẳng với động từ "is in" — tuyệt đối không chèn thêm chủ ngữ giả "it".',
      },
      {
        id: 'ef-4',
        wrong_sentence:
          'It is in the interest of road safety, the authorities should impose stricter fines on drunk drivers.',
        marked_sentence:
          '[A: It is in] the interest of [B: road safety,] the authorities [C: should impose] stricter fines on [D: drunk drivers].',
        sentence_parts: parseMarkedErrorSentence(
          '[A: It is in] the interest of [B: road safety,] the authorities [C: should impose] stricter fines on [D: drunk drivers].'
        ),
        error_option: 'A',
        accepted_replacements: ['In'],
        distractor_notes: {
          B: 'Phần (B) "road safety," là danh từ mục tiêu chung đi kèm dấu phẩy tách mệnh đề chính — đúng chuẩn Mẫu 3.',
          C: 'Phần (C) "should impose" là động từ khuyết thiếu + V nguyên mẫu chuẩn xác cho "the authorities".',
          D: 'Phần (D) "drunk drivers" là tân ngữ đúng tự nhiên sau giới từ "impose ... on".',
        },
        subtle_hint_vi:
          'Phía sau dấu phẩy đã có một mệnh đề hoàn chỉnh (S + should impose...) — đầu câu ở đây là cụm giới từ chỉ mục đích chứ không phải mẫu câu chủ ngữ giả.',
        trap_hint_vi:
          'Phía sau dấu phẩy đã có một mệnh đề hoàn chỉnh (S + should impose...) — đầu câu ở đây là cụm giới từ chỉ mục đích chứ không phải mẫu câu chủ ngữ giả.',
        reference_answers: [
          'In the interest of road safety, the authorities should impose stricter fines on drunk drivers.',
        ],
        explanation_vi:
          'Vì vế sau dấu phẩy đã có S + V hoàn chỉnh ("the authorities should impose..."), đầu câu phải là cụm trạng ngữ giới từ "In the interest of road safety," chứ không dùng mệnh đề "It is in...".',
      },
    ],
    production_prompts: [
      {
        id: 'prod-1',
        topic_label: 'Sức khỏe & Phúc lợi người lao động',
        context_vi:
          'Viết 1 câu tiếng Anh bày tỏ rằng việc doanh nghiệp/nhà tuyển dụng chi trả khám sức khỏe định kỳ (hoặc giảm giờ làm thêm) mang lại lợi ích lâu dài cho cả công ty hoặc nhân viên.',
        required_hint_en:
          'Gợi ý áp dụng `Mẫu 1`: `"It is in the best interests of employers to..."` hoặc `Mẫu 2`: `"Providing / Reducing ... is in the best interests of..."`.',
        must_include_any: [
          'in the best interests of',
          'in the interest of',
          'in the interests of',
          'in the best interest of',
        ],
        vocab_scaffolds: [
          { en: 'fund regular health check-ups', vi: 'tài trợ khám sức khỏe định kỳ' },
          { en: 'curb excessive overtime', vi: 'hạn chế làm thêm quá giờ' },
          { en: 'boost long-term staff retention', vi: 'giữ chân nhân sự lâu dài' },
        ],
        sample_answer_en:
          'It is in the best interests of companies to fund regular health check-ups and curb excessive overtime to boost long-term staff retention.',
      },
      {
        id: 'prod-2',
        topic_label: 'Đầu tư Giáo dục / Bảo vệ Môi trường',
        context_vi:
          'Viết 1 câu tiếng Anh cho bài IELTS Task 2 nói rằng chính phủ đầu tư mạnh vào giáo dục công (hoặc giao thông xanh) là có lợi cho tương lai quốc gia / người dân.',
        required_hint_en:
          'Tuyệt đối KHÔNG dùng `"is beneficial"` hay `"good for"`, tránh lặp 2 chữ `"is ... is"`, và giữ thể chủ động tự nhiên.',
        must_include_any: [
          'in the best interests of',
          'in the interest of',
          'in the interests of',
          'in the best interest of',
        ],
        vocab_scaffolds: [
          { en: 'allocate more budget to...', vi: 'phân bổ thêm ngân sách cho...' },
          { en: 'renewable energy infrastructure', vi: 'hạ tầng năng lượng tái tạo' },
          { en: 'sustainable economic growth', vi: 'tăng trưởng kinh tế bền vững' },
        ],
        sample_answer_en:
          'Allocating more budget to public education and renewable energy infrastructure is in the best interests of sustainable economic growth.',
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
    min_words: 8,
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
        "marked_sentence": "[A: ...] ... [B: ...] ... [C: ...] ... [D: ...].",
        "error_option": "C",
        "accepted_replacements": ["cum sua chuan 1", "cum sua chuan 2"],
        "distractor_notes": {
          "A": "Phần (A) đúng vì...",
          "B": "Phần (B) đúng vì...",
          "D": "Phần (D) đúng vì..."
        },
        "subtle_hint_vi": "[Gợi ý tư duy ẩn — TUYỆT ĐỐI KHÔNG lộ vị trí A/B/C/D hay từ đáp án]",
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

const SEED_BY_STRUCTURE: UpsertStructureClinicInput[] = [
  SEED_IN_THE_BEST_INTERESTS_OF,
];

function normalizeStructureKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function findMatchingSeedForClinic(
  targetStructure: string
): UpsertStructureClinicInput | null {
  const norm = normalizeStructureKey(targetStructure);
  if (!norm) return null;
  for (const seed of SEED_BY_STRUCTURE) {
    const seedNorm = normalizeStructureKey(seed.target_structure);
    if (norm === seedNorm) return seed;
    if (
      norm.includes('interest') &&
      seedNorm.includes('in the best interests of')
    ) {
      return seed;
    }
  }
  return null;
}

/**
 * Resolves the Adaptive Concept Mastery pool for a clinic:
 * - Uses stored `theory_guide.concept_check_pool` when non-empty.
 * - Automatically upgrades legacy DB clinics whose `target_structure` matches a curated seed
 *   so students immediately experience the 12-question anti-guess Construct Validity Gate.
 */
export function resolveConceptCheckPoolForClinic(clinic: {
  target_structure: string;
  theory_guide: ClinicTheoryGuide;
}): ClinicConceptPoolQuestion[] {
  const storedPool = clinic.theory_guide.concept_check_pool;
  if (Array.isArray(storedPool) && storedPool.length > 0) {
    return storedPool;
  }

  const matchedSeed = findMatchingSeedForClinic(clinic.target_structure);
  if (matchedSeed?.theory_guide.concept_check_pool?.length) {
    return matchedSeed.theory_guide.concept_check_pool;
  }

  // Fallback: convert legacy `concept_check_questions` into unique constructs
  return (clinic.theory_guide.concept_check_questions ?? []).map((q, idx) => ({
    id: q.id || `legacy-cc-${idx + 1}`,
    construct_id: `legacy_construct_${idx + 1}`,
    construct_label_vi: `Khía cạnh ${idx + 1}`,
    prompt_vi: q.question_vi,
    options: q.options,
    correct_index: q.correct_index,
    option_feedback_vi: q.options.map((_, optIdx) =>
      optIdx === q.correct_index
        ? q.explanation_vi
        : `Chưa chính xác. Gợi ý kiểm tra lại phần Lý thuyết & Công thức trước khi thử câu khác.`
    ),
    theory_section_hint: 'xray_mistakes',
  }));
}

/**
 * Resolves Stage 3 (Error Doctor) items:
 * Automatically upgrades legacy Supabase clinics lacking A/B/C/D spot-the-error
 * fields when their target_structure matches a curated seed.
 */
export function resolveErrorFixesForClinic(clinic: {
  target_structure: string;
  practice_steps: ClinicPracticeSteps;
}): ClinicErrorFixItem[] {
  const stored = clinic.practice_steps?.error_fixes ?? [];
  if (stored.some((item) => isInteractiveErrorFixItem(item))) {
    return stored;
  }

  const matchedSeed = findMatchingSeedForClinic(clinic.target_structure);
  if (matchedSeed?.practice_steps.error_fixes?.length) {
    return matchedSeed.practice_steps.error_fixes;
  }

  return stored;
}

/**
 * Strips redundant "Đề đặt câu #1 · Chủ đề 1 · " prefixes so Stage 4 headers stay clean.
 */
export function cleanProductionTopicLabel(raw: string): string {
  return raw
    .replace(/^Đề\s*đặt\s*câu\s*#?\d+\s*[·•:\-–—]\s*/i, '')
    .replace(/^Chủ\s*đề\s*\d+\s*[·•:\-–—]\s*/i, '')
    .trim();
}

/**
 * Resolves Stage 4 production prompts and enriches legacy Supabase clinics with
 * matching seed academic collocation scaffolds (`vocab_scaffolds`) without needing SQL migration.
 */
export function resolveProductionPromptsForClinic(clinic: {
  target_structure: string;
  practice_steps: ClinicPracticeSteps;
}): ClinicProductionPrompt[] {
  const stored = clinic.practice_steps?.production_prompts ?? [];
  const matchedSeed = findMatchingSeedForClinic(clinic.target_structure);
  const seedPrompts = matchedSeed?.practice_steps.production_prompts ?? [];

  return stored.map((prompt, idx) => {
    const cleanedTopic = cleanProductionTopicLabel(prompt.topic_label || '');
    const seedMatch =
      seedPrompts.find((sp) => sp.id === prompt.id) ?? seedPrompts[idx];
    const resolvedScaffolds =
      Array.isArray(prompt.vocab_scaffolds) && prompt.vocab_scaffolds.length > 0
        ? prompt.vocab_scaffolds
        : seedMatch?.vocab_scaffolds;

    const cleanedHint =
      prompt.required_hint_en && seedMatch?.required_hint_en && prompt.id === seedMatch.id
        ? prompt.required_hint_en.includes('`')
          ? prompt.required_hint_en
          : seedMatch.required_hint_en
        : prompt.required_hint_en;

    return {
      ...prompt,
      topic_label: cleanedTopic || prompt.topic_label,
      required_hint_en: cleanedHint,
      vocab_scaffolds: resolvedScaffolds,
    };
  });
}
