// "Share this fridge": account, invitation and who is in. The fridge itself lives in app.js, the exchange in sync.js.
import { createSync, newId } from './sync.js'; import { cloud, hasCloud } from './cloud.js'; import { storage, demoPhone } from './where.js';
const T = {
en: { sum: 'Share this fridge', why: 'Everyone at home sees the same food and the same power reports. It keeps working without internet and catches up later.',
  email: 'Email', pass: 'Password, 8 characters or more', passIn: 'Password', me: 'Your name, for the others', in: 'Sign in', up: 'Create account', toUp: 'I have no account yet', toIn: 'I already have an account', forgot: 'I forgot my password', forgotGo: 'Email me a link', forgotDone: 'If that address has an account, a link is on its way.', newPass: 'New password', newPassGo: 'Save password', newPassDone: 'Password saved. Now sign in.', sent: 'We sent you a link. Open it to confirm your email, then sign in here. If it does not arrive, look in spam or check the address.',
  home: 'Name for this fridge', homeEx: 'Home', start: 'Share the fridge on this phone', or: 'Or join one that is already shared', code: 'Invitation code', join: 'Join', joinNote: 'The food on this phone is set aside and comes back if you leave.',
  invite: 'Invite someone', host: n => `Only ${n} can invite people or remove them.`, inviteTxt: c => `Give them this code. It works for 48 hours: <b class="code">${c}</b>`, who: 'Who shares it', you: 'you', drop: 'Remove', dropAsk: n => `Remove ${n}?`, dropTxt: 'They stop seeing this fridge. What is already on their phone stays there.', leave: 'Leave this fridge', leaveAsk: 'Leave this fridge?', leaveTxt: 'The others keep it. If you are the last one, the shared copy is deleted for good.', out: 'Sign out', outAsk: 'Some changes were not sent', outTxt: n => `${n === 1 ? 'One change has' : n + ' changes have'} not reached the others yet and will be lost if you go on.`, outYes: 'Sign out anyway', leaveYes: 'Leave anyway', cancel: 'Cancel',
  ok: t => `Up to date at ${t}.`, busy: 'Updating…', offline: n => n ? `No connection. ${n === 1 ? '1 change' : n + ' changes'} waiting to be sent.` : 'No connection. This is the last we heard.', signin: 'Sign in again to keep sharing.', removed: 'You are no longer part of that fridge. The food stays on this phone.', last: (on, t, w) => `Last report: ${on ? 'power on' : 'power out'}, ${t}${w ? ', ' + w : ''}.`, wait: 'One moment…',
  err: { net: 'No connection. Try again when you have internet.', INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match.', USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'That email already has an account. Sign in instead.', PASSWORD_TOO_SHORT: 'The password needs at least 8 characters.', INVALID_EMAIL: 'Check the email address.', INVALID_TOKEN: 'That link has expired. Ask for a new one.', EMAIL_NOT_VERIFIED: 'First confirm your email with the link we sent you. We have just sent it again, unless the last one is less than a minute old.', not_the_host: 'Only the person who runs this fridge can invite others.', bad_code: 'That code does not work. It may have expired: ask for a new one.', already_home: 'This account already shares a fridge. Leave it first.', home_full: 'That fridge already has 12 people.', slow: 'Too many tries. Wait a minute.', other: 'It did not work. Try again in a moment.' } },
es: { sum: 'Compartir este refri', why: 'Todos en casa ven la misma comida y los mismos avisos de luz. Sigue funcionando sin internet y se pone al día después.',
  email: 'Correo', pass: 'Contraseña, 8 caracteres o más', passIn: 'Contraseña', me: 'Tu nombre, para los demás', in: 'Entrar', up: 'Crear cuenta', toUp: 'Todavía no tengo cuenta', toIn: 'Ya tengo cuenta', forgot: 'Olvidé mi contraseña', forgotGo: 'Envíame un enlace', forgotDone: 'Si ese correo tiene cuenta, el enlace va en camino.', newPass: 'Contraseña nueva', newPassGo: 'Guardar contraseña', newPassDone: 'Contraseña guardada. Ahora entra.', sent: 'Te enviamos un enlace. Ábrelo para confirmar tu correo y luego entra aquí. Si no llega, mira en spam o revisa la dirección.',
  home: 'Nombre de este refri', homeEx: 'Casa', start: 'Compartir el refri de este teléfono', or: 'O entra a uno que ya comparten', code: 'Código de invitación', join: 'Entrar al refri', joinNote: 'La comida de este teléfono se guarda aparte y vuelve si te sales.',
  invite: 'Invitar a alguien', host: n => `Solo ${n} puede invitar o quitar personas.`, inviteTxt: c => `Pásale este código. Sirve por 48 horas: <b class="code">${c}</b>`, who: 'Quiénes lo comparten', you: 'tú', drop: 'Quitar', dropAsk: n => `¿Quitar a ${n}?`, dropTxt: 'Deja de ver este refri. Lo que ya está en su teléfono se queda ahí.', leave: 'Salir de este refri', leaveAsk: '¿Salir de este refri?', leaveTxt: 'Los demás lo conservan. Si eres la última persona, la copia compartida se borra para siempre.', out: 'Cerrar sesión', outAsk: 'Hay cambios sin enviar', outTxt: n => `${n === 1 ? 'Un cambio no ha' : n + ' cambios no han'} llegado a los demás y se ${n === 1 ? 'pierde' : 'pierden'} si sigues.`, outYes: 'Cerrar de todos modos', leaveYes: 'Salir de todos modos', cancel: 'Cancelar',
  ok: t => `Al día a las ${t}.`, busy: 'Actualizando…', offline: n => n ? `Sin conexión. ${n === 1 ? '1 cambio' : n + ' cambios'} por enviar.` : 'Sin conexión. Esto es lo último que supimos.', signin: 'Entra otra vez para seguir compartiendo.', removed: 'Ya no formas parte de ese refri. La comida se queda en este teléfono.', last: (on, t, w) => `Último aviso: ${on ? 'hay luz' : 'se fue la luz'}, ${t}${w ? ', ' + w : ''}.`, wait: 'Un momento…',
  err: { net: 'Sin conexión. Prueba cuando tengas internet.', INVALID_EMAIL_OR_PASSWORD: 'El correo y la contraseña no coinciden.', USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Ese correo ya tiene cuenta. Entra con ella.', PASSWORD_TOO_SHORT: 'La contraseña necesita al menos 8 caracteres.', INVALID_EMAIL: 'Revisa el correo.', INVALID_TOKEN: 'Ese enlace ya venció. Pide otro.', EMAIL_NOT_VERIFIED: 'Primero confirma tu correo con el enlace que te enviamos. Lo acabamos de enviar otra vez, salvo que el último tenga menos de un minuto.', not_the_host: 'Solo quien administra este refri puede invitar.', bad_code: 'Ese código no sirve. Puede haber vencido: pide uno nuevo.', already_home: 'Esta cuenta ya comparte un refri. Sal de ese primero.', home_full: 'Ese refri ya tiene 12 personas.', slow: 'Demasiados intentos. Espera un minuto.', other: 'No funcionó. Prueba otra vez en un momento.' } },
};
const META = 'still-cold-home', MINE = 'still-cold-mine', SEEN = 'still-cold-account', esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const read = k => { try { return JSON.parse(storage.getItem(k)); } catch { return null; } }, write = (k, v) => { try { v == null ? storage.removeItem(k) : storage.setItem(k, JSON.stringify(v)); } catch {} };

/** app: { get, put, draw, blank, lang, sheet, shut, when }. Returns what app.js needs to call. */
export function sharing(app) {
  if (!hasCloud && !demoPhone) return { track() {}, changed() {}, wake() {}, draw() {}, linked: () => false };
  const $ = id => document.getElementById(id), el = $('home'); let user = null, db = null, mode = 'in', status = { state: 'idle' }, note = '', timer = 0, seenLang = '', code = '', busy = false;
  const box = { load: () => read(META), save: m => write(META, m) }, linked = () => !!box.load()?.home, t = () => T[app.lang()];
  // Local changes are tracked before the network code has loaded, so the engine is made now and reaches the client later.
  const sync = createSync({ db: { from: (...a) => db.from(...a), rpc: (...a) => db.rpc(...a) }, box, get: app.get, put: app.put, draw: app.draw,
    onStatus(s) { if (s.state === 'busy' && box.load()?.syncedAt) return;   // a background check should not flicker
      status = s; if (s.state === 'removed') { write(META, null); note = t().removed; } if (s.state === 'signin') user = null; draw(); } });
  const connect = async () => db ??= demoPhone ? parent.stillColdPhone(demoPhone) : await cloud(app.lang());
  const say = e => { const x = t().err, c = e?.code ?? '', m = e?.message ?? ''; return e?.status === 0 || /fetch|import/i.test(m) ? x.net : e?.status === 429 ? x.slow : x[c] ?? x[Object.keys(x).find(k => m.includes(k))] ?? x.other; };
  const must = r => { if (r?.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, status: r.error.status ?? r.status }); return r?.data; };
  const field = (id, label, type, auto, extra = '') => `<label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" autocomplete="${auto}" required ${extra}>`;

  function draw(force = true) {
    if (!force && seenLang === app.lang()) return; seenLang = app.lang();
    const x = t(), m = box.load(), typed = Object.fromEntries([...el.querySelectorAll('input')].map(i => [i.id, i.value])), foc = document.activeElement?.id;
    const form = (go, inner, btn) => `<form data-home="${go}">${inner}<button${busy ? ' disabled' : ''}>${busy ? x.wait : btn}</button></form>`, link = (go, s) => `<button type="button" class="link" data-home="${go}">${s}</button>`;
    let h;
    if (mode === 'reset') h = form('reset', field('hNew', x.newPass, 'password', 'new-password', 'minlength="8" maxlength="128"'), x.newPassGo);
    else if (m?.home && (user || status.state !== 'signin')) {
      const last = sync.lastReport(), who = m.members ?? [], name = id => who.find(p => p.user_id === id)?.name, boss = m.boss === m.user, n = sync.pending();
      h = `<p class="hint" id="hState">${status.state === 'busy' ? x.busy : status.state === 'offline' ? x.offline(n) : m.syncedAt ? x.ok(app.when(m.syncedAt)) : ''}</p>${last ? `<p id="hLast">${esc(x.last(last.core.value === 1, app.when(last.core.at), name(last.by)))}</p>` : ''}
        <p class="lab">${x.who}</p><ul class="who">${who.map(p => `<li><span>${esc(p.name)}${p.user_id === m.user ? ` (${x.you})` : ''}</span>${boss && p.user_id !== m.user ? link('drop:' + esc(p.user_id), x.drop) : ''}</li>`).join('')}</ul>
        ${code ? `<p id="hCode">${x.inviteTxt(esc(code))}</p>` : ''}${boss ? `<button data-home="invite"${busy ? ' disabled' : ''}>${x.invite}</button>` : name(m.boss) ? `<p class="hint" id="hHost">${esc(x.host(name(m.boss)))}</p>` : ''}<p class="links">${link('leaveAsk', x.leave)}${link('out', x.out)}</p>`;
    } else if (user) h = form('start', field('hHome', x.home, 'text', 'off', `maxlength="40" placeholder="${x.homeEx}"`), x.start) + `<p class="lab">${x.or}</p>` + form('join', field('hJoin', x.code, 'text', 'off', 'maxlength="16" autocapitalize="characters" spellcheck="false"'), x.join) + `<p class="hint">${x.joinNote}</p><p class="links">${link('out', x.out)}</p>`;
    else h = `<p>${status.state === 'signin' ? x.signin : x.why}</p>` + (mode === 'forgot' ? form('forgot', field('hMail', x.email, 'email', 'email'), x.forgotGo) + `<p class="links">${link('mode:in', x.toIn)}</p>`
      : mode === 'up' ? form('up', field('hName', x.me, 'text', 'name', 'maxlength="40"') + field('hMail', x.email, 'email', 'email') + field('hPass', x.pass, 'password', 'new-password', 'minlength="8" maxlength="128"'), x.up) + `<p class="links">${link('mode:in', x.toIn)}</p>`
      : form('in', field('hMail', x.email, 'email', 'email') + field('hPass', x.passIn, 'password', 'current-password'), x.in) + `<p class="links">${link('mode:up', x.toUp)}${link('mode:forgot', x.forgot)}</p>`);
    $('homeSum').textContent = m?.home && m.name ? `${x.sum}: ${m.name}` : x.sum; $('homeIn').innerHTML = h + `<p class="hint" role="status" id="hNote">${esc(note)}</p>`;
    for (const [k, v] of Object.entries(typed)) if (v && $(k)) $(k).value = v; if (foc && el.contains($(foc))) $(foc)?.focus();
  }
  async function attempt(f) { if (busy) return; busy = true; note = ''; draw(); try { await connect(); await f(); } catch (e) { if (!e.code && !e.status) console.warn(e); note = say(e); } busy = false; draw(); }

  /** After signing in, or when the app opens: find out where this account belongs. */
  async function settle() {
    let m = box.load(); if (m?.home && m.user !== user.id) { restore(); m = null; }
    const mine = must(await db.from('members').select('household_id').eq('user_id', user.id))[0]?.household_id;
    if (!mine) { if (m?.home) { write(META, null); note = t().removed; } return; }
    if (m?.home === mine) return sync.sync();
    await openHome(mine);
  }
  async function openHome(id) { const S = app.get(), keep = !S.demo && S.items.length && !linked() ? structuredClone(S) : null; await sync.open(id, user.id, { ...app.blank(), lang: S.lang, unit: S.unit }); if (keep) write(MINE, keep); }
  /** Stops sharing on this phone and brings back what it had before. */
  function restore(keep) { const S = app.get(), mine = read(MINE); write(META, null); write(MINE, null); status = { state: 'idle' }; code = ''; if (mine || !keep) { app.put({ ...app.blank(), ...(mine ?? {}), lang: S.lang, unit: S.unit }); app.draw(); } }
  const v = id => $(id).value.trim(), ask = (h, p, go, yes) => app.sheet(`<h2>${h}</h2><p>${p}</p><div class="col"><button data-home="${go}">${yes}</button><button class="link" data-act="shut">${t().cancel}</button></div>`);
  const forget = async () => { await db?.auth.signOut(); user = null; mode = 'in'; write(SEEN, null); restore(); };
  const quit = async () => { must(await db.from('members').delete().eq('user_id', user.id).select()); restore(true); };
  const enter = async r => { user = must(r).user ?? must(await db.auth.getSession()).session?.user; if (!user) throw new Error('no session'); write(SEEN, 1); mode = 'in'; await settle(); };
  const q = new URLSearchParams(location.search), resetToken = q.get('token');
  const DO = {
    in: () => attempt(async () => enter(await db.auth.signIn.email({ email: v('hMail'), password: $('hPass').value }))),
    up: () => attempt(async () => {   // no session comes back until the address is confirmed; the answer is the same if it already had an account
      must(await db.auth.signUp.email({ email: v('hMail'), password: $('hPass').value, name: v('hName'), callbackURL: location.origin + '/' })); write(SEEN, 1);
      const r = await db.auth.getSession(); if (r.data?.session?.user) return enter({ data: { user: r.data.session.user } });
      mode = 'in'; note = t().sent; }),
    forgot: () => attempt(async () => { must(await db.auth.requestPasswordReset({ email: v('hMail'), redirectTo: location.origin + '/' })); mode = 'in'; note = t().forgotDone; }),
    reset: () => attempt(async () => { must(await db.auth.resetPassword({ token: resetToken, newPassword: $('hNew').value })); mode = 'in'; note = t().newPassDone; }),
    mode: m => { mode = m; note = ''; draw(); },
    start: () => attempt(async () => { const S = app.get(), name = v('hHome'); if (S.demo) app.put({ ...app.blank(), lang: S.lang, unit: S.unit }); await sync.start(newId(), name, user.name || '—', user.id); app.draw(); }),
    join: () => attempt(async () => openHome(must(await db.rpc('join_household', { p_code: v('hJoin'), p_me: user.name || '—' })))),
    invite: () => attempt(async () => { code = must(await db.rpc('new_invite')); }),
    drop: id => { const p = box.load().members.find(k => k.user_id === id); ask(t().dropAsk(esc(p.name)), t().dropTxt, 'dropYes:' + esc(id), t().drop); },
    dropYes: id => { app.shut(); attempt(async () => { must(await db.from('members').delete().eq('user_id', id).select()); code = ''; await sync.sync(); }); },
    leaveAsk: () => ask(t().leaveAsk, t().leaveTxt, 'leave', t().leave),
    leave: () => { app.shut(); attempt(async () => { await sync.sync(); const n = sync.unsent(); if (n) return ask(t().outAsk, t().outTxt(n), 'leaveYes', t().leaveYes); await quit(); }); },
    leaveYes: () => { app.shut(); attempt(quit); },
    out: () => attempt(async () => { if (linked()) await sync.sync(); const n = linked() ? sync.unsent() : 0; if (n) return ask(t().outAsk, t().outTxt(n), 'outYes', t().outYes); await forget(); }),
    outYes: () => { app.shut(); attempt(forget); },
  };
  document.addEventListener('click', e => { const b = e.target.closest('button[data-home]'); if (b) { const [k, a] = b.dataset.home.split(/:(.*)/s); DO[k](a); } });
  el.addEventListener('submit', e => { e.preventDefault(); DO[e.target.dataset.home](); });
  const wake = async () => {
    if (busy || document.hidden || (!user && !linked() && !read(SEEN))) return;
    try {
      await connect(); if (user) return void (linked() && await sync.sync());
      const r = await db.auth.getSession(); if (r.error) throw r.error; user = r.data?.session?.user ?? null;
      if (user) await settle(); else if (linked()) status = { state: 'signin' }; else write(SEEN, null);
    } catch { if (linked()) status = { state: 'offline' }; }
    draw();
  };
  if (resetToken) { mode = 'reset'; el.open = true; history.replaceState(null, '', location.pathname); }
  el.hidden = false; addEventListener('online', wake); setInterval(wake, 30e3); setTimeout(wake, 0);
  return { track: (S, gone) => sync.track(S, gone), linked, wake, draw: () => draw(false), changed() { if (!linked()) return; clearTimeout(timer); timer = setTimeout(wake, 1200); } };
}
