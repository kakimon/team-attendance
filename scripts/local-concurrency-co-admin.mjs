// Co-admin limit (20261204000000_co_admin_limit), real parallel PostgreSQL connections in the LOCAL Supabase
// container only. Creates and drops an isolated test database. No keys, URLs, project refs or production access.
// Auth SQL stub = tests/db/setup.ts; every app migration is installed.
// Run: node scripts/local-concurrency-co-admin.mjs (Colima + local Supabase running).
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const container = 'supabase_db_team-attendance'
const database = `coadmin_verify_${Date.now()}`
assert.match(database, /^coadmin_verify_[0-9]+$/)
const MIG = '20261204000000_co_admin_limit.sql'
const args = (db = database) => ['--context', 'colima', 'exec', '-i', container, 'psql', '-X', '-U', 'postgres', '-d', db, '-Atq', '-v', 'ON_ERROR_STOP=1']
const sql = (s, db = database) => execFileSync('docker', args(db), { input: s, encoding: 'utf8', timeout: 20000, stdio: ['pipe', 'pipe', 'pipe'] }).trim()
const quote = (v) => `'${String(v).replaceAll("'", "''")}'`
const auth = (id) => `set role authenticated; set request.jwt.claim.sub=${quote(id)}; set request.jwt.claims=${quote(JSON.stringify({ sub: id, session_id: id }))};`
const rpc = (id, q) => sql(`${auth(id)} select ${q};`)
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
let sequence = 0

function session(label) {
  const name = `ca_${++sequence}_${label}`
  const p = spawn('docker', args(), { stdio: ['pipe', 'pipe', 'pipe'] })
  let output = '', errors = '', ended = false
  p.stdout.on('data', (v) => { output += v })
  p.stderr.on('data', (v) => { errors += v })
  p.stdin.on('error', () => {})
  p.on('exit', () => { ended = true })
  const send = (s) => p.stdin.write(s + '\n')
  send(`set application_name=${quote(name)}; set statement_timeout='8s'; set lock_timeout='6s'; begin;`)
  return {
    name, send,
    async ready() {
      send('\\echo CA_READY')
      for (let i = 0; i < 160 && !output.includes('CA_READY'); i++) { if (ended) throw new Error(errors); await pause(25) }
      assert.ok(output.includes('CA_READY'), `${name}: ready timeout ${errors}`)
    },
    async finish() {
      if (!ended) send('commit;\n\\q')
      for (let i = 0; i < 400 && !ended; i++) await pause(25)
      if (!ended) { p.kill(); throw new Error(`${name}: process timeout`) }
      return { output, errors }
    },
    stop() { if (!ended) { p.stdin.end('rollback;\n\\q\n'); p.kill() } },
  }
}
async function waitBlocked(s) {
  for (let i = 0; i < 100; i++) {
    if (sql(`select count(*) from pg_stat_activity where application_name=${quote(s.name)} and wait_event_type='Lock';`) === '1') return
    await pause(25)
  }
  throw new Error(`${s.name}: did not wait on a lock`)
}

/** Owner + `admins` co-admins + two plain members (P, Q). */
function fixture(admins) {
  const o = randomUUID(), people = Array.from({ length: admins + 2 }, () => randomUUID())
  for (const u of [o, ...people]) sql(`insert into auth.users values(${quote(u)}); insert into auth.sessions(id,user_id) values(${quote(u)},${quote(u)});`)
  const t = JSON.parse(rpc(o, `to_jsonb(public.create_team('CA','Owner'))`)).id
  const token = JSON.parse(rpc(o, `public.get_join_link(${quote(t)})`)).token
  for (const u of people) rpc(u, `public.join_by_token(${quote(token)},'M')`)
  for (const u of people.slice(0, admins)) rpc(o, `public.set_member_role(${quote(t)},${quote(u)},'admin')`)
  const [p, q] = people.slice(admins)
  return { o, t, people, p, q, setRole: (u, r) => `${auth(o)} select public.set_member_role(${quote(t)},${quote(u)},'${r}');` }
}
const count = (t, role) => Number(sql(`select count(*) from public.team_members where team_id=${quote(t)} and role='${role}';`))

