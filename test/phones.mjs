// One simulated phone: its own browser profile, account and connection. Accounts live only in this process.
const users = {};
/** What opening the link in the email does. */
export const confirm = email => { users[email].confirmed = true; };
export async function openPhone({ b, B, U, locale, bad: report, size = { width: 390, height: 844 }, opts = {} }) {
  const ctx = await b.newContext({ reducedMotion: 'reduce', viewport: size, locale, ...opts }), net = { down: false }; let who = null; const db = B.client(() => who, net);
  await ctx.exposeFunction('__backend', async (kind, name, json) => {
    if (net.down) return JSON.stringify({ data: null, error: { message: 'Failed to fetch', status: 0 }, status: 0 });
    if (net.refuse && /"upsert"/.test(json)) return JSON.stringify({ data: null, error: { code: '23514', message: 'refused' }, status: 400 });
    if (kind === 'rpc') return JSON.stringify(await db.rpc(name, JSON.parse(json))); if (kind === 'from') { let q = db.from(name); for (const [k, a] of JSON.parse(json)) q = q[k](...a); return JSON.stringify(await q); }
    const o = JSON.parse(json), u = users[o.email], bad = (code, status = 401) => JSON.stringify({ data: null, error: { code, message: code, status } }), good = () => JSON.stringify({ data: { user: who && { id: who, name: Object.values(users).find(x => x.id === who).name }, session: who && { user: { id: who, name: Object.values(users).find(x => x.id === who).name } } }, error: null });
    if (name === 'up') { const quiet = JSON.stringify({ data: { user: { name: o.name }, token: null }, error: null }); if (u) return quiet; const id = 'user' + Object.keys(users).length; await B.addUser(id); users[o.email] = { id, name: o.name, password: o.password }; return quiet; }
    if (name === 'in') { if (!u || u.password !== o.password) return bad('INVALID_EMAIL_OR_PASSWORD'); if (!u.confirmed) return bad('EMAIL_NOT_VERIFIED', 403); who = u.id; } if (name === 'out') who = null; return good();
  });
  const p = await ctx.newPage(); p.on('pageerror', e => report(e.message)); p.on('console', m => { if (/Content Security|Refused/i.test(m.text())) report(m.text()); });
  await p.goto(U); await p.waitForSelector('.it'); return { p, net, ctx, items: () => p.locator('.it').count(), head: () => p.textContent('#head') };
}
