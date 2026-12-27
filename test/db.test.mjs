// Who can see and change what, tried as real users against the real migrations.
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import { randomUUID as uuid } from 'node:crypto'; import { backend } from './backend.mjs';
let B, ana, luis, eve, H1 = uuid(), H2 = uuid();
const T = '2026-10-25T12:00:00Z', T2 = '2026-10-25T13:00:00Z', T0 = '2026-10-25T11:00:00Z';
const food = (o = {}) => ({ id: uuid(), household_id: H1, kind: 'milk', place: 'fridge', added_at: null, placed_at: null, history: [], lost_at: null, removed_at: null, edited_at: T, ...o });
const put = (c, r, t = 'foods') => c.from(t).upsert([r], { onConflict: 'id' }).select(), ok = r => { assert.equal(r.error, null, r.error?.message); return r.data; }, no = (r, m) => { assert.ok(r.error, 'should have failed'); if (m) assert.match(r.error.message, m); };
const at = v => new Date(v).toISOString();
before(async () => {
  B = await backend(); for (const u of ['ana', 'luis', 'eve']) await B.addUser(u); [ana, luis, eve] = ['ana', 'luis', 'eve'].map(u => B.client(() => u));
  ok(await ana.rpc('start_household', { p_id: H1, p_name: 'Casa', p_me: 'Ana' })); ok(await eve.rpc('start_household', { p_id: H2, p_name: 'Other', p_me: 'Eve' }));
});
after(() => B.close());

