import assert from 'node:assert/strict';
import type { ReadingSectionRecord } from '../../types/reading';
import {
  autoMatchAudioUrlsToSections,
  classifyAudioCandidateRole,
  computeProportionalChapterSegments,
  formatAudioTimestamp,
  isDefaultStoryAudioSection,
  isListeningReadingActivity,
  parseAudioTimestamp,
  parsePastedChapterTimestamps,
  resolveEffectiveSectionAudio,
  scopeAudioCandidatesForBook,
  snapSegmentsToNearestSilence,
  updateSegmentBoundaryWithCascade,
} from '../readingAudioSegmenter';
import {
  collectBookBase64Images,
  createStoredZipBlob,
  extractBase64ImagesFromMarkdown,
  replaceBase64ImagesWithUrls,
  slugifyBookKey,
} from '../readingBase64MediaOptimizer';
import {
  fetchGitHubRepoAndReleaseAudioPool,
  getSavedGitHubApiToken,
  normalizeDirectShareAudioUrl,
  parseGitHubAudioSourceInput,
  resolveAudioUrl,
  saveGitHubApiToken,
} from '../../services/audioUrlService';
import {
  buildAudioPlaybackCandidates,
  buildSameOriginAudioProxyUrl,
  getInitialPlayableAudioUrl,
  hasAudioFileMagicBytes,
  inferAudioMimeTypeFromUrl,
  isGitHubReleaseDownloadUrl,
  isProbablyGitLfsPointerText,
  normalizeApprovedGitHubReleaseAudioUrl,
  recoverPlayableAudioSrc,
  rewriteRawGitHubToMediaLfsUrl,
} from '../audioPlaybackHelper';

