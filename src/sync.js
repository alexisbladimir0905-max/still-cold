// Keeps the fridge on this phone and the household's one in step.
// The phone never waits for the network: people change local state, and this file works out what changed,
// remembers it until it can be sent, and folds in what others did. Nothing here touches the page.
//
// Rules when two phones disagree (the database triggers in migrations/ apply the same ones):
//   the latest edit wins, a removal is final, and between equal edits the earliest spoilage stays.
import { FOODS } from './foods.js';

export const newId = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
const isId = s => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s ?? '');
const known = k => Object.hasOwn(FOODS, k), int = v => v == null ? null : Math.round(v);
const least = (a, b) => a == null ? b ?? null : b == null ? a : Math.min(a, b);
const LISTS = { power: 'events', door: 'opens', reading: 'readings', hot: 'hot', fill: 'fill', cut: 'past' };

/* ---------- local state <-> records ---------- */
const byTime = (x, y) => (x.t ?? x.s) - (y.t ?? y.s) || (x.id < y.id ? -1 : 1);
/** Gives every entry a lasting id and every phone the same order. Changes the state in place. */
export function ensureIds(S) {
  for (const i of S.items) if (!isId(i.id)) i.id = newId();
  S.opens = S.opens.map(o => typeof o === 'number' ? { t: o } : o);
  for (const k of Object.values(LISTS)) { for (const e of S[k]) if (!isId(e.id)) e.id = newId(); S[k].sort(byTime); }
}
export function toRecords(S, home) {
  const R = { [home]: { table: 'households', id: home, core: { ranges: S.ranges, setAt: int(S.setAt), earlier: S.earlier ?? null } } };
  for (const i of S.items) R[i.id] = { table: 'foods', id: i.id, lost: int(i.lost), core: { kind: i.kind, place: i.place, added: int(i.added), since: int(i.since), hist: (i.hist ?? []).map(p => ({ place: p.place, since: int(p.since), until: int(p.until) })) } };
  const add = (e, kind, at, value = null, until = null) => R[e.id] = { table: 'reports', id: e.id, core: { kind, at: int(at), until: int(until), value } };
  S.events.forEach(e => add(e, 'power', e.t, e.on ? 1 : 0)); S.opens.forEach(e => add(e, 'door', e.t)); S.readings.forEach(e => add(e, 'reading', e.t, e.c));
  S.hot.forEach(e => add(e, 'hot', e.t, e.v ? 1 : 0)); S.fill.forEach(e => add(e, 'fill', e.t, e.v)); S.past.forEach(e => add(e, 'cut', e.s, null, e.e));
  return R;
}
/** Puts one record from the household into local state. */
function place(S, r) {
  const c = r.core;
  if (r.table === 'households') { S.ranges = c.ranges; S.setAt = c.setAt ?? 0; S.earlier = c.earlier; return; }
  const list = r.table === 'foods' ? 'items' : LISTS[c.kind], a = S[list], n = a.findIndex(x => x.id === r.id);
  if (r.gone != null) { if (n >= 0) a.splice(n, 1); return; }
  if (r.table === 'foods' && !known(c.kind)) return;   // from a newer version of the app
  const v = r.table === 'foods' ? { id: r.id, kind: c.kind, place: c.place, ...(c.added != null && { added: c.added }), ...(c.since != null && { since: c.since }), ...(c.hist.length && { hist: c.hist.map(p => ({ place: p.place, ...(p.since != null && { since: p.since }), until: p.until })) }), ...(r.lost != null && { lost: r.lost }) }
    : { id: r.id, ...{ power: { t: c.at, on: c.value === 1 }, door: { t: c.at }, reading: { t: c.at, c: c.value }, hot: { t: c.at, v: c.value === 1 }, fill: { t: c.at, v: c.value }, cut: { s: c.at, e: c.until } }[c.kind] };
  n < 0 ? a.push(v) : a[n] = v;
  if (list !== 'items') a.sort(byTime);
}

