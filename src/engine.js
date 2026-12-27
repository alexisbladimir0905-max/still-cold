// The fridge is treated as a battery that stores cold. It drains while the power is out and refills when it returns.
// Official limits (USDA / FoodSafety.gov): fridge 4 h closed; freezer 48 h full, 24 h half full.
// Everything marked ESTIMATE is ours and only ever makes the answer stricter than those limits.
export const H = 3600e3, MIN = 60e3;
export const FRIDGE_HOURS = 4;
export const OPEN_COST = 6 * MIN;      // ESTIMATE: cold lost each time the door opens during a cut
export const HOT_DRAIN = 1.3;          // ESTIMATE: kitchen above 30 °C
export const REFILL = 0.5;             // ESTIMATE: one hour of power gives back half an hour of cold
export const ICE_CREAM_AT = 0.5;       // ESTIMATE: ice cream softens long before the freezer thaws
export const SOON = 12 * H;            // beyond this it is not urgent yet
const STEP = 1 * MIN;

/** Official 24 h (half) to 48 h (full); below half it shrinks to zero with the load. */
export const freezerHours = fill => fill >= .5 ? 24 + (Math.min(fill, 1) - .5) * 48 : 48 * Math.max(fill, 0.05);

/** Merge overlapping cuts, drop empty ones. An open-ended cut has e = Infinity. */
export function tidy(cuts) {
  const s = cuts.filter(c => c.e > c.s).map(c => ({ s: c.s, e: c.e })).sort((a, b) => a.s - b.s), r = [];
  for (const c of s) { const l = r[r.length - 1]; if (l && c.s <= l.e) l.e = Math.max(l.e, c.e); else r.push(c); }
  return r;
}
export const powerAt = (cuts, t) => !cuts.some(c => t >= c.s && t < c.e);

/**
 * Runs the cold forward minute by minute.
 * opens: door openings (ms). readings: [{t, c}] fridge thermometer in °C.
 * Returns samples plus the moments when each compartment ran out of cold.
 */
export function simulate({ cuts, from, to, opens = [], readings = [], hot = false, fill = .5 }) {
  cuts = tidy(cuts);
  // hot and fill may be plain values or a log [{t, v}], so a change today cannot rewrite what already happened.
  const at = (log, t) => Array.isArray(log) ? (log.filter(x => x.t <= t).pop() ?? log[0]).v : log;
  const F = FRIDGE_HOURS * H; let full = at(fill, from), Z = freezerHours(full) * H;
  let f = F, z = Z, coldProof = null, fLost = [], zLost = [], iceLost = [], cut = null, last = null;
  const out = [], ev = [...opens.map(t => ({ t, k: 'o' })), ...readings.map(r => ({ t: r.t, k: 'r', c: r.c }))].sort((a, b) => a.t - b.t);
  let i = 0; while (i < ev.length && ev[i].t < from) i++;
  for (let t = from; t <= to; t += STEP) {
    const c = cuts.find(c => t >= c.s && t < c.e) || null;
    if (c && c !== cut) coldProof = f > 0 && f >= F - 1 ? t : null;   // only a fully cold fridge starts the cut as proven cold
    cut = c; if (c) last = c;
    const want = at(fill, t), drain = at(hot, t) ? HOT_DRAIN : 1;
    // Things added during a cut are not frozen, so a fuller freezer only counts once the power is on.
    if (want !== full && (!c || want < full)) { const n = freezerHours(want) * H; z = c ? z * n / Z : Math.min(z, n); Z = n; full = want; }
    const pf = f, pz = z; let told = false;
    if (c) { f -= STEP * drain; z -= STEP * drain; } else { f = Math.min(F, f + STEP * REFILL); z = Math.min(Z, z + STEP * REFILL); }
    while (i < ev.length && ev[i].t <= t) {
      const e = ev[i++];
      if (!c) { // measured after the power came back: warm now means it was warm before
        if (e.k === 'r' && e.c > 4 && last && t - last.e < 24 * H) { f = Math.min(f, coldProof === null ? 0 : Math.max(0, 2 * H - (t - coldProof))); if (f === 0) fLost.push(e.t); }
        continue;
      }
      if (e.k === 'o') f -= OPEN_COST;
      else if (e.c <= 4) {
        // Without power the fridge only warms up, so 4 °C now means it never passed 4 °C during this cut.
        f = Math.max(f, H); coldProof = t; fLost = fLost.filter(x => x < c.s);
      } else {
        // Already above 4 °C: the chart allows 2 hours in total, counted from the last moment we know it was cold.
        f = Math.min(f, coldProof === null ? 0 : Math.max(0, 2 * H - (t - coldProof))); if (f === 0 && pf > 0) { fLost.push(e.t); told = true; }
      }
    }
    f = Math.max(0, f); z = Math.max(0, z);
    if (c && f === 0 && pf > 0 && !told) fLost.push(t + STEP);
    if (c && z === 0 && pz > 0) zLost.push(t + STEP);
    if (c && z <= Z * ICE_CREAM_AT && pz > Z * ICE_CREAM_AT) iceLost.push(t + STEP);
    out.push({ t, on: !c, f: f / F, z: z / Z, fh: f / H, zh: z / H });
  }
  return { samples: out, fLost, zLost, iceLost, from, to, step: STEP };
}
export const sampleAt = (sim, t) => sim.samples[Math.max(0, Math.min(sim.samples.length - 1, Math.floor((t - sim.from) / sim.step)))];

