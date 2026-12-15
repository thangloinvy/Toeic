import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import asset from '../src/utils/moneyVideoAsset.json' with { type: 'json' };

// Public, fixed asset: the browser never supplies an origin or CDN redirect.
const CDN = 'https://release-assets.githubusercontent.com';
const CDN_PATH = '/github-production-release-asset/1480226681/48f54845-3700-4cef-9fa2-15cc133d7c02';
const BYTES = 56860948;
const RESPONSE_TIMEOUT_MS = 110_000;

function rangeSpec(header) {
  if (header === undefined) return null;
  if (typeof header !== 'string') return false;
  const offsets = /^bytes=(\d{1,9})-(\d{0,9})$/i.exec(header);
  if (offsets) {
    const start = Number(offsets[1]);
    const last = offsets[2] ? Number(offsets[2]) : BYTES - 1;
    return start < BYTES && last >= start ? [start, Math.min(last, BYTES - 1)] : false;
  }
  const suffix = /^bytes=-(\d{1,9})$/i.exec(header);
  const count = suffix ? Number(suffix[1]) : 0;
  return count > 0 ? [Math.max(BYTES - count, 0), BYTES - 1] : false;
}

function allowedRedirect(location) {
  try {
    const url = new URL(location);
    if (url.origin === CDN && url.pathname === CDN_PATH && !url.username && !url.password &&
        !url.hash && url.searchParams.has('sig') && url.searchParams.has('se')) return url.href;
  } catch { /* No implicit or relative redirect. */ }
  return null;
}

function finish(res, status) {
  res.statusCode = status;
  res.end();
}

function validators(req) {
  const forwarded = new Headers({ 'Accept-Encoding': 'identity' });
  for (const name of ['if-none-match', 'if-modified-since', 'if-range']) {
    const value = req.headers[name];
    if (typeof value === 'string' && /^[\x20-\x7e]{1,256}$/.test(value)) forwarded.set(name, value);
  }
  return forwarded;
}

function setResponseHeaders(res, upstream) {
  for (const name of ['etag', 'last-modified']) {
    const value = upstream.headers.get(name);
    if (value) res.setHeader(name, value);
  }
  res.setHeader('Accept-Ranges', 'bytes');
}

// Keep injection for isolated tests local to this module, not to request input.
export function createMoneyVideoHandler(fetchAsset = fetch) {
  return async function moneyVideo(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, no-transform');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.url !== asset.route) return finish(res, 404);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return finish(res, 405);
    }
    if (req.headers['sec-fetch-site'] === 'cross-site') return finish(res, 403);
    if (req.headers['transfer-encoding'] || ![undefined, '0'].includes(req.headers['content-length'])) {
      return finish(res, 400);
    }

    const range = rangeSpec(req.headers.range);
    if (range === false) {
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Range', 'bytes */' + BYTES);
      return finish(res, 416);
    }
    const close = new AbortController();
    const cancel = () => { if (!res.writableFinished) close.abort(); };
    req.once('aborted', cancel);
    res.once('close', cancel);
    const signal = AbortSignal.any([close.signal, AbortSignal.timeout(RESPONSE_TIMEOUT_MS)]);
    let upstream;
    try {
      const first = await fetchAsset(asset.source, {
        method: req.method, redirect: 'manual', signal, cache: 'no-store',
      });
      const redirectedTo = [301, 302, 303, 307, 308].includes(first.status)
        ? allowedRedirect(first.headers.get('location')) : null;
      await first.body?.cancel();
      if (!redirectedTo) return finish(res, 502);
      const headers = validators(req);
      if (range) headers.set('Range', 'bytes=' + range.join('-'));
      upstream = await fetchAsset(redirectedTo, { method: req.method, redirect: 'manual', signal, headers });
      if (upstream.status === 304) {
        if (!headers.has('if-none-match') && !headers.has('if-modified-since')) return finish(res, 502);
        setResponseHeaders(res, upstream);
        return finish(res, 304);
      }
      if (upstream.status === 416 && range &&
          upstream.headers.get('content-range') === 'bytes */' + BYTES) {
        setResponseHeaders(res, upstream);
        res.setHeader('Content-Range', 'bytes */' + BYTES);
        return finish(res, 416);
      }
      const isPartial = upstream.status === 206;
      const type = upstream.headers.get('content-type');
      const encoding = upstream.headers.get('content-encoding');
      if ((!isPartial && upstream.status !== 200) ||
          (isPartial && (!range || upstream.headers.get('content-range') !== 'bytes ' + range.join('-') + '/' + BYTES)) ||
          (!isPartial && range && !headers.has('if-range')) ||
          (type !== 'application/octet-stream' && type !== 'video/mp4') ||
          (encoding && encoding.toLowerCase() !== 'identity')) return finish(res, 502);
      const length = isPartial ? range[1] - range[0] + 1 : BYTES;
      if (upstream.headers.get('content-length') !== String(length)) return finish(res, 502);
      if (req.method === 'GET' && !upstream.body) return finish(res, 502);

      setResponseHeaders(res, upstream);
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Content-Length', length);
      if (isPartial) res.setHeader('Content-Range', 'bytes ' + range.join('-') + '/' + BYTES);
      if (req.method === 'HEAD') return res.end();
      // Flush and pipe with backpressure. Never buffer a 56.9 MB file in Vercel
      // or force the learner to fetch a Blob/download to their device first.
      res.flushHeaders();
      await pipeline(Readable.fromWeb(upstream.body), res, { signal });
    } catch {
      if (!res.headersSent && !res.destroyed) finish(res, 502);
      else if (!res.destroyed) res.destroy();
    } finally {
      if (upstream?.body && !upstream.body.locked) await upstream.body.cancel().catch(() => {});
      req.off('aborted', cancel);
      res.off('close', cancel);
    }
  };
}

export default createMoneyVideoHandler();
