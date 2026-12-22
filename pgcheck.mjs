import { PGlite } from '@electric-sql/pglite';
const db = await PGlite.create();
await db.exec(`
create role app_rw nologin;
create table t(id serial primary key, owner text, secret text);
grant select, insert, update, delete on t to app_rw;
grant usage on sequence t_id_seq to app_rw;
alter table t enable row level security;
create policy p_sel on t for select to app_rw using (owner = current_setting('app.user_id', true));
create policy p_ins on t for insert to app_rw with check (owner = current_setting('app.user_id', true));
`);
await db.exec(`insert into t(owner, secret) values ('alice','a1'),('bob','b1')`);
const c = await db.query('select current_user, count(*)::int as n from t');
console.log('as postgres:', c.rows);
const tx = await db.transaction(async (t) => {
  await t.query(`set local role app_rw`);
  await t.query(`select set_config('app.user_id', $1, true)`, ['alice']);
  const r = await t.query('select owner, secret from t');
  let denied = null;
  try { await t.query(`update t set secret='hack' where owner='bob'`); const chk = await t.query(`select count(*)::int as n from t where secret='hack'`); denied = chk.rows[0].n; } catch(e) { denied = e.message; }
  return { rows: r.rows, hacked: denied };
});
console.log('as app_rw (alice):', JSON.stringify(tx));
// security definer function test
await db.exec(`
create function whoami() returns text language sql stable security definer set search_path = public as $$ select current_setting('app.user_id', true) $$;
grant execute on function whoami() to app_rw;
`);
const t2 = await db.transaction(async (t) => { await t.query('set local role app_rw'); await t.query(`select set_config('app.user_id','alice',true)`); return (await t.query('select whoami(), current_user')).rows; });
console.log('definer:', t2);
const t3 = await db.transaction(async (t) => { await t.query('set local role app_rw'); await t.query(`select set_config('app.user_id','bob',true)`); return (await t.query('select owner from t')).rows; });
console.log('bob sees:', t3);
const dup = await db.transaction(async (t) => {
  await t.query('set local role app_rw'); await t.query(`select set_config('app.user_id','alice',true)`);
  try { const r = await t.query(`insert into t(owner, secret) values ('bob','x') returning id`); return r.rows; } catch(e) { return 'ERR: ' + e.message; }
});
console.log('bob insert as alice:', dup);
console.log('version', (await db.query('select version()')).rows[0].version);
