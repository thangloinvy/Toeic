import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

interface VideoStreamModule {
  MAX_RANGE_CHUNK_BYTES: number;
  normalizeApprovedVideoReleaseUrl: (rawUrl: string) => string | null;
  capRangeHeader: (rangeHeader: string | null, maxBytes?: number) => string | null;
  GET: (request: Request) => Promise<Response>;
  HEAD: (request: Request) => Promise<Response>;
}

const mod = (await import(
  pathToFileURL(path.resolve(process.cwd(), 'api/video-stream.js')).href
)) as VideoStreamModule;

const RELEASE_BASE = 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/';
const CANONICAL = `${RELEASE_BASE}%E1%BA%A2nh%2Fvideo/Money.mp4`;

// 1. Approved URL normalization & rejection
assert.equal(mod.normalizeApprovedVideoReleaseUrl(CANONICAL), CANONICAL);
assert.equal(
  mod.normalizeApprovedVideoReleaseUrl(`${RELEASE_BASE}%e1%ba%a3nh%2fvideo/Money.mp4`.replace('%e1%ba%a3nh', '%c4%90%e1%bb%81')),
  `${RELEASE_BASE}%C4%90%E1%BB%81%2Fvideo/Money.mp4`
);
for (const bad of [
  '',
  'https://github.com/other/toeic-vocabulary-gif/releases/download/tag/a.mp4',
  'https://github.com/thangloinvy/other/releases/download/tag/a.mp4',
  `${RELEASE_BASE}tag/a.webm`,
  `${RELEASE_BASE}tag/a.mp4?download=1`,
  `${RELEASE_BASE}tag/a.mp4#frag`,
  `${RELEASE_BASE}%2E%2E%2Fnested/a.mp4`,
  `${RELEASE_BASE}tag/nested%2Fa.mp4`,
]) {
  assert.equal(mod.normalizeApprovedVideoReleaseUrl(bad), null, bad);
}

// 2. Range header capping (2 MB chunks while preserving Safari 2-byte probes & small seeks)
assert.equal(mod.MAX_RANGE_CHUNK_BYTES, 2 * 1024 * 1024);
assert.equal(mod.capRangeHeader(null), null);
assert.equal(mod.capRangeHeader(''), null);
assert.equal(mod.capRangeHeader('bytes=0-1'), 'bytes=0-1');
assert.equal(mod.capRangeHeader('bytes=0-65535'), 'bytes=0-65535');
assert.equal(mod.capRangeHeader('bytes=0-2097151'), 'bytes=0-2097151');
assert.equal(mod.capRangeHeader('bytes=0-'), 'bytes=0-2097151');
assert.equal(mod.capRangeHeader('bytes=0-56860947'), 'bytes=0-2097151');
assert.equal(mod.capRangeHeader('bytes=2097152-56860947'), 'bytes=2097152-4194303');
assert.equal(mod.capRangeHeader('bytes=2097152-'), 'bytes=2097152-4194303');
assert.equal(mod.capRangeHeader('bytes=-65536'), 'bytes=-65536');

// 3. Reject missing/unapproved URLs synchronously with HTTP 400
const missingRes = await mod.GET(new Request('https://fluencycoach.vercel.app/api/video-stream'));
assert.equal(missingRes.status, 400);

const badGet = await mod.GET(
  new Request('https://fluencycoach.vercel.app/api/video-stream?url=https://evil.example/a.mp4')
);
assert.equal(badGet.status, 400);

const badHead = await mod.HEAD(
  new Request('https://fluencycoach.vercel.app/api/video-stream?url=https://github.com/other/repo/releases/download/t/a.mp4')
);
assert.equal(badHead.status, 400);
assert.equal(await badHead.text(), '');

console.log('PASS videoStreamProxy: URL allowlist, 2MB chunk capping & 400 guard');