/** First moment this item stops being safe, or null if it never does inside the simulated window. */
export function lostAt(item, food, sim) {
  if (item.lost) return item.lost;
  // Food keeps its history when it changes place: thawing in the freezer is not undone by the fridge.
  for (const p of item.hist ?? []) { const x = lostAt({ place: p.place, since: p.since }, food, sim); if (x !== null && x <= p.until) return x; }
  const since = item.since ?? -Infinity;
  // Food put into a compartment that has already run out of cold is not safe there.
  if (since > sim.from && since <= sim.to) { const q = sampleAt(sim, since); if (!q.on && (item.place === 'freezer' ? q.z : q.f) <= 0 && (item.place === 'freezer' ? food.z : food.f) !== 'keep') return since; }
  if (item.place === 'freezer') {
    if (food.z === 'keep') return null;
    return (food.z === 'icecream' ? sim.iceLost : sim.zLost).find(t => t >= since) ?? null;
  }
  return food.f === 'keep' ? null : sim.fLost.find(t => t >= since) ?? null;
}

/** Fridge days run out even with perfect power. Frozen time does not count. `added` is when we first heard of it, so real age can only be higher. */
export function agedAt(item, food) {
  if (!food.days || !item.added) return null;
  let left = food.days * 24 * H, from = item.added;
  for (const p of item.hist ?? []) { if (p.place === 'fridge') { const used = p.until - from; if (used >= left) return from + left; left -= used; } from = p.until; }
  return item.place === 'fridge' ? from + left : null;
}

/** What to do with one item, looking from `now`. */
export function advise(item, food, sim, cuts, now) {
  let at = lostAt(item, food, sim); const age = agedAt(item, food), old = age !== null && (at === null || age < at);
  if (old) { if (age <= now) return { do: 'toss', at: age, old }; if (at === null) return { do: age - now <= SOON ? 'eat' : 'safe', at: age, old }; }
  if (at !== null && at <= now) return { do: 'toss', at };
  if (at === null) return { do: (item.place === 'freezer' ? food.z : food.f) === 'keep' ? 'keep' : 'safe', at: null };
  const next = tidy(cuts).find(c => c.e > now), lead = next ? next.s - now : Infinity;
  // Freezing only helps if the freezer has time to do it and outlasts the fridge.
  if (item.place === 'fridge' && food.freeze && lead >= 3 * H && lead < 24 * H) {
    const z = lostAt({ ...item, place: 'freezer' }, food, sim);
    if (z === null || z > at) return { do: 'freeze', at, by: next.s - 3 * H };
  }
  if (old) at = age;
  return { do: at - now <= SOON ? 'eat' : 'safe', at, old };
}

/** Reads "00:00-04:00, 8 to 12, 16h00 a 20h00" into minute ranges. Returns null if nothing usable. */
export function parseSchedule(text) {
  const r = [], re = /(\d{1,2})(?:[:h.](\d{2}))?\s*(am|pm)?\s*h?\s*(?:-|–|—|to|a|until|hasta)\s*(?:las\s*)?(\d{1,2})(?:[:h.](\d{2}))?\s*(am|pm)?/gi;
  const m = (h, mi, ap) => { h = +h; if (ap) { if (h < 1 || h > 12) return NaN; h = h % 12 + (/pm/i.test(ap) ? 12 : 0); } mi = +(mi || 0); return h > 24 || mi > 59 || (h === 24 && mi) ? NaN : h * 60 + mi; };
  for (const x of text.matchAll(re)) { const a = m(x[1], x[2], x[3] || (x[6] && +x[1] <= 12 && +x[1] <= +x[4] ? x[6] : '')), b = m(x[4], x[5], x[6]); if (!isNaN(a) && !isNaN(b) && a !== b) r.push([a % 1440, b]); }
  return r.length ? r : null;
}
/** Repeats a daily schedule over several days, starting the day before so an overnight cut is not missed. */
export function expand(ranges, now, days = 3, back = 1) {
  const d = new Date(now); d.setHours(0, 0, 0, 0); const r = [];
  for (let k = -back; k < days; k++) for (const [a, b] of ranges) {
    const at = m => { const q = new Date(d); q.setDate(q.getDate() + k); q.setHours(0, m, 0, 0); return +q; };
    r.push({ s: at(a), e: at(b > a ? b : b + 1440) });
  }
  return tidy(r);
}

/**
 * Turns the daily schedule plus what people reported into real cuts.
 * A report ("it went out", "it is back") rules until the next change the schedule expects.
 */
export function buildCuts({ ranges = [], setAt = 0, events = [], past = [] }, now, days = 3, back = 1) {
  const plan = expand(ranges, now, days, back).filter(c => c.e > setAt), edges = plan.flatMap(c => [c.s, c.e]).sort((a, b) => a - b);
  let cuts = plan;   // `past` holds cuts that already happened under an older schedule
  const ev = [...events].sort((a, b) => a.t - b.t);
  ev.forEach((e, i) => {
    const stop = Math.min(edges.find(x => x > e.t) ?? Infinity, ev[i + 1]?.t ?? Infinity);
    if (!e.on) { cuts = tidy([...cuts, { s: e.t, e: stop }]); return; }
    cuts = tidy(cuts.flatMap(c => [{ s: c.s, e: Math.min(c.e, e.t) }, { s: Math.max(c.s, stop), e: c.e }]));
  });
  return tidy([...past, ...cuts]);
}
/** The last scheduled return of power nobody has confirmed yet. Until someone does, the app must ask. */
export function unconfirmed({ ranges = [], setAt = 0, events = [] }, now) {
  const last = expand(ranges, now, 1).filter(c => c.e <= now && c.e > setAt).pop();
  return last && !events.some(e => e.t >= last.e) ? last.e : null;
}
