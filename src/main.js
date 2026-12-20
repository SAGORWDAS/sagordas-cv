import './style.css';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let stage;

// 3D loads after the page is readable, so it never delays the first paint
const boot = async () => {
  try {
    await document.fonts.load('800 20px "Rethink Sans"');
    const { createStage } = await import('./stage.js');
    const keys = $$('[data-form]').map(t => ({ trigger: t, form: t.dataset.form, place: t.dataset.place ? $(t.dataset.place) : t }));
    stage = createStage({ canvas: $('#stage'), keys, photo: '/sagor-tiles.webp', still });
    await stage.ready;
    document.documentElement.classList.add('gl');
  } catch (err) { console.warn('3D view unavailable, showing the plain page.', err); }
};
'requestIdleCallback' in window ? requestIdleCallback(boot, { timeout: 800 }) : setTimeout(boot, 200);

$('#portrait').addEventListener('click', () => stage?.flip());

// Numbers: only the step in view is lit
const steps = $$('.step');
const io = new IntersectionObserver(es => es.forEach(x => x.target.classList.toggle('on', x.isIntersecting)), { rootMargin: '-45% 0px -45% 0px' });
steps.forEach(s => io.observe(s)); document.documentElement.classList.add('js');

// The floating WhatsApp button steps aside where the page already offers one
const near = new Set(), wa = $('.wa');
const wo = new IntersectionObserver(es => { es.forEach(x => near[x.isIntersecting ? 'add' : 'delete'](x.target)); wa.classList.toggle('away', near.size > 0); }, { rootMargin: '-35% 0px -35% 0px' });
[$('#top'), $('#contact')].forEach(s => wo.observe(s));

// Kavrenholm tabs
const tabs = $$('[role=tab]');
const pick = (n, focus) => {
  tabs.forEach((t, i) => {
    t.setAttribute('aria-selected', i === n); t.tabIndex = i === n ? 0 : -1;
    $('#' + t.getAttribute('aria-controls')).hidden = i !== n;
  });
  if (focus) tabs[n].focus();
  stage?.service(n);
};
tabs.forEach((t, i) => {
  t.addEventListener('click', () => pick(i));
  t.addEventListener('keydown', ev => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
    if (d) { ev.preventDefault(); pick((i + d + tabs.length) % tabs.length, true); }
  });
});
pick(0);
$$('[data-topic]').forEach(a => a.addEventListener('click', () => { $('#topic').value = a.dataset.topic; }));

// Live clocks
const clocks = $$('[data-tz]').map(el => [el, new Intl.DateTimeFormat('en-GB', { timeZone: el.dataset.tz, hour: '2-digit', minute: '2-digit' })]);
const tickClock = () => clocks.forEach(([el, f]) => { el.textContent = f.format(new Date()); });
tickClock(); setInterval(tickClock, 10000);

// Contact form
const form = $('#form'), note = $('#note'), btn = $('#send');
form.addEventListener('submit', async ev => {
  ev.preventDefault();
  if (!form.reportValidity() || btn.disabled) return;
  const data = Object.fromEntries(new FormData(form));
  if (data._honey) return;
  btn.disabled = true; btn.textContent = 'Sending'; note.textContent = ''; note.className = '';
  try {
    const r = await fetch(form.dataset.endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...data, _subject: `sagordas.cv: ${data.topic} from ${data.name}`, _replyto: data.email, _template: 'table', _captcha: 'false' }),
      signal: AbortSignal.timeout(20000),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || String(out.success) !== 'true') throw new Error(out.message || r.status);
    form.reset(); note.className = 'ok';
    note.textContent = 'Sent. It is in my inbox, and I will reply to the email you gave.';
    stage?.sent(true);
  } catch (err) {
    console.warn('Form:', err); note.className = 'bad';
    note.textContent = 'That did not send, and your message is still here. Try again, or use WhatsApp.';
  } finally { btn.disabled = false; btn.textContent = 'Send message'; }
});
