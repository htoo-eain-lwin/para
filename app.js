// The browser does all the scrolling. This only marks the current menu item and copies the address.
(() => {
  'use strict';
  const links = [...document.querySelectorAll('.nav a, .bar .btn')];
  const seen = new IntersectionObserver((all) => all.forEach((e) => {
    if (!e.isIntersecting) return;
    links.forEach((a) => a.hash === '#' + e.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  }), { rootMargin: '-50% 0px -50% 0px' });
  document.querySelectorAll('.scene').forEach((s) => seen.observe(s));

  const copy = document.querySelector('#copy'), said = document.querySelector('#said');
  let timer = 0;
  copy.addEventListener('click', async () => {
    const text = document.querySelector('address').innerText.replace(/\s*\n\s*/g, ' ');
    try { await navigator.clipboard.writeText(text); copy.textContent = said.textContent = 'Address copied'; }
    catch { copy.textContent = said.textContent = 'Copy failed, select the text'; }
    clearTimeout(timer);
    timer = setTimeout(() => { copy.textContent = 'Copy address'; said.textContent = ''; }, 2500);
  });
})();
