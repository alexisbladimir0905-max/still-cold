// Two real browsers against a deployed preview: real sign-in, real network, real database.
// Accounts need a confirmed address, so it runs in two steps, with two real mailboxes that belong to you:
//   1. STEP=signup LIVE_URL=https://preview-... LIVE_ANA=... LIVE_LUIS=... node test/live.mjs      then open both links in the email
//   2.             LIVE_URL=https://preview-... LIVE_ANA=... LIVE_LUIS=... node test/live.mjs
// The password is made in step 1 and kept in .secrets/live_test_accounts.json, which is not in the repository.
import { createRequire } from 'module'; import { randomBytes } from 'node:crypto'; import fs from 'node:fs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright');
const U = process.env.LIVE_URL; if (!/^https:\/\/preview/.test(U ?? '')) throw new Error('LIVE_URL must be a preview address');
const FILE = '.secrets/live_test_accounts.json', M = { ana: process.env.LIVE_ANA, luis: process.env.LIVE_LUIS }, mail = n => M[n], signup = process.env.STEP === 'signup';
if (!M.ana || !M.luis || M.ana === M.luis) throw new Error('LIVE_ANA and LIVE_LUIS must be two different addresses'); fs.mkdirSync('.secrets', { recursive: true });
const saved = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}, id = [U, M.ana, M.luis].join(' '); if (signup && !saved[id]) { saved[id] = randomBytes(12).toString('base64url'); fs.writeFileSync(FILE, JSON.stringify(saved, null, 1)); }
const pass = saved[id]; if (!pass) throw new Error('run STEP=signup first');
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'MAL ', n, v ? '' : x); };
const until = async (n, f, x = async () => '') => { const t = Date.now(); while (Date.now() - t < 15000) { if (await f().catch(() => false)) return ok(`${n} (${Date.now() - t} ms)`, 1); await new Promise(r => setTimeout(r, 200)); } ok(n, 0, await x().catch(e => e.message)); };
const b = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const phone = async locale => { const ctx = await b.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, locale }), p = await ctx.newPage();
  p.on('pageerror', e => ok('sin errores', 0, e.message)); p.on('console', m => { if (/Content Security|Refused/i.test(m.text())) ok('sin bloqueos', 0, m.text().slice(0, 200)); });
  const r = await p.goto(U); ok('la página responde', r.status() === 200, r.status()); await p.waitForSelector('.it'); return { p, ctx, items: () => p.locator('.it').count() }; };
const nudge = d => d.p.evaluate(() => dispatchEvent(new Event('online'))), note = p => p.textContent('#hNote');
const up = async (p, name, m) => { await p.click('#home summary'); await p.click('[data-home="mode:up"]'); await p.fill('#hName', name); await p.fill('#hMail', m); await p.fill('#hPass', pass); await p.click('form[data-home=up] button'); await until(name + ' crea cuenta y se le pide confirmar', async () => /We sent you a link|Te enviamos un enlace/.test(await note(p)), () => note(p));
  await p.click('form[data-home=in] button'); await until(name + ' no entra sin confirmar', async () => /First confirm|Primero confirma/.test(await note(p)), () => note(p)); };
const enter = async (p, name, m) => { await p.click('#home summary'); await p.fill('#hMail', m); await p.fill('#hPass', pass); await p.click('form[data-home=in] button'); await until(name + ' entra', async () => await p.locator('#hHome').isVisible(), () => note(p)); };
try {
  const [A, L] = await Promise.all([phone('en-US'), phone('es-EC')]), a = A.p, l = L.p; if (process.env.SHOTS) await a.screenshot({ path: process.env.SHOTS + '/viva.png' });
  if (signup) { await up(a, 'Ana', mail('ana')); await up(l, 'Luis', mail('luis')); throw 'signup'; }
  await a.click('[data-act=mine]'); for (const k of ['chicken', 'milk']) await a.click(`[data-pick=${k}]`); await a.click('[data-to=fridge]');
  await l.click('[data-act=mine]'); await l.click('[data-pick=ketchup]'); await l.click('[data-to=fridge]');
  await enter(a, 'Ana', mail('ana')); await enter(l, 'Luis', mail('luis'));
  await a.fill('#hHome', 'Casa'); await a.click('form[data-home=start] button'); await until('Ana comparte su refri', async () => await a.locator('.who li').count() === 1, () => note(a));
  await l.fill('#hJoin', 'AAAAA-AAAAA'); await l.click('form[data-home=join] button'); await until('código malo: lo dice claro', async () => /no sirve/.test(await note(l)), () => note(l));
  await a.click('[data-home=invite]'); await a.waitForSelector('.code'); await l.fill('#hJoin', await a.textContent('.code')); await l.click('form[data-home=join] button');
  await until('Luis ve la comida de Ana', async () => await L.items() === 2 && await l.locator('.who li').count() === 2, () => note(l));
  ok('solo Ana puede invitar', await l.locator('[data-home=invite]').count() === 0 && await l.locator('#hHost').count() === 1);
  await a.click('#power'); await until('el corte de Ana le llega a Luis', async () => { await nudge(L); return l.evaluate(() => document.body.classList.contains('out')); });
  await L.ctx.setOffline(true); await l.click('#add'); await l.click('[data-pick=eggs]'); await l.click('[data-to=fridge]'); await until('Luis sin internet: avisa que falta enviar', async () => /por enviar/.test(await l.textContent('#hState')), () => l.textContent('#hState'));
  ok('Ana aún no lo ve', await A.items() === 2); await L.ctx.setOffline(false); await until('vuelve internet: Ana lo recibe', async () => { await nudge(L); await nudge(A); return await A.items() === 3; }, async () => String(await A.items()));
  await l.reload(); await l.waitForSelector('.it'); await until('Luis sigue dentro al recargar', async () => { if (!await l.evaluate(() => document.getElementById('home').open)) await l.click('#home summary'); return await l.locator('.who li').count() === 2; }, () => note(l));
  await until('nada queda por enviar', async () => !/por enviar/.test(await l.textContent('#hState')), () => l.textContent('#hState'));
  await l.click('#home [data-home=out]'); await l.waitForSelector('#hMail'); await l.fill('#hMail', mail('luis')); await l.fill('#hPass', 'clave-equivocada'); await l.click('form[data-home=in] button'); await until('clave mala: no entra', async () => /no coinciden/.test(await note(l)), () => note(l));
  await l.fill('#hPass', pass); await l.click('form[data-home=in] button'); await until('Luis entra otra vez y vuelve al compartido', async () => await L.items() === 3, () => note(l));
  await a.click('[data-home^="drop:"]'); await a.click('[data-home^="dropYes:"]'); await until('Ana quita a Luis y él se entera', async () => { await nudge(L); return /Ya no formas parte/.test(await note(l)); }, () => note(l));
  await a.click('[data-home=leaveAsk]'); await a.click('[data-home=leave]'); await until('Ana sale: se borra la copia compartida', async () => await a.locator('#hHome').isVisible(), () => note(a));
} catch (e) { if (e === 'signup') console.log('Falta abrir los dos enlaces del correo y repetir sin STEP.'); else ok('la prueba llegó al final', 0, e.message.split('\n')[0]); }
await b.close(); console.log(bad ? `${bad} fallos` : 'todo bien'); process.exit(bad ? 1 : 0);
