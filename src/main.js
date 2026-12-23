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
$$('.does a').forEach(a => a.addEventListener('pointerenter', ev => ev.pointerType === 'mouse' && stage?.flip()));

// Numbers: only the step in view is lit
const steps = $$('.step');
const io = new IntersectionObserver(es => es.forEach(x => x.target.classList.toggle('on', x.isIntersecting)), { rootMargin: '-45% 0px -45% 0px' });
steps.forEach(s => io.observe(s)); document.documentElement.classList.add('js');

// The floating WhatsApp button steps aside where the page already offers one
const near = new Set(), wa = $('.wa');
const wo = new IntersectionObserver(es => { es.forEach(x => near[x.isIntersecting ? 'add' : 'delete'](x.target)); wa.classList.toggle('away', near.size > 0); }, { rootMargin: '-35% 0px -35% 0px' });
[$('#top'), $('#contact'), $('footer')].forEach(s => wo.observe(s));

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

// Header: Services dropdown and the phone menu
const menu = $('#menu'), menuBtn = $('.menu'), drop = $('.drop');
const openMenu = on => { menu.classList.toggle('open', on); menuBtn.setAttribute('aria-expanded', on); menuBtn.textContent = on ? 'Close' : 'Menu'; drop.open = on; };
menuBtn.addEventListener('click', () => openMenu(!menu.classList.contains('open')));
menu.addEventListener('click', ev => { if (ev.target.closest('a')) openMenu(false); });
document.addEventListener('click', ev => { if (!ev.target.closest('.bar')) openMenu(false); else if (!ev.target.closest('.drop') && !menu.classList.contains('open')) drop.open = false; });
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape' || !(drop.open || menu.classList.contains('open'))) return;
  const back = menu.classList.contains('open') ? menuBtn : $('summary', drop);
  openMenu(false); back.focus();
});

// Home links scroll up and leave a clean address
const clean = () => history.replaceState(null, '', location.pathname);
if (location.hash === '#top') clean();
$$('[data-top]').forEach(a => a.addEventListener('click', ev => {
  if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
  ev.preventDefault(); scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); clean();
}));

// Live clocks
const clocks = $$('[data-tz]').map(el => [el, new Intl.DateTimeFormat('en-GB', { timeZone: el.dataset.tz, hour: '2-digit', minute: '2-digit' })]);
const tickClock = () => clocks.forEach(([el, f]) => { el.textContent = f.format(new Date()); });
tickClock(); setInterval(tickClock, 10000);

// Contact form. With a Web3Forms key in data-key it delivers straight to the inbox;
// without one, or if sending fails, the visitor's own words are carried into email or WhatsApp.
const form = $('#form'), note = $('#note'), btn = $('#send');
const link = (href, label) => Object.assign(document.createElement('a'), { href, textContent: label, rel: 'noopener' });
const viaMail = d => `mailto:das.sagorwork@gmail.com?subject=${encodeURIComponent(`${d.topic}, from ${d.name}`)}&body=${encodeURIComponent(`${d.message}\n\n${d.name}\n${d.email}`)}`;
const viaWhatsApp = d => `https://wa.me/8801959444043?text=${encodeURIComponent(`${d.topic}\n\n${d.message}\n\n${d.name}, ${d.email}`)}`;
const say = (kind, ...parts) => { note.className = kind; note.replaceChildren(...parts); };

form.addEventListener('submit', async ev => {
  ev.preventDefault();
  if (btn.disabled) return;
  const { _honey, ...d } = Object.fromEntries(new FormData(form));
  if (_honey) return;
  const key = form.dataset.key;
  if (!key) {
    location.href = viaMail(d);
    return say('ok', 'Your email app should open with this message ready to send. Or ', link(viaWhatsApp(d), 'send it on WhatsApp'), '.');
  }
  btn.disabled = true; btn.textContent = 'Sending'; say('');
  try {
    const r = await fetch('https://api.web3forms.com/submit', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ access_key: key, subject: `sagordas.cv: ${d.topic}, from ${d.name}`, from_name: 'sagordas.cv', ...d }),
      signal: AbortSignal.timeout(10000),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.success) throw new Error(out.message || r.status);
    form.reset(); say('ok', 'Sent. I will reply to the email you gave.');
    stage?.sent(true);
  } catch (err) {
    console.warn('Form:', err);
    say('bad', 'That did not send, but your message is safe. Send it by ', link(viaWhatsApp(d), 'WhatsApp'), ' or ', link(viaMail(d), 'email'), '.');
  } finally { btn.disabled = false; btn.textContent = 'Send message'; }
});
