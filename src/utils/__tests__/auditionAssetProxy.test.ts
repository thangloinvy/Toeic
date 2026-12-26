import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolveAuditionAssetFetchUrl } from '../auditionAssetCache';

interface AuditionAssetProxyModule {
  normalizeApprovedAuditionReleaseUrl: (rawUrl: string) => string | null;
  getContentTypeForAuditionAsset: (fileName: string) => string;
  GET: (request: Request) => Promise<Response>;
  HEAD: (request: Request) => Promise<Response>;
}

const mod = (await import(
  pathToFileURL(path.resolve(process.cwd(), 'api/audition-asset.js')).href
)) as AuditionAssetProxyModule;

const VRM_URL =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/audition-models-v1/shibu.vrm';
const GLB_URL =
  'https://github.com/thangloinvy/audition-assets/releases/download/props-v1/neon-glasses.glb';
const VRMA_URL =
  'https://github.com/thangloinvy/Toeic/releases/download/dance-v1/hiphop.vrma';
const FBX_URL =
  'https://github.com/thangloinvy/Toeic/releases/download/dance-v1/groove.fbx';
const MP3_URL =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/songs-v1/track1.mp3';
const M4A_URL =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/songs-v1/track2.m4a';
const JSON_URL =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/dance-v1/manifest.json';

// 1. Approved URL normalization
for (const okUrl of [VRM_URL, GLB_URL, VRMA_URL, FBX_URL, MP3_URL, M4A_URL, JSON_URL]) {
  assert.equal(mod.normalizeApprovedAuditionReleaseUrl(okUrl), okUrl, okUrl);
}

for (const bad of [
  '',
  'https://github.com/other/toeic-vocabulary-gif/releases/download/tag/shibu.vrm',
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/evil.exe',
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/page.html',
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/script.js',
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/shibu.vrm?dl=1',
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/shibu.vrm#frag',
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%2E%2E%2Fsecret/shibu.vrm',
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/sub%2Fshibu.vrm',
]) {
  assert.equal(mod.normalizeApprovedAuditionReleaseUrl(bad), null, bad);
}

// 2. Content-Type mapping
assert.equal(mod.getContentTypeForAuditionAsset('shibu.vrm'), 'model/gltf-binary');
assert.equal(mod.getContentTypeForAuditionAsset('hat.GLB'), 'model/gltf-binary');
assert.equal(mod.getContentTypeForAuditionAsset('fever.vrma'), 'model/gltf-binary');
assert.equal(mod.getContentTypeForAuditionAsset('groove.fbx'), 'application/octet-stream');
assert.equal(mod.getContentTypeForAuditionAsset('beat.mp3'), 'audio/mpeg');
assert.equal(mod.getContentTypeForAuditionAsset('beat.m4a'), 'audio/mp4');
assert.equal(mod.getContentTypeForAuditionAsset('beat.aac'), 'audio/aac');
assert.equal(mod.getContentTypeForAuditionAsset('beat.webm'), 'audio/webm');
assert.equal(mod.getContentTypeForAuditionAsset('manifest.json'), 'application/json; charset=utf-8');

// 3. Reject missing/unapproved URLs with HTTP 400 (HEAD returns empty body)
const missingRes = await mod.GET(new Request('https://fluencycoach.vercel.app/api/audition-asset'));
assert.equal(missingRes.status, 400);

const badGet = await mod.GET(
  new Request('https://fluencycoach.vercel.app/api/audition-asset?url=https://evil.example/shibu.vrm')
);
assert.equal(badGet.status, 400);

const badHead = await mod.HEAD(
  new Request(
    'https://fluencycoach.vercel.app/api/audition-asset?url=https://github.com/other/repo/releases/download/t/shibu.vrm'
  )
);
assert.equal(badHead.status, 400);
assert.equal(await badHead.text(), '');

// 4. Client URL rewriter routes approved GitHub Releases through proxy & leaves others untouched
assert.equal(
  resolveAuditionAssetFetchUrl(VRM_URL),
  `/api/audition-asset?url=${encodeURIComponent(VRM_URL)}`
);
assert.equal(
  resolveAuditionAssetFetchUrl(MP3_URL),
  `/api/audition-asset?url=${encodeURIComponent(MP3_URL)}`
);
assert.equal(resolveAuditionAssetFetchUrl('/models/audition/shibu.vrm'), '/models/audition/shibu.vrm');
assert.equal(
  resolveAuditionAssetFetchUrl('https://xyz.supabase.co/storage/v1/object/public/audition-models/shibu.vrm'),
  'https://xyz.supabase.co/storage/v1/object/public/audition-models/shibu.vrm'
);
assert.equal(resolveAuditionAssetFetchUrl('blob:https://fluencycoach.vercel.app/123'), 'blob:https://fluencycoach.vercel.app/123');

// 5. vercel.json excludes audition-asset from SPA fallback rewrite
const vercelJson = fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8');
assert.ok(vercelJson.includes('video-stream|audition-asset'));

// 6. manifest.json variants point to 8 approved GitHub Release VRMA dances + stage auto-rotation wired
const manifest = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'public/models/audition/animations/manifest.json'), 'utf8')
) as { variants?: Record<string, string[]> };
assert.ok(manifest.variants && typeof manifest.variants === 'object', 'Missing variants in manifest.json');
const allVariantUrls = Object.values(manifest.variants).flat();
assert.equal(allVariantUrls.length, 8, 'Expected 8 GitHub Release dance variant URLs');
for (const url of allVariantUrls) {
  assert.ok(url.includes('/releases/download/audition-dances-v1/') && url.endsWith('.vrma'), url);
  assert.equal(mod.normalizeApprovedAuditionReleaseUrl(url), url, url);
  assert.equal(resolveAuditionAssetFetchUrl(url), `/api/audition-asset?url=${encodeURIComponent(url)}`);
}
const stageSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/vocab/arcade/Audition3DStage.tsx'),
  'utf8'
);
assert.ok(stageSrc.includes('fetchAuditionAnimationManifestPack'));
assert.ok(stageSrc.includes('actionVariants'));

console.log('✓ auditionAssetProxy.test.ts: All URL allowlist, MIME, 400 guard, client rewrite, vercel.json & 8 dance variants checks passed!');
