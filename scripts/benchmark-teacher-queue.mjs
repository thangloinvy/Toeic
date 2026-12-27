import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

// Never connect to a database URL. Each case starts a fresh, in-memory PostgreSQL.
const deps = process.env.BENCHMARK_PGLITE_ROOT;
if (!deps) throw new Error('Set BENCHMARK_PGLITE_ROOT to the installed @electric-sql/pglite directory; see docs/teacher-queue-benchmark.md.');
const moduleURL = file => pathToFileURL(path.resolve(deps, 'dist', file)).href;
const { PGlite } = await import(moduleURL('index.js'));
const { pgcrypto } = await import(moduleURL('contrib/pgcrypto.js'));

const sizes = process.argv.slice(2).map(Number);
const cohorts = sizes.length ? sizes : [25, 150, 500];
const repeats = Number(process.env.BENCHMARK_SAMPLES ?? 20);
if (!cohorts.every(n => Number.isInteger(n) && n >= 15 && n <= 1000)
  || !Number.isInteger(repeats) || repeats < 3 || repeats > 100) {
  throw new Error('Specify cohort sizes from 15–1000 and 3–100 samples.');
}

const owner = '48200000-0000-0000-0000-000000000001';
const outsider = '48200000-0000-0000-0000-000000000002';
const migrationDir = new URL('../supabase/migrations/', import.meta.url);
const migrations = [];
for (const file of (await fs.readdir(migrationDir)).filter(f => f.endsWith('.sql')).sort()) {
  migrations.push([file, await fs.readFile(new URL(file, migrationDir), 'utf8')]);
}
const boot = `
  create publication supabase_realtime;
  create role anon;
  create role authenticated;
  create role service_role;
  create schema auth;
  create schema extensions;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth, extensions, public to authenticated, anon;
  alter default privileges in schema public grant all on tables to authenticated, anon;
  create extension pgcrypto with schema extensions;
  set search_path = public, extensions;
`;

