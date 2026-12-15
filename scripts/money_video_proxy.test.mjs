import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createMoneyVideoHandler } from '../api/money-video.js';
import cfg from '../src/utils/moneyVideoAsset.json' with { type: 'json' };

const size = 56860948;
const cdn = 'https://release-assets.githubusercontent.com/github-production-release-asset/1480226681/48f54845-3700-4cef-9fa2-15cc133d7c02?sig=synthetic&se=synthetic';
const responseHeaders = { 'content-type': 'application/octet-stream', 'last-modified': 'Tue, 15 Dec 2026 01:00:00 GMT', etag: '"synthetic"' };
async function withServer(upstream, fn) {
  const server = createServer(createMoneyVideoHandler(upstream));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await fn('http://127.0.0.1:' + server.address().port); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}

test('only exact media route and methods, no request bodies or cross-site hotlinks', async () => {
  await withServer(() => { throw Error('unexpected network'); }, async base => {
    assert.equal((await fetch(base + cfg.route + '?url=https://example.invalid')).status, 404);
    const method = await fetch(base + cfg.route, { method: 'POST' });
    assert.equal(method.status, 405);
    assert.equal(method.headers.get('allow'), 'GET, HEAD');
    assert.equal((await fetch(base + cfg.route, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
    for (const range of ['bytes=0-1,5-10', 'bytes=-0', 'bytes=100-9', 'bytes=56860948-', 'bytes=9999999999999-']) {
      const response = await fetch(base + cfg.route, { headers: { range } });
      assert.equal(response.status, 416);
      assert.equal(response.headers.get('content-range'), 'bytes */' + size);
    }
  });
});

test('real HTTP HEAD, partial, suffix, and conditional responses use approved headers only', async () => {
  const hits = [];
  await withServer(async (url, options) => {
    assert.equal(options.redirect, 'manual');
    if (url === cfg.source) {
      assert.equal(options.headers, undefined);
      return new Response(null, { status: 302, headers: { location: cdn } });
    }
    assert.equal(url, cdn);
    const h = options.headers;
    for (const name of ['cookie', 'authorization', 'referer', 'x-student-token', 'origin']) assert(!h.has(name));
    assert.equal(h.get('accept-encoding'), 'identity');
    hits.push([options.method, h.get('range'), h.get('if-range')]);
    if (h.has('if-none-match')) return new Response(null, { status: 304, headers: responseHeaders });
    if (options.method === 'HEAD') return new Response(null, { status: 200, headers: { ...responseHeaders, 'content-length': String(size) } });
    const positions = h.get('range').slice(6);
    const [a,b] = positions.split('-').map(Number);
    return new Response(new Uint8Array(b - a + 1).fill(42), { status: 206, headers: {
      ...responseHeaders, 'content-length': String(b - a + 1), 'content-range': 'bytes ' + positions + '/' + size,
      'set-cookie': 'upstream=private',
    } });
  }, async base => {
    const target = base + cfg.route;
    const head = await fetch(target, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String(size));
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    const part = await fetch(target, { headers: { Range:'bytes=12345-12346', 'If-Range':'"synthetic"',
      Cookie:'student=secret', Authorization:'Bearer secret', 'X-Student-Token':'secret', Referer:'https://example.invalid/student' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), 'bytes 12345-12346/' + size);
    assert.equal(part.headers.get('content-type'), 'video/mp4');
    assert.equal(part.headers.get('content-disposition'), 'inline');
    assert.equal(part.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(part.headers.get('set-cookie'), null);
    assert.equal(part.headers.get('location'), null);
    assert.deepEqual(new Uint8Array(await part.arrayBuffer()), new Uint8Array([42,42]));
    const suffix = await fetch(target, { headers: { Range:'bytes=-3' } });
    assert.equal(suffix.headers.get('content-range'), 'bytes 56860945-56860947/' + size);
    assert.equal((await suffix.arrayBuffer()).byteLength, 3);
    const conditional = await fetch(target, { headers: { 'If-None-Match':'"synthetic"' } });
    assert.equal(conditional.status, 304);
    assert.equal(conditional.headers.get('etag'), '"synthetic"');
  });
  assert.deepEqual(hits, [['HEAD',null,null],['GET','bytes=12345-12346','"synthetic"'],['GET','bytes=56860945-56860947',null],['GET',null,null]]);
});

test('unexpected redirects, HTML or wrong byte ranges fail without leaking external destinations', async () => {
  for (const candidate of [cdn.replace('release-assets.githubusercontent.com','release-assets.githubusercontent.com.example.invalid'),
    cdn.replace('48f54845', '00000000'), cdn.replace('https:','http:'), cdn.replace('https://','https://arbitrary@'), cdn+'#fragment']) {
    let calls = 0;
    await withServer(async () => {
      calls++; return new Response(null,{ status:302, headers:{ location:candidate } });
    }, async base => {
      const res = await fetch(base+cfg.route, { headers:{ range:'bytes=0-1' } });
      assert.equal(res.status,502);
      assert.equal(res.headers.get('location'),null);
    });
    assert.equal(calls,1);
  }
  for (const result of [
    new Response(null,{ status:302, headers:{ location:'https://example.invalid/not-followed' } }),
    new Response('om', { status:206, headers:{...responseHeaders, 'content-range':'bytes 5-6/'+size,'content-length':'2'} }),
    new Response('no', { status:206, headers:{...responseHeaders, 'content-range':'bytes 0-1/'+size,'content-length':'2','content-type':'text/html'} }),
  ]) {
    await withServer(async url => url===cfg.source ? new Response(null,{status:302,headers:{location:cdn}}) : result,
      async base => assert.equal((await fetch(base+cfg.route,{headers:{range:'bytes=0-1'}})).status,502));
  }
});

test('no-range progressive response is streamed and cancelled on disconnect', { timeout: 4000 }, async () => {
  let cancelled;
  const cancelledStream = new Promise(resolve => { cancelled = resolve; });
  const bytes = new ReadableStream({
    start(controller) { controller.enqueue(Uint8Array.from([1,2,3,4])); },
    cancel() { cancelled(); },
  });
  await withServer(async (url, options) => {
    if (url === cfg.source) return new Response(null,{status:302,headers:{location:cdn}});
    options.signal.addEventListener('abort',cancelled,{once:true});
    return new Response(bytes,{headers:{...responseHeaders,'content-length':String(size)}});
  }, async base => {
    const disconnect = new AbortController();
    const response = await fetch(base+cfg.route,{ signal:disconnect.signal });
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-length'),String(size));
    assert.deepEqual((await response.body.getReader().read()).value,Uint8Array.from([1,2,3,4]));
    disconnect.abort();
    await cancelledStream;
  });
});
