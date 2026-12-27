// The household of two.html. It lives in the page's memory and answers like the database, with the rules of migrations/.
import { newId } from './sync.js';
const HOME = newId(), min = (a, b) => a == null ? b ?? null : b == null ? a : a < b ? a : b, now = () => new Date().toISOString();
export const people = [{ user_id: 'ana', name: 'Ana', household_id: HOME, joined_at: '2026-01-01T00:00:00Z' }, { user_id: 'luis', name: 'Luis', household_id: HOME, joined_at: '2026-01-02T00:00:00Z' }];
const T = { members: people, households: [{ id: HOME, name: 'Home', cuts: [], cuts_set_at: null, earlier: 'no', created_by: 'ana', edited_at: '2026-01-01T00:00:00Z', synced_at: now() }], foods: [], reports: [] };
const seed = (t, o) => T[t].push({ id: newId(), household_id: HOME, removed_at: null, edited_at: now(), edited_by: 'ana', synced_at: now(), ...o });
for (const kind of ['chicken', 'milk', 'leftovers', 'salad', 'hardcheese', 'fruit']) seed('foods', { kind, place: 'fridge', added_at: now(), placed_at: null, history: [], lost_at: null });
seed('foods', { kind: 'icecream', place: 'freezer', added_at: now(), placed_at: null, history: [], lost_at: null });
seed('reports', { kind: 'hot', at: new Date(0).toISOString(), until: null, value: 0 }); seed('reports', { kind: 'fill', at: new Date(0).toISOString(), until: null, value: .6 });

function settle(old, w, who) { // the same three rules as private.settle_food() and private.settle_report()
  if (!old) return { ...w, edited_by: who, synced_at: now() };
  const a = Date.parse(old.edited_at), b = Date.parse(w.edited_at), win = b > a ? { ...w, edited_by: who } : { ...old };
  if ('lost_at' in old) win.lost_at = a === b ? min(old.lost_at, w.lost_at) : win.lost_at;
  return { ...win, removed_at: min(old.removed_at, w.removed_at), synced_at: now() };
}
export const online = { ana: true, luis: true };
let heard = () => {}; export const onChange = f => heard = f;
export function phone(who) {
  const off = { data: null, error: { message: 'Failed to fetch' }, status: 0 }, out = rows => ({ data: structuredClone(rows), error: null, status: 200 });
  const from = t => {
    const q = { f: [], o: [], r: null, op: 'select', v: null };
    const run = async () => {
      await new Promise(r => setTimeout(r, 120)); if (!online[who]) return off;
      const hit = w => q.f.every(f => f(w));
      if (q.op === 'update') { for (const w of T[t].filter(hit)) if (Date.parse(q.v.edited_at) >= Date.parse(w.edited_at)) Object.assign(w, structuredClone(q.v), { synced_at: now() }); setTimeout(heard, 0, who); return out(T[t].filter(hit)); }
      if (q.op === 'upsert') { const res = structuredClone(q.v).map(w => { const i = T[t].findIndex(x => x.id === w.id), s = settle(T[t][i], w, who); i < 0 ? T[t].push(s) : T[t][i] = s; return s; }); setTimeout(heard, 0, who); return out(res); }
      const rows = T[t].filter(hit).sort((a, b) => { for (const k of q.o) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1; return 0; }); return out(q.r ? rows.slice(q.r[0], q.r[1] + 1) : rows);
    };
    const b = { select: () => b, eq: (k, v) => (q.f.push(w => w[k] === v), b), gte: (k, v) => (q.f.push(w => w[k] >= v), b), order: k => (q.o.push(k), b), range: (x, y) => (q.r = [x, y], b), update: v => (q.op = 'update', q.v = v, b), upsert: v => (q.op = 'upsert', q.v = v, b), then: (ok, no) => run().then(ok, no) };
    return b;
  };
  const user = { id: who, name: people.find(p => p.user_id === who).name };
  return { from, rpc: async () => off, auth: { getSession: async () => ({ data: { session: { user } }, error: null }) } };
}
