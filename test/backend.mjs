// A stand-in for the Amplify backend, so tests run without Docker or an account.
// The database is real Postgres (PGlite) with the real migrations, the same two roles and row level security on.
// What it does NOT prove: the SDK's network calls and Amplify's own sign-in. Those need `local run` or a preview deploy.
import { PGlite } from '@electric-sql/pglite'; import fs from 'node:fs'; import path from 'node:path';
const DIR = path.join(import.meta.dirname, '../migrations');

export async function backend() {
  const pg = await PGlite.create();
  await pg.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth."user" (id text primary key, email text unique, name text);
    create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.uid', true), '') $$;
    grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    alter default privileges revoke execute on functions from public;`);
  for (const f of fs.readdirSync(DIR).sort()) await pg.transaction(tx => tx.exec(fs.readFileSync(path.join(DIR, f), 'utf8')));

  /** Runs one statement the way the Data API does: as anon or authenticated, never as the owner. */
  const as = (uid, sql, args = []) => pg.transaction(async tx => {
    await tx.query(`select set_config('test.uid', $1, true)`, [uid ?? '']); await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return tx.query(sql, args);
  });
  const addUser = async (id, name = id) => { await pg.query('insert into auth."user" values ($1, $2, $3)', [id, id + '@example.com', name]); return id; };
  const id = s => { if (!/^[a-z_]+$/.test(s)) throw new Error('bad name ' + s); return '"' + s + '"'; };
  const text = v => v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v;
  const plain = r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v === -Infinity ? '-infinity' : v]));
  async function run(uid, sql, args) {
    try { const r = await as(uid, sql, args.map(text)); return { data: r.rows.map(plain), error: null, status: 200 }; }
    catch (e) { const rls = /row-level security/.test(e.message), denied = e.code === '42501' && !rls;
      return { data: null, error: { code: denied ? '42501' : rls || /^23/.test(e.code) ? 'WRITE_CONFLICT' : e.code, message: e.message }, status: denied ? (uid ? 403 : 401) : rls || /^23/.test(e.code) ? 409 : 400 }; }
  }

  /** The part of the SDK's from()/rpc() the app uses. who() is the signed-in user; net.down cuts the line. */
  function client(who, net = {}) {
    const go = async (sql, args) => { if (net.down) return { data: null, error: { message: 'Failed to fetch' }, status: 0 }; net.calls = (net.calls ?? 0) + 1; await net.before?.(sql); return run(who(), sql, args); };
    const from = table => {
      const q = { op: 'select', cols: '*', where: [], order: [], args: [], tail: '' }, arg = v => `$${q.args.push(v)}`;
      const sql = () => {
        const w = q.where.length ? ' where ' + q.where.join(' and ') : '';
        if (q.op === 'select') return `select ${q.cols} from public.${id(table)}${w}${q.order.length ? ' order by ' + q.order.join(', ') : ''}${q.tail}`;
        if (q.op === 'delete') return `delete from public.${id(table)}${w} returning *`;
        if (q.op === 'update') return `update public.${id(table)} set ${q.set}${w} returning *`;
        return q.up;
      };
      const b = {
        select(c = '*') { if (q.op === 'select') q.cols = c.split(',').map(x => x.trim() === '*' ? '*' : id(x.trim())).join(', '); return b; },
        eq(k, v) { q.where.push(`${id(k)} = ${arg(v)}`); return b; }, gte(k, v) { q.where.push(`${id(k)} >= ${arg(v)}`); return b; },
        order(k) { q.order.push(id(k)); return b; }, range(a, z) { q.tail = ` limit ${z - a + 1} offset ${a}`; return b; },
        delete() { q.op = 'delete'; return b; },
        update(o) { q.op = 'update'; q.set = Object.entries(o).map(([k, v]) => `${id(k)} = ${arg(v)}`).join(', '); return b; },
        upsert(rows, { onConflict }) { q.op = 'upsert'; const ks = Object.keys(rows[0]);
          q.up = `insert into public.${id(table)} (${ks.map(id)}) values ${rows.map(r => `(${ks.map(k => arg(r[k]))})`)} on conflict (${id(onConflict)}) do update set ${ks.map(k => `${id(k)} = excluded.${id(k)}`)} returning *`; return b; },
        then(ok, no) { return go(sql(), q.args).then(ok, no); },
      };
      return b;
    };
    const rpc = async (fn, a = {}) => { const ks = Object.keys(a), r = await go(`select public.${id(fn)}(${ks.map((k, i) => `${id(k)} => $${i + 1}`)}) as v`, Object.values(a)); return r.error ? r : { ...r, data: r.data[0].v }; };
    return { from, rpc };
  }
  return { pg, as, addUser, client, close: () => pg.close() };
}
