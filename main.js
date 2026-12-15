const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Before/after sliders (works for markup added later too)
function initSliders(root = document) {
  root.querySelectorAll('.ba-frame').forEach((frame) => {
    const input = frame.querySelector('input');
    if (!input || input.dataset.ready) return;
    input.dataset.ready = '1';
    const set = () => frame.style.setProperty('--pos', input.value + '%');
    input.addEventListener('input', set);
    set();
  });
}
initSliders();

// Service "Get a quote" links pre-select the job type in the form
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-service]');
  if (a) { const sel = document.getElementById('f-service'); if (sel) sel.value = a.dataset.service; }
  const sp = e.target.closest('[data-special]');
  if (sp) { const d = document.getElementById('f-details'); if (d && !d.value.includes(sp.dataset.special)) d.value = `Special: ${sp.dataset.special}\n` + d.value; }
});

// Floating quote button: show after the hero, hide while the form is on screen
const fab = document.getElementById('fab');
let pastHero = false, atQuote = false;
const update = () => fab.classList.toggle('show', pastHero && !atQuote);
new IntersectionObserver(([e]) => { pastHero = !e.isIntersecting; update(); }).observe(document.getElementById('top'));
new IntersectionObserver(([e]) => { atQuote = e.isIntersecting; update(); }, { threshold: 0.15 }).observe(document.getElementById('quote'));

// Reveal on scroll
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
}, { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

document.getElementById('year').textContent = new Date().getFullYear();

// Specials managed in the admin page
fetch('/api/specials', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((data) => {
  const list = data?.specials || [];
  if (!list.length) return;
  const fmt = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  document.getElementById('specials-grid').innerHTML = list.map((s) => `
    <article class="special">
      <span class="special-tag">Special</span>
      <h3>${esc(s.title)}</h3>
      ${s.description ? `<p>${esc(s.description)}</p>` : ''}
      <div class="special-meta">
        ${s.code ? `<span>Mention code <strong>${esc(s.code)}</strong></span>` : ''}
        ${s.expires ? `<span>Ends ${esc(fmt(s.expires))}</span>` : ''}
      </div>
      <a class="btn btn-primary btn-block" href="#quote" data-special="${esc(s.title)}">Claim This Deal</a>
    </article>`).join('');
  document.getElementById('specials').hidden = false;
  const flag = document.getElementById('special-flag');
  flag.textContent = `🔥 ${list[0].title}`;
  flag.hidden = false;
}).catch(() => {});

// Before & after jobs managed in the admin page
fetch('/api/work', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((data) => {
  if (!data) return;
  const grid = document.getElementById('work-grid');
  grid.innerHTML = data.work.map((w) => w.before ? `
    <figure class="ba in">
      <div class="ba-frame">
        <img src="${esc(w.after)}" alt="After: ${esc(w.title)}" loading="lazy">
        <img class="before" src="${esc(w.before)}" alt="Before: ${esc(w.title)}" loading="lazy">
        <span class="ba-tag b">Before</span><span class="ba-tag a">After</span>
        <span class="ba-line"></span>
        <input type="range" min="0" max="100" value="50" aria-label="Before and after comparison, ${esc(w.title)}">
      </div>
      <figcaption>${esc(w.title)}${w.caption ? `<span>${esc(w.caption)}</span>` : ''}</figcaption>
    </figure>` : `
    <figure class="ba in">
      <div class="ba-frame"><img src="${esc(w.after)}" alt="${esc(w.title)}" loading="lazy"><span class="ba-tag a">Finished job</span></div>
      <figcaption>${esc(w.title)}${w.caption ? `<span>${esc(w.caption)}</span>` : ''}</figcaption>
    </figure>`).join('');
  grid.hidden = !data.work.length;
  initSliders(grid);
}).catch(() => {});