test('every public table has row level security', async () => assert.deepEqual((await B.pg.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)).rows, []));
test('someone signed out reaches nothing', async () => { const anon = B.client(() => null); for (const t of ['households', 'members', 'foods', 'reports']) assert.equal((await anon.from(t).select()).status, 401); no(await anon.rpc('new_invite')); no(await anon.rpc('join_household', { p_code: 'x', p_me: 'x' })); no(await anon.rpc('start_household', { p_id: uuid(), p_name: 'x', p_me: 'x' })); });
test('starting twice with the same id is harmless, a second fridge is refused', async () => { assert.equal(ok(await ana.rpc('start_household', { p_id: H1, p_name: 'Casa', p_me: 'Ana' })), H1); no(await ana.rpc('start_household', { p_id: uuid(), p_name: 'Dos', p_me: 'Ana' }), /already_home/); });
test('nobody can take over a household by starting it again', async () => { await B.addUser('sam'); const sam = B.client(() => 'sam'); no(await sam.rpc('start_household', { p_id: H1, p_name: 'Mine', p_me: 'Sam' })); assert.deepEqual(ok(await sam.from('foods').select()), []); });
test('invitation: works with any spacing or case, hidden from everyone, replaced by the next one', async () => {
  const a = ok(await ana.rpc('new_invite')); assert.match(a, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/); const code = ok(await ana.rpc('new_invite'));
  no(await luis.rpc('join_household', { p_code: a, p_me: 'Luis' }), /bad_code/); await assert.rejects(B.as('ana', 'select * from private.invites'), /permission denied/);
  no(await eve.rpc('join_household', { p_code: code, p_me: 'Eve' }), /already_home/);
  assert.equal(ok(await luis.rpc('join_household', { p_code: ' ' + code.toLowerCase().replace('-', ' '), p_me: 'Luis' })), H1); assert.equal(ok(await luis.from('members').select()).length, 2);
});
test('an expired invitation does not work', async () => { const code = ok(await ana.rpc('new_invite')); await B.pg.query(`update private.invites set expires_at = now() - interval '1 second'`); await B.addUser('late'); no(await B.client(() => 'late').rpc('join_household', { p_code: code, p_me: 'Late' }), /bad_code/); });
test('nobody writes a membership directly', async () => { assert.equal((await eve.from('members').upsert([{ user_id: 'eve', household_id: H1, name: 'Eve' }], { onConflict: 'user_id' }).select()).status, 403); assert.equal((await eve.from('members').update({ household_id: H1 }).eq('user_id', 'eve').select()).status, 403); });
test('the household shares its food, others see and change nothing', async () => {
  const f = food(); ok(await put(ana, f)); assert.equal(ok(await luis.from('foods').select()).length, 1); assert.equal(ok(await luis.from('foods').select())[0].edited_by, 'ana');
  for (const t of ['foods', 'reports']) assert.deepEqual(ok(await eve.from(t).select()), []); assert.equal(ok(await eve.from('households').select()).length, 1);
  assert.deepEqual(ok(await eve.from('foods').update({ kind: 'eggs' }).eq('id', f.id).select()), []); no(await put(eve, food())); no(await put(eve, { ...f, household_id: H2 }));
  assert.equal((await ana.from('foods').delete().eq('id', f.id)).status, 403);
});
test('a food cannot be carried off to another household', async () => { const f = food(); ok(await put(ana, f)); const r = await put(ana, { ...f, household_id: H2, edited_at: T2 }); no(r); assert.equal((await B.pg.query('select household_id h from foods where id = $1', [f.id])).rows[0].h, H1); });
test('the latest edit wins, whatever order they arrive in', async () => { const f = food({ edited_at: T2, place: 'freezer' }); ok(await put(ana, f)); const [r] = ok(await put(luis, { ...f, place: 'fridge', edited_at: T })); assert.equal(r.place, 'freezer'); assert.equal(r.edited_by, 'ana'); });
test('a removal is final, even if it arrives late or is followed by an edit', async () => {
  const f = food({ edited_at: T2 }); ok(await put(ana, f)); let [r] = ok(await put(luis, { ...f, removed_at: T, edited_at: T })); assert.equal(at(r.removed_at), at(T));
  [r] = ok(await put(ana, { ...f, place: 'freezer', edited_at: '2026-10-25T14:00:00Z' })); assert.equal(at(r.removed_at), at(T));
});
test('spoilage: the earliest stays between equal edits, a later correction may clear it', async () => {
  const f = food({ lost_at: T2 }); ok(await put(ana, f)); let [r] = ok(await put(luis, { ...f, lost_at: T0 })); assert.equal(at(r.lost_at), at(T0)); [r] = ok(await put(luis, { ...f, lost_at: null })); assert.equal(at(r.lost_at), at(T0));
  [r] = ok(await put(ana, { ...f, lost_at: null, edited_at: T2 })); assert.equal(r.lost_at, null);
});
test('a phone with its clock in the future does not win forever', async () => { const f = food({ edited_at: '2090-01-01T00:00:00Z' }), [r] = ok(await put(ana, f)); assert.ok(new Date(r.edited_at) < Date.now() + 3 * 60e3); });
test('nonsense is refused', async () => {
  no(await put(ana, food({ kind: '<img src=x>' }))); no(await put(ana, food({ place: 'oven' }))); no(await put(ana, food({ history: {} }))); no(await put(ana, food({ history: Array(999).fill({ place: 'fridge', until: T }) })));
  const rep = o => ({ id: uuid(), household_id: H1, kind: 'power', at: T, until: null, value: 0, removed_at: null, edited_at: T, ...o });
  ok(await put(ana, rep(), 'reports')); ok(await put(ana, rep({ kind: 'cut', until: T2, value: null }), 'reports')); ok(await put(ana, rep({ kind: 'reading', value: 7.5 }), 'reports'));
  for (const o of [{ value: 3 }, { value: null }, { kind: 'cut', value: null }, { kind: 'cut', until: T0, value: null }, { kind: 'door', value: 1 }, { kind: 'reading', value: 900 }, { kind: 'fill', value: -1 }, { until: T2 }]) no(await put(ana, rep(o), 'reports'));
  no(await ana.from('households').update({ cuts: { a: 1 } }).eq('id', H1).select()); assert.equal((await ana.from('households').update({ created_by: 'ana' }).eq('id', H1).select()).status, 403);
});
test('the planned cuts are shared and the latest wins', async () => { ok(await ana.from('households').update({ cuts: [[480, 720]], edited_at: T2 }).eq('id', H1).select()); ok(await luis.from('households').update({ cuts: [], edited_at: T }).eq('id', H1).select()); assert.deepEqual(ok(await luis.from('households').select())[0].cuts, [[480, 720]]); });
test('only whoever runs the household invites', async () => { const code = ok(await ana.rpc('new_invite')); no(await luis.rpc('new_invite'), /not_the_host/); await B.addUser('mia'); const mia = B.client(() => 'mia'); ok(await mia.rpc('join_household', { p_code: code, p_me: 'Mia' })); ok(await ana.from('members').delete().eq('user_id', 'mia')); });
test('nobody passes for someone who already lives there', async () => {
  const code = ok(await ana.rpc('new_invite')), names = []; for (const [u, n] of [['ana_b', ' ANA '], ['ana_c', 'Ａna'], ['ana_d', 'Ana 2'], ['ana_e', 'x'.repeat(60)], ['ana_f', 'X'.repeat(40)]]) { await B.addUser(u); ok(await B.client(() => u).rpc('join_household', { p_code: code, p_me: n })); names.push(ok(await ana.from('members').select().eq('user_id', u))[0].name); }
  assert.deepEqual(names, ['ANA 2', 'Ａna 3', 'Ana 2 2', 'x'.repeat(40), 'X'.repeat(37) + ' 2']); for (const u of ['ana_b', 'ana_c', 'ana_d', 'ana_e', 'ana_f']) ok(await ana.from('members').delete().eq('user_id', u));
});
test('it is always known who removed something', async () => {
  const f = food({ edited_at: T2 }); ok(await put(ana, f)); let [r] = ok(await put(luis, { ...f, removed_at: T, edited_at: T, removed_by: 'ana' })); assert.equal(r.edited_by, 'ana'); assert.equal(r.removed_by, 'luis');
  [r] = ok(await put(ana, { ...f, removed_at: T0, edited_at: '2026-10-25T14:00:00Z', removed_by: 'eve' })); assert.equal(r.removed_by, 'luis'); [r] = ok(await put(ana, food({ removed_by: 'luis' }))); assert.equal(r.removed_by, null);
  const p = { id: uuid(), household_id: H1, kind: 'door', at: T, until: null, value: null, removed_at: null, edited_at: T2 }; ok(await put(ana, p, 'reports')); [r] = ok(await put(luis, { ...p, removed_at: T, edited_at: T }, 'reports')); assert.equal(r.removed_by, 'luis');
});
test('one account cannot fill the database, and an old household makes room by itself', async () => {
  await B.addUser('max'); const max = B.client(() => 'max'), H = uuid(), n = async t => (await B.pg.query(`select count(*)::int n from ${t} where household_id = $1`, [H])).rows[0].n; ok(await max.rpc('start_household', { p_id: H, p_name: 'M', p_me: 'Max' }));
  const many = (t, k, o) => max.from(t).upsert(Array.from({ length: k }, () => ({ id: uuid(), household_id: H, edited_at: T, ...o })), { onConflict: 'id' }).select(), F = { kind: 'milk', place: 'fridge' }, D = { kind: 'door', at: '2026-01-01T00:00:00Z' };
  for (let i = 0; i < 2; i++) ok(await many('foods', 500, F)); no(await many('foods', 1, F), /too_many_entries/); assert.equal(await n('foods'), 1000);
  const [one] = ok(await max.from('foods').select().range(0, 0)); ok(await put(max, { ...one, removed_at: T2, edited_at: T2 })); no(await many('foods', 1, F), /too_many_entries/);   // removed today: still waits
  await B.pg.exec(`alter table foods disable trigger settle`); await B.pg.query(`update foods set removed_at = now() - interval '91 days', synced_at = now() - interval '91 days' where id = $1`, [one.id]); await B.pg.exec(`alter table foods enable trigger settle`);
  ok(await many('foods', 1, F)); assert.equal(await n('foods'), 1000); assert.equal(ok(await max.from('foods').select().eq('id', one.id)).length, 0);
  await B.pg.query(`insert into reports (id, household_id, kind, at, edited_at) select gen_random_uuid(), $1, 'door', '2026-01-01', '2026-01-01' from generate_series(1, 9999)`, [H]); ok(await max.from('reports').upsert([{ id: uuid(), household_id: H, kind: 'hot', at: '1970-01-01T00:00:00Z', value: 0, edited_at: T }], { onConflict: 'id' }).select()); no(await many('reports', 1, D), /too_many_entries/);
  await B.pg.exec(`alter table reports disable trigger settle`); await B.pg.query(`update reports set synced_at = now() - interval '91 days' where household_id = $1`, [H]); await B.pg.exec(`alter table reports enable trigger settle`);
  ok(await many('reports', 1, D)); assert.equal(await n('reports'), 2); assert.equal(ok(await max.from('reports').select()).filter(r => r.kind === 'hot').length, 1); ok(await max.from('members').delete().eq('user_id', 'max'));
});
test('leaving: only whoever runs it removes others, old invitations die, the last one out empties it', async () => {
  const code = ok(await ana.rpc('new_invite')); assert.deepEqual(ok(await luis.from('members').delete().eq('user_id', 'ana')), []); assert.deepEqual(ok(await eve.from('members').delete().eq('user_id', 'ana')), []);
  assert.equal(ok(await ana.from('members').delete().eq('user_id', 'luis')).length, 1); assert.deepEqual(ok(await luis.from('foods').select()), []); no(await luis.rpc('join_household', { p_code: code, p_me: 'Luis' }), /bad_code/);
  ok(await luis.rpc('join_household', { p_code: ok(await ana.rpc('new_invite')), p_me: 'Luis' })); ok(await ana.from('members').delete().eq('user_id', 'ana'));
  assert.equal(ok(await luis.from('households').select())[0].created_by, 'luis'); ok(await luis.from('members').delete().eq('user_id', 'luis'));
  for (const t of ['foods', 'reports']) assert.equal((await B.pg.query(`select count(*)::int n from ${t}`)).rows[0].n, 0); assert.equal((await B.pg.query('select count(*)::int n from households')).rows[0].n, 1);
});
test('deleting an account takes its membership with it', async () => { await B.pg.query(`delete from auth."user" where id = 'eve'`); assert.equal((await B.pg.query('select count(*)::int n from households')).rows[0].n, 0); });
