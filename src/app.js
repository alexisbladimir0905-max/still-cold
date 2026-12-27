import { FOODS } from './foods.js'; import { SHELVES, art } from './fridge.js'; import { TX } from './text.js';
import { newId as uid } from './sync.js'; import { sharing } from './home.js'; import { storage, demoPhone, demoLang } from './where.js';
import { H, MIN, simulate, sampleAt, lostAt, advise, parseSchedule, buildCuts, unconfirmed, powerAt, freezerHours } from './engine.js';
const $ = id => document.getElementById(id), KEY = 'still-cold';
/* ---------- saved state. It always lives on this phone; home.js shares it with the household. ---------- */
const store = {
  load() { try { const s = JSON.parse(storage.getItem(KEY)); return s && Array.isArray(s.items) ? { ...blank(), ...s, items: s.items.filter(i => FOODS[i.kind]) } : null; } catch { return null; } },
  save(s) { try { storage.setItem(KEY, JSON.stringify(s)); } catch {} },
};
const blank = () => ({ items: [], ranges: [], setAt: 0, events: [], past: [], opens: [], readings: [], hot: [{ t: 0, v: false }], fill: [{ t: 0, v: .5 }], logAt: {}, demo: false, lang: null, unit: null, earlier: null });
function example() {
  const n = Date.now(), I = (kind, place = 'fridge') => ({ id: uid(), kind, place }), m = t => { const d = new Date(t); return d.getHours() * 60 + Math.floor(d.getMinutes() / 10) * 10; };
  // Three cuts a day, five hours each. The current one began 80 minutes ago.
  const r = [-80, 400, 880].map(k => [m(n + k * MIN), m(n + (k + 300) * MIN)]);
  return { ...blank(), demo: true, ranges: r, setAt: n, fill: [{ t: 0, v: .6 }], items: [I('chicken'), I('leftovers'), I('milk'), I('eggs'), I('softcheese'), I('salad'), I('hardcheese'), I('fruit'), I('veg'), I('ketchup'), I('meat', 'freezer'), I('icecream', 'freezer'), I('frozenveg', 'freezer'), I('fish', 'freezer')] };
}
let S = store.load() || example(), ahead = 0, memo = null, share = null, X;
const lang = () => S.lang || demoLang || (/^es/i.test(navigator.language) ? 'es' : 'en');
const persist = gone => { share?.track(S, gone); store.save(S); share?.changed(); };
function change(f) { f(S); const gone = prune(); memo = null; persist(gone); render(); }
const KEEP = 10 * 24 * H, OOPS = 10 * MIN;
function prune() { // returns the ids it dropped, so sharing can tell "too old" from "removed"
  const ids = () => ['opens', 'readings', 'events', 'past'].flatMap(k => S[k].map(e => e.id)).filter(Boolean), before = ids();
  const old = Date.now() - KEEP; for (const k of ['opens', 'readings']) S[k] = S[k].filter(e => (e.t ?? e) > old);
  S.events = S.events.filter((e, i, a) => e.t > old || i === a.length - 1); S.past = S.past.filter(c => c.e > old);   // the last report always stays: it may be a cut still going on
  const left = new Set(ids()); return new Set(before.filter(i => !left.has(i)));
}
/** Changes a setting from now on. Within ten minutes of the last touch, or the first time ever, it counts as a correction. */
function setLog(s, k, v) { const n = Date.now(), l = s[k]; if (!s.logAt[k] || n - s.logAt[k] < OOPS) l[l.length - 1].v = v; else l.push({ t: n, v }); s.logAt[k] = n; }
const degF = () => (S.unit ?? (/^en-US/i.test(navigator.language) ? 'F' : 'C')) === 'F', deg4 = () => degF() ? '40 °F' : '4 °C';
const cur = k => S[k][S[k].length - 1].v;

