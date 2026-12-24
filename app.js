(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const inv = (a, b, v) => clamp((v - a) / (b - a));
  const ease = (t) => t * t * (3 - 2 * t);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 820px)');

  // Wipes between scenes, in scroll progress (0 to 1).
  const T = [[.135, .195], [.305, .365], [.475, .535], [.645, .705], [.815, .875]];

  // Parallax per layer: [x from, x to, y from, y to, scale from, scale to], in %.
  // focus: which part of the photo a phone centres on.
  const SCENES = [
    { focus: .3, scene: [0, -1.6, 0, -.8, 1.04, 1.11], mid: [0, -3.2, 2, 6.5, 1, 1.09], near: [5.5, 14.5, 0, -1.8, 1.02, 1.12] },
    { focus: .68, scene: [1.2, -1.2, .4, -.6, 1.04, 1.1], mid: [-.5, -4, 4.5, 2, .98, 1.04], near: [2, 9, 0, -1.5, 1.02, 1.08] },
    { focus: .34, scene: [-1, 1.4, .5, -.5, 1.04, 1.1], mid: [5, 2, 9.5, 6, .92, .98], near: [-1.5, -8.5, .5, -1.5, 1.02, 1.09] },
    { focus: .64, scene: [1, -1.4, .6, -.6, 1.04, 1.1], mid: [-1, -4.5, 4.5, 2, .98, 1.04], near: [4.5, 11.5, 0, -1.5, 1.02, 1.08] },
    { focus: .3, scene: [-1.2, 1.2, .4, -.6, 1.04, 1.1], mid: [4.5, 1.5, 6, 3, .96, 1.03], near: [-1.5, -8.5, 0, -1.5, 1.02, 1.08] },
    { focus: .55, scene: [.8, -.8, .8, -.5, 1.04, 1.09], mid: [-1, -4, 5, 2, .98, 1.04], near: [2, 9, 0, -1.8, 1.02, 1.08] },
  ];
  // Squarer desktop windows crop the cars, so slide those photos back into view, in %.
  const NUDGE = [0, -8, 10, 0, 10, 0];
  const DEPTH = { scene: .6, mid: -1.1, near: -2 };

  // Copy windows: [fade in from, full, full until, gone]. Neighbours meet at each wipe.
  const BEATS = [
    [-1, -1, .02, .038], [.04, .055, .13, .15], [.178, .195, .305, .325], [.348, .365, .475, .495],
    [.518, .535, .645, .665], [.688, .705, .815, .835], [.858, .875, 2, 2],
  ];
  const STOPS = { top: 0, parts: .25, marketing: .42, events: .59, research: .76, contact: 1 };

  // ---- Images: the first scene now, the rest in order while the visitor reads ----
  const pick = (name) => {
    const px = innerWidth * Math.min(devicePixelRatio || 1, 2);
    if (narrow.matches) return devicePixelRatio >= 2 && (name.endsWith('scene') || name === 's1-mid') ? 1920 : 1280;
    return name.endsWith('scene') && px > 2100 ? 2560 : px > 1300 ? 1920 : 1280;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const load = (img) => img._load ||= (async () => {
    const name = img.dataset.n, src = `img/${name}-${pick(name)}.webp`;
    for (const pause of [0, 1000, 3000]) {
      if (pause) await wait(pause);
      img.src = src;
      try { await img.decode(); img.classList.add('in'); return; } catch { img.removeAttribute('src'); }
    }
    img._load = null; // the blurred placeholder stays, and a later jump tries again
  })();

  const scenes = SCENES.map((cfg, i) => {
    const el = $(`#scene-${i + 1}`);
    const layers = ['scene', 'mid', 'near'].map((k) => ({ k, el: el.querySelector(`[data-k=${k}]`), r: cfg[k] }));
    return { cfg, el, inner: el.firstElementChild, layers, imgs: [...el.querySelectorAll('img')] };
  });
  const wipes = ['w1', 'w2l', 'w2r', 'w3', 'w4', 'w5'].reduce((o, id) => (o[id] = $('#' + id), o), {});
  const wipeAfter = [['w1'], ['w2l', 'w2r'], ['w3'], ['w4'], ['w5']];
  const title = $('.title');
  const stage = $('.stage');
  const bar = $('.bar');
  const contact = $('.bar .btn');
  const beats = [...document.querySelectorAll('.beat')].map((el, i) => ({ el, w: BEATS[i], side: i === 0 ? 't' : el.classList.contains('right') ? 'r' : 'l' }));
  const shade = { t: $('.shade .t'), l: $('.shade .l'), r: $('.shade .r') };
  const cue = $('.cue');
  const cutEl = $('.cut');
  const links = [...document.querySelectorAll('.nav a')];

  // ---- Scroll: native position, eased by elapsed time so 60Hz and 120Hz feel the same ----
  let max = 1, target = 0, cur = 0, px = 0, py = 0, tx = 0, ty = 0, last = 0, raf = 0, shift = [0, 0, 0, 0, 0, 0];
  const measure = () => {
    // Measured against the stage, which ignores a phone's collapsing address bar.
    const next = Math.max(1, document.documentElement.scrollHeight - stage.offsetHeight);
    const ar = innerWidth / innerHeight;
    shift = SCENES.map((s, i) => ar < 1 ? (.5 - s.focus) * 100 : ar < 1.6 ? NUDGE[i] : 0);
    document.documentElement.style.setProperty('--bar', bar.offsetHeight + 'px');
    if (max > 1 && next !== max) { // resized or rotated: stay on the same scene
      const p = target; max = next;
      scrollTo({ top: Math.round(p * max), behavior: 'instant' });
      target = cur = p; render(cur);
    } else { max = next; target = clamp(scrollY / max); }
    wake();
  };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  function tick(now) {
    const dt = Math.min(50, Math.max(1, now - last)); last = now;
    if (reduced.matches) { cur = target; px = py = 0; }
    else {
      cur += (target - cur) * (1 - Math.exp(-dt / 95));
      const k = 1 - Math.exp(-dt / 170);
      px += (tx - px) * k; py += (ty - py) * k;
    }
    const still = Math.abs(target - cur) < 2e-5 && (reduced.matches || Math.abs(tx - px) + Math.abs(ty - py) < .002);
    if (still) cur = target;
    render(cur);
    raf = still ? 0 : requestAnimationFrame(tick); // rest when nothing moves
  }

  const show = (el, on) => { if (el._on !== on) { el._on = on; el.classList.toggle('on', on); } };
  const move = (el, x, y, s) => { el.style.transform = `translate3d(${x.toFixed(3)}%,${y.toFixed(3)}%,0) scale(${s.toFixed(4)})`; };

  function drawScene(i, t) {
    const s = scenes[i];
    if (reduced.matches) t = .5;
    for (const { k, el, r } of s.layers) {
      let x = lerp(r[0], r[1], t) + px * DEPTH[k];
      // Foreground pieces are cut at the photo edge, so never pull that edge into view.
      if (k !== 'scene') x = r[1] > r[0] || r[0] > 2 ? Math.max(0, x) : r[0] < 0 ? Math.min(0, x) : x;
      move(el, x, lerp(r[2], r[3], t) + py * DEPTH[k] * .5, lerp(r[4], r[5], t));
    }
  }
  // Reveal scene i from one side. Two opposite slides replace clip-path, so nothing repaints.
  function clip(i, x, y) {
    const s = scenes[i], f = shift[i];
    s.el.style.transform = `translate3d(${x.toFixed(3)}%,${y.toFixed(3)}%,0)`;
    s.inner.style.transform = `translate3d(${(f - x).toFixed(3)}%,${(-y).toFixed(3)}%,0)`;
  }

  const sceneT = (i, p) => inv(i ? T[i - 1][1] : 0, i < 5 ? T[i][0] : 1, p);

  function render(p) {
    let i = 0;
    while (i < 5 && p > T[i][1]) i++;            // current scene
    const w = i < 5 && p > T[i][0] ? i : -1;     // active wipe, if any
    const raw = w < 0 ? 0 : inv(T[w][0], T[w][1], p);

    // The scenes on either side stay mounted underneath, already decoded.
    for (let n = 0; n < 6; n++) {
      const on = Math.abs(n - i) <= 1;
      show(scenes[n].el, on);
      if (!on) continue;
      let z = n === i ? 10 : 1;
      if (w >= 0 && n === i + 1) {
        if (reduced.matches) { z = raw > .5 ? 12 : 1; clip(n, 0, 0); }
        else {
          const t = ease(raw);
          z = 12;
          if (w === 0) clip(n, clamp(50.6 + lerp(72, -72, t), 0, 100), 0);
          else if (w === 1) { z = raw < .5 ? 1 : 12; clip(n, 0, 0); }
          else if (w === 3) clip(n, -clamp(100 - (50 + lerp(-72, 72, t)), 0, 100), 0);
          else clip(n, 0, clamp(50 + lerp(74, -74, t), 0, 100));
        }
      } else clip(n, 0, 0);
      scenes[n].el.style.zIndex = z;
      drawScene(n, sceneT(n, p));
    }
    wipeAfter.forEach((ids, n) => ids.forEach((id) => show(wipes[id], n === w && !reduced.matches)));
    if (w >= 0 && !reduced.matches) {
      const t = ease(raw);
      if (w === 0) move(wipes.w1, lerp(72, -72, t), 0, 1.06);
      if (w === 1) {
        const c = raw < .46 ? ease(raw / .46) : raw > .54 ? ease((1 - raw) / .46) : 1;
        wipes.w2l.style.transform = `translate3d(${lerp(-56, 0, c).toFixed(3)}%,0,0) scale(1.86,1.04)`;
        wipes.w2r.style.transform = `translate3d(${lerp(56, 0, c).toFixed(3)}%,0,0) scale(1.86,1.04)`;
      }
      if (w === 2) move(wipes.w3, 0, lerp(74, -74, t), 1.06);
      if (w === 3) move(wipes.w4, lerp(-72, 72, t), 0, 1.06);
      if (w === 4) move(wipes.w5, 0, lerp(74, -74, t), 1.06);
    }

    if (i === 0) {
      const t = inv(.012, .055, p);
      title.style.opacity = (1 - ease(t)).toFixed(3);
      move(title, px * .25 - shift[0], reduced.matches ? 0 : -6 * t, 1);
    }

    const sh = { t: 0, l: 0, r: 0 };
    for (const b of beats) {
      const [a, f, g, z] = b.w;
      const inn = ease(inv(a, f, p)), out = ease(inv(g, z, p));
      const o = f < 0 ? 1 - out : inn * (1 - out);
      sh[b.side] = Math.max(sh[b.side], o);
      if (o === b.o) continue;
      b.o = o;
      b.el.style.opacity = o.toFixed(3);
      b.el.style.transform = reduced.matches ? 'none' : `translate3d(0,${(f < 0 ? -14 * out : 20 * (1 - inn) - 14 * out).toFixed(2)}px,0)`;
      b.el.classList.toggle('live', o > .5);
    }
    for (const k in sh) shade[k].style.opacity = sh[k].toFixed(3);
    cue.style.opacity = (1 - inv(.004, .02, p)).toFixed(3);

    const here = ['top', 'parts', 'marketing', 'events', 'research', 'contact'][w >= 0 && raw > .5 ? i + 1 : i];
    if (here !== render.here) {
      render.here = here;
      links.forEach((a) => a.hash === '#' + here ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
      if (here === 'contact') contact.setAttribute('aria-current', 'true'); else contact.removeAttribute('aria-current');
    }
  }

  // ---- Menu links: short hops scroll, long hops cut, so nobody rides through every scene ----
  let jumping = 0, seq = 0;
  function go(id, { instant = false, focus = false } = {}) {
    const mine = ++seq;
    const n = Object.keys(STOPS).indexOf(id);
    const land = () => {
      const y = Math.round(STOPS[id] * max);
      scrollTo({ top: y, behavior: 'instant' });
      target = cur = clamp(y / max); render(cur);
      cutEl.classList.remove('on');
      if (focus) { // keyboard and screen reader users carry on from the new section
        const b = beats[n ? n + 1 : 0].el, h = b.querySelector('h2') || b;
        h.tabIndex = -1; h.focus({ preventScroll: true });
      }
    };
    clearTimeout(jumping);
    if (instant || reduced.matches) return land();
    cutEl.classList.add('on');
    jumping = setTimeout(async () => {
      await Promise.race([Promise.all(scenes[n].imgs.map(load)), wait(600)]);
      if (mine === seq) land();
    }, 180);
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.hash.slice(1);
    if (!(id in STOPS)) return;
    e.preventDefault();
    if (location.hash.slice(1) !== (id === 'top' ? '' : id)) history.pushState(null, '', id === 'top' ? location.pathname : a.hash);
    go(id, { focus: true });
  });
  addEventListener('hashchange', () => { const id = location.hash.slice(1) || 'top'; if (id in STOPS) go(id, { focus: true }); });

  // Tabbing to a button in hidden copy brings its scene up.
  beats.forEach((b, i) => b.el.addEventListener('focusin', () => {
    if (b.o < .5) go(Object.keys(STOPS)[Math.max(0, i - 1)], { instant: true });
  }));

  const copy = $('#copy'), said = $('#said');
  let copied = 0;
  copy?.addEventListener('click', async () => {
    const text = $('address').innerText.replace(/\s*\n\s*/g, ' ');
    try { await navigator.clipboard.writeText(text); copy.textContent = said.textContent = 'Address copied'; }
    catch { copy.textContent = said.textContent = 'Copy failed, select the text'; }
    clearTimeout(copied);
    copied = setTimeout(() => { copy.textContent = 'Copy address'; said.textContent = ''; }, 2500);
  });

  addEventListener('scroll', () => { target = clamp(scrollY / max); wake(); }, { passive: true });
  addEventListener('resize', measure, { passive: true });
  new ResizeObserver(() => document.documentElement.style.setProperty('--bar', bar.offsetHeight + 'px')).observe(bar);
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('pointermove', (e) => {
      if (reduced.matches) return;
      tx = (e.clientX / innerWidth - .5) * 2; ty = (e.clientY / innerHeight - .5) * 2; wake();
    }, { passive: true });
  }

  measure();
  const start = location.hash.slice(1);
  if (start in STOPS) go(start, { instant: true }); else cur = target;
  render(cur);
  (async () => {
    let first = 0;
    while (first < 5 && cur > T[first][1]) first++;
    await Promise.all(scenes[first].imgs.map(load));
    const order = [0, 1, 2, 3, 4, 5].sort((a, b) => Math.abs(a - first) - Math.abs(b - first));
    for (const n of order) {
      const w = n < 5 ? wipeAfter[n].map((id) => wipes[id].firstElementChild) : [];
      await Promise.all([...scenes[n].imgs, ...w].map(load));
    }
    document.documentElement.dataset.ready = '1';
  })();
})();
