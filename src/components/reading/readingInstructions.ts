// Only translate complete, known instructions. A custom prompt may include names,
// links, a passage, or extra constraints that a generic format hint would lose.
const translations = new Map([
  ['Answer the questions below.', 'Trả lời các câu hỏi bên dưới.'],
  ['Answer the questions.', 'Trả lời các câu hỏi.'],
  ['Choose one answer.', 'Chọn một đáp án.'],
  ['Choose the best answer.', 'Chọn đáp án phù hợp nhất.'],
  ['Choose the best answer (A, B, or C).', 'Chọn đáp án phù hợp nhất (A, B hoặc C).'],
  ['Choose the correct answer.', 'Chọn đáp án đúng.'],
  ['Choose the correct words.', 'Chọn các từ đúng.'],
  ['Choose the question word.', 'Chọn từ để hỏi.'],
  ['Choose the correct question word.', 'Chọn từ để hỏi phù hợp.'],
  ['Then answer each question in the box below it.', 'Sau đó, trả lời từng câu hỏi trong ô ngay bên dưới.'],
  ['Are the sentences true or false?', 'Các câu sau đúng hay sai?'],
  ['Are these sentences true or false?', 'Các câu này đúng hay sai?'],
  ['Correct the false sentences.', 'Sửa lại các câu sai.'],
  ['Correct the false statements.', 'Sửa lại các nhận định sai.'],
  ['Rewrite the false sentences.', 'Viết lại các câu sai cho đúng.'],
  ['Complete the sentences with the correct words.', 'Điền từ thích hợp để hoàn thành các câu.'],
  ['Complete the sentences with the words.', 'Dùng các từ đã cho để hoàn thành các câu.'],
  ['Complete the sentences.', 'Hoàn thành các câu.'],
  ['Complete the text with the names.', 'Điền các tên đã cho để hoàn thành đoạn văn.'],
  ['Replace the underlined words with the words below.', 'Thay các từ được gạch chân bằng các từ bên dưới.'],
  ['Match the sentence halves.', 'Nối hai vế của mỗi câu.'],
  ['Match the halves of the sentences.', 'Nối hai vế của mỗi câu.'],
  ['Match these halves of sentences about Buck and Spitz. Add the connecting words in Part B.',
    'Nối hai vế của mỗi câu về Buck và Spitz. Thêm từ nối ở phần B.'],
  ['Use these words to join your sentences. Use each twice.', 'Dùng các từ sau để nối câu. Mỗi từ dùng hai lần.'],
  ['Use each twice.', 'Mỗi từ dùng hai lần.'],
  ['Put the sentences in the correct order.', 'Sắp xếp các câu theo đúng thứ tự.'],
  ['Put the events in the correct order.', 'Sắp xếp các sự kiện theo đúng thứ tự.'],
  ['Put the six events in the correct order.', 'Sắp xếp sáu sự kiện theo đúng thứ tự.'],
  ['Put sentences a–f in the correct order.', 'Sắp xếp các câu a–f theo đúng thứ tự.'],
  ['Put the sentence beginnings in story order.', 'Sắp xếp các vế đầu theo trình tự trong truyện.'],
  ['Arrange the conversation.', 'Sắp xếp các lời thoại theo đúng thứ tự.'],
  ['Choose the speakers.', 'Chọn người nói.'],

  // Ellis Island
  ['Read the back cover and the contents page. How much do you know about the story? Check (✓) the true sentences.',
    'Đọc bìa sau và mục lục. Em biết gì về câu chuyện? Đánh dấu (✓) vào những câu đúng.'],
  ['Imagine it is the year 1910 and you are moving to the USA from another country. Answer the questions.',
    'Hãy tưởng tượng vào năm 1910 em đang chuyển từ một nước khác đến Mỹ. Trả lời các câu hỏi.'],
  ['RESEARCH: Find answers to these questions about Ellis Island.',
    'Tìm hiểu về đảo Ellis để trả lời các câu hỏi sau.'],
  ['Check (✓) the four correct sentences.', 'Đánh dấu (✓) vào bốn câu đúng.'],
  ['Complete the sentences with looked, sounded, or felt.', 'Điền looked, sounded hoặc felt để hoàn thành các câu.'],
  ['DECODE: Read this text from the story and underline (click) the words her, his, and him.',
    'Đọc đoạn trích và nhấn vào các từ her, his và him để gạch chân.'],
  ['Match the underlined words from exercise 2 to the meanings below.',
    'Nối các từ đã gạch chân ở bài 2 với nghĩa tương ứng bên dưới.'],
  ['THINK CRITICALLY: Read the discussion. Who do you agree with most, Speaker A or Speaker B?',
    'Đọc cuộc thảo luận. Em đồng ý với ai hơn, người nói A hay người nói B?'],
  ['Look at the conversation in exercise 1 again. Which two questions are used to get more information?',
    'Đọc lại cuộc hội thoại ở bài 1. Hai câu hỏi nào được dùng để tìm hiểu thêm thông tin?'],
  ['Think about Rosalia’s journey. Put these things in order, from hardest to easiest.',
    'Nhớ lại hành trình của Rosalia. Sắp xếp những việc sau từ khó nhất đến dễ nhất.'],
  ['COMMUNICATE: Discuss the most difficult time in Rosalia’s journey with a partner. Use the questions in exercise 2 to ask for more information.',
    'Cùng một bạn thảo luận về lúc khó khăn nhất trong hành trình của Rosalia. Dùng các câu hỏi ở bài 2 để hỏi thêm thông tin.'],
  ['Read this short profile of Charlie Chaplin and answer the questions.',
    'Đọc tiểu sử ngắn của Charlie Chaplin và trả lời các câu hỏi.'],
  ['RESEARCH: Now answer the questions in exercise 2 about another famous person who traveled through Ellis Island.',
    'Tìm hiểu về một người nổi tiếng khác từng đi qua đảo Ellis để trả lời các câu hỏi ở bài 2.'],
  ['CREATE: Use your answers from exercise 3 to write a short profile like the one about Charlie Chaplin.',
    'Dùng câu trả lời ở bài 3 để viết một tiểu sử ngắn theo mẫu về Charlie Chaplin.'],
]);

export function readingInstructionVi(instruction: string): string | undefined {
  const lines = instruction.trim().split(/\r?\n/u);
  const result: string[] = [];
  for (const line of lines) {
    const prefix = line.match(/^\d+(?:[–-]\d+)?[.)]\s+/u)?.[0] ?? '';
    const translation = translations.get(line.slice(prefix.length).trim());
    if (!translation) return;
    result.push(prefix + translation);
  }
  return result.join('\n');
}
