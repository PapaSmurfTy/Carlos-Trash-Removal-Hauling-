// Before/after sliders
document.querySelectorAll('.ba-frame').forEach((frame) => {
  const input = frame.querySelector('input');
  const set = () => frame.style.setProperty('--pos', input.value + '%');
  input.addEventListener('input', set);
  set();
});

// Service "Get a quote" links pre-select the job type in the form
document.querySelectorAll('[data-service]').forEach((a) => {
  a.addEventListener('click', () => {
    const sel = document.getElementById('f-service');
    if (sel) sel.value = a.dataset.service;
  });
});

// Floating quote button: show after the hero, hide while the form is on screen
const fab = document.getElementById('fab');
const hero = document.getElementById('top');
const quote = document.getElementById('quote');
let pastHero = false, atQuote = false;
const update = () => fab.classList.toggle('show', pastHero && !atQuote);
new IntersectionObserver(([e]) => { pastHero = !e.isIntersecting; update(); }).observe(hero);
new IntersectionObserver(([e]) => { atQuote = e.isIntersecting; update(); }, { threshold: 0.15 }).observe(quote);

// Reveal on scroll
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
}, { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

document.getElementById('year').textContent = new Date().getFullYear();
