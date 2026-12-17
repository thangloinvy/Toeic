import assert from 'node:assert/strict';
import {
  STUDENT_ASSIGNMENT_KIND_LABELS,
  buildStudentAssignmentInviteMessage,
  buildStudentAssignmentLink,
  hasStudentDeepLinkTarget,
  parseStudentDeepLink,
} from '../studentAssignmentLinks';

console.log('Running studentAssignmentLinks.test.ts...');

const ORIGIN = 'https://fluencycoach.vercel.app';

// 1. All 8 target kinds produce exact HTTPS URLs & parse back faithfully
{
  const examUrl = buildStudentAssignmentLink(
    { kind: 'exam', code: 'ENG 101' },
    { origin: ORIGIN }
  );
  assert.equal(examUrl, `${ORIGIN}/exam/ENG%20101`);

  const bookUrl = buildStudentAssignmentLink(
    { kind: 'reading_book', bookId: 'rb-ellis' },
    { origin: ORIGIN }
  );
  assert.equal(bookUrl, `${ORIGIN}/student?tab=reading&bookId=rb-ellis`);
  const parsedBook = parseStudentDeepLink(new URL(bookUrl).search);
  assert.deepEqual(parsedBook, {
    tab: 'reading',
    room: null,
    bookId: 'rb-ellis',
    sectionId: null,
    videoId: null,
    taskId: null,
    clinicId: null,
  });
  assert.equal(hasStudentDeepLinkTarget(parsedBook), true);

  const secUrl = buildStudentAssignmentLink(
    { kind: 'reading_book', bookId: 'rb-ellis', sectionId: 'sec-2' },
    { origin: ORIGIN }
  );
  assert.equal(secUrl, `${ORIGIN}/student?tab=reading&bookId=rb-ellis&sectionId=sec-2`);
  const parsedSec = parseStudentDeepLink(new URL(secUrl).search);
  assert.equal(parsedSec.sectionId, 'sec-2');

  const wsUrl = buildStudentAssignmentLink(
    { kind: 'text_worksheet', worksheetId: 'ws-9', sectionId: 'sec-a' },
    { origin: ORIGIN }
  );
  const parsedWs = parseStudentDeepLink(new URL(wsUrl).search);
  assert.equal(parsedWs.tab, 'reading');
  assert.equal(parsedWs.bookId, 'ws-9');
  assert.equal(parsedWs.sectionId, 'sec-a');

  const vidUrl = buildStudentAssignmentLink(
    { kind: 'video_worksheet', videoId: 'vid-42' },
    { origin: ORIGIN }
  );
  assert.equal(vidUrl, `${ORIGIN}/student?room=video&videoId=vid-42`);
  const parsedVid = parseStudentDeepLink(new URL(vidUrl).search);
  assert.equal(parsedVid.room, 'video');
  assert.equal(parsedVid.videoId, 'vid-42');
  assert.equal(hasStudentDeepLinkTarget(parsedVid), true);

  const writeUrl = buildStudentAssignmentLink(
    { kind: 'writing_task', taskId: 'wt-1' },
    { origin: ORIGIN }
  );
  const parsedWrite = parseStudentDeepLink(new URL(writeUrl).search);
  assert.equal(parsedWrite.tab, 'writing');
  assert.equal(parsedWrite.taskId, 'wt-1');

  const clinicUrl = buildStudentAssignmentLink(
    { kind: 'structure_clinic', clinicId: 'sc-5' },
    { origin: ORIGIN }
  );
  const parsedClinic = parseStudentDeepLink(new URL(clinicUrl).search);
  assert.equal(parsedClinic.tab, 'writing');
  assert.equal(parsedClinic.clinicId, 'sc-5');

  const speakUrl = buildStudentAssignmentLink(
    { kind: 'speaking_task', taskId: 'sp-7' },
    { origin: ORIGIN }
  );
  const parsedSpeak = parseStudentDeepLink(new URL(speakUrl).search);
  assert.equal(parsedSpeak.tab, 'speaking');
  assert.equal(parsedSpeak.taskId, 'sp-7');

  const speedUrl = buildStudentAssignmentLink(
    { kind: 'speed_reading_task', taskId: 'sr-3' },
    { origin: ORIGIN }
  );
  const parsedSpeed = parseStudentDeepLink(new URL(speedUrl).search);
  assert.equal(parsedSpeed.tab, 'speed-reading');
  assert.equal(parsedSpeed.taskId, 'sr-3');

  console.log('✓ Test 1 passed: all 8 assignment link kinds build and parse symmetrically');
}

