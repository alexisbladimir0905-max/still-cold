// two.html shows the app twice, in frames named by ?phone=. Those keep everything in memory and never touch the real fridge.
const q = new URLSearchParams(location.search), p = q.get('phone');
export const demoPhone = parent !== window && /^(ana|luis)$/.test(p ?? '') ? p : null, demoLang = demoPhone && /^(en|es)$/.test(q.get('lang') ?? '') ? q.get('lang') : null;
const m = new Map(), memory = { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k) };
export const storage = demoPhone ? memory : localStorage;
if (demoPhone) { storage.setItem('still-cold-account', '1'); document.documentElement.classList.add('inDemo'); }
