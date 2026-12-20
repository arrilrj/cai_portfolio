/* Portfolio interactions. Sections: helpers, page basics, scroll effects,
   lightbox (pinch / double-tap / swipe), draggable photos, confetti, tilt. */
(() => {
  'use strict';

  /* ---------- Helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const buzz = ms => navigator.vibrate && navigator.vibrate(ms); // Android only; silently ignored elsewhere

  /* ---------- Page basics: back-to-top, menu, tap feedback ---------- */
  function initPageBasics() {
    const toTop = $('.to-top');
    const toggleTop = () => toTop.classList.toggle('is-visible', scrollY > 400);
    addEventListener('scroll', toggleTop, { passive: true });
    toggleTop();

    const nav = $('.nav');
    const btn = $('.nav__toggle');
    const setMenu = open => {
      nav.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open);
      btn.textContent = open ? 'Close' : 'Menu';
    };
    btn.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
    $$('.nav__links a').forEach(a => a.addEventListener('click', () => setMenu(false)));
    document.addEventListener('click', e => { if (!nav.contains(e.target)) setMenu(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

    // Tiny buzz on touch taps of anything tappable
    document.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' && e.target.closest('a, button, [data-zoom]')) buzz(8);
    });
  }

  /* ---------- Scroll: progress bar, reveal, active nav link ---------- */
  function initScrollEffects() {
    const root = document.documentElement;
    const bar = $('.progress');
    const onScroll = () => {
      const max = root.scrollHeight - innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (!('IntersectionObserver' in window)) return;

    if (!reduceMotion) {
      root.classList.add('js-reveal');
      const items = $$('.heading, .section__lead, .feature, .refs__group, .contents__list li, .details__row');
      const io = new IntersectionObserver((entries, obs) => {
        entries.forEach(e => {
          if (!e.isIntersecting) return;
          e.target.classList.add('is-in');
          obs.unobserve(e.target);
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });
      items.forEach(el => { el.classList.add('reveal'); io.observe(el); });
    }

    const links = $$('.nav__links a');
    const byId = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
    const spy = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        links.forEach(a => a.classList.remove('is-active'));
        const link = byId.get(e.target.id);
        if (link) link.classList.add('is-active');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    byId.forEach((_, id) => { const el = document.getElementById(id); if (el) spy.observe(el); });
  }

  /* ---------- Lightbox: tap to open, pinch / double-tap to zoom, swipe to browse or dismiss ---------- */
  function initLightbox() {
    const box = $('#lightbox');
    const img = $('.lightbox__img', box);
    const cap = $('.lightbox__cap', box);
    const openLink = $('.lightbox__open', box);
    const prev = $('.lightbox__prev', box);
    const next = $('.lightbox__next', box);
    const closeBtn = $('.lightbox__close', box);

    let group = [], index = 0, lastFocus = null;
    const view = { scale: 1, x: 0, y: 0 };
    const pointers = new Map();
    let gesture = null, moved = false, lastTap = { t: 0, x: 0, y: 0 };

    const fullSrc = el => el.src.replace('sz=w1000', 'sz=w2000');
    const captionFor = el => {
      const c = el.closest('figure') && el.closest('figure').querySelector('figcaption');
      return c ? c.textContent : el.alt;
    };

    /* View transform */
    function apply(settle = false) {
      img.classList.toggle('is-settling', settle);
      box.classList.toggle('is-zoomed', view.scale > 1.01);
      img.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    }
    function setView(scale, x, y, settle) {
      view.scale = scale; view.x = x; view.y = y;
      apply(settle);
    }
    function clampPan() {
      const maxX = Math.max(0, (img.offsetWidth * view.scale - innerWidth) / 2);
      const maxY = Math.max(0, (img.offsetHeight * view.scale - innerHeight) / 2);
      view.x = clamp(view.x, -maxX, maxX);
      view.y = clamp(view.y, -maxY, maxY);
    }
    function layoutCenter() {
      const r = img.getBoundingClientRect();
      return { x: r.left + r.width / 2 - view.x, y: r.top + r.height / 2 - view.y };
    }
    /* Zoom while keeping the content under screen point p fixed */
    function zoomAt(p, scale, settle = false) {
      const c = layoutCenter();
      const qx = (p.x - c.x - view.x) / view.scale;
      const qy = (p.y - c.y - view.y) / view.scale;
      view.scale = clamp(scale, 1, 5);
      view.x = p.x - c.x - view.scale * qx;
      view.y = p.y - c.y - view.scale * qy;
      clampPan();
      apply(settle);
    }

    /* Open / close / navigate */
    function show(i) {
      index = (i + group.length) % group.length;
      const el = group[index];
      img.src = fullSrc(el);
      img.alt = el.alt;
      cap.textContent = captionFor(el);
      const link = el.closest('a.preview');
      openLink.hidden = !link;
      if (link) openLink.href = link.href;
      prev.hidden = next.hidden = group.length < 2;
      setView(1, 0, 0, false);
    }
    function open(el) {
      group = $$('.pages img, .preview img', el.closest('.feature'));
      lastFocus = document.activeElement;
      show(group.indexOf(el));
      box.hidden = false;
      document.body.classList.add('lightbox-open');
      requestAnimationFrame(() => box.classList.add('is-open'));
      closeBtn.focus();
    }
    function close() {
      box.classList.remove('is-open');
      document.body.classList.remove('lightbox-open');
      setTimeout(() => { box.hidden = true; img.src = ''; }, 250);
      if (lastFocus) lastFocus.focus();
    }

    /* Triggers */
    $$('.pages img, .preview img').forEach(el => {
      el.setAttribute('data-zoom', '');
      const link = el.closest('.preview');
      if (link && link.tagName === 'A') {
        link.addEventListener('click', e => { e.preventDefault(); open(el); });
      } else if (link) {
        link.addEventListener('click', () => open(el));
        link.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(el); }
        });
      } else {
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.addEventListener('click', () => open(el));
        el.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(el); }
        });
      }
    });

    closeBtn.addEventListener('click', close);
    prev.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', () => show(index + 1));
    box.addEventListener('click', e => {
      const onBackdrop = e.target === box || e.target.classList.contains('lightbox__figure');
      if (onBackdrop && !moved) close();
    });

    document.addEventListener('keydown', e => {
      if (box.hidden) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft' && group.length > 1) show(index - 1);
      if (e.key === 'ArrowRight' && group.length > 1) show(index + 1);
      if (e.key === 'Tab') {
        const f = $$('button:not([hidden]), a:not([hidden])', box);
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });

    /* Touch + mouse gestures */
    const mid = () => {
      const [a, b] = [...pointers.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    const beginSingle = p => { gesture = { type: 'one', sx: p.x, sy: p.y, vx: view.x, vy: view.y }; };

    box.addEventListener('pointerdown', e => {
      if (e.target.closest('button, a')) return;
      if (!pointers.size) moved = false;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) beginSingle(pointers.get(e.pointerId));
      if (pointers.size === 2) gesture = { type: 'pinch', last: mid() };
    });

    box.addEventListener('pointermove', e => {
      if (!pointers.has(e.pointerId) || !gesture) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (gesture.type === 'pinch' && pointers.size === 2) {
        const m = mid();
        zoomAt(gesture.last, view.scale * (m.d / gesture.last.d));
        view.x += m.x - gesture.last.x;
        view.y += m.y - gesture.last.y;
        clampPan(); apply();
        gesture.last = m; moved = true;
        return;
      }
      const dx = e.clientX - gesture.sx, dy = e.clientY - gesture.sy;
      if (Math.hypot(dx, dy) > 8) moved = true;
      if (view.scale > 1.01) { view.x = gesture.vx + dx; view.y = gesture.vy + dy; clampPan(); }
      else { view.x = dx; view.y = dy; } // image follows the finger
      apply();
    });

    function endPointer(e) {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size === 1) { beginSingle([...pointers.values()][0]); return; }
      if (pointers.size > 0) return;

      const { x: dx, y: dy } = view;
      gesture = null;
      if (view.scale <= 1.01) {
        if (moved && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) && group.length > 1) show(index + (dx < 0 ? 1 : -1));
        else if (moved && dy > 110 && dy > Math.abs(dx)) close();
        else setView(1, 0, 0, true);
      }
      if (!moved && e.target === img) {
        const now = Date.now();
        const isDouble = now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
        lastTap = { t: isDouble ? 0 : now, x: e.clientX, y: e.clientY };
        if (isDouble) view.scale > 1.01 ? setView(1, 0, 0, true) : zoomAt({ x: e.clientX, y: e.clientY }, 2.5, true);
      }
    }
    box.addEventListener('pointerup', endPointer);
    box.addEventListener('pointercancel', endPointer);

    box.addEventListener('wheel', e => {
      e.preventDefault();
      zoomAt({ x: e.clientX, y: e.clientY }, view.scale * Math.exp(-e.deltaY * 0.002));
    }, { passive: false });
  }

  /* ---------- Draggable photos: grab with a finger (hold briefly) or mouse ---------- */
  function initDraggablePhotos() {
    const HOLD_MS = 180;      // touch: hold this long to pick up, so normal swipes still scroll the page
    const area = $('.details');
    let topLayer = 5;

    $$('.snap').forEach(snap => {
      let pos = { x: 0, y: 0 }, start = null, timer = 0, dragging = false, bounds = null, base = null;

      const pickUp = () => {
        dragging = true;
        snap.style.zIndex = ++topLayer;
        snap.classList.add('is-dragging');
        area.classList.add('has-dragged');
        buzz(15);
      };
      const drop = () => {
        clearTimeout(timer);
        dragging = false;
        snap.classList.remove('is-dragging');
      };

      snap.draggable = false;
      $('img', snap).draggable = false;
      snap.addEventListener('contextmenu', e => e.preventDefault());
      // Once picked up, stop the browser from scrolling the page under the finger
      snap.addEventListener('touchmove', e => { if (dragging) e.preventDefault(); }, { passive: false });

      snap.addEventListener('pointerdown', e => {
        snap.setPointerCapture(e.pointerId);
        start = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y, t: Date.now() };
        base = snap.getBoundingClientRect();
        bounds = area.getBoundingClientRect();
        if (e.pointerType === 'mouse') pickUp();
        else timer = setTimeout(pickUp, HOLD_MS);
      });

      snap.addEventListener('pointermove', e => {
        if (!start) return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (!dragging) {
          if (Math.hypot(dx, dy) > 10) clearTimeout(timer); // it's a scroll, not a drag
          return;
        }
        pos.x = start.px + clamp(dx, bounds.left - base.left, bounds.right - base.right);
        pos.y = start.py + clamp(dy, bounds.top - base.top, bounds.bottom - base.bottom);
        snap.style.translate = `${pos.x}px ${pos.y}px`;
      });

      const release = e => {
        if (!start) return;
        const wasTap = !dragging && Date.now() - start.t < HOLD_MS && e.type === 'pointerup';
        start = null;
        drop();
        if (wasTap) wiggle(snap);
      };
      snap.addEventListener('pointerup', release);
      snap.addEventListener('pointercancel', release);
    });

    // Rotating the device changes the layout, so put the photos back
    addEventListener('orientationchange', () => $$('.snap').forEach(s => { s.style.translate = ''; }));
  }

  function wiggle(el) {
    el.classList.remove('is-wiggling');
    void el.offsetWidth; // restart the animation
    el.classList.add('is-wiggling');
    el.addEventListener('animationend', () => el.classList.remove('is-wiggling'), { once: true });
  }

  /* ---------- Confetti ---------- */
  const COLORS = ['#ffdf00', '#800000', '#2f6fe0', '#ffffff'];
  const MAX_PIECES = 120;

  function confetti(x, y, count = 28) {
    if (reduceMotion) return;
    const room = MAX_PIECES - $$('.confetti').length;
    for (let i = 0; i < Math.min(count, room); i++) {
      const piece = document.createElement('i');
      piece.className = 'confetti' + (i % 3 === 0 ? ' confetti--star' : '');
      piece.style.background = COLORS[i % COLORS.length];
      document.body.append(piece);

      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.2;
      const speed = 160 + Math.random() * 260;
      const vx = Math.cos(angle) * speed, vy = Math.sin(angle) * speed;
      const spin = (Math.random() - 0.5) * 900;
      const frames = Array.from({ length: 9 }, (_, k) => {
        const t = k / 8;
        return {
          offset: t,
          opacity: t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3,
          transform: `translate(${x + vx * t}px, ${y + vy * t + 520 * t * t}px) rotate(${spin * t}deg)`
        };
      });
      piece.animate(frames, { duration: 1100 + Math.random() * 500, easing: 'linear' }).onfinish = () => piece.remove();
    }
  }

  const centerOf = el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  /* ---------- Hero: tap the title, tilt the phone ---------- */
  function initHero() {
    const hero = $('.hero');
    const title = $('.hero__title');
    const hint = $('.hero__hint');
    let tiltOn = false;

    function celebrate(e) {
      const p = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : centerOf(title);
      confetti(p.x, p.y, 36);
      buzz([12, 40, 12]);
      wiggle(title);
      hero.classList.add('is-played');
      enableTilt();
    }
    title.addEventListener('click', celebrate);
    hint.addEventListener('click', celebrate);

    /* Tilt: gyroscope on phones/tablets, pointer position on desktop */
    const setTilt = (x, y) => {
      hero.style.setProperty('--tilt-x', clamp(x, -1, 1).toFixed(3));
      hero.style.setProperty('--tilt-y', clamp(y, -1, 1).toFixed(3));
    };
    async function enableTilt() {
      if (tiltOn || reduceMotion || !('DeviceOrientationEvent' in window)) return;
      tiltOn = true;
      // iOS asks for permission, and only after a tap
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        try { if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') return; }
        catch { return; }
      }
      addEventListener('deviceorientation', e => {
        if (e.gamma == null) return;
        setTilt(e.gamma / 30, (e.beta - 45) / 30);
      }, { passive: true });
    }
    if (matchMedia('(hover: hover)').matches && !reduceMotion) {
      hero.addEventListener('pointermove', e => {
        const r = hero.getBoundingClientRect();
        setTilt(((e.clientX - r.left) / r.width - 0.5) * 2, ((e.clientY - r.top) / r.height - 0.5) * 2);
      });
    }
    // Android needs no permission, so start listening right away on touch devices
    if (matchMedia('(hover: none)').matches && typeof DeviceOrientationEvent !== 'undefined'
        && typeof DeviceOrientationEvent.requestPermission !== 'function') enableTilt();
  }

  /* ---------- Footer envelope ---------- */
  function initEnvelope() {
    const env = $('.envelope');
    const toggle = () => {
      const open = env.classList.toggle('is-open');
      env.setAttribute('aria-expanded', open);
      if (open) { const p = centerOf(env); confetti(p.x, p.y - 30, 30); buzz(20); }
    };
    env.addEventListener('click', toggle);
    env.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });
  }

  /* ---------- Intro screen: tap, click or swipe up to enter ---------- */
  function initIntro() {
    const intro = $('#intro');
    const enter = $('.intro__enter', intro);
    let seen = false;
    try { seen = sessionStorage.getItem('introSeen') === '1'; } catch { /* storage blocked: just show it */ }
    if (seen || location.hash) { intro.remove(); return; } // skip on return visits and deep links

    document.body.classList.add('intro-open');
    enter.focus({ preventScroll: true });

    let start = null, leaving = false;
    function leave() {
      if (leaving) return;
      leaving = true;
      try { sessionStorage.setItem('introSeen', '1'); } catch { /* ignore */ }
      const p = centerOf(enter);
      confetti(p.x, p.y, 40);
      buzz([12, 40, 12]);
      intro.classList.add('is-leaving');
      document.body.classList.remove('intro-open');
      setTimeout(() => intro.remove(), reduceMotion ? 0 : 900);
    }

    intro.addEventListener('pointerdown', e => { start = { x: e.clientX, y: e.clientY }; });
    intro.addEventListener('pointerup', e => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      start = null;
      if (Math.hypot(dx, dy) < 12 || dy < -70) leave(); // tap or swipe up
    });
    intro.addEventListener('keydown', e => { if (e.key === 'Escape') leave(); });
    enter.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); leave(); } });
  }

  /* ---------- Start ---------- */
  initIntro();
  initPageBasics();
  initScrollEffects();
  initLightbox();
  initDraggablePhotos();
  initHero();
  initEnvelope();
})();