async function run(): Promise<void> {
  // 1. Timestamp formatting & parsing
  assert.equal(formatAudioTimestamp(0), '00:00');
  assert.equal(formatAudioTimestamp(125), '02:05');
  assert.equal(formatAudioTimestamp(3661), '1:01:01');
  assert.equal(parseAudioTimestamp('02:05'), 125);
  assert.equal(parseAudioTimestamp('1:01:01'), 3661);
  assert.equal(parseAudioTimestamp('95'), 95);
  assert.equal(parseAudioTimestamp('bad'), null);

  // 2. Proportional chapter segment allocation
  const segs = computeProportionalChapterSegments(
    [
      {
        id: 'sec-1',
        title: 'Chapter 1',
        word_count: 300,
        content_markdown: 'Story 1',
        category: 'chapter_check',
      },
      {
        id: 'sec-2',
        title: 'Chapter 2',
        word_count: 600,
        content_markdown: 'Story 2',
        category: 'chapter_check',
      },
      {
        id: 'sec-3',
        title: 'Empty Check',
        word_count: 0,
        content_markdown: '',
        category: 'discussion',
      },
    ],
    900
  );

  assert.equal(segs.length, 3);
  assert.equal(segs[0].included, true);
  assert.equal(segs[1].included, true);
  assert.equal(segs[2].included, false);
  assert.equal(segs[0].startSec, 0);
  assert.equal(segs[0].endSec, 300);
  assert.equal(segs[1].startSec, 300);
  assert.equal(segs[1].endSec, 900);

  // 3. Snap boundary to nearest silence midpoint
  const snapped = snapSegmentsToNearestSilence(segs, [120, 306, 850], 12);
  assert.equal(snapped[0].endSec, 306);
  assert.equal(snapped[1].startSec, 306);

  const farUnchanged = snapSegmentsToNearestSilence(segs, [250], 12);
  assert.equal(farUnchanged[0].endSec, 300);

  // 4. Base64 image extraction, collection & URL replacement
  assert.equal(slugifyBookKey('Robin Hood: Young Readers!'), 'robin-hood-young-readers');

  const sampleB64A = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const sampleB64B = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA';

  const makeSec = (
    partial: Partial<ReadingSectionRecord> & { id: string; title: string }
  ): ReadingSectionRecord => ({
    book_id: 'book-1',
    category: 'chapter_check',
    sort_order: 1,
    content_markdown: '',
    audio_url: null,
    audio_start_sec: null,
    audio_end_sec: null,
    word_count: 100,
    is_unlocked: true,
    ...partial,
  });

  const sections: ReadingSectionRecord[] = [
    makeSec({
      id: 'char-sec',
      title: 'People in the story',
      category: 'pre_reading',
      sort_order: 1,
      content_markdown: `![Robin](${sampleB64A})\n\n![Robin dup](${sampleB64A})`,
    }),
    makeSec({
      id: 'ch-1',
      title: 'Chapter 1',
      category: 'chapter_check',
      sort_order: 2,
      content_markdown: `![Forest](${sampleB64B})`,
    }),
  ];

  const extracted = extractBase64ImagesFromMarkdown(sections[0].content_markdown ?? '');
  assert.equal(extracted.length, 2);

  const collected = collectBookBase64Images('Robin Hood', sections);
  assert.equal(collected.length, 2, 'Deduplicates identical data URLs across markdown');
  assert.equal(collected[0].isCharacterSection, true);
  assert.equal(collected[0].suggestedFileName, 'robin-hood-s01-img01.webp');
  assert.equal(collected[1].isCharacterSection, false);
  assert.equal(collected[1].suggestedFileName, 'robin-hood-s02-img01.webp');

  const urlMap = new Map<string, string>([
    [sampleB64A, 'https://github.com/o/r/releases/download/tag/robin-hood-s01-img01.webp'],
  ]);
  const replaced = replaceBase64ImagesWithUrls(sections[0].content_markdown ?? '', urlMap);
  assert.equal(
    replaced,
    '![Robin](https://github.com/o/r/releases/download/tag/robin-hood-s01-img01.webp)\n\n![Robin dup](https://github.com/o/r/releases/download/tag/robin-hood-s01-img01.webp)'
  );

  // 5. Stored ZIP builder produces valid PKZIP headers & EOCD record
  const zipBlob = createStoredZipBlob([
    { name: 'img1.webp', bytes: new Uint8Array([1, 2, 3, 4]) },
    { name: 'img2.webp', bytes: new Uint8Array([5, 6, 7]) },
  ]);
  const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
  const dv = new DataView(zipBytes.buffer);
  assert.equal(dv.getUint32(0, true), 0x04034b50, 'Local file header signature');
  const eocdOffset = zipBytes.length - 22;
  assert.equal(dv.getUint32(eocdOffset, true), 0x06054b50, 'EOCD signature');
  assert.equal(dv.getUint16(eocdOffset + 10, true), 2, 'Total ZIP entry count');

  // 6. Story-Chapter-First role filter (chapters ON, intro/exercises/glossary OFF)
  assert.equal(
    isDefaultStoryAudioSection({
      title: 'Thông tin đầu sách',
      category: 'pre_reading',
      word_count: 35,
      content_markdown: 'Oxford Bookworms',
    }),
    false
  );
  assert.equal(
    isDefaultStoryAudioSection({
      title: 'Book brief',
      category: 'pre_reading',
      word_count: 140,
      content_markdown: 'This book introduces Robin Hood...',
    }),
    false
  );
  assert.equal(
    isDefaultStoryAudioSection({
      title: 'People in the story',
      category: 'pre_reading',
      word_count: 60,
      content_markdown: 'Robin, Sheriff...',
    }),
    false
  );
  assert.equal(
    isDefaultStoryAudioSection({
      title: 'Before Reading',
      category: 'pre_reading',
      word_count: 90,
      content_markdown: 'Think about...',
    }),
    false
  );
  assert.equal(
    isDefaultStoryAudioSection({
      title: 'Chapter 1 Check',
      category: 'chapter_check',
      word_count: 95,
      content_markdown: '1. True or false?',
    }),
    false
  );
  assert.equal(
    isDefaultStoryAudioSection({
      title: 'Glossary',
      category: 'vocabulary',
      word_count: 180,
      content_markdown: 'outlaw - criminal',
    }),
    false
  );
  assert.equal(
    isDefaultStoryAudioSection({
      title: 'Prologue',
      category: 'pre_reading',
      word_count: 120,
      content_markdown: 'Long ago in Nottingham...',
    }),
    true
  );
  assert.equal(
    isDefaultStoryAudioSection({
      title: 'Chapter 1: Into Sherwood',
      category: 'chapter_check',
      word_count: 420,
      content_markdown: 'Robin walked through the forest...',
    }),
    true
  );

  // 7. Intro & Outro offset proportional segmentation
  const offsetSegs = computeProportionalChapterSegments(
    [
      {
        id: 'intro-1',
        title: 'Book brief',
        word_count: 120,
        content_markdown: 'Summary...',
        category: 'pre_reading',
      },
      {
        id: 'ch-1',
        title: 'Chapter 1',
        word_count: 300,
        content_markdown: 'Chapter 1...',
        category: 'chapter_check',
      },
      {
        id: 'ch-2',
        title: 'Chapter 2',
        word_count: 600,
        content_markdown: 'Chapter 2...',
        category: 'chapter_check',
      },
      {
        id: 'act-end',
        title: 'Activities',
        word_count: 150,
        content_markdown: '1. Match...',
        category: 'discussion',
      },
    ],
    950,
    { introOffsetSec: 20, outroTrimSec: 30 }
  );
  assert.equal(offsetSegs[0].included, false, 'Book brief excluded by default');
  assert.equal(offsetSegs[3].included, false, 'Activities excluded by default');
  assert.equal(offsetSegs[1].startSec, 20, 'Starts after 20s intro offset');
  assert.equal(offsetSegs[1].endSec, 320, '300/900 of 900s = 300s -> ends at 320s');
  assert.equal(offsetSegs[2].startSec, 320);
  assert.equal(offsetSegs[2].endSec, 920, 'Ends before 30s outro trim');

  // 8. Cascade boundary update keeps adjacent chapters gapless & non-overlapping
  const cascaded = updateSegmentBoundaryWithCascade(
    offsetSegs,
    'ch-2',
    'startSec',
    350,
    true
  );
  assert.equal(cascaded[1].endSec, 350);
  assert.equal(cascaded[2].startSec, 350);

  // 9. Pasted timestamp parser
  const pasted = parsePastedChapterTimestamps(
    '00:25 Chapter 1: Into Sherwood\n04:10 - Chapter 2\n',
    offsetSegs,
    600
  );
  assert.equal(pasted.matchedCount, 2);
  assert.equal(pasted.segments[1].startSec, 25);
  assert.equal(pasted.segments[1].endSec, 250);
  assert.equal(pasted.segments[2].startSec, 250);
  assert.equal(pasted.segments[2].endSec, 600);

  // 10. Multi-file auto-match targets story chapters and skips supplementary items
  const multiMatch = autoMatchAudioUrlsToSections(
    [
      {
        id: 's-brief',
        title: 'Book brief',
        category: 'pre_reading',
        word_count: 100,
        content_markdown: 'Brief...',
      },
      {
        id: 's-pro',
        title: 'Prologue',
        category: 'pre_reading',
        word_count: 120,
        content_markdown: 'Prologue text...',
      },
      {
        id: 's-c1',
        title: 'Chapter 1',
        category: 'chapter_check',
        word_count: 350,
        content_markdown: 'Robin...',
      },
      {
        id: 's-c2',
        title: 'Chapter 2',
        category: 'chapter_check',
        word_count: 400,
        content_markdown: 'Sheriff...',
      },
      {
        id: 's-act',
        title: 'Activities',
        category: 'discussion',
        word_count: 80,
        content_markdown: 'Questions...',
      },
    ],
    [
      { name: '00_prologue.mp3', url: 'https://cdn.example.com/00_prologue.mp3' },
      { name: 'robin_ch02.mp3', url: 'https://cdn.example.com/robin_ch02.mp3' },
      { name: 'robin_ch01.mp3', url: 'https://cdn.example.com/robin_ch01.mp3' },
    ]
  );
  assert.equal(multiMatch.matchedCount, 3);
  assert.equal(multiMatch.urlBySectionId['s-pro'], 'https://cdn.example.com/00_prologue.mp3');
  assert.equal(multiMatch.urlBySectionId['s-c1'], 'https://cdn.example.com/robin_ch01.mp3');
  assert.equal(multiMatch.urlBySectionId['s-c2'], 'https://cdn.example.com/robin_ch02.mp3');
  assert.equal(multiMatch.urlBySectionId['s-brief'], undefined);
  assert.equal(multiMatch.urlBySectionId['s-act'], undefined);

  // 11. Effective audio resolver avoids standalone/segment conflicts & hides unchecked supplementary audio
  const allSegmentedSections = [
    { audio_start_sec: 20, audio_end_sec: 320 },
    { audio_start_sec: null, audio_end_sec: null },
  ];
  const standaloneAudio = resolveEffectiveSectionAudio(
    {
      title: 'Chapter 1',
      category: 'chapter_check',
      word_count: 300,
      content_markdown: 'Story...',
      audio_url: 'https://cdn.example.com/ch1.mp3',
      audio_start_sec: 120,
      audio_end_sec: 450,
    },
    'https://cdn.example.com/full-book.mp3',
    allSegmentedSections
  );
  assert.deepEqual(standaloneAudio, {
    url: 'https://cdn.example.com/ch1.mp3',
    mode: 'section_standalone',
    startSec: 0,
    endSec: null,
  });

  const bookSegmentedAudio = resolveEffectiveSectionAudio(
    {
      title: 'Chapter 1',
      category: 'chapter_check',
      word_count: 300,
      content_markdown: 'Story...',
      audio_url: null,
      audio_start_sec: 20,
      audio_end_sec: 320,
    },
    'https://cdn.example.com/full-book.mp3',
    allSegmentedSections
  );
  assert.deepEqual(bookSegmentedAudio, {
    url: 'https://cdn.example.com/full-book.mp3',
    mode: 'book_segment',
    startSec: 20,
    endSec: 320,
  });

  const uncheckedExerciseAudio = resolveEffectiveSectionAudio(
    {
      title: 'After Reading Activities',
      category: 'discussion',
      word_count: 150,
      content_markdown: 'Answer questions...',
      audio_url: null,
      audio_start_sec: null,
      audio_end_sec: null,
    },
    'https://cdn.example.com/full-book.mp3',
    allSegmentedSections
  );
  assert.equal(
    uncheckedExerciseAudio,
    null,
    'Supplementary sections without timestamps must NOT leak full book audio'
  );

  const legacyUnsegmentedStory = resolveEffectiveSectionAudio(
    {
      title: 'Chapter 1',
      category: 'chapter_check',
      word_count: 300,
      content_markdown: 'Story...',
      audio_url: null,
      audio_start_sec: null,
      audio_end_sec: null,
    },
    'https://cdn.example.com/full-book.mp3',
    [{ audio_start_sec: null, audio_end_sec: null }]
  );
  assert.deepEqual(legacyUnsegmentedStory, {
    url: 'https://cdn.example.com/full-book.mp3',
    mode: 'book_full_fallback',
    startSec: 0,
    endSec: null,
  });

  // 12. 17 bare tracks vs 7 chapters MUST NOT misassign tracks sequentially; descriptive tracks route to both chapters & Listening activities
  const robinSections = [
    { id: 'rh-char', title: 'The Characters', category: 'pre_reading' as const, word_count: 80, content_markdown: 'Robin Hood...' },
    { id: 'rh-intro', title: 'Introduction', category: 'pre_reading' as const, word_count: 95, content_markdown: 'Long ago in England...' },
    { id: 'rh-country', title: 'Robin Hood Country', category: 'pre_reading' as const, word_count: 140, content_markdown: 'Sherwood Forest...' },
    { id: 'rh-before', title: 'Before Reading', category: 'pre_reading' as const, word_count: 50, content_markdown: 'Listen and answer...' },
    ...Array.from({ length: 7 }, (_, i) => ({
      id: `rh-ch-${i + 1}`,
      title: `Chapter ${i + 1}`,
      category: 'chapter_check' as const,
      word_count: 350,
      content_markdown: `Story chapter ${i + 1}`,
    })),
  ];
  const robinActivities = [
    {
      id: 'act-before-listen',
      section_id: 'rh-before',
      title: 'Listening Check',
      instruction: 'Listen and choose the correct answers.',
      payload: {},
    },
    {
      id: 'act-ch1-listen',
      section_id: 'rh-ch-1',
      title: 'Chapter 1 Listening Exercise',
      instruction: 'Listen to Track 4 and fill in the blanks.',
      payload: {},
    },
  ];

  // 12a. 17 ambiguous bare tracks -> zero blind chapter guessing
  const bare17Tracks = Array.from({ length: 17 }, (_, i) => ({
    name: `Track ${String(i + 1).padStart(2, '0')}.mp3`,
    url: `https://cdn.example.com/track-${i + 1}.mp3`,
  }));
  const bareMatch = autoMatchAudioUrlsToSections(robinSections, bare17Tracks, robinActivities);
  assert.equal(bareMatch.matchedCount, 0, '17 bare tracks for 7 chapters must NOT guess Chapter 1..7 blindly');
  assert.equal(bareMatch.unmatchedCandidates.length, 17);

  // 12b. Descriptive tracks classify & route cleanly to Intro, Dossier, Story Chapters, and Listening Activities
  assert.equal(classifyAudioCandidateRole('04_chapter_1_listening.mp3'), 'listening_exercise');
  assert.equal(classifyAudioCandidateRole('02_robin_hood_country.mp3'), 'dossier_or_intro');
  assert.equal(classifyAudioCandidateRole('03_chapter_1.mp3'), 'story_chapter');
  assert.equal(isListeningReadingActivity(robinActivities[0]), true);

  const descriptiveTracks = [
    { name: '01_introduction.mp3', url: 'https://cdn.example.com/01_introduction.mp3' },
    { name: '02_robin_hood_country.mp3', url: 'https://cdn.example.com/02_robin_hood_country.mp3' },
    { name: '03_chapter_1.mp3', url: 'https://cdn.example.com/03_chapter_1.mp3' },
    { name: '04_chapter_1_listening.mp3', url: 'https://cdn.example.com/04_chapter_1_listening.mp3' },
    { name: '05_before_reading_listening.mp3', url: 'https://cdn.example.com/05_before_reading_listening.mp3' },
    { name: '06_chapter_2.mp3', url: 'https://cdn.example.com/06_chapter_2.mp3' },
  ];
  const smart17Match = autoMatchAudioUrlsToSections(robinSections, descriptiveTracks, robinActivities);
  assert.equal(smart17Match.urlBySectionId['rh-intro'], 'https://cdn.example.com/01_introduction.mp3');
  assert.equal(smart17Match.urlBySectionId['rh-country'], 'https://cdn.example.com/02_robin_hood_country.mp3');
  assert.equal(smart17Match.urlBySectionId['rh-ch-1'], 'https://cdn.example.com/03_chapter_1.mp3');
  assert.equal(smart17Match.urlBySectionId['rh-ch-2'], 'https://cdn.example.com/06_chapter_2.mp3');
  assert.equal(smart17Match.urlByActivityId['act-ch1-listen'], 'https://cdn.example.com/04_chapter_1_listening.mp3');
  assert.equal(smart17Match.urlByActivityId['act-before-listen'], 'https://cdn.example.com/05_before_reading_listening.mp3');

  // 13. Chapter-count vs track-count rules (N=N exact count & N+1 auto-skip File 1 intro) + 10s spokenTranscript matching
  const sevenStoryChapters = Array.from({ length: 7 }, (_, i) => ({
    id: `story-${i + 1}`,
    title: `Chapter ${i + 1}`,
    category: 'chapter_check' as const,
    word_count: 300,
    content_markdown: i === 0
      ? 'It was a warm sunny day in Sherwood Forest when Robin met a tall stranger.'
      : `Narrative prose for chapter ${i + 1}.`,
  }));

  // 13a. N = N (7 generic tracks for 7 chapters) -> 1-to-1 ordered match
  const exact7Tracks = Array.from({ length: 7 }, (_, i) => ({
    name: `track_${String(i + 1).padStart(2, '0')}.mp3`,
    url: `https://cdn.example.com/exact_${i + 1}.mp3`,
  }));
  const exactRes = autoMatchAudioUrlsToSections(sevenStoryChapters, exact7Tracks);
  assert.equal(exactRes.countStrategyUsed, 'exact_story_count');
  assert.equal(exactRes.urlBySectionId['story-1'], 'https://cdn.example.com/exact_1.mp3');
  assert.equal(exactRes.urlBySectionId['story-7'], 'https://cdn.example.com/exact_7.mp3');

  // 13b. N + 1 (8 generic tracks for 7 chapters) -> skip File 1 (likely Intro) & map tracks 2..8 -> chapters 1..7
  const plusOne8Tracks = Array.from({ length: 8 }, (_, i) => ({
    name: `file_${String(i + 1).padStart(2, '0')}.mp3`,
    url: `https://cdn.example.com/file_${i + 1}.mp3`,
  }));
  const plusOneRes = autoMatchAudioUrlsToSections(sevenStoryChapters, plusOne8Tracks);
  assert.equal(plusOneRes.countStrategyUsed, 'intro_skip_plus_one');
  assert.equal(plusOneRes.skippedIntroCandidate?.url, 'https://cdn.example.com/file_1.mp3');
  assert.equal(plusOneRes.urlBySectionId['story-1'], 'https://cdn.example.com/file_2.mp3');
  assert.equal(plusOneRes.urlBySectionId['story-7'], 'https://cdn.example.com/file_8.mp3');

  // When skipExtraLeadingIntroFile=false -> do not auto-skip File 1
  const noSkipRes = autoMatchAudioUrlsToSections(sevenStoryChapters, plusOne8Tracks, [], {
    skipExtraLeadingIntroFile: false,
  });
  assert.equal(noSkipRes.matchedCount, 0);

  // 13c. 10-second spoken opening transcript matching even with completely opaque filenames
  const transcriptTracks = [
    {
      name: 'opaque_a.mp3',
      url: 'https://cdn.example.com/opaque_a.mp3',
      spokenTranscript: 'It was a warm sunny day in Sherwood Forest when Robin met a tall stranger.',
    },
    {
      name: 'opaque_b.mp3',
      url: 'https://cdn.example.com/opaque_b.mp3',
      spokenTranscript: 'Chapter Two. Friar Tuck walked slowly beside the forest river.',
    },
    {
      name: 'opaque_c.mp3',
      url: 'https://cdn.example.com/opaque_c.mp3',
      spokenTranscript: 'Listening exercise. Listen to the guide and fill in the missing details.',
    },
  ];
  const transcriptRes = autoMatchAudioUrlsToSections(
    sevenStoryChapters.slice(0, 2),
    transcriptTracks,
    [
      {
        id: 'act-tour',
        section_id: 'story-1',
        title: 'Listening Guide',
        instruction: 'Listen to the guide and fill in the missing details.',
      },
    ]
  );
  assert.equal(transcriptRes.urlBySectionId['story-1'], 'https://cdn.example.com/opaque_a.mp3');
  assert.equal(transcriptRes.urlBySectionId['story-2'], 'https://cdn.example.com/opaque_b.mp3');
  assert.equal(transcriptRes.urlByActivityId['act-tour'], 'https://cdn.example.com/opaque_c.mp3');

  // 14. Share-link normalization (Google Drive / Dropbox / GitHub blob)
  assert.equal(
    normalizeDirectShareAudioUrl('https://drive.google.com/file/d/1AbCdEfGhIj/view?usp=sharing'),
    'https://drive.google.com/uc?export=download&id=1AbCdEfGhIj'
  );
  assert.equal(
    normalizeDirectShareAudioUrl('https://www.dropbox.com/s/abc/ch1.mp3?dl=0'),
    'https://www.dropbox.com/s/abc/ch1.mp3?raw=1'
  );
  assert.equal(
    resolveAudioUrl('https://github.com/user/repo/blob/main/audio/ch1.mp3'),
    'https://raw.githubusercontent.com/user/repo/main/audio/ch1.mp3'
  );

  // 15. Multi-book GitHub Repo parsing + Scoping + Teacher Manual Anchor preservation & sequence extrapolation
  const parsedRepo = parseGitHubAudioSourceInput('https://github.com/myuser/graded-readers-audio');
  assert.equal(parsedRepo?.kind, 'repo_and_releases');
  const parsedTree = parseGitHubAudioSourceInput('https://github.com/myuser/graded-readers-audio/tree/main/audio/Robin%20Hood');
  assert.equal(parsedTree?.kind, 'repo_tree');
  assert.equal(parsedTree?.branch, 'main');
  assert.equal(parsedTree?.subpath, 'audio/Robin Hood');
  const parsedTag = parseGitHubAudioSourceInput('https://github.com/myuser/graded-readers-audio/releases/tag/v2');
  assert.equal(parsedTag?.kind, 'single_release');
  assert.equal(parsedTag?.tag, 'v2');

  // 15b. Multi-book repo tracks (Ellis Island + Robin Hood + Sherlock Holmes) -> scope cleanly to Robin Hood
  const multiBookRepoPool = [
    {
      name: 'track_01.mp3',
      url: 'https://raw.githubusercontent.com/u/r/main/Ellis%20Island/track_01.mp3',
      groupLabel: 'Ellis Island',
      repoPath: 'Ellis Island/track_01.mp3',
    },
    {
      name: 'track_02.mp3',
      url: 'https://raw.githubusercontent.com/u/r/main/Ellis%20Island/track_02.mp3',
      groupLabel: 'Ellis Island',
      repoPath: 'Ellis Island/track_02.mp3',
    },
    {
      name: 'track_01.mp3',
      url: 'https://raw.githubusercontent.com/u/r/main/Robin%20Hood/track_01.mp3',
      groupLabel: 'Robin Hood',
      repoPath: 'Robin Hood/track_01.mp3',
    },
    {
      name: 'track_02.mp3',
      url: 'https://raw.githubusercontent.com/u/r/main/Robin%20Hood/track_02.mp3',
      groupLabel: 'Robin Hood',
      repoPath: 'Robin Hood/track_02.mp3',
    },
    {
      name: 'track_03.mp3',
      url: 'https://raw.githubusercontent.com/u/r/main/Robin%20Hood/track_03.mp3',
      groupLabel: 'Robin Hood',
      repoPath: 'Robin Hood/track_03.mp3',
    },
    {
      name: 'track_01.mp3',
      url: 'https://raw.githubusercontent.com/u/r/main/Sherlock/track_01.mp3',
      groupLabel: 'Sherlock',
      repoPath: 'Sherlock/track_01.mp3',
    },
  ];
  const scopedRobin = scopeAudioCandidatesForBook(multiBookRepoPool, {
    bookTitle: 'Robin Hood (Dominoes)',
  });
  assert.equal(scopedRobin.wasFiltered, true);
  assert.equal(scopedRobin.scopedGroupLabel, 'Robin Hood');
  assert.equal(scopedRobin.scopedCandidates.length, 3);
  assert.ok(scopedRobin.scopedCandidates.every((c) => c.groupLabel === 'Robin Hood'));

  // 15c. Teacher manually attaches 2 anchor links (Chapter 1 -> track_08, Chapter 4 -> track_11) inside opaque flat pool
  const flatMultiBookPool = Array.from({ length: 18 }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    return {
      name: `audio_part_${num}_story.mp3`, // Note: even if generic, let's test opaque `file_01.mp3`..`file_18.mp3`!
      url: `https://cdn.example.com/file_${num}.mp3`,
    };
  }).map((item, idx) => ({
    name: `file_${String(idx + 1).padStart(2, '0')}.mp3`,
    url: item.url,
  }));

  const anchoredRes = autoMatchAudioUrlsToSections(
    sevenStoryChapters,
    flatMultiBookPool,
    [],
    {
      bookTitle: 'Robin Hood',
      existingSectionUrls: {
        'story-1': 'https://cdn.example.com/file_08.mp3',
        'story-4': 'https://cdn.example.com/file_11.mp3',
      },
    }
  );
  assert.equal(anchoredRes.preservedAnchorsCount, 2, 'Manual anchors must be preserved');
  assert.equal(anchoredRes.urlBySectionId['story-1'], undefined, 'Must not overwrite existing manual anchor');
  assert.equal(anchoredRes.urlBySectionId['story-4'], undefined, 'Must not overwrite existing manual anchor');
  assert.equal(anchoredRes.urlBySectionId['story-2'], 'https://cdn.example.com/file_09.mp3');
  assert.equal(anchoredRes.urlBySectionId['story-3'], 'https://cdn.example.com/file_10.mp3');
  assert.equal(anchoredRes.urlBySectionId['story-5'], 'https://cdn.example.com/file_12.mp3');
  assert.equal(anchoredRes.urlBySectionId['story-6'], 'https://cdn.example.com/file_13.mp3');
  assert.equal(anchoredRes.urlBySectionId['story-7'], 'https://cdn.example.com/file_14.mp3');

  // 16. GitHub API HTTP 403 rate-limit friendly error, token storage & Authorization header forwarding
  const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  const origFetch = globalThis.fetch;
  const memStore = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memStore.set(k, String(v));
      },
      removeItem: (k: string) => {
        memStore.delete(k);
      },
      clear: () => memStore.clear(),
    },
  });

  try {
    saveGitHubApiToken('  ghp_demo_token_xyz  ');
    assert.equal(getSavedGitHubApiToken(), 'ghp_demo_token_xyz');
    saveGitHubApiToken('');
    assert.equal(getSavedGitHubApiToken(), '');

    // 16a. Simulate HTTP 403 rate limit from api.github.com (demo / unauthenticated context)
    globalThis.fetch = (async () =>
      new Response('API rate limit exceeded', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0' },
      })) as typeof fetch;

    await assert.rejects(
      () =>
        fetchGitHubRepoAndReleaseAudioPool(
          'https://github.com/demo-owner/rate-limited-repo',
          { bypassCache: true }
        ),
      /giới hạn lượt truy cập.*HTTP 403/i
    );

    // 16b. Verify saved/passed GitHub token is forwarded via Authorization header and caches cleanly
    const seenAuthHeaders: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      if (hdrs.Authorization) seenAuthHeaders.push(hdrs.Authorization);
      if (url.endsWith('/repos/demo-owner/rate-limited-repo')) {
        return new Response(JSON.stringify({ default_branch: 'main' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/git/trees/main')) {
        return new Response(
          JSON.stringify({
            tree: [
              { type: 'blob', path: 'Robin Hood/01_ch1.mp3', size: 12345 },
              { type: 'blob', path: 'README.md', size: 200 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/releases?')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const okPool = await fetchGitHubRepoAndReleaseAudioPool(
      'https://github.com/demo-owner/rate-limited-repo',
      { bypassCache: true, githubToken: 'ghp_custom_123' }
    );
    assert.equal(okPool.items.length, 1);
    assert.equal(okPool.items[0].name, '01_ch1.mp3');
    assert.equal(okPool.items[0].groupLabel, 'Robin Hood');
    assert.ok(
      seenAuthHeaders.length >= 2 &&
        seenAuthHeaders.every((h) => h === 'Bearer ghp_custom_123'),
      'All GitHub API requests should attach Bearer token when provided'
    );
  } finally {
    globalThis.fetch = origFetch;
    if (origLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: origLocalStorage,
      });
    }
  }

  // 17. Direct share URL normalization (/blob/, /raw/, spaces) & legacy word_count=0 story fallback
  assert.equal(
    normalizeDirectShareAudioUrl('https://github.com/u/r/raw/main/Robin Hood/ch 1.mp3?raw=true'),
    'https://raw.githubusercontent.com/u/r/main/Robin%20Hood/ch%201.mp3'
  );
  assert.equal(
    normalizeDirectShareAudioUrl('https://github.com/u/r/blob/main/audio/01.mp3'),
    'https://raw.githubusercontent.com/u/r/main/audio/01.mp3'
  );
  assert.equal(
    isDefaultStoryAudioSection({
      title: '1. The Sheriff Plan',
      category: 'chapter_check',
      word_count: 0,
      content_markdown: Array.from({ length: 85 }, (_, i) => `word${i}`).join(' '),
    }),
    true
  );

  // 18. In-browser audio recovery: Git LFS detection, octet-stream MP3 magic bytes & Edge stream proxy
  assert.equal(
    rewriteRawGitHubToMediaLfsUrl('https://raw.githubusercontent.com/u/r/main/audio/01.mp3'),
    'https://media.githubusercontent.com/media/u/r/main/audio/01.mp3'
  );
  assert.equal(
    isProbablyGitLfsPointerText(
      'version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 12345\n'
    ),
    true
  );
  assert.equal(inferAudioMimeTypeFromUrl('https://cdn.example.com/track.m4a', 'application/octet-stream'), 'audio/mp4');
  assert.equal(hasAudioFileMagicBytes(new Uint8Array([0x49, 0x44, 0x33, 0x03])), true, 'ID3 MP3');
  assert.equal(hasAudioFileMagicBytes(new Uint8Array([0x3c, 0x21, 0x44, 0x4f])), false, 'HTML not audio');

  const origFetchAudio = globalThis.fetch;
  const origCreateObjectUrl = URL.createObjectURL;
  try {
    globalThis.fetch = (async () =>
      new Response('version https://git-lfs.github.com/spec/v1\noid sha256:123\nsize 999\n', {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })) as typeof fetch;

    const lfsRecovered = await recoverPlayableAudioSrc(
      'https://raw.githubusercontent.com/u/r/main/Robin%20Hood/ch1.mp3',
      0
    );
    assert.ok(lfsRecovered);
    assert.equal(lfsRecovered.kind, 'lfs_media');
    assert.equal(
      lfsRecovered.src,
      'https://media.githubusercontent.com/media/u/r/main/Robin%20Hood/ch1.mp3'
    );

    // Binary MP3 served as application/octet-stream -> recovers cleanly to audio/mpeg Blob URL
    let createdBlobType = '';
    URL.createObjectURL = ((blob: Blob) => {
      createdBlobType = blob.type;
      return 'blob:recovered-mp3-1';
    }) as typeof URL.createObjectURL;

    globalThis.fetch = (async () =>
      new Response(new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00]), {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream' },
      })) as typeof fetch;

    const blobRecovered = await recoverPlayableAudioSrc(
      'https://cdn.example.com/ch1.mp3',
      0
    );
    assert.ok(blobRecovered);
    assert.equal(blobRecovered.kind, 'client_blob');
    assert.equal(blobRecovered.src, 'blob:recovered-mp3-1');
    assert.equal(createdBlobType, 'audio/mpeg');

    // 19. GitHub Release audio routing: skip guaranteed-CORS fetch(), prefer same-origin sin1 proxy -> Edge proxy -> direct
    const ghClipsUrl =
      'https://github.com/thangloinvy/toeic-clips/releases/download/ets22-t1/2022-T1-08.mp3';
    const ghM4aUrl =
      'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/audio/track.m4a';
    assert.equal(isGitHubReleaseDownloadUrl(ghClipsUrl), true);
    assert.equal(normalizeApprovedGitHubReleaseAudioUrl(ghClipsUrl), ghClipsUrl);
    assert.equal(normalizeApprovedGitHubReleaseAudioUrl(ghM4aUrl), ghM4aUrl);
    assert.equal(
      normalizeApprovedGitHubReleaseAudioUrl(
        'https://github.com/other/repo/releases/download/tag/a.mp3'
      ),
      null
    );
    assert.equal(
      normalizeApprovedGitHubReleaseAudioUrl(
        'https://github.com/thangloinvy/toeic-clips/releases/download/tag/a.mp3?sig=1'
      ),
      null
    );

    const httpsCandidates = buildAudioPlaybackCandidates(ghClipsUrl, {
      originOverride: 'https://fluencycoach.vercel.app',
      supabaseUrlOverride: 'https://proj.supabase.co',
    });
    assert.deepEqual(httpsCandidates, [
      `https://fluencycoach.vercel.app/api/audition-asset?url=${encodeURIComponent(ghClipsUrl)}`,
      `https://proj.supabase.co/functions/v1/resolve-media-url?mode=audio&url=${encodeURIComponent(ghClipsUrl)}`,
      ghClipsUrl,
    ]);
    assert.equal(
      getInitialPlayableAudioUrl(ghClipsUrl, {
        originOverride: 'https://fluencycoach.vercel.app',
        supabaseUrlOverride: 'https://proj.supabase.co',
      }),
      httpsCandidates[0]
    );

    // Local HTTP dev origins never route to /api/audition-asset (Vite SPA fallback)
    assert.equal(
      buildSameOriginAudioProxyUrl(ghClipsUrl, 'http://127.0.0.1:4277'),
      null
    );
    assert.deepEqual(
      buildAudioPlaybackCandidates(ghClipsUrl, {
        originOverride: 'http://127.0.0.1:4277',
        supabaseUrlOverride: 'https://proj.supabase.co',
      }),
      [
        `https://proj.supabase.co/functions/v1/resolve-media-url?mode=audio&url=${encodeURIComponent(ghClipsUrl)}`,
        ghClipsUrl,
      ]
    );

    // recoverPlayableAudioSrc on GitHub Release URLs MUST NOT issue a direct CORS fetch
    let fetchCalledForGhRelease = false;
    globalThis.fetch = (async () => {
      fetchCalledForGhRelease = true;
      throw new Error('should not fetch GitHub Release directly');
    }) as typeof fetch;

    const ghRec1 = await recoverPlayableAudioSrc(ghClipsUrl, 0, {
      originOverride: 'https://fluencycoach.vercel.app',
      supabaseUrlOverride: 'https://proj.supabase.co',
    });
    assert.equal(fetchCalledForGhRelease, false);
    assert.equal(ghRec1?.kind, 'same_origin_proxy');
    assert.equal(ghRec1?.stage, 1);

    const ghRec2 = await recoverPlayableAudioSrc(ghClipsUrl, 1, {
      originOverride: 'https://fluencycoach.vercel.app',
      supabaseUrlOverride: 'https://proj.supabase.co',
    });
    assert.equal(fetchCalledForGhRelease, false);
    assert.equal(ghRec2?.kind, 'edge_proxy');
    assert.equal(ghRec2?.stage, 2);

    const ghRec3 = await recoverPlayableAudioSrc(ghClipsUrl, 2, {
      originOverride: 'https://fluencycoach.vercel.app',
      supabaseUrlOverride: 'https://proj.supabase.co',
    });
    assert.equal(ghRec3?.kind, 'direct_fallback');
    assert.equal(ghRec3?.stage, 3);
    assert.equal(ghRec3?.src, ghClipsUrl);
  } finally {
    globalThis.fetch = origFetchAudio;
    URL.createObjectURL = origCreateObjectUrl;
  }

  console.log('✓ readingAudioAndMedia.test.ts: All audio segmentation, alignment, multi-book repo scoping, anchor preservation, GitHub 403 fallback/token, LFS/Blob audio recovery, share URL, Base64 WebP & ZIP tests passed!');
}

void run();