function fixture(n) {
  return `
    insert into auth.users values ('${owner}'), ('${outsider}');
    create temp table bench_teachers as select id from auth.users;
    create temp table bench_classes as
      select t.id as teacher, g as idx, gen_random_uuid() as id
      from bench_teachers t cross join
        lateral generate_series(1, case when t.id = '${owner}' then ${Math.ceil(n/25)} else 1 end) g;
    insert into public.classes(id, teacher_id, name)
      select id, teacher, 'Benchmark class '||idx from bench_classes;
    create temp table bench_pupils as
      select t.id as teacher, g as idx, gen_random_uuid() as id,
        g > case when t.id = '${owner}' then ${n} else 10 end as test
      from bench_teachers t cross join
        lateral generate_series(1, case when t.id = '${owner}' then ${n+1} else 11 end) g;
    insert into public.students(id, teacher_id, name, pin_code, is_test_student)
      select id, teacher, 'Synthetic learner '||idx,
        (case when teacher = '${owner}' then 500000+idx else 700000+idx end)::text, test
      from bench_pupils;
    insert into public.class_members(class_id, student_id)
      select c.id, p.id from bench_pupils p join bench_classes c
        on c.teacher = p.teacher and c.idx = case when p.test or p.teacher = '${outsider}' then 1 else (p.idx-1)/25+1 end;
    create temp table bench_rounds as
      select t.id as teacher, k as round, gen_random_uuid() as exam, gen_random_uuid() as question,
        gen_random_uuid() as book, gen_random_uuid() as section,
        gen_random_uuid() as writing, gen_random_uuid() as speaking, gen_random_uuid() as clinic,
        gen_random_uuid() as speed
      from bench_teachers t cross join generate_series(1,2) k;
    insert into public.assignments(id,teacher_id,title,code,type)
      select exam,teacher,'Benchmark exam '||round,'BENCH'||right(teacher::text,1)||round,'mini_test' from bench_rounds;
    insert into public.questions(id,assignment_id,part,question_text,options,correct_option,question_format)
      select question,exam,5,'Explain this in a sentence.','{}','A','short_answer' from bench_rounds;
    insert into public.reading_books(id,teacher_id,title)
      select book,teacher,'Benchmark reading '||round from bench_rounds;
    insert into public.reading_sections(id,book_id,category,title)
      select section,book,'chapter_check','Synthetic chapter' from bench_rounds;
    insert into public.writing_tasks(id,teacher_id,title,prompt_text)
      select writing,teacher,'Benchmark writing','Write one paragraph.' from bench_rounds;
    insert into public.speaking_tasks(id,teacher_id,title)
      select speaking,teacher,'Benchmark speaking' from bench_rounds;
    insert into public.structure_clinics(id,teacher_id,title,target_structure)
      select clinic,teacher,'Benchmark structures','Relative clauses' from bench_rounds;
    insert into public.speed_reading_tasks(id,teacher_id,title,passage_text)
      select speed,teacher,'Benchmark speed read','Synthetic reading text.' from bench_rounds;
    create temp table bench_entries as
      select br.*, p.id as pupil, p.idx, p.test, gen_random_uuid() as exam_sub,
        gen_random_uuid() as read_sub, gen_random_uuid() as listening, gen_random_uuid() as error_redo,
        '2026-01-01'::timestamptz + (p.idx*60 + br.round)*interval '1 second' as stamp
      from bench_rounds br join bench_pupils p on p.teacher=br.teacher;
    insert into public.submissions(id,assignment_id,student_id,status,submitted_at,teacher_reviewed_at)
      select exam_sub,exam,pupil,case when round=1 then 'submitted' else 'reviewed' end,stamp,
        case when round=2 then stamp end from bench_entries;
    insert into public.submission_answers(submission_id,question_id,text_answer,is_correct)
      select exam_sub,question,'Synthetic multi-word answer',true from bench_entries;
    insert into public.reading_submissions(id,student_id,book_id,section_id,answers,status,grading_status,teacher_item_notes,submitted_at)
      select read_sub,pupil,book,section,
        jsonb_build_object('response',jsonb_build_object('text',repeat('A synthetic sample sentence. ',12))),
        case when round=1 then 'submitted' else 'reviewed' end,
        case when round=1 then 'pending_review' else 'teacher_graded' end,
        case when round=2 then '{"__graded_ex__response":true}'::jsonb else '{}'::jsonb end,
        stamp from bench_entries;
    insert into public.writing_submissions(task_id,student_id,workflow_status,draft1_submitted_at,graded_at)
      select writing,pupil,case when round=1 then 'submitted_pending' else 'completed' end,stamp,
        case when round=2 then stamp end from bench_entries;
    insert into public.speaking_submissions(task_id,student_id,workflow_status,latest_submitted_at,graded_at)
      select speaking,pupil,case when round=1 then 'submitted_pending' else 'completed' end,stamp,
        case when round=2 then stamp end from bench_entries;
    insert into public.structure_clinic_submissions(clinic_id,student_id,workflow_status,submitted_at,graded_at)
      select clinic,pupil,case when round=1 then 'submitted_pending' else 'completed' end,stamp,
        case when round=2 then stamp end from bench_entries;
    insert into public.listening_redo_tasks(id,teacher_id,student_id,title,workflow_status,completed_at)
      select listening,teacher,pupil,'Benchmark dictation','completed',stamp from bench_entries;
    insert into public.listening_redo_submissions(redo_task_id,student_id,submitted_at,teacher_reviewed_at)
      select listening,pupil,stamp,case when round=2 then stamp end from bench_entries;
    insert into public.error_redo_tasks(id,teacher_id,student_id,title,workflow_status,teacher_reviewed_at)
      select error_redo,teacher,pupil,'Benchmark weak answers',
        case when round=1 then 'completed' else 'assigned' end,null from bench_entries;
    insert into public.speed_reading_attempts(task_id,student_id,wpm_score,comprehension_pct,created_at,teacher_reviewed_at)
      select speed,pupil,150,80,stamp,case when round=2 then stamp end from bench_entries;
    insert into public.question_issue_reports(teacher_id,student_id,module_type,issue_category,message,created_at)
      select teacher,pupil,'exam','other','Synthetic issue report',stamp from bench_entries where round=1 and not test and idx%10=0;
    insert into public.student_feedback_notifications(teacher_id,student_id,module_type,source_id,section_key,title,sent_at,student_reaction)
      select teacher,pupil,'extensive_reading',read_sub::text,section::text,'Benchmark feedback',stamp,
        case when round=2 and not test and idx%7=0 then 'has_question' end from bench_entries;
    analyze;
  `;
}