/* ---------- records <-> database rows ---------- */
const iso = v => v == null ? null : new Date(v).toISOString(), ms = v => v == null ? null : Date.parse(v);
function toRow(r, home) {
  const c = r.core;
  if (r.table === 'households') return { cuts: c.ranges, cuts_set_at: iso(c.setAt), earlier: c.earlier, edited_at: iso(r.ed) };
  const row = { id: r.id, household_id: home, kind: c.kind, removed_at: iso(r.gone), edited_at: iso(r.ed) };
  return r.table === 'foods' ? { ...row, place: c.place, added_at: iso(c.added), placed_at: iso(c.since), history: c.hist.map(p => ({ place: p.place, since: iso(p.since), until: iso(p.until) })), lost_at: iso(r.lost) }
    : { ...row, at: iso(c.at), until: iso(c.until), value: c.value };
}
const okPlace = p => p === 'freezer' ? 'freezer' : 'fridge';
function fromRow(table, w) { // another member's phone wrote this, so shapes are checked again here
  const e = Date.parse(w.edited_at), ed = Number.isFinite(e) ? e : 0, base = { table, id: w.id, ed, gone: ms(w.removed_at), by: w.edited_by ?? null };
  if (table === 'households') return { ...base, gone: null, core: { ranges: (Array.isArray(w.cuts) ? w.cuts : []).filter(x => Array.isArray(x) && x.length === 2 && x.every(m => Number.isInteger(m) && m >= 0 && m <= 1440)), setAt: ms(w.cuts_set_at) ?? 0, earlier: w.earlier } };
  if (table === 'foods') return { ...base, lost: ms(w.lost_at), core: { kind: w.kind, place: okPlace(w.place), added: ms(w.added_at), since: ms(w.placed_at), hist: (Array.isArray(w.history) ? w.history : []).filter(p => p && Number.isFinite(ms(p.until))).map(p => ({ place: okPlace(p.place), since: ms(p.since), until: ms(p.until) })) } };
  return { ...base, core: { kind: w.kind, at: ms(w.at), until: ms(w.until), value: w.value == null ? null : +w.value } };
}
/** `theirs` came from the database, `mine` has not been sent yet. */
export function merge(theirs, mine) {
  const win = mine.ed > theirs.ed ? mine : theirs, r = { ...win, gone: least(theirs.gone, mine.gone) };
  if (r.table === 'foods') r.lost = mine.ed === theirs.ed ? least(theirs.lost, mine.lost) : win.lost ?? null;
  return r;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), full = r => [r.core, r.lost ?? null, r.gone ?? null, r.ed];

/* ---------- the engine ---------- */
const OVERLAP = 2 * 60e3, PAGE = 500, BATCH = 100;
/**
 * db: the Amplify client (only from() and rpc() are used). box: { load(), save(meta) }, kept next to the state.
 * get(): current state. put(state): store a state this file has changed. draw(): show it, once its records are stored too.
 */
