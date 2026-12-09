import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  GeneratedDatabase,
  Json,
  PublicRpcName,
  TypedSupabaseDatabase,
} from '../../types/supabaseDatabase';

const ROOT_DIR = process.cwd();
const SRC_DIR = path.join(ROOT_DIR, 'src');
const GENERATED_TYPES_PATH = path.join(ROOT_DIR, 'src/types/database.generated.ts');

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function skipStringOrComment(source: string, i: number): number {
  const ch = source[i];
  const next = source[i + 1];
  if (ch === '/' && next === '/') {
    const nl = source.indexOf('\n', i + 2);
    return nl === -1 ? source.length : nl + 1;
  }
  if (ch === '/' && next === '*') {
    const end = source.indexOf('*/', i + 2);
    return end === -1 ? source.length : end + 2;
  }
  if (ch === '"' || ch === "'" || ch === '`') {
    let j = i + 1;
    while (j < source.length) {
      if (source[j] === '\\') {
        j += 2;
        continue;
      }
      if (source[j] === ch) return j + 1;
      j += 1;
    }
    return source.length;
  }
  return -1;
}

function extractBalancedBlock(source: string, openBraceIndex: number): string {
  assert.equal(source[openBraceIndex], '{', 'Expected opening brace');
  let depth = 0;
  let i = openBraceIndex;
  while (i < source.length) {
    const skipped = skipStringOrComment(source, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    const ch = source[i];
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openBraceIndex + 1, i);
      }
    }
    i += 1;
  }
  throw new Error('Unbalanced brace block while parsing database.generated.ts');
}

