import {
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionCategory,
  ReadingSectionRecord,
} from '../types/reading';

export interface ReadingSeedBundle {
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  activities: ReadingActivityRecord[];
}

export const ELLIS_ISLAND_BOOK_ID = 'rb-ellis-island';

interface SeedSectionDef {
  id: string;
  category: ReadingSectionCategory;
  title: string;
  sort_order: number;
  activities: Array<Omit<ReadingActivityRecord, 'section_id'>>;
}

const ELLIS_ISLAND_SECTIONS: SeedSectionDef[] = [
  // Section 1: Think Ahead
  {
    id: 'rs-ellis-01',
    category: 'pre_reading',
    title: 'Think Ahead',
    sort_order: 1,
    activities: [
      {
        id: 'ra-ellis-01-1',
        sort_order: 1,
        title: 'Exercise 1',
        instruction:
          '1. Read the back cover and the contents page. How much do you know about the story? Check (✓) the true sentences.',
        activity_type: 'multi_select',
        grading_mode: 'auto',
        payload: {
          items: [
            { id: '1', text: 'Rosalia moves to America.' },
            { id: '2', text: 'Rosalia was born in 1910.' },
            { id: '3', text: 'Rosalia travels across the Atlantic on a ship.' },
            { id: '4', text: 'Rosalia makes friends on the ship.' },
          ],
        },
        answer_key: ['1', '3', '4'],
      },
      {
        id: 'ra-ellis-01-2',
        sort_order: 2,
        title: 'Exercise 2',
        instruction:
          '2. Imagine it is the year 1910 and you are moving to the USA from another country. Answer the questions.',
        activity_type: 'short_answer',
        grading_mode: 'teacher_review',
        payload: {
          questions: [
            {
              id: '1',
              prompt:
                '1. You will never go back to your old country. Who are the people that you will never see again?',
            },
            {
              id: '2',
              prompt:
                '2. You can only take two suitcases. What will you pack to remember your old life?',
            },
            {
              id: '3',
              prompt:
                '3. You do not speak English and have never seen a city before. How will you feel when you arrive in New York City?',
            },
          ],
        },
        answer_key: null,
      },
      {
        id: 'ra-ellis-01-3',
        sort_order: 3,
        title: 'Exercise 3 (RESEARCH)',
        instruction: '3. RESEARCH: Find answers to these questions about Ellis Island.',
        activity_type: 'short_answer',
        grading_mode: 'teacher_review',
        payload: {
          questions: [
            { id: '1', prompt: '1. Where is Ellis Island?' },
            { id: '2', prompt: '2. Why is Ellis Island famous?' },
            { id: '3', prompt: '3. What can you see if you visit Ellis Island today?' },
          ],
        },
        answer_key: null,
      },
    ],
  },

  // Section 2: Chapter 1
  {
    id: 'rs-ellis-02',
    category: 'chapter_check',
    title: 'Chapter 1',
    sort_order: 2,
    activities: [
      {
        id: 'ra-ellis-02-1',
        sort_order: 1,
        title: 'Chapter 1 Check',
        instruction: 'Are the sentences true or false?',
        activity_type: 'true_false',
        grading_mode: 'auto',
        payload: {
          items: [
            {
              id: '1',
              text: 'Rosalia is looking in the boxes because she has moved to a new apartment.',
            },
            {
              id: '2',
              text: 'Rosalia often looks at her old red sketchbook.',
            },
            {
              id: '3',
              text: 'The sketchbook was from Rosalia’s friend, Nicoletta.',
            },
            {
              id: '4',
              text: 'Rosalia knows that Nicoletta is in Italy.',
            },
            {
              id: '5',
              text: 'Rosalia looks through the sketchbook with her children.',
            },
            {
              id: '6',
              text: 'Fifteen years ago, Rosalia left Italy and traveled to America by ship.',
            },
          ],
        },
        answer_key: null,
      },
    ],
  },

  // Section 3: Chapter 2
  {
    id: 'rs-ellis-03',
    category: 'chapter_check',
    title: 'Chapter 2',
    sort_order: 3,
    activities: [
      {
        id: 'ra-ellis-03-1',
        sort_order: 1,
        title: 'Chapter 2 Check',
        instruction: 'Complete the sentences with the correct words.',
        activity_type: 'fill_word_bank',
        grading_mode: 'auto',
        payload: {
          variant: 'sentence_list',
          reusable: false,
          word_bank: ['1908', 'in winter', 'November 2', 'October 5', 'three weeks'],
          items: [
            { id: '1', text: '_________ is Rosalia’s birthday.' },
            { id: '2', text: 'The ship from Sicily to New York took about _________.' },
            {
              id: '3',
              text: 'People in Sicily were poorer after the earthquake of _________.',
            },
            {
              id: '4',
              text: 'Traveling across the Atlantic in a ship was more dangerous _________.',
            },
            {
              id: '5',
              text: 'On _________, Rosalia got two presents: one from her grandmother and one from her friend.',
            },
          ],
        },
        answer_key: null,
      },
    ],
  },

  // Section 4: Chapter 3
  {
    id: 'rs-ellis-04',
    category: 'chapter_check',
    title: 'Chapter 3',
    sort_order: 4,
    activities: [
      {
        id: 'ra-ellis-04-1',
        sort_order: 1,
        title: 'Chapter 3 Check',
        instruction: 'Put sentences a–f in the correct order.',
        activity_type: 'ordering',
        grading_mode: 'auto',
        payload: {
          items: [
            { id: 'a', label: 'a', text: 'More passengers got onto the ship.' },
            { id: 'b', label: 'b', text: 'The family had breakfast.' },
            { id: 'c', label: 'c', text: 'Rosalia went to the cabin for the first time.' },
            { id: 'd', label: 'd', text: 'Rosalia and Arturo found a closet.' },
            { id: 'e', label: 'e', text: 'The ship left Palermo.' },
            { id: 'f', label: 'f', text: 'Rosalia changed her clothes behind a blanket.' },
          ],
        },
        answer_key: null,
      },
    ],
  },

  // Section 5: Chapter 4
  {
    id: 'rs-ellis-05',
    category: 'chapter_check',
    title: 'Chapter 4',
    sort_order: 5,
    activities: [
      {
        id: 'ra-ellis-05-1',
        sort_order: 1,
        title: 'Chapter 4 Check',
        instruction: 'Check (✓) the four correct sentences.',
        activity_type: 'multi_select',
        grading_mode: 'auto',
        payload: {
          max_select: 4,
          require_missed_evidence: true,
          passage:
            'In steerage, Rosalia met two sisters, Angelina and Carolina. Angelina and her family lived in the next village to Rosalia, and they soon became good friends. Carolina was older and often angry with Rosalia. Rosalia showed Vincenzo and Angelina her secret closet behind the stairs where she kept her sketchbook. Angelina’s and Rosalia’s fathers both thought that they could make more money in America than in Italy. Most of the people in steerage were poor and sad, and Rosalia did not enjoy playing cards. Her favorite time of day was when she drew pictures in her sketchbook on the deck. One afternoon, Rosalia was excited about seeing America soon and drew a group of people playing soccer.',
          items: [
            {
              id: '1',
              text: 'Rosalia was soon friends with Carolina.',
              correction:
                'Rosalia soon became good friends with Angelina, while Carolina was older and often angry with Rosalia.',
              evidence:
                'Angelina and her family lived in the next village to Rosalia, and they soon became good friends. Carolina was older and often angry with Rosalia.',
              keywords: ['Angelina', 'angry'],
            },
            {
              id: '2',
              text: 'Rosalia showed Vincenzo and Angelina the closet.',
              evidence:
                'Rosalia showed Vincenzo and Angelina her secret closet behind the stairs where she kept her sketchbook.',
            },
            {
              id: '3',
              text: 'Angelina’s and Rosalia’s fathers thought that they could make more money in America than in Italy.',
              evidence:
                'Angelina’s and Rosalia’s fathers both thought that they could make more money in America than in Italy.',
            },
            {
              id: '4',
              text: 'Rosalia was excited about seeing America.',
              evidence:
                'One afternoon, Rosalia was excited about seeing America soon and drew a group of people playing soccer.',
            },
            {
              id: '5',
              text: 'Rosalia’s favorite time of day was when she played cards.',
              correction:
                'Rosalia did not enjoy playing cards; her favorite time of day was when she drew pictures in her sketchbook on the deck.',
              evidence:
                'Rosalia did not enjoy playing cards. Her favorite time of day was when she drew pictures in her sketchbook on the deck.',
              keywords: ['drew', 'sketchbook'],
            },
            {
              id: '6',
              text: 'Rosalia drew a group of people playing soccer.',
              evidence:
                'One afternoon, Rosalia was excited about seeing America soon and drew a group of people playing soccer.',
            },
          ],
        },
        answer_key: null,
      },
    ],
  },

  // Section 6: Chapter 5
  {
    id: 'rs-ellis-06',
    category: 'chapter_check',
    title: 'Chapter 5',
    sort_order: 6,
    activities: [
      {
        id: 'ra-ellis-06-1',
        sort_order: 1,
        title: 'Chapter 5 Check',
        instruction: 'Match the sentence halves.',
        activity_type: 'matching',
        grading_mode: 'auto',
        payload: {
          left_items: [
            { id: '1', text: 'In the morning, Rosalia woke up...' },
            { id: '2', text: 'Carolina was wearing the necklace, ...' },
            { id: '3', text: 'Carolina pushed Vincenzo...' },
            { id: '4', text: 'Rosalia took the necklace...' },
            { id: '5', text: 'After dinner, Angelina talked to Rosalia, ...' },
            { id: '6', text: 'Rosalia went to the closet...' },
          ],
          right_items: [
            { id: 'a', text: 'and he hit his face on a door.' },
            { id: 'b', text: 'and saw Vincenzo’s badly hurt eye.' },
            { id: 'c', text: 'and couldn’t find her necklace.' },
            { id: 'd', text: 'and Rosalia thought that she was a thief.' },
            { id: 'e', text: 'and Rosalia decided to say sorry to Carolina.' },
            { id: 'f', text: 'and went to her bed to cry.' },
          ],
        },
        answer_key: {
          '1': 'c',
          '2': 'd',
          '3': 'a',
          '4': 'f',
          '5': 'e',
          '6': 'b',
        },
      },
    ],
  },

  // Section 7: Chapter 6
  {
    id: 'rs-ellis-07',
    category: 'chapter_check',
    title: 'Chapter 6',
    sort_order: 7,
    activities: [
      {
        id: 'ra-ellis-07-1',
        sort_order: 1,
        title: 'Chapter 6 Check',
        instruction: 'Put sentences a–f in the correct order.',
        activity_type: 'ordering',
        grading_mode: 'auto',
        payload: {
          items: [
            { id: 'a', label: 'a', text: 'Rosalia’s family got ready to arrive in New York.' },
            { id: 'b', label: 'b', text: 'Some sailors carried away a woman’s body.' },
            { id: 'c', label: 'c', text: 'After breakfast, Rosalia heard someone screaming.' },
            {
              id: 'd',
              label: 'd',
              text: 'Rosalia saw Vincenzo’s eye, and the corner of it was yellow.',
            },
            {
              id: 'e',
              label: 'e',
              text: 'The friends went to the secret closet and talked about Carolina’s brother.',
            },
            { id: 'f', label: 'f', text: 'During the terrible storm, Rosalia stayed in bed.' },
          ],
        },
        answer_key: null,
      },
    ],
  },

  // Section 8: Chapter 7
  {
    id: 'rs-ellis-08',
    category: 'chapter_check',
    title: 'Chapter 7',
    sort_order: 8,
    activities: [
      {
        id: 'ra-ellis-08-1',
        sort_order: 1,
        title: 'Chapter 7 Check',
        instruction: 'Choose the correct words.',
        activity_type: 'inline_choice',
        grading_mode: 'auto',
        payload: {
          items: [
            {
              id: '1',
              template: 'The {{first-class|steerage}} passengers got off before Ellis Island.',
              options: ['first-class', 'steerage'],
            },
            {
              id: '2',
              template:
                'The small boat took Rosalia and her family to {{Ellis Island|Manhattan Island}}.',
              options: ['Ellis Island', 'Manhattan Island'],
            },
            {
              id: '3',
              template:
                'The people who took everyone for their health checks on Ellis Island were called {{Watchmen|officials}}.',
              options: ['Watchmen', 'officials'],
            },
            {
              id: '4',
              template: 'Each passenger from the ship wore a {{label|hat}}.',
              options: ['label', 'hat'],
            },
            {
              id: '5',
              template: 'Doctors with hooks looked at people’s {{eyes|hands}}.',
              options: ['eyes', 'hands'],
            },
          ],
        },
        answer_key: null,
      },
    ],
  },

  // Section 9: Chapter 8
  {
    id: 'rs-ellis-09',
    category: 'chapter_check',
    title: 'Chapter 8',
    sort_order: 9,
    activities: [
      {
        id: 'ra-ellis-09-1',
        sort_order: 1,
        title: 'Chapter 8 Check',
        instruction: 'Are the sentences true or false?',
        activity_type: 'true_false',
        grading_mode: 'auto',
        payload: {
          items: [
            {
              id: '1',
              text: 'Rosalia could see Vincenzo from the far end of the Registry Room.',
            },
            { id: '2', text: 'Rosalia was born in Spadafora.' },
            {
              id: '3',
              text: 'Carolina cried because some of her family could not go to New York.',
            },
            { id: '4', text: 'Rosalia’s father had a new apartment and a new job.' },
            { id: '5', text: 'Vincenzo had to go back to Italy.' },
          ],
        },
        answer_key: null,
      },
    ],
  },

  // Section 10: Chapter 9
  {
    id: 'rs-ellis-10',
    category: 'chapter_check',
    title: 'Chapter 9',
    sort_order: 10,
    activities: [
      {
        id: 'ra-ellis-10-1',
        sort_order: 1,
        title: 'Chapter 9 Check',
        instruction: 'Complete the text with the names.',
        activity_type: 'fill_word_bank',
        grading_mode: 'auto',
        payload: {
          variant: 'cloze_passage',
          reusable: false,
          word_bank: ['Angelina', 'Carolina', 'Matteo', 'Rosalia', 'Vincenzo'],
          blank_ids: ['1', '2', '3', '4', '5'],
          passage:
            'Rosalia and {{1}} married and now live with their children, Giovanna and {{2}}. When {{3}} looks at her sketchbook, she thinks that the journey to New York feels like a very long time ago. She often sees her friends from the ship: {{4}} visited the new apartment today and {{5}} will visit tomorrow.',
        },
        answer_key: { '1': 'Vincenzo', '2': 'Matteo', '3': 'Rosalia', '4': 'Carolina', '5': 'Angelina' },
      },
    ],
  },

  // Section 11: Focus on Vocabulary
  {
    id: 'rs-ellis-11',
    category: 'vocabulary',
    title: 'Focus on Vocabulary',
    sort_order: 11,
    activities: [
      {
        id: 'ra-ellis-11-1',
        sort_order: 1,
        title: 'Exercise 1',
        instruction: '1. Complete the sentences with the words.',
        activity_type: 'fill_word_bank',
        grading_mode: 'auto',
        payload: {
          variant: 'sentence_list',
          reusable: false,
          word_bank: ['bunk bed', 'cabin', 'deck', 'flag', 'gangplank', 'pillow'],
          items: [
            {
              id: '1',
              text: "The __________ on the bed was old and dirty, so Rosalia didn't want it to touch her head.",
            },
            {
              id: '2',
              text: 'Rosalia only saw the sun when she went to the open __________.',
            },
            {
              id: '3',
              text: 'The new passengers walked onto the ship along the __________.',
            },
            {
              id: '4',
              text: 'Their __________ on the ship was dark and full of people.',
            },
            {
              id: '5',
              text: 'Rosalia got into the __________ above Arturo and tried to go to sleep.',
            },
            {
              id: '6',
              text: 'At Ellis Island, they saw an American __________ moving in the wind.',
            },
          ],
        },
        answer_key: {
          '1': 'pillow',
          '2': 'deck',
          '3': 'gangplank',
          '4': 'cabin',
          '5': 'bunk bed',
          '6': 'flag',
        },
      },
      {
        id: 'ra-ellis-11-2',
        sort_order: 2,
        title: 'Exercise 2',
        instruction: '2. Replace the underlined words with the words below.',
        activity_type: 'fill_word_bank',
        grading_mode: 'auto',
        payload: {
          variant: 'replace_underlined',
          reusable: false,
          word_bank: ['cheered', 'drew', 'kicked', 'waved', 'whispered'],
          items: [
            { id: '1', text: '"Maybe someone took your necklace!" she <u>said quietly</u>.' },
            { id: '2', text: 'When they arrived in New York, they <u>shouted happily</u>.' },
            { id: '3', text: 'I took out my pencil and <u>made a picture</u> of Ellis Island.' },
            {
              id: '4',
              text: '"Goodbye!" I said, and <u>moved my hand from side to side</u>.',
            },
            { id: '5', text: 'The ball came to him and he <u>hit it with his foot</u>.' },
          ],
        },
        answer_key: {
          '1': 'whispered',
          '2': 'cheered',
          '3': 'drew',
          '4': 'waved',
          '5': 'kicked',
        },
      },
    ],
  },

  // Section 12: Focus on Language
  {
    id: 'rs-ellis-12',
    category: 'language',
    title: 'Focus on Language',
    sort_order: 12,
    activities: [
      {
        id: 'ra-ellis-12-1',
        sort_order: 1,
        title: 'Exercise 1',
        instruction: '1. Complete the sentences with looked, sounded, or felt.',
        activity_type: 'fill_word_bank',
        grading_mode: 'auto',
        payload: {
          variant: 'sentence_list',
          reusable: true,
          word_bank: ['looked', 'sounded', 'felt'],
          example_text: "My father told me about the doctors' hooks. They *sounded* terrible.",
          items: [
            {
              id: '1',
              text: 'There were lots of people in the cabin, but I __________ lonely without any friends.',
            },
            {
              id: '2',
              text: '"I\'m OK," my mother said. But I saw her face, and she __________ very tired.',
            },
            {
              id: '3',
              text: 'I lay on the bed. It __________ hard and uncomfortable.',
            },
            {
              id: '4',
              text: 'The Statue of Liberty __________ tall and strong.',
            },
            {
              id: '5',
              text: 'I could hear people shouting on the open deck – they __________ happy.',
            },
          ],
        },
        answer_key: {
          '1': 'felt',
          '2': 'looked',
          '3': 'felt',
          '4': 'looked',
          '5': 'sounded',
        },
      },
      {
        id: 'ra-ellis-12-2',
        sort_order: 2,
        title: 'Exercise 2 (DECODE)',
        instruction:
          '2. DECODE: Read this text from the story and underline (click) the words her, his, and him.',
        activity_type: 'text_highlight',
        grading_mode: 'auto',
        payload: {
          text: 'Mother stood up quickly with Sebastiano in her arms, and Arturo and I followed her to the official at his high desk. Another man was standing by the desk. The official looked at some papers in front of him.',
          target_hint: 'her, his, him',
        },
        answer_key: ['7', '14', '19', '38'],
      },
      {
        id: 'ra-ellis-12-3',
        sort_order: 3,
        title: 'Exercise 3',
        instruction: '3. Match the underlined words from exercise 2 to the meanings below.',
        activity_type: 'matching',
        grading_mode: 'auto',
        payload: {
          left_items: [
            { id: '1', text: '1. my mother' },
            { id: '2', text: "2. my mother's" },
            { id: '3', text: '3. the official' },
            { id: '4', text: "4. the official's" },
          ],
          right_items: [
            { id: 'a', text: 'her ("in her arms")' },
            { id: 'b', text: 'her ("followed her")' },
            { id: 'c', text: 'his ("at his high desk")' },
            { id: 'd', text: 'him ("in front of him")' },
          ],
        },
        answer_key: {
          '1': 'b',
          '2': 'a',
          '3': 'd',
          '4': 'c',
        },
      },
    ],
  },

  // Section 13: Discussion
  {
    id: 'rs-ellis-13',
    category: 'discussion',
    title: 'Discussion',
    sort_order: 13,
    activities: [
      {
        id: 'ra-ellis-13-1',
        sort_order: 1,
        title: 'Exercise 1 (THINK CRITICALLY)',
        instruction:
          '1. THINK CRITICALLY: Read the discussion. Who do you agree with most, Speaker A or Speaker B?',
        activity_type: 'short_answer',
        grading_mode: 'opinion_only',
        payload: {
          dialogue_lines: [
            {
              speaker: 'A',
              text: 'I think that the most difficult time in Rosalia’s journey was when she left Sicily.',
            },
            { speaker: 'B', text: 'Why’s that?' },
            {
              speaker: 'A',
              text: 'She left her grandparents and knew that she wouldn’t see them again.',
            },
            {
              speaker: 'B',
              text: 'Oh, I don’t agree. I think that the most difficult time was when she went through Ellis Island.',
            },
            { speaker: 'A', text: 'Why do you think that?' },
            {
              speaker: 'B',
              text: 'Because her family had to have lots of health checks, and she was worried about her friend Vincenzo.',
            },
          ],
          choice_prompt: {
            label: 'Who do you agree with most?',
            options: ['Speaker A', 'Speaker B'],
          },
          questions: [
            {
              id: 'why',
              prompt: 'Why do you agree? (Optional short explanation)',
              placeholder: 'Write 1–2 sentences explaining your choice...',
            },
          ],
        },
        answer_key: null,
      },
      {
        id: 'ra-ellis-13-2',
        sort_order: 2,
        title: 'Exercise 2',
        instruction:
          '2. Look at the conversation in exercise 1 again. Which two questions are used to get more information?',
        activity_type: 'short_answer',
        grading_mode: 'teacher_review',
        payload: {
          reference_note: '"Why’s that?" và "Why do you think that?"',
          questions: [
            {
              id: 'q1',
              prompt: 'Question 1:',
              sample_answer: "Why's that?",
            },
            {
              id: 'q2',
              prompt: 'Question 2:',
              sample_answer: 'Why do you think that?',
            },
          ],
        },
        answer_key: null,
      },
      {
        id: 'ra-ellis-13-3',
        sort_order: 3,
        title: 'Exercise 3',
        instruction:
          '3. Think about Rosalia’s journey. Put these things in order, from hardest to easiest.',
        activity_type: 'ordering',
        grading_mode: 'opinion_only',
        payload: {
          top_label: 'Hardest (Khó khăn nhất)',
          bottom_label: 'Easiest (Dễ vượt qua nhất)',
          items: [
            { id: '1', text: 'saying goodbye to Sicily' },
            { id: '2', text: 'seeing the cabin for the first time' },
            { id: '3', text: 'losing her necklace' },
            { id: '4', text: 'the storm in the Atlantic' },
            { id: '5', text: 'going through Ellis Island' },
            { id: '6', text: 'worrying about Vincenzo' },
          ],
        },
        answer_key: null,
      },
      {
        id: 'ra-ellis-13-4',
        sort_order: 4,
        title: 'Exercise 4 (COMMUNICATE)',
        instruction:
          '4. COMMUNICATE: Discuss the most difficult time in Rosalia’s journey with a partner. Use the questions in exercise 2 to ask for more information.',
        activity_type: 'short_answer',
        grading_mode: 'opinion_only',
        payload: {
          questions: [
            {
              id: 'notes',
              prompt: 'Speaking notes (Ghi chú ý chính trước khi thảo luận trên lớp):',
              placeholder: 'Write key ideas you want to share...',
            },
          ],
          checklist_label: 'Em đã hoàn thành phần thảo luận với giáo viên/bạn học',
        },
        answer_key: null,
      },
    ],
  },

  // Section 14: Project
  {
    id: 'rs-ellis-14',
    category: 'project',
    title: 'Project',
    sort_order: 14,
    activities: [
      {
        id: 'ra-ellis-14-1',
        sort_order: 1,
        title: 'Exercises 1–2 (Model Profile)',
        instruction:
          '1–2. Read this short profile of Charlie Chaplin and answer the questions.',
        activity_type: 'short_answer',
        grading_mode: 'teacher_review',
        payload: {
          reading_box: {
            title: 'Charlie Chaplin',
            text: 'One of the people who traveled through Ellis Island was Charlie Chaplin. He was born in England in 1889, and he wanted to go to America to work at some of the theaters there. Later, Chaplin lived in Los Angeles and was in many of the world’s most famous silent movies. One of his movies was called The Immigrant, and it told the story of a poor man who moved to New York City.',
          },
          questions: [
            {
              id: '1',
              prompt: '1. Where was this person born?',
              sample_answer: 'England',
            },
            {
              id: '2',
              prompt: '2. Why did this person go to America?',
              sample_answer: 'To work at some of the theaters there',
            },
            {
              id: '3',
              prompt: '3. Where in America did this person live?',
              sample_answer: 'Los Angeles',
            },
            {
              id: '4',
              prompt: '4. Why was this person famous?',
              sample_answer:
                'He was in many of the world’s most famous silent movies, including The Immigrant',
            },
          ],
        },
        answer_key: null,
      },
      {
        id: 'ra-ellis-14-2',
        sort_order: 2,
        title: 'Exercise 3 (RESEARCH)',
        instruction:
          '3. RESEARCH: Now answer the questions in exercise 2 about another famous person who traveled through Ellis Island.',
        activity_type: 'short_answer',
        grading_mode: 'teacher_review',
        payload: {
          questions: [
            { id: 'name', prompt: 'Name of famous person:' },
            { id: '1', prompt: '1. Where was this person born?' },
            { id: '2', prompt: '2. Why did this person go to America?' },
            { id: '3', prompt: '3. Where in America did this person live?' },
            { id: '4', prompt: '4. Why was this person famous?' },
          ],
        },
        answer_key: null,
      },
      {
        id: 'ra-ellis-14-3',
        sort_order: 3,
        title: 'Exercise 4 (CREATE)',
        instruction:
          '4. CREATE: Use your answers from exercise 3 to write a short profile like the one about Charlie Chaplin.',
        activity_type: 'writing_project',
        grading_mode: 'teacher_review',
        payload: {
          model_profile: {
            title: 'Model Profile: Charlie Chaplin',
            text: 'One of the people who traveled through Ellis Island was Charlie Chaplin. He was born in England in 1889, and he wanted to go to America to work at some of the theaters there. Later, Chaplin lived in Los Angeles and was in many of the world’s most famous silent movies. One of his movies was called The Immigrant, and it told the story of a poor man who moved to New York City.',
          },
          prompt_hint:
            'Write 4–6 sentences introducing your chosen person, where they were born, why they traveled through Ellis Island, where they lived in America, and why they became famous.',
          placeholder: 'One of the people who traveled through Ellis Island was...',
        },
        answer_key: null,
      },
    ],
  },
];

export function buildEllisIslandSeedBundle(): ReadingSeedBundle {
  const book: ReadingBookRecord = {
    id: ELLIS_ISLAND_BOOK_ID,
    title: 'Ellis Island',
    author: 'John Escott',
    level: 'Graded Reader • A2 / B1',
    description:
      'Hành trình vượt Đại Tây Dương năm 1910 của cô bé Rosalia từ Sicily (Ý) đến đảo Ellis Island (New York) — Gồm 14 mục đọc hiểu, từ vựng, ngữ pháp, thảo luận và dự án viết.',
    cover_url: null,
    status: 'published',
    show_answers_after_submit: true,
    assigned_student_ids: [],
    created_at: '2026-12-03T08:00:00.000Z',
  };

  const sections: ReadingSectionRecord[] = ELLIS_ISLAND_SECTIONS.map((s) => ({
    id: s.id,
    book_id: book.id,
    category: s.category,
    title: s.title,
    sort_order: s.sort_order,
    is_unlocked: true,
  }));

  const activities: ReadingActivityRecord[] = ELLIS_ISLAND_SECTIONS.flatMap((s) =>
    s.activities.map((a) => ({
      ...a,
      section_id: s.id,
    }))
  );

  return {
    book,
    sections,
    activities,
  };
}