export function createSync({ db, box, get, put, draw = () => {}, onStatus = () => {}, now = Date.now }) {
  let running = null, again = false;
  const meta = () => box.load(), linked = () => !!meta()?.home;

  /**
   * Called on every local change, before it is saved. Compares the state with what we last knew.
   * pruned: ids the app dropped only because they are old; those are forgotten here, not removed for everyone.
   */
  function track(S, pruned = new Set()) {
    const m = meta(); if (!m?.home || S.demo) return;
    ensureIds(S); const cur = toRecords(S, m.home), R = m.recs, t = now();
    for (const [id, c] of Object.entries(cur)) {
      const o = R[id];
      if (!o) R[id] = { ...c, ed: t, dirty: 1 };
      else if (!same(o.core, c.core) || (o.lost != null && c.lost == null)) { R[id] = { ...o, ...c, ed: Math.max(t, o.ed + 1), dirty: 1 }; delete R[id].bad; }
      // Spoilage is worked out, not typed in, so it does not count as an edit and cannot undo someone else's.
      else if ((o.lost ?? null) !== (c.lost ?? null)) R[id] = { ...o, lost: c.lost, dirty: 1 };
    }
    for (const [id, o] of Object.entries(R)) if (!cur[id] && o.gone == null && !o.old) {
      if (pruned.has(id)) { if (o.dirty) o.old = 1; else delete R[id]; }
      else if (o.table === 'foods' && !known(o.core.kind)) continue;
      else R[id] = { ...o, gone: t, ed: Math.max(t, o.ed + 1), dirty: 1 };
    }
    box.save(m);
  }

  const fail = r => { const s = r.status ?? r.error?.status ?? 0; return Object.assign(new Error(r.error?.message ?? 'request failed'), { status: s, code: r.error?.code }); };
  const refused = e => e.status >= 400 && e.status < 500 && ![401, 403, 408, 429].includes(e.status);
  const write = async (table, rows, home) => { const r = table === 'households' ? await db.from(table).update(rows[0]).eq('id', home).select() : await db.from(table).upsert(rows, { onConflict: 'id' }).select(); if (r.error) throw fail(r); return r.data ?? []; };

  /** Folds rows from the database into the records and, where they differ, into the state. */
  function take(m, S, table, rows, sent = null) {
    let changed = false;
    for (const w of rows) {
      const theirs = fromRow(table, w), mine = m.recs[theirs.id]; let r = theirs;
      if (!mine && r.gone != null) { place(S, r); continue; }
      if (mine?.dirty && !(sent && same(sent.get(theirs.id), full(mine)))) { r = merge(theirs, mine); if (same(full(r), full(theirs))) delete r.dirty; else r.dirty = 1; }
      else delete r.dirty;
      m.recs[r.id] = r; if (mine?.old) { delete m.recs[r.id]; continue; }
      if (!mine || !same([mine.core, mine.lost ?? null, mine.gone ?? null], [r.core, r.lost ?? null, r.gone ?? null])) { place(S, r); changed = true; }
      if (r.gone != null && !r.dirty) delete m.recs[r.id];
    }
    return changed;
  }
  // State first, records second. If the phone dies in between, an entry is sent twice, which is harmless.
  // The other way round it would look as if someone had removed it.
  const commit = (m, S, changed) => { if (changed) put(S); const k = meta(); if (k?.home === m.home) box.save(m); if (changed) draw(); };

  async function push(home) {
    for (const table of ['households', 'foods', 'reports']) for (;;) {
      const recs = Object.values(meta().recs).filter(r => r.dirty && !r.bad && r.table === table).slice(0, BATCH); if (!recs.length) break;
      let groups = [recs];
      while (groups.length) {
        const g = groups.shift(), sent = new Map(g.map(r => [r.id, full(r)])); let rows;
        try { rows = await write(table, g.map(r => toRow(r, home)), home); }
        catch (e) { // One entry the database refuses must not hold back the rest.
          if (!refused(e)) throw e; if (g.length > 1) { groups = [...g.map(r => [r]), ...groups]; continue; }
          const m = meta(); if (m?.home !== home) return; if (m.recs[g[0].id]) m.recs[g[0].id].bad = 1; box.save(m); continue;
        }
        const m = meta(); if (m?.home !== home) return; const S = get(); commit(m, S, take(m, S, table, rows, sent));
        if (rows.length < g.length) throw Object.assign(new Error('some rows were not accepted'), { status: 403 });
      }
    }
  }
  async function fetchAll(home, since) {
    const got = [], home1 = await db.from('households').select('*').eq('id', home); if (home1.error) throw fail(home1); got.push(['households', home1.data]);
    for (const table of ['foods', 'reports']) for (let o = 0; ; o += PAGE) {
      const r = await db.from(table).select('*').eq('household_id', home).gte('synced_at', iso(since)).order('synced_at').order('id').range(o, o + PAGE - 1);
      if (r.error) throw fail(r); got.push([table, r.data]); if (r.data.length < PAGE) break;
    }
    return got;
  }
  const last = (got, c) => got.flatMap(([, rows]) => rows).reduce((x, w) => Math.max(x, Date.parse(w.synced_at)), c);
  async function members(home) { const r = await db.from('members').select('user_id, name, joined_at').eq('household_id', home).order('joined_at'); if (r.error) throw fail(r); return r.data; }

  async function once() {
    const home = meta()?.home; if (!home) return;
    onStatus({ state: 'busy' });
    try {
      const who = await members(home); if (meta()?.home !== home) return;
      if (!who.length) { onStatus({ state: 'removed' }); return; }   // signed in, but no longer part of this household
      await push(home); if (meta()?.home !== home) return;
      const got = await fetchAll(home, Math.max(0, (meta().cursor ?? 0) - OVERLAP));
      const m = meta(); if (m?.home !== home) return; const S = get(); let ch = false;
      for (const [t, rows] of got) ch = take(m, S, t, rows) || ch;
      m.cursor = last(got, m.cursor ?? 0); m.members = who; m.name = got[0][1][0]?.name ?? m.name; m.boss = got[0][1][0]?.created_by; m.syncedAt = now(); commit(m, S, ch);
      onStatus({ state: 'ok' });
    } catch (e) { onStatus({ state: e.status === 401 ? 'signin' : 'offline', error: e }); }
  }
  /** One at a time, across tabs too. A call during a run asks for one more run after it. */
  function sync() {
    if (running) { again = true; return running; }
    const go = async () => { do { again = false; await once(); } while (again); };
    return running = (globalThis.navigator?.locks ? navigator.locks.request('still-cold-sync', go) : go()).finally(() => running = null);
  }

  return {
    track, sync, linked,
    pending: () => Object.values(meta()?.recs ?? {}).filter(r => r.dirty && !r.bad).length,
    /** Also counts what the database refused: leaving would lose it too. */
    unsent: () => Object.values(meta()?.recs ?? {}).filter(r => r.dirty).length,
    /** Shares the fridge on this phone. */
    async start(home, name, me, user) { const r = await db.rpc('start_household', { p_id: home, p_name: name, p_me: me }); if (r.error) throw fail(r); box.save({ home, user, name, recs: {}, cursor: 0 }); const S = get(); track(S); put(S); await sync(); },
    /** Opens a household this account already belongs to. Everything arrives before anything local is replaced. */
    async open(home, user, blank) {
      const who = await members(home), got = await fetchAll(home, 0), m = { home, user, recs: {}, cursor: last(got, 0), members: who, name: got[0][1][0]?.name, boss: got[0][1][0]?.created_by, syncedAt: now() }, S = { ...blank, hot: [], fill: [] };
      for (const [t, rows] of got) take(m, S, t, rows);
      if (!S.hot.length) S.hot = blank.hot; if (!S.fill.length) S.fill = blank.fill;
      put(S); box.save(m); draw(); onStatus({ state: 'ok' });
    },
    /** The last thing anyone said about the power. */
    lastReport() { const m = meta(); return Object.values(m?.recs ?? {}).filter(r => r.core.kind === 'power' && r.gone == null).sort((a, b) => b.core.at - a.core.at)[0] ?? null; },
  };
}