function extractDeclaredGeneratedFunctions(tsContent: string): Set<string> {
  const dbMatch = tsContent.match(/export\s+type\s+Database\s*=\s*\{/);
  assert.ok(dbMatch?.index !== undefined, 'database.generated.ts must declare type Database = { ... }');
  const dbBlock = extractBalancedBlock(tsContent, dbMatch.index + dbMatch[0].length - 1);

  const pubMatch = dbBlock.match(/(?:^|[\s{;,])(?:"public"|'public'|public)\s*:\s*\{/);
  assert.ok(pubMatch?.index !== undefined, 'database.generated.ts Database must declare public: { ... }');
  const pubBlock = extractBalancedBlock(dbBlock, pubMatch.index + pubMatch[0].length - 1);

  const fnSectionMatch = pubBlock.match(/(?:^|[\s{;,])(?:"Functions"|'Functions'|Functions)\s*:\s*\{/);
  assert.ok(fnSectionMatch?.index !== undefined, 'database.generated.ts public schema must declare Functions: { ... }');
  const functionsBody = extractBalancedBlock(
    pubBlock,
    fnSectionMatch.index + fnSectionMatch[0].length - 1
  );

  // Strip nested {}, [], (), strings, and comments so only depth-0 keys remain
  let depth = 0;
  let skeleton = '';
  let i = 0;
  while (i < functionsBody.length) {
    const skipped = skipStringOrComment(functionsBody, i);
    if (skipped !== -1) {
      if (depth === 0 && (functionsBody[i] === '"' || functionsBody[i] === "'")) {
        skeleton += functionsBody.slice(i, skipped);
      } else {
        skeleton += ' ';
      }
      i = skipped;
      continue;
    }
    const ch = functionsBody[i];
    if (ch === '{' || ch === '[' || ch === '(') {
      depth += 1;
      skeleton += ' ';
    } else if (ch === '}' || ch === ']' || ch === ')') {
      depth = Math.max(0, depth - 1);
      skeleton += depth === 0 ? '\n' : ' ';
    } else if (depth === 0) {
      skeleton += ch;
    }
    i += 1;
  }

  const fnNames = new Set<string>();
  const keyRe = /(?:^|[\n;,])\s*(?:"([a-zA-Z0-9_]+)"|'([a-zA-Z0-9_]+)'|([a-zA-Z0-9_]+))\s*:/g;
  let m: RegExpExecArray | null;
  while ((m = keyRe.exec(skeleton))) {
    const name = m[1] || m[2] || m[3];
    if (name) {
      fnNames.add(name);
    }
  }
  return fnNames;
}

/**
 * Compile-time contract verification (checked statically by `tsc --noEmit` & `tsc -b`).
 * Not executed at runtime; asserts strict RPC name, arg shape, and return inference.
 */
export async function _verifyStrictRpcCompileContracts(
  sb: SupabaseClient<TypedSupabaseDatabase>
) {
  // 1. Positive checks: valid RPC names, valid params, and exact inferred Returns
  const { data: delOk } = await sb.rpc('delete_single_submission', {
    p_submission_id: '11111111-1111-4111-8111-111111111111',
  });
  const _boolCheck: boolean | null = delOk;

  const { data: tagCount } = await sb.rpc('verify_or_edit_error_tags', {
    p_ids: ['11111111-1111-4111-8111-111111111111'],
    p_mark_as_teacher_edit: true,
  });
  const _numCheck: number | null = tagCount;

  const { data: notifications } = await sb.rpc('get_student_feedback_notifications', {
    p_student_id: '11111111-1111-4111-8111-111111111111',
  });
  const _rowListCheck:
    | GeneratedDatabase['public']['Tables']['student_feedback_notifications']['Row'][]
    | null = notifications;

  const { data: revoked } = await sb.rpc('revoke_current_student_session');
  const _revokedCheck: boolean | null = revoked;

  const { data: readingRes } = await sb.rpc('save_student_reading_section', {
    p_pin: null,
    p_book_id: 'book-1',
    p_section_id: 'sec-1',
    p_answers: { a1: { answer: 'true' } },
    p_status: 'submitted',
    p_time_spent_seconds: 120,
    p_reading_duration_seconds: 90,
    p_reading_wpm: 165,
  });
  const _jsonCheck: Json | null = readingRes;

  // Keep PublicRpcName exercised at compile time
  const _knownRpcName: PublicRpcName = 'submit_student_exam';

  // 2. Negative checks: TS MUST fail if any of these are misspelled, missing, or wrong type
  // @ts-expect-error nonexistent RPC name must be rejected
  await sb.rpc('non_existent_rpc_xyz', {});

  // @ts-expect-error misspelled RPC argument key must be rejected
  await sb.rpc('get_assignment_public_info', { p_wrong_code: 'ABC' });

  // @ts-expect-error missing required RPC argument must be rejected
  await sb.rpc('delete_single_submission', {});

  // @ts-expect-error wrong primitive type for RPC argument must be rejected
  await sb.rpc('delete_single_submission', { p_submission_id: 12345 });

  // @ts-expect-error incompatible return type assignment must be rejected
  const _wrongReturnCheck: string | null = delOk;

  return {
    _boolCheck,
    _numCheck,
    _rowListCheck,
    _revokedCheck,
    _jsonCheck,
    _knownRpcName,
    _wrongReturnCheck,
  };
}

// ============================================================================
// Runtime Tests: Codebase RPC Coverage & Legacy Preview Exclusion Audit
// ============================================================================
const syntheticLiveGeneratedSample = `
export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {}
    Views: {
      [_ in never]: never
    }
    Functions: {
      single_sig_fn: {
        Args: { p_id: string }
        Returns: boolean
      }
      overloaded_union_fn:
        | {
            Args: { p_pin: string }
            Returns: Json
          }
        | {
            Args: { p_pin: string; p_student_id: string }
            Returns: Json
          }
      "overloaded_array_fn": {
        Args: { p_a: number }
        Returns: Json
      }[]
    }
    Enums: {
      [_ in never]: never
    }
  }
}
`;
const syntheticFns = extractDeclaredGeneratedFunctions(syntheticLiveGeneratedSample);
assert.deepEqual(
  [...syntheticFns].sort(),
  ['overloaded_array_fn', 'overloaded_union_fn', 'single_sig_fn'],
  'AST extractor must handle single-signature, union-overloaded, and array-overloaded RPCs'
);

const syntheticCli350Sample = `
export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  "public": {
    Tables: {}
    Views: {
      [_ in never]: never
    }
    Functions: {
      "fn_a":
{ Args: { p_id: string }; Returns: boolean },
      "fn_b":
{ Args: { p_pin: string }; Returns: Json } | { Args: { p_pin: string; p_id: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
  }
}
`;
const syntheticCli350Fns = extractDeclaredGeneratedFunctions(syntheticCli350Sample);
assert.deepEqual(
  [...syntheticCli350Fns].sort(),
  ['fn_a', 'fn_b'],
  'Balanced-brace extractor must handle quoted "public" and "fn_name" keys emitted by Supabase CLI v3.5.0'
);

const generatedContent = fs.readFileSync(GENERATED_TYPES_PATH, 'utf8');
const declaredFunctions = extractDeclaredGeneratedFunctions(generatedContent);

assert.ok(
  declaredFunctions.size >= 50,
  `Expected >= 50 SQL functions in database.generated.ts, found ${declaredFunctions.size}`
);

const DROPPED_PREVIEW_RPCS = [
  'start_teacher_preview',
  'get_teacher_student_hub_preview',
  'get_teacher_vocab_preview',
  'get_teacher_writing_hub_preview',
  'get_teacher_speaking_hub_preview',
  'get_teacher_speed_reading_preview',
  'get_teacher_structure_clinics_preview',
];

for (const legacyFn of DROPPED_PREVIEW_RPCS) {
  assert.equal(
    declaredFunctions.has(legacyFn),
    false,
    `Legacy preview RPC "${legacyFn}" dropped by Migration 025 must NOT be in database.generated.ts`
  );
}

const calledRpcs = new Set<string>();
for (const file of collectTsFiles(SRC_DIR)) {
  if (file.endsWith('databaseRpcTypes.test.ts')) continue;
  const content = fs.readFileSync(file, 'utf8');
  const rpcCallRe = /\.rpc\(\s*['"]([a-z0-9_]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = rpcCallRe.exec(content))) {
    calledRpcs.add(m[1]);
  }
}

assert.ok(
  calledRpcs.size > 0,
  'Expected to discover .rpc(...) calls in src/'
);

const missingRpcs = [...calledRpcs].filter((fn) => !declaredFunctions.has(fn));
assert.deepEqual(
  missingRpcs,
  [],
  `All .rpc() calls in src/ must exist in database.generated.ts. Missing: ${missingRpcs.join(', ')}`
);

console.log(
  `✓ databaseRpcTypes.test.ts: ${calledRpcs.size} distinct .rpc() calls in src/ matched against ${declaredFunctions.size} SQL functions, 0 dropped preview RPCs.`
);
