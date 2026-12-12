// يختبر supabase/schema.sql على Postgres حقيقي (PGlite) مع محاكاة auth/storage الخاصة بـ Supabase
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const T = '11111111-1111-1111-1111-111111111111';   // معلم
const S1 = '22222222-2222-2222-2222-222222222222';  // طالبة 1 (عند المعلم)
const S2 = '33333333-3333-3333-3333-333333333333';  // طالبة 2 (عند المعلم)
const T2 = '44444444-4444-4444-4444-444444444444';  // معلم آخر
const S3 = '55555555-5555-5555-5555-555555555555';  // طالبة عند المعلم الآخر

const db = new PGlite();
const as = async (uid, role = 'authenticated') => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid || ''}', false); select set_config('request.jwt.claim.role', '${role}', false); set role ${role};`);
};
const root = () => db.exec('reset role');
const fails = async (fn) => { try { await fn(); } catch (e) { return String(e.message || e); } return null; };

test.before(async () => {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claim.role', true) $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    grant select on auth.users to authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id serial primary key, bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)] $$;
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert on storage.objects to authenticated;
    grant usage on sequence storage.objects_id_seq to authenticated;
    grant usage on schema public to anon, authenticated, service_role;
  `);
  await db.exec(fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  await db.exec(`grant all on all tables in schema public to service_role;`);
  await db.exec(`
    insert into auth.users values ('${T}'),('${S1}'),('${S2}'),('${T2}'),('${S3}');
    insert into profiles (id, role, name) values ('${T}','teacher','T'), ('${T2}','teacher','T2');
    insert into profiles (id, role, name, child_name, teacher_id) values
      ('${S1}','student','S1','C1','${T}'), ('${S2}','student','S2','C2','${T}'), ('${S3}','student','S3','C3','${T2}');
  `);
});

test('schema installs twice (idempotent)', async () => {
  await root();
  await db.exec(fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
});

test('student sees only own profile; teacher sees own students only', async () => {
  await as(S1);
  assert.deepEqual((await db.query('select name from profiles order by name')).rows.map((r) => r.name), ['S1']);
  await as(T);
  assert.deepEqual((await db.query('select name from profiles order by name')).rows.map((r) => r.name), ['S1', 'S2', 'T']);
  await as(T2);
  assert.deepEqual((await db.query("select name from profiles where role='student'")).rows.map((r) => r.name), ['S3']);
  await as(null, 'anon');
  const e = await fails(() => db.query('select * from profiles'));
  assert.ok(e, 'anon must not read profiles');
});

test('progress: student writes own, not others; teacher reads, cannot write', async () => {
  await as(S1);
  await db.query(`insert into progress (student_id, state) values ('${S1}', '{"xp":5}')`);
  await db.query(`update progress set state='{"xp":9}' where student_id='${S1}'`);
  assert.ok(await fails(() => db.query(`insert into progress (student_id, state) values ('${S2}', '{}')`)), 'cannot write for other student');
  await as(S2);
  assert.equal((await db.query('select * from progress')).rows.length, 0, 'S2 sees nothing of S1');
  await as(T);
  assert.equal((await db.query('select state from progress')).rows[0].state.xp, 9);
  const upd = await db.query(`update progress set state='{"xp":999}' where student_id='${S1}'`);
  assert.equal(upd.affectedRows, 0, 'teacher cannot overwrite student progress');
  await as(T2);
  assert.equal((await db.query('select * from progress')).rows.length, 0, 'other teacher sees nothing');
});

test('events: append-only, own only, no delete/update', async () => {
  await as(S1);
  await db.query(`insert into events (student_id, type) values ('${S1}','login')`);
  assert.ok(await fails(() => db.query(`insert into events (student_id, type) values ('${S2}','login')`)));
  assert.ok(await fails(() => db.query(`delete from events`)), 'delete must be refused');
  assert.ok(await fails(() => db.query(`update events set type='x'`)), 'update must be refused');
  await as(T);
  assert.equal((await db.query('select * from events')).rows.length, 1);
  assert.ok(await fails(() => db.query(`delete from events`)));
  await as(S2);
  assert.equal((await db.query('select * from events')).rows.length, 0);
});

test('submissions: student inserts clean; cannot self-grade; teacher reviews; content immutable', async () => {
  await as(S1);
  const ins = await db.query(`insert into submissions (student_id, body, prompt) values ('${S1}', 'Ich bin Salma.', 'p') returning id`);
  const id = ins.rows[0].id;
  assert.ok(await fails(() => db.query(`insert into submissions (student_id, body, teacher_feedback) values ('${S1}', 'x', 'super')`)), 'student cannot fake feedback');
  assert.ok(await fails(() => db.query(`insert into submissions (student_id, body) values ('${S2}', 'x')`)), 'student cannot write for another');
  const up = await db.query(`update submissions set teacher_feedback='self' where id='${id}'`);
  assert.equal(up.affectedRows, 0, 'student cannot update');
  await as(S2);
  assert.equal((await db.query('select * from submissions')).rows.length, 0);
  await as(T2);
  assert.equal((await db.query('select * from submissions')).rows.length, 0);
  await as(T);
  const r = await db.query(`update submissions set teacher_feedback='Gut!', teacher_score=4, status='reviewed' where id='${id}' returning reviewed_at`);
  assert.ok(r.rows[0].reviewed_at, 'reviewed_at set by trigger');
  assert.ok(await fails(() => db.query(`update submissions set body='changed' where id='${id}'`)), 'body immutable');
  assert.ok(await fails(() => db.query(`delete from submissions`)));
  assert.ok(await fails(() => db.query(`update submissions set teacher_score=9 where id='${id}'`)), 'score constraint');
});

test('profiles: teacher edits settings of own students; cannot change role/teacher; student cannot edit', async () => {
  await as(T);
  await db.query(`update profiles set settings='{"threshold":0.6,"note":"bravo"}' where id='${S1}'`);
  assert.ok(await fails(() => db.query(`update profiles set role='teacher' where id='${S1}'`)));
  assert.ok(await fails(() => db.query(`update profiles set teacher_id='${T2}' where id='${S1}'`)));
  const other = await db.query(`update profiles set name='hack' where id='${S3}'`);
  assert.equal(other.affectedRows, 0, 'cannot edit other teacher student');
  await as(S1);
  assert.equal((await db.query('select settings from profiles')).rows[0].settings.threshold, 0.6, 'student reads own settings');
  const me = await db.query(`update profiles set role='teacher', settings='{}' where id='${S1}'`).catch((e) => ({ affectedRows: 0, e }));
  assert.equal(me.affectedRows, 0, 'student cannot update profile');
  assert.ok(await fails(() => db.query(`delete from profiles`)));
});

test('ai_usage: only readable by owner/teacher, not writable by users', async () => {
  await root();
  await db.exec(`set role service_role; insert into ai_usage values ('${S1}', current_date, 3); reset role;`);
  await as(S1);
  assert.equal((await db.query('select count from ai_usage')).rows[0].count, 3);
  assert.ok(await fails(() => db.query(`update ai_usage set count=0`)));
  assert.ok(await fails(() => db.query(`insert into ai_usage values ('${S1}', current_date + 1, 0)`)));
  await as(S2);
  assert.equal((await db.query('select * from ai_usage')).rows.length, 0);
});

test('storage: student uploads to own folder only; teacher reads own students', async () => {
  await as(S1);
  await db.query(`insert into storage.objects (bucket_id, name) values ('homework', '${S1}/a.jpg')`);
  assert.ok(await fails(() => db.query(`insert into storage.objects (bucket_id, name) values ('homework', '${S2}/b.jpg')`)));
  assert.ok(await fails(() => db.query(`insert into storage.objects (bucket_id, name) values ('other', '${S1}/c.jpg')`)));
  await as(S2);
  assert.equal((await db.query('select * from storage.objects')).rows.length, 0);
  await as(T);
  assert.equal((await db.query('select * from storage.objects')).rows.length, 1);
  await as(T2);
  assert.equal((await db.query('select * from storage.objects')).rows.length, 0);
});

test('bump_ai_usage: atomic daily cap, only service_role may call', async () => {
  await root();
  await db.exec(`set role service_role;`);
  const r = [];
  for (let i = 0; i < 4; i++) r.push((await db.query(`select public.bump_ai_usage('${S2}', 3) as n`)).rows[0].n);
  await root();
  assert.deepEqual(r, [1, 2, 3, null]);
  await as(S2);
  assert.ok(await fails(() => db.query(`select public.bump_ai_usage('${S2}', 999)`)), 'student cannot reset own cap');
  assert.equal((await db.query('select count from ai_usage')).rows[0].count, 3);
});
