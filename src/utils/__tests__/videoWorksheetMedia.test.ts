import assert from 'node:assert/strict';
import { resolveVideoWorksheetMedia as media, resolveNativeWorksheetSource } from '../videoWorksheetMedia';

assert.equal(media(null), null);
assert.equal(media('   '), null);
for (const raw of ['http://www.youtube.com/watch?v=abcdefghijk', 'https://youtube.com.example.invalid/watch?v=abcdefghijk',
  'https://www.youtube.com@elsewhere.invalid/watch?v=abcdefghijk', 'https://youtube.com:444/watch?v=abcdefghijk',
  'https://user@vimeo.com/123456789', 'https://drive.google.com\\@elsewhere.invalid/x', 'data:text/plain,fixture']) {
  assert.equal(media(raw), null);
}
const youtube = 'https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=0';
for (const raw of ['https://youtu.be/abcdefghijk?autoplay=1&si=fixture',
  'https://m.youtube.com/watch?v=abcdefghijk&list=OTHER', 'https://www.youtube.com/shorts/abcdefghijk',
  'https://youtube.com/live/abcdefghijk', 'https://www.youtube.com/embed/abcdefghijk']) {
  assert.equal(media(raw)?.embedUrl, youtube);
  assert.equal(media(raw)?.provider, 'YouTube');
}
for (const raw of ['https://youtube.com/watch?v=short', 'https://youtube.com/watch?v=abcdefghijk&v=ABCDEFGHIJK',
  'https://youtube.com/redirect?q=fixture', 'https://youtu.be/abcdefghijk/extra', 'https://youtube.com/playlist?list=abc']) {
  assert.equal(media(raw)?.embedUrl, null);
  assert.equal(media(raw)?.externalUrl, raw);
}
const vimeo = 'https://player.vimeo.com/video/123456789?autoplay=0&dnt=1';
assert.equal(media('https://vimeo.com/123456789?autoplay=1')?.embedUrl, vimeo);
assert.equal(media('https://vimeo.com/123456789/1a2b3c4d5e')?.embedUrl, vimeo + '&h=1a2b3c4d5e');
assert.equal(media('https://player.vimeo.com/video/123456789?h=1a2b3c4d5e&background=1')?.embedUrl, vimeo + '&h=1a2b3c4d5e');
assert.equal(media('https://vimeo.com/123456789/1a2b3c4d5e?h=OtherHash')?.embedUrl, null);
assert.equal(media('https://vimeo.com/123456789?h=FirstHash&h=OtherHash')?.embedUrl, null);
assert.equal(media('https://player.vimeo.com/video/123456789?h=not%2Fa%2Fkey')?.embedUrl, null);
const drive = 'https://drive.google.com/file/d/abcdeFGH123_-xyz/preview';
assert.equal(media('https://drive.google.com/file/d/abcdeFGH123_-xyz/view?usp=sharing')?.embedUrl, drive);
assert.equal(media('https://drive.google.com/file/d/abcdeFGH123_-xyz/view?resourcekey=0-fixture_ab')?.embedUrl,
  drive + '?resourcekey=0-fixture_ab');
assert.equal(media('https://drive.google.com/file/d/abcdeFGH123_-xyz/view?resourcekey=0-fixture_ab&resourcekey=0-other')?.embedUrl, null);
assert.equal(media('https://drive.google.com/open?id=abcdeFGH123_-xyz')?.embedUrl, null);
console.log('PASS video worksheet only embeds recognized player paths, allows validated privacy keys, and preserves safe fallback');

const githubRelease = 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/';
const releaseFixture = githubRelease + '%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4';
assert.deepEqual(media(releaseFixture), {
  provider: 'GitHub Release', externalUrl: releaseFixture, embedUrl: null, directVideoUrl: releaseFixture,
});
assert.equal(media(githubRelease + 'other-tag/Another%20lesson.MP4')?.directVideoUrl, githubRelease + 'other-tag/Another%20lesson.MP4');
assert.equal(media(githubRelease + '%c4%90%e1%bb%81%2fvideo/Fake-board.mp4')?.directVideoUrl, releaseFixture);
for (const raw of [
  githubRelease + 'tag/example.mp4?redirect=elsewhere',
  githubRelease + 'tag/example.mp4?',
  githubRelease + 'tag/example.mp4#extra',
  githubRelease + 'tag/example.mp4#',
  githubRelease + 'tag/clip.webm',
  githubRelease + 'tag/different%2Fclip.mp4',
  githubRelease + 'tag/clip%00.mp4',
  githubRelease + '%C0%AF/clip.mp4',
  githubRelease + '%2E%2E%2Fnested/clip.mp4',
  githubRelease + 'nested%252Ftag/clip.mp4',
  githubRelease + 'nested/tag/clip.mp4',
  githubRelease.replace('/releases/download/', '/elsewhere/../releases/download/') + 'tag/clip.mp4',
  releaseFixture.replace('https://github.com/', 'https://user@github.com/'),
  releaseFixture.replace('https://github.com/', 'https://github.com:443/'),
  releaseFixture.replace('github.com/', 'github.com.example.invalid/'),
  releaseFixture.replace('thangloinvy/', 'another/'),
  releaseFixture.replace('toeic-vocabulary-gif/', 'another-repo/'),
  releaseFixture.replace('/releases/download/', '/blob/main/'),
]) {
  assert.equal(media(raw), null, raw);
}
console.log('PASS only approved GitHub Release MP4 paths select the click-gated native player');

const money = githubRelease + '%E1%BA%A2nh%2Fvideo/Money.mp4';
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 CriOS/131 Mobile';
const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Safari/605.1.15';
const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/537.36 Chrome/131.0.0 Safari/537.36';
const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15) Gecko/20100101 Firefox/145.0';
for (const [agent,touch] of [[iphone, 5], [safari, 0], [safari, 5]] as const) {
  assert.equal(resolveNativeWorksheetSource(money,agent,touch,false),'/api/money-video');
  assert.equal(resolveNativeWorksheetSource(releaseFixture,agent,touch,true),releaseFixture);
}
for (const agent of [chrome,firefox,'unknown']) {
  assert.equal(resolveNativeWorksheetSource(money,agent,0,false),money);
  assert.equal(resolveNativeWorksheetSource(money,agent,0,true),'/api/money-video');
}
assert.equal(media(money)?.externalUrl,money);
console.log('PASS fixed Money compatibility route only on Apple or explicit failed direct retry');
