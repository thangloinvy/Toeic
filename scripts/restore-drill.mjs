// Synthetic only. Both instances are in memory; never consumes a database URL.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const require = createRequire(process.argv[2] ? resolve(process.argv[2], 'package.json') : import.meta.url)
const { PGlite } = require('@electric-sql/pglite')
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto')
const migrations = new URL('../supabase/migrations/', import.meta.url)
const files = readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const elapsed = start => Math.round(performance.now() - start)
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const student = '39000000-0000-0000-0000-000000000002'
const extensions = { pgcrypto }

async function seed(db) {
  await db.exec(read('./restore-bootstrap.sql'))
  for (const file of files) await db.exec(read(new URL(file, migrations)))
  for (const suite of ['teacher_queue', 'exam_submission']) {
    // Persist fixtures only inside the throwaway source. Repository tests stay unchanged.
    const sql = read('../supabase/tests/' + suite + '.sql')
    assert.match(sql, /\nrollback;\s*$/i)
    await db.exec(sql.replace(/\nrollback;\s*$/i, '\ncommit;'))
  }
}

// Canonical, order-independent fingerprint per table; never print records.
async function manifest(db) {
  const { rows } = await db.query(`
    select schemaname, tablename from pg_tables
    where schemaname in ('public','auth','teacher_queue')
    order by schemaname, tablename`)
  const result = {}
  for (const { schemaname, tablename } of rows) {
    const ident = s => '"' + s.replaceAll('"','""') + '"'
    const table = ident(schemaname) + '.' + ident(tablename)
    const { rows: values } = await db.query(`select to_jsonb(t)::text as line from ${table} t`)
    const data = values.map(v => v.line).sort()
    result[schemaname + '.' + tablename] = { count: data.length, sha256: hash(JSON.stringify(data)) }
  }
  assert.equal(result['public.error_bank'].count, 6)
  assert.ok(result['public.submissions'].count >= 4)
  assert.ok(result['public.submission_answers'].count >= 19)
  return result
}

async function verify(db) {
  // Run via the real anonymous RPC; an old attempt must not create a duplicate.
  const { rows: [original] } = await db.query(`
    select id, client_attempt_id from public.submissions
    where student_id=$1 and score_correct=5 and client_attempt_id is not null`, [student])
  assert.ok(original)
  await db.exec('begin; set local role anon;')
  const { rows: [{ replay }] } = await db.query(`
    select public.submit_student_exam('EXAM39','390012',p_client_attempt_id=>$1::uuid) as replay`,
    [original.client_attempt_id])
  assert.equal(replay.submission_id, original.id)
  assert.equal(replay.idempotent_replay, true)
  assert.deepEqual(replay.review_items, [])
  await db.exec('reset role;')
  const { rows: [counts] } = await db.query(`
    select (select count(*)::int from public.submissions where student_id=$1) as attempts,
           (select count(*)::int from public.error_bank where student_id=$1) as errors`, [student])
  assert.deepEqual(counts, { attempts: 4, errors: 6 })
  await db.exec('rollback;')
  // Read a different module under two synthetic teacher identities.
  for (const [suffix, expected] of [['1',24], ['2',0]]) {
    await db.exec('begin; set local role authenticated;')
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", ['10000000-0000-0000-0000-00000000000' + suffix])
    const { rows: [q] } = await db.query("select (public.teacher_grading_queue('{}')->>'globalTotal')::int as total")
    assert.equal(q.total, expected)
    await db.exec('rollback;')
  }
  // A duplicate primary key must still be rejected after the restore.
  await assert.rejects(db.exec("insert into auth.users(id) select id from auth.users limit 1"),
    error => error.code === '23505')
}

const source = new PGlite({ extensions })
let expected, backup, checksum, backupMs
try {
  await seed(source)
  expected = await manifest(source)
  const start = performance.now()
  backup = await source.dumpDataDir('gzip')
  backupMs = elapsed(start)
  const bytes = Buffer.from(await backup.arrayBuffer())
  assert.equal(bytes.readUInt16BE(0), 0x1f8b)
  checksum = hash(bytes)
  // Mutation after the snapshot must not leak into the new instance.
  const changed = await source.query("update public.students set name='After snapshot' where id=$1 returning id", [student])
  assert.equal(changed.rows.length, 1)
  assert.notDeepEqual((await manifest(source))['public.students'], expected['public.students'])
} finally {
  await source.close()
}

const copy = Buffer.from(await backup.arrayBuffer())
assert.equal(hash(copy), checksum)
const start = performance.now()
const restored = new PGlite({ extensions, loadDataDir: new Blob([copy]) })
try {
  const { rows: [{ version }] } = await restored.query("select current_setting('server_version') as version")
  const restoreMs = elapsed(start)
  assert.deepEqual(await manifest(restored), expected)
  await verify(restored)
  assert.deepEqual(await manifest(restored), expected)
  console.log(JSON.stringify({
    result: 'PASS', version, migrations: files.length, tables: Object.keys(expected).length,
    rows: Object.values(expected).reduce((n, v) => n + v.count, 0),
    submissions: expected['public.submissions'].count, answers: expected['public.submission_answers'].count,
    errors: expected['public.error_bank'].count, bytes: backup.size, checksum, backupMs, restoreMs,
    checks: ['independent snapshot','all table fingerprints','exam replay','hidden keys','teacher isolation','primary key']
  }, null, 2))
} finally {
  await restored.close()
}