function bytes(json) {
  return { jsonBytes: Buffer.byteLength(json), gzipBytes: gzipSync(json, { level: 6 }).length };
}
function percentile(xs, p) {
  const s = [...xs].sort((a,b) => a-b);
  return p === 0.5 && s.length % 2 === 0
    ? (s[s.length/2-1] + s[s.length/2]) / 2 : s[Math.ceil(s.length*p)-1];
}
async function sample(run) {
  let json;
  const elapsed = [];
  for (let i = -3; i < repeats; i++) {
    const start = performance.now();
    json = await run();
    if (i >= 0) elapsed.push(performance.now() - start);
  }
  return {
    data: JSON.parse(json), ...bytes(json),
    medianMs: +percentile(elapsed, 0.5).toFixed(2), p95Ms: +percentile(elapsed, 0.95).toFixed(2),
  };
}
const hints = { reviewed: [], conflicts: [] };
const skills = ['exam', 'reading', 'writing', 'speaking', 'structure_clinic', 'listening_redo', 'error_redo', 'speed_reading'];
const countIssues = n => Math.floor(n / 10);
const countFollowups = n => Math.floor(n / 7);

async function benchmark(n) {
  const db = new PGlite({ extensions: { pgcrypto } });
  try {
    await db.exec(boot);
    for (const [file, sql] of migrations) {
      try { await db.exec(sql); }
      catch (error) { throw new Error(`${file}: ${error.message}`, { cause: error }); }
    }
    await db.exec(fixture(n));
    const { rows: [meta] } = await db.query(
      "select current_setting('server_version') as postgres, (select id from bench_classes where teacher=$1 and idx=1) as class_id", [owner]);
    const signIn = async teacher => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [teacher]);
      await db.exec('set role authenticated');
    };
    await signIn(owner);
    const rpc = async filters => (await db.query(
      'select public.teacher_grading_queue($1::jsonb)::text as body', [JSON.stringify(filters)]
    )).rows[0].body;
    function assertQueue(q, students) {
      assert.equal(q.globalPending, students * 8);
      assert.equal(q.globalReading, students);
      assert.equal(q.globalTotal, students * 8 + countIssues(students));
      assert.equal(q.groups.length, students);
      assert.equal(q.followups.length, countFollowups(students));
      assert.equal(Object.values(q.byStudent).reduce((a,b)=>a+b,0), q.globalTotal);
      const byId = new Map(q.items.map(x => [x.id, x]));
      for (const id of [...q.pageIds, ...q.nextIds]) assert.ok(byId.has(id));
      for (const group of q.groups) {
        assert.equal(group.pendingCount, 8);
        assert.deepEqual(group.ids.map(id => byId.get(id).skill).sort(), [...skills].sort());
        assert.ok(group.ids.every(id => byId.get(id).studentId === group.studentId));
      }
    }
    assert.equal((await db.query('select current_user')).rows[0].current_user, 'authenticated');
    const bell = await sample(() => rpc({ ...hints, compact: true }));
    const legacy = JSON.parse(await rpc(hints));
    assert.deepEqual(bell.data.byStudent, legacy.byStudent);
    assert.deepEqual(bell.data.pageIds, legacy.pageIds);
    assert.ok(bell.data.groups.every(g => g.ids.length === 0));
    assertQueue(legacy, n);
    assert.equal(bell.data.counts.all, n * 16);
    assert.equal(bell.data.hiddenTests, 16);
    assert.equal(bell.data.pageIds.length, 15);
    const readingFilters = { ...hints, classId: meta.class_id, skill: 'reading', status: 'needs_action', page: 1 };
    const inbox = await sample(() => rpc({ ...readingFilters, page: 2, compact: true }));
    const full = JSON.parse(await rpc({ ...readingFilters, page: 2 }));
    assertQueue(full, n);
    assert.deepEqual(inbox.data.pageIds, full.pageIds);
    assert.deepEqual(inbox.data.nextIds, full.nextIds);
    assert.deepEqual(inbox.data.byStudent, full.byStudent);
    assert.ok(inbox.data.groups.every(g => !g.ids.length));
    assert.ok(inbox.data.items.length <= 19);
    const selected = full.groups[0];
    const detail = JSON.parse(await rpc({ ...readingFilters, compact: true, bellStudentId: selected.studentId }));
    assert.deepEqual(detail.groups.flatMap(g => g.ids), selected.ids);
    assert.ok(selected.ids.every(id => detail.items.some(item => item.id === id)));
    assert.equal(inbox.data.counts.all, 2 * Math.min(n,25));
    const first = JSON.parse(await rpc(readingFilters));
    assert.equal(first.pageIds.length + inbox.data.pageIds.length, Math.min(n,25));
    assert.ok(inbox.data.pageIds.every(id => id.startsWith('reading-') && !first.pageIds.includes(id)));

    // The bell also gets open reports via a separate paged PostgREST query.
    // These fixtures fit in one 500-row page, including the exact count.
    const reports = await sample(async () => {
      const { rows: [page] } = await db.query(`
      select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id), '[]')::text as body,
        (select count(*) from public.question_issue_reports where status='open')::int as exact_count
      from (select * from public.question_issue_reports where status='open'
        order by created_at desc,id limit 500) r`
      );
      assert.equal(page.exact_count, countIssues(n));
      return page.body;
    });
    assert.equal(reports.data.length, countIssues(n));
    // Keep the historical full-payload comparison separate from compact responses.
    const b = legacy;
    const globalIds = new Set(b.groups.flatMap(group => group.ids));
    const bellFields = bytes(JSON.stringify({
      globalTotal: b.globalTotal, groups: b.groups,
      items: b.items.filter(item => globalIds.has(item.id)),
      followups: b.followups,
    }));
    // Measure client-side grouping in Node only, not DOM rendering.
    const startIndependent = async fn => {
      const elapsed = [];
      for (let i = -3; i < repeats; i++) {
        const start = performance.now();
        const q = fn();
        if (i >= 0) elapsed.push(performance.now()-start);
        assert.equal(q, n * 8);
      }
      return { medianMs: +percentile(elapsed,0.5).toFixed(2), p95Ms: +percentile(elapsed,0.95).toFixed(2) };
    };
    const bellDecode = await startIndependent(() => {
      const byId = new Map(b.items.map(item => [item.id,item]));
      return b.groups.map(group => group.ids.map(id => byId.get(id)))
        .reduce((total, items) => total + items.length, 0);
    });
    await signIn(outsider);
    const other = JSON.parse(await rpc(hints));
    assertQueue(other, 10);
    assert.ok(other.groups.every(x => !b.byStudent[x.studentId]), 'cross-teacher visibility');
    const metrics = ({ data, ...rest }) => rest;
    return { students: n, classes: Math.ceil(n/25), queueRecords: n*16, pending: n*8, samples: repeats,
      postgres: meta.postgres, bellRpc: metrics(bell), inboxReadingPage2: metrics(inbox),
      bellOpenReports: metrics(reports), legacyBellFields: bellFields, legacyBellDecode: bellDecode };
  } finally { await db.close(); }
}

console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch }));
for (const n of cohorts) {
  try { console.log(JSON.stringify(await benchmark(n))); }
  catch (error) { console.error(error.stack?.split('\n').slice(0, 10).join('\n') ?? error.message); process.exitCode = 1; break; }
}