/* ---------- time ---------- */
const es1 = s => lang() === 'es' ? s.replace(/\blas (?=1:)/g, 'la ') : s;
const clock = t => new Date(t).toLocaleTimeString(lang() === 'es' ? 'es-EC' : 'en-US', lang() === 'es' ? { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' } : { hour: 'numeric', minute: '2-digit' });
const say12 = t => { const d = new Date(t); return lang() === 'en' && !d.getMinutes() ? (d.getHours() === 0 ? X.midnight : d.getHours() === 12 ? X.noon : clock(t).replace(':00', '')) : clock(t); };
const dayN = t => { const d = new Date(t); d.setHours(12, 0, 0, 0); return Math.round(d / (24 * H)); };
function when(t) { const k = dayN(t) - dayN(Date.now()), c = say12(t); return k === 0 || (k === 1 && t - Date.now() < 10 * H && t > Date.now()) ? c : k === 1 ? X.tomorrow(c) : k === -1 ? X.yesterday(c) : X.later(c, new Date(t).toLocaleDateString(lang(), { weekday: 'long' })); }
// In the list there is room for a weekday and an hour, nothing else.
const brief = t => (dayN(t) === dayN(Date.now()) || (t - Date.now() < 10 * H && t > Date.now()) ? '' : new Date(t).toLocaleDateString(lang(), { weekday: 'short' }) + ' ') + clock(t);
const span = ms => { const m = Math.max(0, Math.floor(ms / MIN / 5) * 5); return X.hm(Math.floor(m / 60), m % 60); };
const floor5 = t => Math.floor(t / (5 * MIN)) * 5 * MIN;   // deadlines are always rounded towards the safe side

/* ---------- model ---------- */
function model() {
  const now = Date.now(), tick = Math.floor(now / MIN);
  if (memo && memo.tick === tick) return memo;
  // A planned return nobody has confirmed counts as "still out".
  const ask = unconfirmed(S, now), events = ask ? [...S.events, { t: ask, on: false }] : S.events;
  const cuts = buildCuts({ ...S, events }, now, 4, 10);
  const from = Math.max(now - KEEP, Math.min(now - 48 * H, ...cuts.map(c => c.s - H))), sim = simulate({ cuts, from, to: now + 72 * H, opens: S.opens.map(o => o.t ?? o), readings: S.readings, hot: S.hot, fill: S.fill });
  // Once a cut is over its losses are final, so they are written on the food itself and survive any later change.
  if (!ask && powerAt(cuts, now)) { let d = 0; for (const i of S.items) if (!i.lost) { const x = lostAt(i, FOODS[i.kind], sim); if (x !== null && x <= now) { i.lost = x; d = 1; } } if (d) persist(); }
  return memo = { now, tick, ask, cuts, sim };
}
const say = s => { $('live').textContent = ''; setTimeout(() => $('live').textContent = s, 40); };
const name = i => FOODS[i.kind][lang()], low = s => s[0].toLowerCase() + s.slice(1);
const list = a => { const n = [...new Set(a.map(i => low(name(i))))], k = n.length > 2 ? [n[0], X.more(n.length - 1)] : n; return k.length < 2 ? k.join('') : k.slice(0, -1).join(', ') + X.and + k[k.length - 1]; };

/* ---------- drawing ---------- */
function render() {
  X = TX[lang()]; document.documentElement.lang = lang();
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = X[e.dataset.t]);
  $('lang').textContent = X.other; $('lang').lang = lang() === 'en' ? 'es' : 'en';
  const M = model(), t = M.now + ahead * MIN, q = sampleAt(M.sim, t), on = q.on, live = ahead === 0;
  document.body.classList.toggle('out', !on);
  const L = S.items.map(i => ({ i, a: advise(i, FOODS[i.kind], M.sim, M.cuts, t) })).sort((a, b) => (a.a.at ?? 9e15) - (b.a.at ?? 9e15) || FOODS[a.i.kind].rank - FOODS[b.i.kind].rank);
  const G = { toss: [], freeze: [], eat: [], safe: [], keep: [] }; L.forEach(x => G[x.a.do].push(x));
  // headline
  let h; const first = x => x.filter(k => k.a.at === x[0].a.at).map(k => k.i);
  if (!S.items.length) h = X.empty; else if (G.toss.length) h = X.toss(G.toss.length);
  else if (G.freeze.length && (!G.eat.length || G.freeze[0].a.by <= G.eat[0].a.at)) h = X.freezeH(list(first(G.freeze)), when(floor5(G.freeze[0].a.by)));
  else if (G.eat.length) h = X.eat(list(first(G.eat)), when(floor5(G.eat[0].a.at)));
  else h = !G.safe.length ? X.keepOnly : on ? X.ok : X.okOut;
  h = es1(h); $('head').textContent = live ? h : es1(X.at(when(t))) + h;
  $('coldF').textContent = q.fh > 0 ? span(q.fh * H) : X.none; $('coldZ').textContent = q.zh > 0 ? span(q.zh * H) : X.none;
  const nx = M.cuts.find(c => on ? c.s > t : t >= c.s && t < c.e), nt = nx && (on ? nx.s : nx.e);
  $('state').textContent = on ? X.isOn : X.isOut; $('sub').textContent = es1(on ? (nt ? X.nextCut(when(nt)) : X.noCut) : nt && isFinite(nt) ? X.dueBack(when(nt)) : '');
  // notes
  const early = !S.demo && !M.ask && !S.earlier && S.items.length && live && !powerAt(M.cuts, M.now);
  $('early').hidden = !early; if (early) $('early').innerHTML = `<b>${X.early}</b><br>${X.earlyTxt}<div class="row">${['no', 'lt2', 'gt2'].map(k => `<button data-act="early" data-k="${k}">${X.earlyA[k]}</button>`).join('')}</div>`;
  $('demo').hidden = !S.demo; $('demo').innerHTML = `<p>${X.demo} <a href="/two.html">${X.two}</a></p><button data-act="mine">${X.mine}</button>`;
  $('ask').hidden = !M.ask; if (M.ask) $('ask').innerHTML = `<b>${es1(X.ask(when(M.ask)))}</b><br>${X.askTxt}<div class="row"><button data-act="yes">${X.yes}</button><button data-act="no">${X.no}</button></div>`;
  // the fridge: the most urgent food at eye level, what keeps by itself at the bottom
  const B = { sz: [], s1: [], s2: [], s3: [], s4: [] };
  for (const i of S.items) { const r = FOODS[i.kind].rank; let k = i.place === 'freezer' ? 'sz' : r <= 2 ? 's1' : r === 3 ? 's2' : r < 9 ? 's3' : 's4';
    if (k !== 'sz' && B[k].length >= 5) k = ['s1', 's2', 's3', 's4'].reduce((m, x) => B[x].length < B[m].length ? x : m); B[k].push(L.find(x => x.i === i)); }
  const foc = document.activeElement?.dataset?.id, inF = document.activeElement?.closest?.('#shelves');
  $('shelves').innerHTML = Object.entries(B).map(([k, v]) => v.map(({ i, a }, n) => `<button class="it ${a.do}" data-id="${i.id}" data-shelf="${k}" style="left:${(50 + (n - (v.length - 1) / 2) * Math.min(16.5, 82 / v.length)).toFixed(2)}%;top:${SHELVES[k] * 100}%" aria-label="${name(i)}. ${X.g[a.do]}"><i style="${art(i.kind)}"></i><b></b></button>`).join('')).join('');
  if (foc && inF) document.querySelector(`.it[data-id="${foc}"]`)?.focus();
  // list. One time for the whole group when they share it.
  const lim = (k, a) => k === 'toss' ? X.gone2(brief(a.at)) : k === 'freeze' ? X.tag(brief(floor5(a.by))) : a.at ? (k === 'safe' ? X.until : X.tag)(brief(floor5(a.at))) : '', same = v => v.every(x => x.a.at === v[0].a.at && x.a.by === v[0].a.by);
  $('todo').innerHTML = Object.entries(G).filter(([, v]) => v.length).map(([k, v]) => { const all = same(v), at = all && lim(k, v[0].a);
    const own = a => all ? '' : a.by ? brief(floor5(a.by)) : a.at ? (k === 'safe' ? X.until(brief(floor5(a.at))) : brief(k === 'toss' ? a.at : floor5(a.at))) : '';
    return `<div class="grp ${k}"><h3 class="arrow">${X.g[k]}${at ? `<small>${at}</small>` : ''}</h3><ul>${v.map(({ i, a }) => `<li><button data-id="${i.id}"><i style="${art(i.kind)}"></i><span>${name(i)}${own(a) ? `<small>${own(a)}</small>` : ''}</span></button></li>`).join('')}</ul>${k === 'toss' ? `<p>${X.never}</p>` : ''}${k === 'eat' && !on ? `<p>${X.cooked}</p>` : ''}${live && k === 'toss' ? `<button class="do" data-act="tossDo">${X.tossDo}</button>` : ''}${live && k === 'freeze' ? `<button class="do" data-act="freezeDo">${X.freezeDo}</button>` : ''}</div>`; }).join('');
  // controls act on the present, whatever the slider shows
  const nowOn = powerAt(M.cuts, M.now); $('power').textContent = nowOn ? X.out : X.back; $('power').dataset.on = nowOn; $('door').textContent = X.door; $('door').hidden = nowOn; $('power').parentElement.hidden = !live; if (!live) $('since').hidden = true; $('key').textContent = X.noPower; $('add').textContent = X.add;
  if (document.activeElement !== $('sched')) $('sched').value = S.ranges.map(r => r.map(m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`).join('-')).join(', ');
  $('sched').placeholder = X.schedPh; if (document.activeElement !== $('fill')) $('fill').value = cur('fill') * 100; fillNote(+$('fill').value); $('hot').checked = cur('hot'); $('tempL').textContent = X.tempL(degF() ? '°F' : '°C'); $('unit').textContent = X.unit(degF() ? '°C' : '°F');
  $('howText').innerHTML = `<p>${X.how1}</p><p>${X.how2}</p><p>${X.how3}</p><p>${X.how4}</p><p><a href="https://www.foodsafety.gov/food-safety-charts/food-safety-during-power-outage">FoodSafety.gov</a>, <a href="https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/emergencies/keep-your-food-safe-during-emergencies">USDA</a></p>`;
  $('ahead').value = ahead; $('at').textContent = when(t); $('ahead').setAttribute('aria-label', X.look); $('ahead').setAttribute('aria-valuetext', `${when(t)}. ${h}`); $('nowBtn').hidden = live;
  chart(M); share?.draw();
}
function fillNote(p) { const l = S.fill, late = !powerAt(model().cuts, Date.now()) && l.length > 1 && l[l.length - 1].v > l[l.length - 2].v; $('fillMsg').textContent = X.fillMsg(p, Math.round(freezerHours(p / 100))) + (late ? ' ' + X.fillLate : ''); }
function chart(M) { // black while there is no power, blue for the cold left in the fridge
  const w = $('chart').clientWidth || 900, T0 = M.now, W = 36 * H, x = t => (t - T0) / W * w, y = v => 44 - v * 38; let s = '';
  for (const c of M.cuts) { const a = Math.max(0, x(c.s)), b = Math.min(w, x(c.e)); if (b > a) s += `<rect x="${a.toFixed(1)}" y="4" width="${(b - a).toFixed(1)}" height="42"/>`; }
  const step = w < 560 ? 6 : 3, a = new Date(T0); a.setMinutes(0, 0, 0); a.setHours(a.getHours() + 1);
  for (let t = +a; t < T0 + W; t += H) { const k = new Date(t).getHours(), X0 = x(t); if (k % step || X0 < 28 || X0 > w - 24) continue; s += `<text x="${X0.toFixed(1)}" y="66" text-anchor="middle">${lang() === 'es' ? k + ':00' : (k % 12 || 12) + (k < 12 ? ' AM' : ' PM')}</text>`; }
  let d = ''; for (let m = 0; m <= 2160; m += 15) d += `${m ? 'L' : 'M'}${(m / 2160 * w).toFixed(1)} ${y(sampleAt(M.sim, T0 + m * MIN).f).toFixed(1)}`;
  $('chart').innerHTML = s + `<path class="floor" d="M0 46H${w}"/><path class="halo" d="${d}"/><path class="cool" d="${d}"/>`;
}

/* ---------- sheets ---------- */
const sheet = h => { $('sheetIn').innerHTML = h; if (!$('sheet').open) $('sheet').showModal(); }, shut = () => $('sheet').close();
function openItem(id) {
  const i = S.items.find(k => k.id === id); if (!i) return; const M = model(), a = advise(i, FOODS[i.kind], M.sim, M.cuts, M.now + ahead * MIN), w = a.old ? X.why[a.do === 'toss' ? 'old' : 'age'] : a.do === 'safe' && a.at ? X.why.eat : X.why[a.do], d = FOODS[i.kind].days;
  sheet(`<h2>${name(i)}</h2><p>${es1(w(a.at ? when(a.do === 'toss' ? a.at : floor5(a.at)) : '', a.old ? d : a.by ? when(floor5(a.by)) : ''))}</p>${a.do !== 'toss' && !a.old && i.place === 'fridge' && FOODS[i.kind].f === 'toss' ? `<p class="hint">${d ? X.limit(d) : X.noLimit}</p>` : ''}<div class="col">${a.do === 'toss' ? '' : `<button data-act="gone" data-id="${id}">${X.used}</button><button data-act="move" data-id="${id}">${i.place === 'fridge' ? X.toZ : X.toF}</button>`}<button data-act="gone" data-id="${id}">${X.tossed}</button><button class="link" data-act="shut">${X.close}</button></div>`);
}
let picked = new Set(), into = 'fridge';
function openAdd() {
  sheet(`<h2>${X.addH}</h2><div class="pick">${Object.entries(FOODS).map(([k, f]) => `<button data-pick="${k}" aria-pressed="${picked.has(k)}"><i style="${art(k)}"></i>${f[lang()]}</button>`).join('')}</div><label class="check row"><input type="checkbox" id="fresh"><span>${X.bought}</span></label><p class="lab">${X.into}</p><div class="row"><button data-act="addTo" data-to="fridge">${X.fridge}</button><button data-act="addTo" data-to="freezer">${X.freezer}</button></div><div class="col"><button class="link" data-act="shut">${X.close}</button></div>`);
}
const report = (on, t = Date.now()) => { ahead = 0; editing = t; change(s => s.events.push({ t, on })); };
function askTime() { const d = new Date(); $('since').hidden = false; $('since').innerHTML = `<label class="in-line" for="sinceT">${X.since}</label><input type="time" id="sinceT" value="${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}"><button data-act="since">${X.save}</button>`; }
const relocate = (i, to) => { const n = Date.now(); (i.hist ??= []).push({ place: i.place, since: i.since, until: n }); i.place = to; i.since = n; };
let editing = null;
const ACT = {
  mine() { ahead = 0; const l = S.lang; S = { ...blank(), lang: l }; change(() => {}); openAdd(); },
  yes() { const t = model().ask; change(s => s.events.push({ t, on: true })); }, no() { const t = model().ask; change(s => s.events.push({ t, on: false })); },
  early(b) { // counted as one cut right before this one: the strictest reading of a vague answer
    const M = model(), s = (M.cuts.filter(c => c.s <= M.now).pop() ?? { s: M.now }).s, h = { no: 0, lt2: 2, gt2: 4.2 }[b.dataset.k];
    change(st => { st.earlier = b.dataset.k; if (h) { st.past.push({ s: s - h * H, e: s }); } }); },
  shut, gone(b) { change(s => s.items = s.items.filter(i => i.id !== b.dataset.id)); shut(); },
  move(b) { change(s => { const i = s.items.find(k => k.id === b.dataset.id); relocate(i, i.place === 'fridge' ? 'freezer' : 'fridge'); }); shut(); },
  tossDo() { bulk('toss', (s, ids) => s.items = s.items.filter(i => !ids.has(i.id))); },
  freezeDo() { bulk('freeze', (s, ids) => s.items.forEach(i => { if (ids.has(i.id)) relocate(i, 'freezer'); })); },
  addTo(b) { const f = $('fresh').checked; change(s => picked.forEach(kind => s.items.push({ id: uid(), kind, place: b.dataset.to, added: Date.now(), ...(f ? { since: Date.now() } : {}) }))); picked = new Set(); shut(); },
  since() { const [h, m] = $('sinceT').value.split(':').map(Number); if (isNaN(h)) return; const d = new Date(); d.setHours(h, m, 0, 0); let t = +d; if (t > Date.now()) t -= 24 * H;
    change(s => { const k = s.events.findIndex(e => e.t === editing), e = s.events[k]; if (!e) return; const p = s.events[k - 1], a = e.t; e.t = p ? Math.max(t, p.t + MIN) : t;
      // The user corrected history, so losses from this stretch are worked out again.
      const lo = Math.min(a, e.t, p ? p.t : Infinity); s.items.forEach(i => { if (i.lost >= lo) delete i.lost; }); }); $('since').hidden = true; },
  clearYes() { const l = S.lang; S = { ...blank(), lang: l }; change(() => {}); shut(); },
};
function bulk(kind, f) { const M = model(), ids = new Set(S.items.filter(i => advise(i, FOODS[i.kind], M.sim, M.cuts, M.now).do === kind).map(i => i.id)); change(s => f(s, ids)); $('todo').focus(); }

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.act) return ACT[b.dataset.act](b);
  if (b.dataset.pick) { const k = b.dataset.pick; picked.has(k) ? picked.delete(k) : picked.add(k); b.setAttribute('aria-pressed', picked.has(k)); return; }
  if (b.dataset.id) return openItem(b.dataset.id);
  if (b.id === 'power') { report(b.dataset.on !== 'true'); askTime(); }
  if (b.id === 'door') { change(s => s.opens.push({ t: Date.now() })); say(X.doorSaid); $('since').hidden = false; $('since').textContent = X.doorSaid; }
  if (b.id === 'add') { picked = new Set(); openAdd(); }
  if (b.id === 'lang') change(s => s.lang = lang() === 'en' ? 'es' : 'en');
  if (b.id === 'nowBtn') { ahead = 0; render(); $('ahead').focus(); }
  if (b.id === 'clear') sheet(`<h2>${X.clearAsk}</h2><p>${share.linked() ? X.clearAll : X.clearTxt}</p><div class="col"><button data-act="clearYes">${X.clearYes}</button><button class="link" data-act="shut">${X.close}</button></div>`);
  if (b.id === 'unit') change(s => s.unit = degF() ? 'C' : 'F');
  if (b.id === 'tempGo') { const v = $('temp').value.trim() === '' ? NaN : +$('temp').value, c = degF() ? (v - 32) * 5 / 9 : v, M = model(), n = M.now, out = !powerAt(M.cuts, n), ok = c >= -10 && c <= 46, recent = M.cuts.some(k => k.e <= n && n - k.e < 24 * H), warm = c > 4.5, d = deg4();
    // 40 °F is 4.4 °C, so both scales share one threshold.
    $('tempMsg').textContent = !ok ? X.tempBad : out ? (warm ? X.tempWarm(d) : X.tempCold(d)) : warm ? (recent ? X.tempAfter(d) : X.tempIdle(d)) : X.tempOn(d); if (ok) change(s => s.readings.push({ t: Date.now(), c: warm ? Math.max(c, 4.6) : Math.min(c, 4) })); }
});
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) shut(); });
$('ahead').addEventListener('input', e => { ahead = +e.target.value; render(); });
$('fill').addEventListener('input', e => fillNote(+e.target.value));
$('fill').addEventListener('change', e => change(s => setLog(s, 'fill', e.target.value / 100)));
$('hot').addEventListener('change', e => change(s => setLog(s, 'hot', e.target.checked)));
$('sched').addEventListener('change', e => { const v = e.target.value.trim(), r = v ? parseSchedule(v) : []; if (!r) { $('schedMsg').textContent = X.schedBad; return; }
  e.target.blur(); const M = model(), n = Date.now(), fix = n - S.setAt < OOPS, out = !powerAt(M.cuts, n);
  change(s => { // What already happened under the old schedule stays, unless it was typed a moment ago.
    if (!fix) { s.past = M.cuts.filter(c => c.s < n).map(c => ({ s: c.s, e: Math.min(c.e, n) })); if (out && s.ranges.length && powerAt(buildCuts({ ranges: r, setAt: n }, n), n)) s.events.push({ t: n, on: false }); }
    s.ranges = r; s.setAt = n; }); $('schedMsg').textContent = r.length ? X.schedOk(r.length) : X.schedNone; });
addEventListener('storage', e => { if (e.key === KEY && !demoPhone) { const s = store.load(); if (s) { S = s; memo = null; render(); } } });
addEventListener('resize', () => { if (X) chart(model()); });
setInterval(() => { if (!document.hidden && !$('sheet').open) render(); }, 30e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); share.wake(); } });
render(); document.documentElement.dataset.ready = 1;
share = sharing({ get: () => S, put(s) { S = s; memo = null; store.save(S); }, draw: () => render(), blank, lang, sheet, shut, when }); share.draw();
if (import.meta.env.PROD && !demoPhone && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('/sw.js').catch(() => {});
