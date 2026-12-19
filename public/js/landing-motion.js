(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  /* ---------------- Gallery image swap reveal ---------------- */
  const galleryImage = document.getElementById('galleryMainImage');
  if (galleryImage && 'MutationObserver' in window) {
    const swapObserver = new MutationObserver(() => {
      if (reduceMotion) return;
      galleryImage.classList.remove('is-swapping');
      void galleryImage.offsetWidth;
      galleryImage.classList.add('is-swapping');
    });
    swapObserver.observe(galleryImage, { attributes: true, attributeFilter: ['src'] });
    galleryImage.addEventListener('animationend', (e) => {
      if (e.animationName === 'gallerySwap') galleryImage.classList.remove('is-swapping');
    });
  }

  /* ---------------- Image reveal gating ----------------
     The clip-path reveal is applied only after the image has loaded; running it
     on a lazy image keeps it hidden from the lazy-load intersection check. */
  document.querySelectorAll('.panel-frame img, .gallery-viewport img').forEach((img) => {
    const mark = () => img.classList.add('is-revealed');
    if (img.complete && img.naturalWidth > 0) mark();
    else {
      img.addEventListener('load', mark, { once: true });
      img.addEventListener('error', mark, { once: true });
    }
  });

  if (reduceMotion) return;

  /* ---------------- 3D tilt on product screenshot cards ---------------- */
  const tiltTargets = Array.from(document.querySelectorAll(
    '.gallery-main-frame, .panel-frame, .automation-frame, .security-frame'
  ));
  const canTilt = () => finePointer && window.innerWidth > 1040;

  function bindTilt(el) {
    if (el.dataset.glassTilt === 'off') return;
    el.setAttribute('data-glass-tilt', '');
    let raf = 0;
    let lastEvent = null;

    const apply = () => {
      raf = 0;
      if (!lastEvent) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = clamp((lastEvent.clientX - rect.left) / rect.width - 0.5, -0.5, 0.5);
      const ny = clamp((lastEvent.clientY - rect.top) / rect.height - 0.5, -0.5, 0.5);
      el.style.setProperty('--tilt-x', `${(-ny * 3.4).toFixed(2)}deg`);
      el.style.setProperty('--tilt-y', `${(nx * 4).toFixed(2)}deg`);
    };

    el.addEventListener('pointerenter', (e) => {
      if (!canTilt() || e.pointerType === 'touch') return;
      el.classList.add('is-tilting');
    });
    el.addEventListener('pointermove', (e) => {
      if (!canTilt() || e.pointerType === 'touch') return;
      lastEvent = e;
      if (!raf) raf = requestAnimationFrame(apply);
    });
    const reset = () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      lastEvent = null;
      el.classList.remove('is-tilting');
      el.style.removeProperty('--tilt-x');
      el.style.removeProperty('--tilt-y');
    };
    el.addEventListener('pointerleave', reset);
    el.addEventListener('pointercancel', reset);
  }
  tiltTargets.forEach(bindTilt);

  /* ---------------- Hero mouse light, 3D perspective and float parallax ---------------- */
  const hero = document.querySelector('.hero');
  const heroFrame = document.getElementById('heroFrame');
  const heroBase = { ry: -4, rx: 1.6 };
  if (hero && heroFrame && finePointer) {
    const floatA = hero.querySelector('.float-a');
    const floatB = hero.querySelector('.float-b');
    let pending = null;
    let raf = 0;

    const applyHero = () => {
      raf = 0;
      if (!pending) return;
      const { clientX, clientY } = pending;
      pending = null;
      if (window.innerWidth <= 1040) return;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = clamp((clientX - rect.left) / rect.width, 0, 1);
      const py = clamp((clientY - rect.top) / rect.height, 0, 1);
      const nx = px - 0.5;
      const ny = py - 0.5;

      hero.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
      hero.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);

      heroFrame.style.setProperty('--hero-ry', `${(heroBase.ry + nx * 5.6).toFixed(2)}deg`);
      heroFrame.style.setProperty('--hero-rx', `${(heroBase.rx - ny * 4.2).toFixed(2)}deg`);

      if (floatA) floatA.style.setProperty('--fx', `${(nx * -16).toFixed(1)}px`), floatA.style.setProperty('--fy', `${(ny * -10).toFixed(1)}px`);
      if (floatB) floatB.style.setProperty('--fx', `${(nx * 18).toFixed(1)}px`), floatB.style.setProperty('--fy', `${(ny * 12).toFixed(1)}px`);
    };

    hero.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      pending = e;
      if (!raf) raf = requestAnimationFrame(applyHero);
    }, { passive: true });

    const resetHero = () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      pending = null;
      heroFrame.style.setProperty('--hero-ry', `${heroBase.ry}deg`);
      heroFrame.style.setProperty('--hero-rx', `${heroBase.rx}deg`);
      hero.style.removeProperty('--mx');
      hero.style.removeProperty('--my');
      [floatA, floatB].forEach((el) => {
        if (!el) return;
        el.style.removeProperty('--fx');
        el.style.removeProperty('--fy');
      });
    };
    hero.addEventListener('pointerleave', resetHero);
    hero.addEventListener('pointercancel', resetHero);
    window.addEventListener('blur', resetHero);
  }

  /* ---------------- Scroll parallax for hero orbit rings ---------------- */
  const orbitOne = document.querySelector('.orbit-one');
  const orbitTwo = document.querySelector('.orbit-two');
  if (hero && (orbitOne || orbitTwo)) {
    let ticking = false;
    const updateParallax = () => {
      ticking = false;
      if (window.innerWidth <= 1040) {
        if (orbitOne) orbitOne.style.removeProperty('--par-orbit-1');
        if (orbitTwo) {
          orbitTwo.style.removeProperty('--par-orbit-2');
          orbitTwo.style.removeProperty('--par-orbit-r');
        }
        return;
      }
      const rect = hero.getBoundingClientRect();
      if (rect.bottom < -80 || rect.top > window.innerHeight + 80) return;
      const progress = clamp(1 - rect.top / Math.max(1, rect.height), 0, 1.2);
      if (orbitOne) orbitOne.style.setProperty('--par-orbit-1', `${(-progress * 54).toFixed(1)}px`);
      if (orbitTwo) {
        orbitTwo.style.setProperty('--par-orbit-2', `${(progress * 72).toFixed(1)}px`);
        orbitTwo.style.setProperty('--par-orbit-r', `${(progress * 34).toFixed(1)}deg`);
      }
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateParallax);
      }
    }, { passive: true });
    window.addEventListener('resize', updateParallax);
    updateParallax();
  }
})();