// 2. Hash / file:// fallback & inference & negative checks
{
  const fileBookUrl = buildStudentAssignmentLink(
    { kind: 'reading_book', bookId: 'rb-1', sectionId: 's-1' },
    { fileBaseHref: 'file:///app/index.html#old' }
  );
  assert.equal(fileBookUrl, 'file:///app/index.html#/student?tab=reading&bookId=rb-1&sectionId=s-1');
  const hashPart = `#${fileBookUrl.split('#')[1]}`;
  const parsedHash = parseStudentDeepLink('', hashPart);
  assert.equal(parsedHash.tab, 'reading');
  assert.equal(parsedHash.bookId, 'rb-1');
  assert.equal(parsedHash.sectionId, 's-1');

  // Infers tab/room from bookId, clinicId, videoId even when ?tab / ?room omitted
  assert.equal(parseStudentDeepLink('?bookId=b1').tab, 'reading');
  assert.equal(parseStudentDeepLink('?clinicId=c1').tab, 'writing');
  assert.equal(parseStudentDeepLink('?videoId=v1').room, 'video');

  // Plain tab URLs are not considered specific assignment deep links
  assert.equal(hasStudentDeepLinkTarget(parseStudentDeepLink('?tab=reading')), false);
  assert.equal(hasStudentDeepLinkTarget(parseStudentDeepLink('?tab=bogus&room=nope')), false);

  console.log('✓ Test 2 passed: file:// hash links, tab/room inference & negative target checks');
}

// 3. Track-neutral Vietnamese Zalo invite builder
{
  const readingInvite = buildStudentAssignmentInviteMessage({
    target: { kind: 'reading_book', bookId: 'rb-ellis', sectionId: 'sec-1' },
    title: 'Ellis Island',
    subtitle: 'Chapter 1',
    dueAt: '2026-12-20T12:00:00Z',
    link: `${ORIGIN}/student?tab=reading&bookId=rb-ellis&sectionId=sec-1`,
  });
  assert.ok(readingInvite.includes(STUDENT_ASSIGNMENT_KIND_LABELS.reading_book.toLowerCase()));
  assert.ok(readingInvite.includes('Ellis Island — Chapter 1'));
  assert.ok(readingInvite.includes(`${ORIGIN}/student?tab=reading&bookId=rb-ellis&sectionId=sec-1`));
  assert.ok(!readingInvite.includes('TOEIC'), 'Non-TOEIC invite must never hardcode TOEIC');
  assert.ok(!readingInvite.includes('PIN của em'), 'No student PIN leaked unless provided');

  const directExamInvite = buildStudentAssignmentInviteMessage({
    target: { kind: 'exam', code: 'IELTS-W1' },
    title: 'Task 2 Essay',
    recipientName: 'Huy',
    trackLabel: 'IELTS',
    timeLimitMinutes: 40,
    studentPin: '1234',
    link: `${ORIGIN}/exam/IELTS-W1`,
  });
  assert.ok(directExamInvite.includes('Chào Huy'));
  assert.ok(directExamInvite.includes('(IELTS)'));
  assert.ok(directExamInvite.includes('40 phút'));
  assert.ok(directExamInvite.includes('Mã PIN của em: 1234'));

  console.log('✓ Test 3 passed: track-neutral Zalo invite messages');
}

console.log('ALL studentAssignmentLinks TESTS PASSED!');
