import { parseCurrentRoute } from './routing';

const storageKey = 'toeic:diagnostics:v1';
const allowed = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'ChunkLoadError'];
type Failure = 'render' | 'runtime' | 'rejection' | 'workspace' | 'inbox' | 'draft' | 'submission';
// A prior draft/runtime event should not suppress a failed submission.
const lastSent = { general: 0, submission: 0 };

// Only predefined fields. No URLs, error messages, stack traces, user IDs or answers.
export function recordFailure(kind: Failure, error?: unknown) {
  if (typeof window === 'undefined') return;
  const name = error instanceof Error && allowed.includes(error.name) ? error.name : 'Error';
  let portal = 'unknown';
  try { portal = parseCurrentRoute().portal; } catch { /* malformed URL */ }
  const event = { at: Date.now(), version: __APP_VERSION__, build: __BUILD_DATE__, portal, kind, name };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as unknown;
    const list = Array.isArray(saved) ? saved.slice(-39) : [];
    localStorage.setItem(storageKey, JSON.stringify([...list, event]));
  } catch { /* Storage can be unavailable during a failure. */ }
  const endpoint = import.meta.env.VITE_DIAGNOSTICS_PATH;
  const channel = kind === 'submission' ? 'submission' : 'general';
  if (!endpoint || !import.meta.env.PROD || event.at - lastSent[channel] < 10000) return;
  try {
    const url = new URL(endpoint, window.location.origin);
    if (url.origin !== window.location.origin || url.username || url.password) return;
    lastSent[channel] = event.at;
    if (url.pathname === '/api/diagnostics') {
      // Only the category goes to the bundled receiver. Never send the URL,
      // exception text, request body, PIN, answer, token or user identifiers.
      void fetch('/api/diagnostics', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        keepalive: true, redirect: 'error', headers: { 'X-Toeic-Signal': kind },
      }).catch(() => {});
      return;
    }
    void fetch(url, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      keepalive: true, redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event) }).catch(() => {});
  } catch { /* Invalid monitoring configuration must not affect the app. */ }
}

export function installDiagnostics() {
  window.addEventListener('error', event => recordFailure('runtime', event.error));
  window.addEventListener('unhandledrejection', event => recordFailure('rejection', event.reason));
}

export function downloadDiagnostics() {
  let data = '[]';
  try { data = localStorage.getItem(storageKey) ?? data; } catch { /* unavailable */ }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'toeic-diagnostics.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
