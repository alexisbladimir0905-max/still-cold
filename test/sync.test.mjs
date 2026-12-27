// Two or three phones, one real database, connections that come and go.
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import { randomUUID as uuid } from 'node:crypto';
import { backend } from './backend.mjs'; import { createSync, merge, ensureIds } from '../src/sync.js';
let B, n = 0; before(async () => { B = await backend(); }); after(() => B.close());
const HOUR = 3600e3, blank = () => ({ items: [], ranges: [], setAt: 0, events: [], past: [], opens: [], readings: [], hot: [{ t: 0, v: false }], fill: [{ t: 0, v: .5 }], logAt: {}, demo: false, lang: null, unit: null, earlier: null });
const copy = v => JSON.parse(JSON.stringify(v));

async function phone(user) { // storage goes through JSON, as localStorage does
  const p = { user, net: {}, S: blank(), saved: null, draws: 0, status: null, skew: 0 };
  p.sync = createSync({ db: B.client(() => user, p.net), box: { load: () => p.saved && JSON.parse(p.saved), save: m => p.saved = JSON.stringify(m) }, get: () => p.S, put: s => p.S = copy(s), draw: () => p.draws++, onStatus: s => { p.status = s; if (s.state === 'removed') p.saved = null; }, now: () => Date.now() + p.skew });
  p.do = (f, pruned) => { f(p.S); p.sync.track(p.S, pruned); }; p.food = k => p.S.items.find(i => i.kind === k); return p;
}
async function house(count = 2) {
  const ps = []; for (let i = 0; i < count; i++) ps.push(await phone(await B.addUser(`u${++n}`))); const [a, ...rest] = ps, c = B.client(() => a.user);
  a.S.items.push({ id: 'old-id', kind: 'milk', place: 'fridge', added: Date.now() }); a.S.opens.push(Date.now() - HOUR); a.S.ranges = [[480, 720]];
  await a.sync.start(uuid(), 'Casa', a.user, a.user);
  for (const p of rest) { const r = await B.client(() => p.user).rpc('join_household', { p_code: (await c.rpc('new_invite')).data, p_me: p.user }); assert.equal(r.error, null); await p.sync.open(r.data, p.user, blank()); }
  return ps;
}
const shape = S => ({ items: S.items.map(i => copy(i)).sort((x, y) => x.id < y.id ? -1 : 1), ranges: S.ranges, setAt: S.setAt, earlier: S.earlier ?? null, ...Object.fromEntries(['events', 'opens', 'readings', 'hot', 'fill', 'past'].map(k => [k, copy(S[k])])) });
const equal = (...ps) => { for (const p of ps.slice(1)) assert.deepEqual(shape(p.S), shape(ps[0].S)); };
const settle = async (...ps) => { for (let i = 0; i < 2; i++) for (const p of ps) await p.sync.sync(); for (const p of ps) { assert.equal(p.status.state, 'ok', p.status.error?.message); assert.equal(p.sync.pending(), 0); } };

