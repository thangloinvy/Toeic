// NO network calls. Pass the synthetic browser's three allowlisted headers on stdin.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import diagnostics from '../api/diagnostics.js';

const headers = JSON.parse(readFileSync(0, 'utf8'));
assert.equal(headers['x-toeic-signal'], 'submission');
const log = [];
const warn = console.warn;
console.warn = (...args) => log.push(args);
function run(extra = {}, method = 'POST') {
  const res = {
    setHeader(name, value) { assert.deepEqual([name, value], ['Cache-Control', 'no-store']); },
    status(code) { this.code = code; return this; },
    end() { return this.code; },
  };
  return diagnostics({ method, headers: { ...headers, ...extra } }, res);
}
try {
  delete process.env.VITE_DIAGNOSTICS_PATH;
  assert.equal(run(), 404);
  process.env.VITE_DIAGNOSTICS_PATH = '/api/diagnostics';
  assert.equal(run({}, 'GET'), 405);
  assert.equal(run({ origin: 'https://outside.invalid' }), 403);
  assert.equal(run({ 'content-length': '1' }), 413);
  assert.equal(run({ 'transfer-encoding': 'chunked' }), 413);
  assert.equal(run({ 'x-toeic-signal': 'unrecognized' }), 400);
  assert.equal(log.length, 0);
  assert.equal(run(), 204);
  assert.equal(run(), 429);
  assert.deepEqual(log, [['TOEIC_SUBMISSION_FAILURE_CLIENT_REPORTED']]);
} finally {
  console.warn = warn;
}
