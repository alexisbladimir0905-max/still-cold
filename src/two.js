// Two phones of the same home, side by side. Each frame is the real app; only the server is a stand-in, kept in this page.
import { phone, online, onChange, people } from './demo-server.js';
const $ = id => document.getElementById(id), T = {
  en: { h: 'Two phones, one fridge', p: 'Ana and Luis share this fridge. During a power cut the internet often goes too, so each phone has to manage alone and agree with the other later.', steps: ['Switch off the internet on both phones.', 'On Ana’s, say the power went out.', 'On Luis’s, add something to the fridge.', 'Switch the internet back on.'], note: 'Both frames are the real app. For this page the shared database runs in your browser, and nothing is saved.', back: 'Back to Still Cold', other: 'Español', net: n => `${n}: internet`, on: 'on', off: 'off', frame: n => `${n}’s phone` },
  es: { h: 'Dos teléfonos, un refri', p: 'Ana y Luis comparten este refri. En un corte de luz muchas veces se va también el internet, así que cada teléfono se las arregla solo y después se ponen de acuerdo.', steps: ['Apaga el internet de los dos teléfonos.', 'En el de Ana, avisa que se fue la luz.', 'En el de Luis, agrega algo al refri.', 'Vuelve a prender el internet.'], note: 'Los dos marcos son la app de verdad. En esta página la base compartida corre en tu navegador y no se guarda nada.', back: 'Volver a Still Cold', other: 'English', net: n => `${n}: internet`, on: 'prendido', off: 'apagado', frame: n => `Teléfono de ${n}` } };
let lang = /^es/i.test(navigator.language) ? 'es' : 'en';
window.stillColdPhone = phone;   // the frames look for this
const nudge = who => document.querySelector(`iframe[data-who=${who}]`)?.contentWindow.dispatchEvent(new Event('online'));
onChange(from => people.filter(p => p.user_id !== from && online[p.user_id]).forEach(p => nudge(p.user_id)));
function words() {
  const x = T[lang]; document.documentElement.lang = lang; for (const k of ['h', 'p', 'note', 'back']) $(k).textContent = x[k]; $('lang').textContent = x.other; $('steps').replaceChildren(...x.steps.map(s => Object.assign(document.createElement('li'), { textContent: s })));
  for (const b of document.querySelectorAll('[role=switch]')) { const w = b.dataset.who, n = people.find(p => p.user_id === w).name; b.setAttribute('aria-checked', online[w]); b.querySelector('span').textContent = x.net(n); b.querySelector('b').textContent = online[w] ? x.on : x.off; }
}
function frames() {
  $('phones').innerHTML = people.map(p => `<div class="unit"><button role="switch" data-who="${p.user_id}"><span></span> <b></b><i aria-hidden="true"></i></button><div class="phone"><iframe data-who="${p.user_id}" title="${T[lang].frame(p.name)}" src="/?phone=${p.user_id}&lang=${lang}"></iframe></div></div>`).join('');
}
document.addEventListener('click', e => { const b = e.target.closest('[role=switch]'); if (b) { const w = b.dataset.who; online[w] = !online[w]; words(); nudge(w); } if (e.target.id === 'lang') { lang = lang === 'en' ? 'es' : 'en'; frames(); words(); } });
frames(); words(); document.documentElement.dataset.ready = 1;
