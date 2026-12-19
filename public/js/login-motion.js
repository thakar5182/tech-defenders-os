(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (reduceMotion) return;

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const body = document.body;

  /* ---------------- Ambient mouse-follow light ---------------- */
  let lightRaf = 0;
  let lightEvent = null;
  const applyLight = () => {
    lightRaf = 0;
    if (!lightEvent) return;
    const px = clamp(lightEvent.clientX / window.innerWidth, 0, 1);
    const py = clamp(lightEvent.clientY / window.innerHeight, 0, 1);
    body.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    body.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
  };
  if (finePointer) {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      lightEvent = e;
      if (!lightRaf) lightRaf = requestAnimationFrame(applyLight);
    }, { passive: true });
  }

  /* ---------------- Login card pointer highlight ---------------- */
  const card = document.querySelector('.login-card');
  if (card && finePointer) {
    let cardRaf = 0;
    let cardEvent = null;
    const applyCard = () => {
      cardRaf = 0;
      if (!cardEvent) return;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = clamp((cardEvent.clientX - rect.left) / rect.width, 0, 1);
      const py = clamp((cardEvent.clientY - rect.top) / rect.height, 0, 1);
      card.style.setProperty('--lmx', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--lmy', `${(py * 100).toFixed(1)}%`);
    };
    card.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      cardEvent = e;
      if (!cardRaf) cardRaf = requestAnimationFrame(applyCard);
    }, { passive: true });
    card.addEventListener('pointerleave', () => {
      if (cardRaf) { cancelAnimationFrame(cardRaf); cardRaf = 0; }
      cardEvent = null;
      card.style.removeProperty('--lmx');
      card.style.removeProperty('--lmy');
    });
  }

  /* ---------------- Showcase preview tilt + float parallax ---------------- */
  const showcase = document.querySelector('.login-showcase');
  const preview = document.querySelector('.showcase-preview');
  const canTilt = () => finePointer && window.innerWidth > 940;

  if (showcase && preview) {
    const floatOne = showcase.querySelector('.float-one');
    const floatTwo = showcase.querySelector('.float-two');
    let raf = 0;
    let pending = null;

    const resetPreview = () => {
      pending = null;
      ['--pv-ry', '--pv-rx', '--pv-rz'].forEach((p) => preview.style.removeProperty(p));
      [floatOne, floatTwo].forEach((el) => {
        if (!el) return;
        el.style.removeProperty('--fx');
        el.style.removeProperty('--fy');
      });
    };

    const applyPreview = () => {
      raf = 0;
      if (!pending) return;
      const { clientX, clientY } = pending;
      pending = null;
      if (!canTilt()) return;
      const rect = preview.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = clamp((clientX - rect.left) / rect.width - 0.5, -0.5, 0.5);
      const ny = clamp((clientY - rect.top) / rect.height - 0.5, -0.5, 0.5);
      preview.style.setProperty('--pv-ry', `${(-3.4 + nx * 8).toFixed(2)}deg`);
      preview.style.setProperty('--pv-rx', `${(1.6 - ny * 5.4).toFixed(2)}deg`);
      preview.style.setProperty('--pv-rz', `${(-0.7 + nx * 1.4).toFixed(2)}deg`);
      if (floatOne) {
        floatOne.style.setProperty('--fx', `${(nx * -14).toFixed(1)}px`);
        floatOne.style.setProperty('--fy', `${(ny * -10).toFixed(1)}px`);
      }
      if (floatTwo) {
        floatTwo.style.setProperty('--fx', `${(nx * 16).toFixed(1)}px`);
        floatTwo.style.setProperty('--fy', `${(ny * 12).toFixed(1)}px`);
      }
    };

    showcase.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !canTilt()) return;
      pending = e;
      if (!raf) raf = requestAnimationFrame(applyPreview);
    }, { passive: true });
    showcase.addEventListener('pointerleave', () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      resetPreview();
    });
    showcase.addEventListener('pointercancel', () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      resetPreview();
    });
  }
})();
