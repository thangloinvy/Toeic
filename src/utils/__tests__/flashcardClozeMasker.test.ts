import {
  CLOZE_PLACEHOLDER,
  cleanTargetVocabWord,
  extractWordDisplayAndPhonetic,
  getNextRevealStep,
  getRevealStepPrompt,
  highlightTargetWordInSentence,
  maskTargetWordInSentence,
  mergePosAndIpa,
  splitExampleAndTranslation,
} from '../flashcardClozeMasker';
import { isValidVocabMediaUrl, normalizeMediaUrl } from '../vocabMedia';
import { pickMixedCardDirection } from '../vocabStudy';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      );
    }
  },
};

function main() {
  // 1. Required Case 1: phrasal verb "sign up"
  const signUp = maskTargetWordInSentence(
    'Would you like to sign up for the company retreat?',
    'sign up'
  );
  assert.equal(signUp.matched, true);
  assert.equal(
    signUp.maskedSentence,
    `Would you like to ${CLOZE_PLACEHOLDER} for the company retreat?`
  );
  assert.equal(signUp.matchedOriginalText, 'sign up');

  // 2. Required Case 2: irregular past phrasal verb "take over" -> "took over"
  const takeOver = maskTargetWordInSentence(
    'They took over the firm last year.',
    'take over'
  );
  assert.equal(takeOver.matched, true);
  assert.equal(
    takeOver.maskedSentence,
    `They ${CLOZE_PLACEHOLDER} the firm last year.`
  );
  assert.equal(takeOver.matchedOriginalText, 'took over');

  // 3. Required Case 3: consonant + y inflection "apply" -> "applies"
  const applies = maskTargetWordInSentence(
    'She applies for the position.',
    'apply'
  );
  assert.equal(applies.matched, true);
  assert.equal(
    applies.maskedSentence,
    `She ${CLOZE_PLACEHOLDER} for the position.`
  );
  assert.equal(applies.matchedOriginalText, 'applies');

  // 4. Separable phrasal verb: "turn down" separated by short object "the offer"
  const separated = maskTargetWordInSentence(
    'They turned the offer down politely.',
    'turn down'
  );
  assert.equal(separated.matched, true);
  assert.equal(
    separated.maskedSentence,
    `They ${CLOZE_PLACEHOLDER} the offer ${CLOZE_PLACEHOLDER} politely.`
  );
  assert.equal(separated.matchedOriginalTexts.length, 2);
  assert.equal(separated.matchedOriginalTexts[0], 'turned');
  assert.equal(separated.matchedOriginalTexts[1], 'down');

  // 5. Additional irregulars, doubled consonants, silent-e, and POS/IPA cleanup
  const wroteRes = maskTargetWordInSentence(
    'The director wrote a detailed memo.',
    'write (v.) /raɪt/'
  );
  assert.equal(wroteRes.matched, true);
  assert.equal(wroteRes.matchedOriginalText, 'wrote');
  assert.equal(
    wroteRes.maskedSentence,
    `The director ${CLOZE_PLACEHOLDER} a detailed memo.`
  );

  const submittedRes = maskTargetWordInSentence(
    'All applicants submitted their portfolios early.',
    'submit'
  );
  assert.equal(submittedRes.matched, true);
  assert.equal(submittedRes.matchedOriginalText, 'submitted');

  const makingRes = maskTargetWordInSentence(
    'Our engineering team is making steady progress.',
    'make'
  );
  assert.equal(makingRes.matched, true);
  assert.equal(makingRes.matchedOriginalText, 'making');

  // Uniform blank width regardless of target length
  assert.equal(applies.maskedSentence.includes(CLOZE_PLACEHOLDER), true);
  assert.equal(signUp.maskedSentence.includes(CLOZE_PLACEHOLDER), true);

  // Word boundary safety ("board" should not match "boardroom" partially)
  const boardBoundary = maskTargetWordInSentence(
    'We will board at Gate 12 near the boardroom.',
    'board'
  );
  assert.equal(
    boardBoundary.maskedSentence,
    `We will ${CLOZE_PLACEHOLDER} at Gate 12 near the boardroom.`
  );

  // Clean word & POS+IPA extraction/merging
  assert.equal(cleanTargetVocabWord('apply (v.) /əˈplaɪ/'), 'apply');
  assert.equal(cleanTargetVocabWord('turn down (phr.v)'), 'turn down');
  const extracted = extractWordDisplayAndPhonetic('take over', 'phr.v. /teɪk ˈoʊvər/');
  assert.equal(extracted.displayWord, 'take over');
  assert.equal(extracted.posLabel, 'phr.v.');
  assert.equal(extracted.ipa, '/teɪk ˈoʊvər/');
  assert.equal(mergePosAndIpa('v. /əˈdres/', '/əˈdres/'), 'v. /əˈdres/');

  // Highlight segments reuse cloze logic cleanly
  const highlighted = highlightTargetWordInSentence(
    'They took over the firm last year.',
    'take over'
  );
  assert.ok(highlighted.some((s) => s.isTarget && s.text === 'took over'));

  // 6. splitExampleAndTranslation across delimiters
  const splitNl = splitExampleAndTranslation(
    'They took over the firm last year.\nHọ đã tiếp quản công ty vào năm ngoái.'
  );
  assert.equal(splitNl.englishSentence, 'They took over the firm last year.');
  assert.equal(
    splitNl.vietnameseTranslation,
    'Họ đã tiếp quản công ty vào năm ngoái.'
  );

  const splitPipe = splitExampleAndTranslation(
    'She applies for the position. | Cô ấy nộp đơn cho vị trí đó.'
  );
  assert.equal(splitPipe.englishSentence, 'She applies for the position.');
  assert.equal(splitPipe.vietnameseTranslation, 'Cô ấy nộp đơn cho vị trí đó.');

  const splitParen = splitExampleAndTranslation(
    'Please sign up early. (Vui lòng đăng ký sớm.)'
  );
  assert.equal(splitParen.englishSentence, 'Please sign up early.');
  assert.equal(splitParen.vietnameseTranslation, 'Vui lòng đăng ký sớm.');

  const splitEnOnly = splitExampleAndTranslation(
    'The committee approved the budget yesterday.'
  );
  assert.equal(
    splitEnOnly.englishSentence,
    'The committee approved the budget yesterday.'
  );
  assert.equal(splitEnOnly.vietnameseTranslation, null);

  // 7. Auto-skip reveal steps when image or example is missing
  assert.equal(getNextRevealStep(0, true, true), 1);
  assert.equal(getNextRevealStep(1, true, true), 2);
  assert.equal(getNextRevealStep(2, true, true), 3);
  assert.equal(getNextRevealStep(0, false, true), 2);
  assert.equal(getNextRevealStep(0, false, false), 3);
  assert.equal(getNextRevealStep(1, true, false), 3);
  assert.ok(getRevealStepPrompt(0, true, true).includes('(1/3)'));
  assert.ok(getRevealStepPrompt(1, true, true).includes('(2/3)'));
  assert.ok(getRevealStepPrompt(2, true, true).includes('(3/3)'));

  // 8. Mixed direction preference: new -> en_to_vi, review -> vi_media_to_en
  assert.equal(pickMixedCardDirection({ mastery_level: 1 }, () => 0.5), 'en_to_vi');
  assert.equal(pickMixedCardDirection({ mastery_level: 2 }, () => 0.5), 'vi_media_to_en');

  // 9. Compressed WebP & SVG data image URL support
  assert.equal(isValidVocabMediaUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'), true);
  assert.equal(
    isValidVocabMediaUrl("data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E"),
    true
  );
  assert.equal(
    isValidVocabMediaUrl("data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E"),
    true
  );
  assert.equal(isValidVocabMediaUrl('https://upload.wikimedia.org/test.jpg'), true);
  assert.equal(isValidVocabMediaUrl('not-a-url'), false);
  const normWebp = normalizeMediaUrl('data:image/webp;base64,AAAA');
  assert.equal(normWebp.type, 'image');
  const normSvg = normalizeMediaUrl('data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E');
  assert.equal(normSvg.type, 'image');

  console.log('flashcardClozeMasker tests: all assertions passed');
}

main();
