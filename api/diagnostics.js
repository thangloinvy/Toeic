// Unauthenticated, advisory browser signals only. No request body is needed.
// Do not treat this log as proof that a database write failed or page on it alone.
const kinds = new Set(['render', 'runtime', 'rejection', 'workspace', 'inbox', 'draft', 'submission']);
const lastLog = new Map();
const MAX_LAST_LOG_ENTRIES = 512;

function resolveClientIpKey(headers) {
  const vercelIp = String(headers['x-vercel-forwarded-for'] ?? '').trim();
  if (vercelIp) return vercelIp.split(',').pop()?.trim() || 'unknown';
  const realIp = String(headers['x-real-ip'] ?? '').trim();
  if (realIp) return realIp;
  const xff = String(headers['x-forwarded-for'] ?? '').trim();
  if (xff) return xff.split(',').pop()?.trim() || 'unknown';
  return 'unknown';
}

export default function diagnostics(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (process.env.VITE_DIAGNOSTICS_PATH !== '/api/diagnostics') return res.status(404).end();
  if (req.method !== 'POST') return res.status(405).end();
  const headers = req.headers;
  const origin = headers.origin;
  // Only HTTPS deployments and isolated loopback tests are supported.
  if (!origin || !headers.host ||
      (origin !== 'https://' + headers.host &&
       !(origin === 'http://' + headers.host && /^127\.0\.0\.1:\d+$/.test(headers.host)))) {
    return res.status(403).end();
  }
  if (headers['transfer-encoding'] || (headers['content-length'] ?? '0') !== '0') {
    return res.status(413).end();
  }
  const kind = headers['x-toeic-signal'];
  if (!kinds.has(kind)) return res.status(400).end();
  const now = Date.now();
  const bucketKey = `${resolveClientIpKey(headers)}|${kind}`;
  // Per warm instance keyed by (clientIp, kind) so one abusive client cannot suppress real alerts.
  if (now - (lastLog.get(bucketKey) ?? 0) < 10000) return res.status(429).end();
  if (lastLog.size >= MAX_LAST_LOG_ENTRIES) {
    const oldestKey = lastLog.keys().next().value;
    if (oldestKey) lastLog.delete(oldestKey);
  }
  lastLog.set(bucketKey, now);
  if (kind === 'submission') {
    console.warn('TOEIC_SUBMISSION_FAILURE_CLIENT_REPORTED');
  } else {
    console.info('TOEIC_DIAGNOSTIC_CLIENT_REPORTED', kind);
  }
  return res.status(204).end();
}
