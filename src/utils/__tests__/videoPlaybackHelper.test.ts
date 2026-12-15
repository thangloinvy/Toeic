import assert from 'node:assert/strict';
import {
  buildEdgeVideoProxyUrl,
  buildSameOriginVideoProxyUrl,
  buildUserStartedEmbedUrl,
  classifyNativePlayRejection,
  clampSeekTime,
  isSafariOrWebKit,
  resolveNativeVideoCandidates,
} from '../videoPlaybackHelper';
import { resolveVideoWorksheetMedia } from '../videoWorksheetMedia';

const RELEASE_MP4 =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4';
const SUPABASE_BASE = 'https://example-project.supabase.co';

// 1. Browser detection (Safari & iOS/iPadOS WebKit vs Chromium/Firefox/Node)
const MAC_SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IPHONE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IOS_CHROME_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const MAC_CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADLESS_CHROME_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36';
const EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const FIREFOX_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';
const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

assert.equal(isSafariOrWebKit(MAC_SAFARI_UA, 0), true);
assert.equal(isSafariOrWebKit(IPHONE_SAFARI_UA, 5), true);
assert.equal(isSafariOrWebKit(IPAD_DESKTOP_UA, 5), true);
assert.equal(isSafariOrWebKit(IOS_CHROME_UA, 5), true);
assert.equal(isSafariOrWebKit(MAC_CHROME_UA, 0), false);
assert.equal(isSafariOrWebKit(HEADLESS_CHROME_UA, 0), false);
assert.equal(isSafariOrWebKit(EDGE_UA, 0), false);
assert.equal(isSafariOrWebKit(FIREFOX_UA, 0), false);
assert.equal(isSafariOrWebKit(ANDROID_CHROME_UA, 1), false);
assert.equal(isSafariOrWebKit('', 0), false);

// 2. Proxy URL construction & validation
const expectedProxy =
  `${SUPABASE_BASE}/functions/v1/resolve-media-url?mode=video&url=${encodeURIComponent(RELEASE_MP4)}`;
const PROD_ORIGIN = 'https://fluencycoach.vercel.app';
const expectedSameOrigin =
  `${PROD_ORIGIN}/api/video-stream?url=${encodeURIComponent(RELEASE_MP4)}`;

assert.equal(buildSameOriginVideoProxyUrl(RELEASE_MP4, `${PROD_ORIGIN}/`), expectedSameOrigin);
assert.equal(buildSameOriginVideoProxyUrl(RELEASE_MP4, 'http://127.0.0.1:4277'), null);
assert.equal(buildSameOriginVideoProxyUrl(RELEASE_MP4, 'http://localhost:5173'), null);
assert.equal(buildSameOriginVideoProxyUrl(RELEASE_MP4, ''), null);
assert.equal(
  buildSameOriginVideoProxyUrl('https://github.com/other/repo/releases/download/v1/a.mp4', PROD_ORIGIN),
  null
);

assert.equal(buildEdgeVideoProxyUrl(RELEASE_MP4, `${SUPABASE_BASE}/`), expectedProxy);
assert.equal(
  buildEdgeVideoProxyUrl(
    'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%c4%90%e1%bb%81%2fvideo/Fake-board.mp4',
    SUPABASE_BASE
  ),
  expectedProxy
);
assert.equal(buildEdgeVideoProxyUrl('https://github.com/other/repo/releases/download/v1/a.mp4', SUPABASE_BASE), null);
assert.equal(buildEdgeVideoProxyUrl(RELEASE_MP4, ''), null);
assert.equal(buildEdgeVideoProxyUrl(RELEASE_MP4, null), null);

// 3. Safari vs Chromium native MP4 candidate ordering across HTTPS production & HTTP local origins
assert.deepEqual(
  resolveNativeVideoCandidates(RELEASE_MP4, {
    isSafari: true,
    supabaseUrl: SUPABASE_BASE,
    origin: PROD_ORIGIN,
  }),
  [expectedSameOrigin, expectedProxy, RELEASE_MP4]
);
assert.deepEqual(
  resolveNativeVideoCandidates(RELEASE_MP4, {
    isSafari: false,
    supabaseUrl: SUPABASE_BASE,
    origin: PROD_ORIGIN,
  }),
  [expectedSameOrigin, RELEASE_MP4]
);
assert.deepEqual(
  resolveNativeVideoCandidates(RELEASE_MP4, {
    isSafari: true,
    supabaseUrl: SUPABASE_BASE,
    origin: 'http://localhost:5173',
  }),
  [expectedProxy, RELEASE_MP4]
);
assert.deepEqual(
  resolveNativeVideoCandidates(RELEASE_MP4, {
    isSafari: true,
    supabaseUrl: '',
    origin: 'http://localhost:5173',
  }),
  [RELEASE_MP4]
);
assert.deepEqual(
  resolveNativeVideoCandidates(RELEASE_MP4, {
    isSafari: false,
    supabaseUrl: SUPABASE_BASE,
    origin: 'http://127.0.0.1:4277',
  }),
  [RELEASE_MP4]
);
assert.deepEqual(resolveNativeVideoCandidates('', { isSafari: true, supabaseUrl: SUPABASE_BASE, origin: PROD_ORIGIN }), []);

// 4. Embed URLs preserve exact Chromium contract while adding playsinline=1 on Safari
const ytMedia = resolveVideoWorksheetMedia('https://www.youtube.com/watch?v=abCDef123_4');
const vimeoMedia = resolveVideoWorksheetMedia('https://vimeo.com/123456789');
const driveMedia = resolveVideoWorksheetMedia('https://drive.google.com/file/d/abcdeFGH123_-xyz/view');
assert.ok(ytMedia && vimeoMedia && driveMedia);

assert.equal(
  buildUserStartedEmbedUrl(ytMedia, { isSafari: false }),
  'https://www.youtube-nocookie.com/embed/abCDef123_4?autoplay=1'
);
assert.equal(
  buildUserStartedEmbedUrl(ytMedia, { isSafari: true }),
  'https://www.youtube-nocookie.com/embed/abCDef123_4?autoplay=1&playsinline=1'
);
assert.equal(
  buildUserStartedEmbedUrl(vimeoMedia, { isSafari: true }),
  'https://player.vimeo.com/video/123456789?autoplay=1&dnt=1&playsinline=1'
);
assert.equal(
  buildUserStartedEmbedUrl(driveMedia, { isSafari: true }),
  'https://drive.google.com/file/d/abcdeFGH123_-xyz/preview'
);

// 5. Seek clamping
assert.equal(clampSeekTime(2, -5, 60), 0);
assert.equal(clampSeekTime(58, 5, 60), 60);
assert.equal(clampSeekTime(10, 5, 60), 15);
assert.equal(clampSeekTime(NaN, 5, Number.NaN), 5);
assert.equal(clampSeekTime(-3, -5), 0);
assert.equal(clampSeekTime(12, 5, 0), 17);

// 6. play() rejection classification
assert.equal(classifyNativePlayRejection(new DOMException('interrupted', 'AbortError')), 'ignore');
assert.equal(classifyNativePlayRejection({ name: 'AbortError' }), 'ignore');
assert.equal(classifyNativePlayRejection(new DOMException('blocked', 'NotAllowedError')), 'playback-blocked');
assert.equal(classifyNativePlayRejection(new DOMException('bad source', 'NotSupportedError')), 'unavailable');
assert.equal(classifyNativePlayRejection(new Error('network failure')), 'unavailable');

console.log('PASS videoPlaybackHelper: Safari/WebKit detection, proxy candidate order, playsinline embeds, seek clamping & AbortError guard');