async function race(firstSql, secondSql, expected, label) {
  const first = session('first'), second = session('second')
  try {
    first.send(firstSql); await first.ready()
    second.send(secondSql); await waitBlocked(second)                 // the second really waits for the first
    assert.equal((await first.finish()).errors, '', `${label}: first failed`)
    const r = await second.finish()
    if (expected) assert.ok(r.errors.includes(expected), `${label}: wanted ${expected}, got: ${r.errors || 'success'}`)
    else assert.equal(r.errors, '', label)
    assert.ok(!/deadlock|timeout/i.test(r.errors), label)
    console.log(`PASS ${label}`)
  } finally { first.stop(); second.stop() }
}

sql(`create database ${database};`, 'postgres')
try {
  const stub = readFileSync(new URL('../tests/db/setup.ts', import.meta.url), 'utf8').match(/const SUPABASE_STUB = `([\s\S]*?)`/)[1].replace(/^create role [^\n]*\n/gm, '')
  sql(stub)
  const migrations = readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort()
  assert.equal(migrations.at(-1), MIG, 'the co-admin migration must be the newest')
  for (const f of migrations) sql(readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8'))

  // 1) Two appointments at the same time with one place left: exactly one succeeds (both orders).
  for (const order of ['p first', 'q first']) {
    const f = fixture(2)
    const [a, b] = order === 'p first' ? [f.p, f.q] : [f.q, f.p]
    await race(f.setRole(a, 'admin'), f.setRole(b, 'admin'), 'admin_limit_exceeded', `two appointments, last place (${order})`)
    assert.equal(count(f.t, 'admin'), 3); assert.equal(count(f.t, 'owner'), 1)
  }
  // 2) A removal and an appointment at the same time with the team full: removal first -> the appointment fits.
  {
    const f = fixture(3)
    await race(f.setRole(f.people[0], 'member'), f.setRole(f.p, 'admin'), null, 'removal first, then appointment (full team)')
    assert.equal(count(f.t, 'admin'), 3)
  }
  // 3) Appointment first, removal waiting: never more than 3 at any commit.
  {
    const f = fixture(2)
    await race(f.setRole(f.p, 'admin'), f.setRole(f.people[0], 'member'), null, 'appointment first, then removal')
    assert.equal(count(f.t, 'admin'), 2)
  }
  // 4) Appointment vs the target leaving at the same moment (same account lock): no orphan admin, no error leak.
  {
    const f = fixture(0)
    await race(f.setRole(f.p, 'admin'), `${auth(f.p)} select public.leave_team(${quote(f.t)});`, null, 'appointment first, then the target leaves')
    assert.equal(sql(`select count(*) from public.team_members where team_id=${quote(f.t)} and user_id=${quote(f.p)};`), '0')
  }
  assert.equal(sql(`select count(*) from (select team_id from public.team_members where role='admin' group by team_id having count(*) > 3) x;`), '0')
  assert.equal(sql(`select count(*) from (select team_id from public.team_members where role='owner' group by team_id having count(*) <> 1) x;`), '0')

  // 5) Rollback and re-apply on real PostgreSQL: function bodies and grants come back exactly; data unchanged.
  const bodies = () => sql("select md5(string_agg(oid::regprocedure::text||prosrc||coalesce(proacl::text,''),'|' order by oid::regprocedure::text)) from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace);")
  const data = () => sql("select md5(coalesce((select string_agg((to_jsonb(m))::text,'|' order by team_id,user_id) from public.team_members m),''));")
  const after = bodies(), d = data()
  sql(readFileSync(new URL(`../supabase/rollback/${MIG.replace(/\.sql$/, '_down.sql')}`, import.meta.url), 'utf8'))
  assert.notEqual(bodies(), after)
  assert.equal(data(), d, 'rollback must not change data')
  sql(readFileSync(new URL(`../supabase/migrations/${MIG}`, import.meta.url), 'utf8'))
  assert.equal(bodies(), after, 'function bodies and ACLs must be restored exactly')
  assert.equal(data(), d)
  console.log('PASS rollback / re-apply: functions + grants restored, data unchanged')
} finally {
  sql(`drop database ${database} with (force);`, 'postgres')
  console.log('Isolated co-admin verification database removed.')
}
