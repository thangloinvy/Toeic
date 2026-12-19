import assert from 'node:assert/strict';
import { parseSpeedReadingQuickImport } from '../speedReadingEngine';

const USER_SAMPLE = `Why Cities Need More Trees

Many big cities around the world are growing very fast. Every year, people build more tall buildings, wide roads, and large shopping centers. Because there are so many stone and metal buildings, big cities often become much hotter than the countryside. During the summer, the sun heats the dark roads all day. Even at night, the air stays warm and uncomfortable. Today, many city leaders know that one of the easiest ways to solve this problem is to plant more trees.

Trees help keep cities cool in two simple ways. First, their green leaves block the strong sunlight from hitting the ground and the walls of houses. When you stand under a big tree on a hot day, the air feels much cooler. Second, trees send water into the air through their leaves, which works like a natural cooling machine. Because of this, people living on green streets use less power to cool their homes, and they save money on their monthly bills.

Besides keeping the air cool, city trees also help when it rains heavily. In a city with only roads and buildings, rainwater has nowhere to go. The water runs quickly down the streets and can cause dangerous floods. However, tree leaves catch some of the falling rain, and tree roots pull water deep into the ground. This simple process slows the water down and keeps city streets safer during big storms.

Trees are also very good for human health. Cars and buses produce dirty air that makes it hard for some people to breathe. Trees help clean the air by taking in bad gases and giving out fresh air. In addition, studies show that people who walk in green parks feel calmer and happier than people who only walk near busy roads. Even hospital patients often get better faster when they can see trees outside their windows.

Planting and taking care of trees does cost cities some money at the beginning. However, the long-term value is much greater than the cost. Trees cool our streets, protect our homes from heavy rain, and help people live healthier lives.

5 Câu hỏi Kiểm tra Ý chính (Tắt bài trước khi chiếu):

Why do big cities stay warm even at night?
A. Because there are too many trees blocking the wind.
B. Because dark roads and stone or metal buildings hold heat from the sun.
C. Because people use too many cooling machines.
How do trees help people save money on monthly bills?
A. By selling fruit from city parks.
B. By stopping rain from breaking house windows.
C. By cooling the area so homes use less electricity.
How do trees reduce the danger of floods during heavy storms?
A. Leaves catch some rain and roots pull water into the ground.
B. Trees push rainwater quickly down the city streets.
C. Trees stop heavy rain from falling on big cities.
According to the passage, what happens to hospital patients who can see trees outside?
A. They spend less money at the hospital.
B. They often recover more quickly.
C. They want to walk near busy roads.
What is the writer's main conclusion about planting city trees?
A. It is too expensive for most big cities to do.
B. It only helps during hot summer months.
C. Its long-term benefits are much greater than the starting cost.

Đáp án nhanh cho GV: 1.B — 2.C — 3.A — 4.B — 5.C`;

// 1. Full natural Vietnamese/English format (exact user sample)
{
  const parsed = parseSpeedReadingQuickImport(USER_SAMPLE);
  assert.equal(parsed.hasExplicitTitle, true);
  assert.equal(parsed.title, 'Why Cities Need More Trees');
  assert.equal(parsed.hasExplicitTopic, false);
  assert.equal(parsed.hasExplicitCefr, false);
  assert.equal(parsed.hasExplicitTrack, false);
  assert.ok(!parsed.passage_text.includes('Why Cities Need More Trees'));
  assert.ok(!parsed.passage_text.includes('5 Câu hỏi'));
  assert.ok(!parsed.passage_text.includes('Đáp án nhanh'));
  assert.ok(parsed.passage_text.startsWith('Many big cities around the world'));
  assert.ok(parsed.word_count > 300);

  assert.equal(parsed.comprehension_questions.length, 5);
  assert.equal(parsed.answerKeyAppliedCount, 5);
  assert.deepEqual(
    parsed.comprehension_questions.map((q) => q.correct_option),
    ['B', 'C', 'A', 'B', 'C']
  );
  assert.equal(
    parsed.comprehension_questions[0].question,
    'Why do big cities stay warm even at night?'
  );
  assert.equal(parsed.comprehension_questions[0].options.D, '');
  assert.ok(parsed.comprehension_questions[0].options.B.includes('dark roads'));
  assert.equal(parsed.warnings.length, 0);
}

// 2. Questions-only paste (no heading, no passage) preserves empty passage_text so UI keeps teacher's passage
{
  const onlyQuestions = `Why do big cities stay warm even at night?
A. Too many trees.
B. Dark roads hold heat.
C. Too many cooling machines.

How do trees help save money?
A. Selling fruit.
B. Stopping rain.
C. Using less electricity.

Đáp án: 1.B - 2.C`;

  const parsed = parseSpeedReadingQuickImport(onlyQuestions);
  assert.equal(parsed.passage_text, '');
  assert.equal(parsed.hasExplicitTitle, false);
  assert.equal(parsed.comprehension_questions.length, 2);
  assert.equal(parsed.answerKeyAppliedCount, 2);
  assert.deepEqual(
    parsed.comprehension_questions.map((q) => q.correct_option),
    ['B', 'C']
  );
  assert.equal(parsed.warnings.length, 0);
}

// 3. Structured template with === PASSAGE ===, === QUIZ ===, === SCAN === still parses cleanly
{
  const structured = `Title: The Rise of Remote Collaboration
Topic: Workplace Technology
Level: B2
Track: ielts

=== PASSAGE ===
Remote collaboration tools have transformed teams. Engineers resolve conflicts within minutes.

=== QUIZ ===
1. What is the main benefit?
A. Replaces meetings.
B. Solves conflicts faster.
C. Ends time zones.
D. Writes reports.
Answer: B
Explanation: Paragraph 1 mentions solving conflicts within minutes.

=== SCAN ===
1. Find the benefit sentence. [20s] -> "resolve conflicts" | Sentence 2.`;

  const parsed = parseSpeedReadingQuickImport(structured);
  assert.equal(parsed.hasExplicitTitle, true);
  assert.equal(parsed.title, 'The Rise of Remote Collaboration');
  assert.equal(parsed.hasExplicitTopic, true);
  assert.equal(parsed.hasExplicitCefr, true);
  assert.equal(parsed.cefr_level, 'B2');
  assert.equal(parsed.hasExplicitTrack, true);
  assert.equal(parsed.track, 'ielts');
  assert.equal(parsed.comprehension_questions.length, 1);
  assert.equal(parsed.comprehension_questions[0].correct_option, 'B');
  assert.equal(parsed.scan_items.length, 1);
  assert.equal(parsed.scan_items[0].target_sentence_index, 1);
  assert.equal(parsed.warnings.length, 0);
}

// 4. JSON paste respects explicit flags and omits absent metadata
{
  const parsed = parseSpeedReadingQuickImport(
    JSON.stringify({
      quiz: [
        {
          question: 'Main idea?',
          options: { A: 'One', B: 'Two', C: 'Three' },
          answer: 'C',
        },
      ],
    })
  );
  assert.equal(parsed.hasExplicitTitle, false);
  assert.equal(parsed.hasExplicitTopic, false);
  assert.equal(parsed.hasExplicitCefr, false);
  assert.equal(parsed.hasExplicitTrack, false);
  assert.equal(parsed.passage_text, '');
  assert.equal(parsed.comprehension_questions.length, 1);
  assert.equal(parsed.comprehension_questions[0].correct_option, 'C');
}

console.log('✓ speedReadingQuickImport.test.ts: All Quick Import tests passed!');