test('an existing fridge is shared whole, old formats included', async () => { const [a, b] = await house(); equal(a, b); assert.equal(b.S.items.length, 1); assert.equal(b.S.opens.length, 1); assert.deepEqual(b.S.ranges, [[480, 720]]); });
test('everything one phone records reaches the other', async () => {
  const [a, b] = await house(), t = Date.now();
  a.do(s => { s.items.push({ id: uuid(), kind: 'chicken', place: 'freezer', added: t, since: t, hist: [{ place: 'fridge', until: t }, { place: 'freezer', since: t, until: t + 5 }], lost: t + 9 }); s.events.push({ t, on: false }); s.readings.push({ t, c: 7.25 }); s.hot.push({ t, v: true }); s.fill.push({ t, v: .8 }); s.past.push({ s: t - HOUR, e: t }); s.earlier = 'lt2'; });
  await settle(a, b); equal(a, b); assert.equal(b.S.readings[0].c, 7.25); assert.equal(b.sync.lastReport().by, a.user);
});
test('both work without internet, then agree', async () => {
  const [a, b] = await house(); a.net.down = b.net.down = true; const t = Date.now();
  a.do(s => s.events.push({ t, on: false })); b.do(s => { s.items.push({ id: uuid(), kind: 'eggs', place: 'fridge' }); s.opens.push({ t }); }); a.do(s => s.items.splice(0, 1));
  await a.sync.sync(); assert.equal(a.status.state, 'offline'); assert.equal(a.sync.pending(), 2); a.net.down = b.net.down = false; await settle(b, a); equal(a, b); assert.deepEqual(a.S.items.map(i => i.kind), ['eggs']); assert.equal(b.S.events.length, 1);
});
test('eaten on one phone, moved on the other: it stays eaten', async () => { const [a, b] = await house(); a.do(s => s.items = []); await new Promise(r => setTimeout(r, 5)); b.do(s => s.items[0].place = 'freezer'); await settle(b, a); equal(a, b); assert.equal(a.S.items.length, 0); });
test('a correction to the time of a report reaches everyone and clears the damage', async () => {
  const [a, b] = await house(), t = Date.now(); a.do(s => { s.events.push({ t, on: false }); s.items[0].lost = t; }); await settle(a, b); assert.equal(b.S.items[0].lost, t);
  a.do(s => { s.events[0].t = t - 60e3; delete s.items[0].lost; }); await settle(a, b); equal(a, b); assert.equal(b.S.items[0].lost, undefined); assert.equal(b.S.events[0].t, t - 60e3);
});
test('working out spoilage does not undo a move made elsewhere', async () => { const [a, b] = await house(), t = Date.now(); b.net.down = true; a.do(s => s.items[0].place = 'freezer'); await settle(a); b.skew = 1000; b.do(s => s.items[0].lost = t); b.net.down = false; await settle(b, a); equal(a, b); assert.equal(a.S.items[0].place, 'freezer'); });
test('old entries are forgotten here, not removed for the others', async () => {
  const [a, b] = await house(), t = Date.now(); a.do(s => s.opens.push({ t })); await settle(a, b); const id = a.S.opens[1].id; a.do(s => s.opens = s.opens.filter(o => o.id !== id), new Set([id])); await settle(a, b); assert.ok(b.S.opens.some(o => o.id === id));
});
test('an old entry not yet sent is still sent', async () => { const [a, b] = await house(); a.net.down = true; a.do(s => s.opens.push({ t: Date.now() })); const id = a.S.opens[1].id; a.do(s => s.opens = s.opens.filter(o => o.id !== id), new Set([id])); a.net.down = false; await settle(a, b); assert.ok(b.S.opens.some(o => o.id === id)); });
test('a change made while sending is not lost', async () => {
  const [a, b] = await house(); let once = true; a.net.before = sql => { if (once && /into public."foods"/.test(sql)) { once = false; a.do(s => s.items[0].place = 'freezer'); } };
  a.do(s => s.items[0].since = 5); await settle(a, b); equal(a, b); assert.equal(b.S.items[0].place, 'freezer');
});
test('the same request answered twice changes nothing', async () => { const [a, b] = await house(); const before = a.saved; a.do(s => s.opens.push({ t: Date.now() })); const dirty = a.saved, S = copy(a.S); await a.sync.sync(); a.saved = dirty; a.S = S; await settle(a, b); equal(a, b); assert.equal(b.S.opens.length, 2); assert.ok(before); });
test('state saved but records not: food is not taken for removed', async () => { const [a, b] = await house(); const m = JSON.parse(a.saved); b.do(s => s.items.push({ id: uuid(), kind: 'eggs', place: 'fridge' })); await settle(b, a); a.saved = JSON.stringify(m); a.do(() => {}); await settle(a, b); equal(a, b); assert.equal(b.S.items.length, 2); });
test('one entry the database refuses does not hold back the rest', async () => { const [a, b] = await house(); a.do(s => { s.readings.push({ t: Date.now(), c: 9999 }); s.opens.push({ t: Date.now() }); }); await a.sync.sync(); await b.sync.sync(); assert.equal(a.status.state, 'ok'); assert.equal(b.S.opens.length, 2); assert.equal(b.S.readings.length, 0); });
test('food from a newer version of the app is left alone', async () => { const [a, b] = await house(); await B.pg.query(`insert into foods (id, household_id, kind, place, edited_at) select gen_random_uuid(), household_id, 'dragonfruit', 'fridge', now() from members where user_id = $1`, [a.user]); await settle(a, b); a.do(s => s.opens.push({ t: 1 })); await settle(a, b); assert.equal(a.S.items.length, 1); assert.equal((await B.pg.query(`select count(*)::int n from foods where kind = 'dragonfruit' and removed_at is null`)).rows[0].n, 1); });
test('someone who was removed is told, and their phone stops sending', async () => { const [a, b] = await house(); await B.client(() => a.user).from('members').delete().eq('user_id', b.user); b.do(s => s.items = []); await b.sync.sync(); assert.equal(b.status.state, 'removed'); await a.sync.sync(); assert.equal(a.S.items.length, 1); });
test('the example fridge is never shared', async () => { const [a] = await house(1); const x = a.saved; a.S = { ...blank(), demo: true }; a.sync.track(a.S); assert.equal(a.saved, x); });
test('a long history arrives complete', async () => { const [a, b] = await house(); a.do(s => { for (let i = 0; i < 620; i++) s.opens.push({ t: 1e12 + i }); }); await settle(a, b); assert.equal(b.S.opens.length, 621); equal(a, b); });
test('nothing new: nothing drawn, nothing sent', async () => { const [a, b] = await house(); await settle(a, b); const d = b.draws; await b.sync.sync(); assert.equal(b.draws, d); });
test('phones and database settle disagreements the same way', async () => {
  const [a] = await house(1), home = JSON.parse(a.saved).home, db = B.client(() => a.user), t0 = Date.now() - 9 * HOUR, pick = v => v[Math.floor(Math.random() * v.length)], iso = v => v == null ? null : new Date(v).toISOString();
  const rec = id => ({ table: 'foods', id, ed: t0 + pick([1, 2, 3]) * 1000, lost: pick([null, t0 + 5, t0 + 9]), gone: pick([null, null, t0 + 7, t0 + 8]), core: { kind: 'milk', place: pick(['fridge', 'freezer']) } });
  const row = r => ({ id: r.id, household_id: home, kind: 'milk', place: r.core.place, lost_at: iso(r.lost), removed_at: iso(r.gone), edited_at: iso(r.ed) });
  for (let i = 0; i < 120; i++) { const id = uuid(), x = rec(id), y = rec(id), m = merge(x, y); await db.from('foods').upsert([row(x)], { onConflict: 'id' }); const w = (await db.from('foods').upsert([row(y)], { onConflict: 'id' })).data[0];
    assert.deepEqual([w.place, Date.parse(w.edited_at), w.lost_at && Date.parse(w.lost_at), w.removed_at && Date.parse(w.removed_at)], [m.core.place, m.ed, m.lost, m.gone], JSON.stringify([x, y])); }
});
test('three phones, random edits and cuts of internet: all end up the same', async () => {
  const ps = await house(3), pick = v => v[Math.floor(Math.random() * v.length)];
  for (let i = 0; i < 90; i++) { const p = pick(ps); p.net.down = Math.random() < .4; p.skew = pick([0, 0, 900, -900]); const x = Math.random(), t = Date.now() - Math.floor(Math.random() * HOUR);
    p.do(s => { const it = pick(s.items); if (x < .3 || !it) s.items.push({ id: uuid(), kind: pick(['eggs', 'chicken', 'milk']), place: 'fridge', added: t }); else if (x < .45) s.items = s.items.filter(k => k !== it); else if (x < .6) { (it.hist ??= []).push({ place: it.place, until: t }); it.place = it.place === 'fridge' ? 'freezer' : 'fridge'; it.since = t; } else if (x < .7) it.lost ??= t; else if (x < .8) s.events.push({ t, on: x < .75 }); else if (x < .9) s.opens.push({ t }); else { s.ranges = [[pick([60, 120]), 300]]; s.setAt = t; } });
    if (Math.random() < .5) await p.sync.sync(); }
  for (const p of ps) p.net.down = false; await settle(...ps); equal(...ps); ensureIds(ps[0].S);
});
