/* ==========================================================================
   TECH DEFENDERS OS — MERCIO MOTION ENGINE
   Zero-dependency WAAPI + rAF + View Transition physics matching Mercio.
   Respects prefers-reduced-motion automatically.
   ========================================================================== */
'use strict';

(function () {
  const EASE_EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)';
  const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const EASE_SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
  const EASE_SOFT_SPRING = 'cubic-bezier(0.34, 1.35, 0.64, 1)';
  const EASE_THEME = 'cubic-bezier(0.65, 0, 0.35, 1)';

  let activeTooltip = null;
  let lastClickOrigin = null;

  document.addEventListener('pointerdown', (e) => {
    lastClickOrigin = { x: e.clientX, y: e.clientY };
  }, { passive: true });

  function isReduced() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function safeAnimate(el, keyframes, opts) {
    if (!el || typeof el.animate !== 'function' || isReduced()) return null;
    try {
      return el.animate(keyframes, { fill: 'backwards', ...opts });
    } catch (_) {
      return null;
    }
  }

  /* ---------------- Theme Switch (Circular View Transition) ---------------- */
  function animateThemeSwitch(btn, applyFn) {
    const icon = btn ? btn.querySelector('svg') : null;
    if (icon && !isReduced()) {
      safeAnimate(icon, [
        { transform: 'rotate(0deg) scale(1)', opacity: 1 },
        { transform: 'rotate(-90deg) scale(0.65)', opacity: 0.3, offset: 0.45 },
        { transform: 'rotate(0deg) scale(1)', opacity: 1 }
      ], { duration: 480, easing: EASE_OUT });
    }

    if (typeof document.startViewTransition !== 'function' || isReduced()) {
      applyFn();
      return;
    }

    const rect = btn ? btn.getBoundingClientRect() : { left: window.innerWidth - 60, top: 42, width: 0, height: 0 };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));

    const transition = document.startViewTransition(() => {
      applyFn();
    });

    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${cx}px ${cy}px)`,
            `circle(${Math.ceil(maxR)}px at ${cx}px ${cy}px)`
          ]
        },
        {
          duration: 950,
          easing: EASE_THEME,
          pseudoElement: '::view-transition-new(root)'
        }
      );
    }).catch(() => {});
  }

  /* ---------------- Rail Collapse / Expand & Tooltips ---------------- */
  function animateRailToggle(isCollapsed) {
    if (isReduced()) return;
    if (!isCollapsed) {
      const labels = document.querySelectorAll('.rail .rail__label, .rail .rail__brand-copy, .rail .rail__user-meta');
      labels.forEach((el, idx) => {
        safeAnimate(el, [
          { opacity: 0, transform: 'translateX(-8px)' },
          { opacity: 1, transform: 'translateX(0)' }
        ], { duration: 380, delay: Math.min(idx * 14, 180), easing: EASE_EXPO });
      });
    }
    const scroll = document.querySelector('.scroll');
    if (scroll) {
      safeAnimate(scroll, [
        { transform: `translateX(${isCollapsed ? 10 : -10}px)` },
        { transform: 'translateX(0)' }
      ], { duration: 440, easing: EASE_EXPO });
    }
    setTimeout(() => syncRailPill(false), 60);
    setTimeout(() => syncTabsLine(false), 260);
  }

  function bindRailTooltips() {
    const rail = document.getElementById('sidebar');
    if (!rail || rail.dataset.tipsBound) return;
    rail.dataset.tipsBound = '1';

    const removeTip = () => {
      if (activeTooltip) {
        activeTooltip.remove();
        activeTooltip = null;
      }
    };

    rail.addEventListener('pointerover', (e) => {
      const shell = document.getElementById('app-shell');
      if (!shell || !shell.classList.contains('collapsed')) return;
      const item = e.target.closest('.rail__it');
      if (!item) return;
      const label = item.getAttribute('data-label') || item.getAttribute('title');
      if (!label) return;
      removeTip();
      const tip = document.createElement('div');
      tip.className = 'rail-tooltip';
      tip.textContent = label;
      document.body.appendChild(tip);
      const r = item.getBoundingClientRect();
      tip.style.left = `${Math.round(r.right + 12)}px`;
      tip.style.top = `${Math.round(r.top + (r.height - tip.offsetHeight) / 2)}px`;
      activeTooltip = tip;
      safeAnimate(tip, [
        { opacity: 0, transform: 'translateX(-6px)' },
        { opacity: 1, transform: 'translateX(0)' }
      ], { duration: 220, easing: EASE_OUT });
    });

    rail.addEventListener('pointerout', (e) => {
      if (!e.target.closest('.rail__it')) return;
      const related = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('.rail__it') : null;
      if (!related) removeTip();
    });
    rail.addEventListener('click', removeTip);
  }

  /* ---------------- Sliding Indicators (.rail__pill & .tabs__line) ---------------- */
  let prevRailTop = null;

  function syncRailPill(animate = true) {
    const nav = document.querySelector('.rail__nav');
    const pill = document.querySelector('.rail__pill');
    const active = document.querySelector('.rail__it.active');
    if (!nav || !pill || !active) {
      if (pill) pill.style.opacity = '0';
      return;
    }
    const targetTop = active.offsetTop;
    const targetHeight = active.offsetHeight;
    pill.style.opacity = '1';
    pill.style.height = `${targetHeight}px`;

    if (animate && !isReduced() && prevRailTop !== null && prevRailTop !== targetTop) {
      const fromTop = prevRailTop;
      pill.style.top = `${targetTop}px`;
      safeAnimate(pill, [
        { transform: `translateY(${fromTop - targetTop}px) scaleY(0.94)` },
        { transform: 'translateY(0) scaleY(1)' }
      ], { duration: 420, easing: EASE_EXPO });
    } else {
      pill.style.top = `${targetTop}px`;
    }
    prevRailTop = targetTop;
  }

  let prevTabRect = null;

  function syncTabsLine(animate = true) {
    const bar = document.querySelector('.workspace-tabs, .tabs');
    if (!bar) return;
    let line = bar.querySelector('.tabs__line');
    const active = bar.querySelector('.workspace-tab.active, .tab.active');
    if (!active) {
      if (line) line.style.opacity = '0';
      return;
    }
    if (!line) {
      line = document.createElement('span');
      line.className = 'tabs__line';
      bar.appendChild(line);
    }
    const left = active.offsetLeft;
    const width = active.offsetWidth;
    line.style.opacity = '1';

    if (animate && !isReduced() && prevTabRect && prevTabRect.width > 0) {
      const dx = prevTabRect.left - left;
      const sx = prevTabRect.width / Math.max(width, 1);
      line.style.transformOrigin = 'left center';
      line.style.left = `${left}px`;
      line.style.width = `${width}px`;
      safeAnimate(line, [
        { transform: `translateX(${dx}px) scaleX(${sx})` },
        { transform: 'translateX(0) scaleX(1)' }
      ], { duration: 420, easing: EASE_EXPO });
    } else {
      line.style.left = `${left}px`;
      line.style.width = `${width}px`;
    }
    prevTabRect = { left, width };
  }

  /* ---------------- KPI Count-Up Animation ---------------- */
  function animateNumber(el) {
    if (isReduced() || el.dataset.counted === '1') return;
    const raw = (el.textContent || '').trim();
    if (!raw) return;
    const match = raw.match(/^([^\d\-+]*)([-+]?[\d,]+(?:\.\d+)?)(.*)$/);
    if (!match) return;
    const [, prefix, numStr, suffix] = match;
    const target = parseFloat(numStr.replace(/,/g, ''));
    if (!Number.isFinite(target) || target === 0) return;

    el.dataset.counted = '1';
    const decimals = (numStr.split('.')[1] || '').length;
    const hasComma = numStr.includes(',');
    const duration = 950;
    const start = performance.now();

    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = target * eased;
      let formatted = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toString();
      if (hasComma) {
        const parts = formatted.split('.');
        parts[0] = Number(parts[0]).toLocaleString('en-IN');
        formatted = parts.join('.');
      }
      el.textContent = `${prefix}${formatted}${suffix}`;
      if (t < 1) requestAnimationFrame(frame);
      else el.textContent = raw;
    }
    requestAnimationFrame(frame);
  }

  /* ---------------- Page Entrance & Charts ---------------- */
  function animatePageEntrance(root) {
    if (!root) return;
    syncRailPill(true);
    syncTabsLine(true);

    if (isReduced()) return;

    // 1. Page header stagger
    const headItems = root.querySelectorAll('.phead, .page-head, .workspace-header');
    headItems.forEach((el) => {
      safeAnimate(el, [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 460, easing: EASE_EXPO });
    });

    // 2. Crisp Mercio card entrance (never leaves cards dim mid-fade)
    const cards = root.querySelectorAll('.mercio-kpi-card, .kpi, .card, .command-panel, .kan-col, .workspace-app-card, .data-table-shell');
    cards.forEach((card, i) => {
      if (i > 18) return;
      card.style.transformOrigin = '50% 0%';
      safeAnimate(card, [
        { opacity: 0.45, transform: 'perspective(1100px) translateY(14px) scale(0.985) rotateX(3deg)' },
        { opacity: 1, transform: 'perspective(1100px) translateY(0) scale(1) rotateX(0deg)' }
      ], { duration: 420, delay: Math.min(i * 22, 110), easing: EASE_EXPO });
    });

    // 3. KPI number count-ups
    root.querySelectorAll('.mercio-kpi-val, .k-value, .workspace-kpi > strong').forEach(animateNumber);

    // 4. Bar charts (scaleY from bottom)
    root.querySelectorAll('.mercio-bar-pill, .chart-bar i').forEach((bar, i) => {
      safeAnimate(bar, [
        { transform: 'scaleY(0)', opacity: 0.4 },
        { transform: 'scaleY(1)', opacity: 1 }
      ], { duration: 860, delay: 120 + i * 55, easing: EASE_EXPO });
    });

    // 5. Funnel horizontal bars (scaleX from left)
    root.querySelectorAll('.funnel-line i b').forEach((bar, i) => {
      safeAnimate(bar, [
        { transform: 'scaleX(0)' },
        { transform: 'scaleX(1)' }
      ], { duration: 860, delay: 140 + i * 65, easing: EASE_EXPO });
    });
  }

  /* ---------------- Popovers, Modals, Drawers & Bell ---------------- */
  function animatePopoverOpen(el) {
    if (!el || isReduced()) return;
    safeAnimate(el, [
      { opacity: 0, transform: 'scale(0.92) translateY(-6px)' },
      { opacity: 1, transform: 'scale(1) translateY(0)' }
    ], { duration: 360, easing: EASE_SPRING });

    const rows = el.querySelectorAll('.dd-item, .user-menu-item, .search-item');
    rows.forEach((row, i) => {
      if (i > 8) return;
      safeAnimate(row, [
        { opacity: 0, transform: 'translateY(5px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 280, delay: 40 + i * 28, easing: EASE_OUT });
    });
  }

  function animateModalOpen(backdrop, modal) {
    if (isReduced()) return;
    safeAnimate(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: EASE_OUT });
    if (modal && lastClickOrigin) {
      const r = modal.getBoundingClientRect();
      if (r.width > 0) {
        const ox = Math.max(0, Math.min(r.width, lastClickOrigin.x - r.left));
        const oy = Math.max(0, Math.min(r.height, lastClickOrigin.y - r.top));
        modal.style.transformOrigin = `${ox}px ${oy}px`;
      }
    }
    safeAnimate(modal, [
      { opacity: 0, transform: 'scale(0.88)' },
      { opacity: 1, transform: 'scale(1)' }
    ], { duration: 420, easing: EASE_SOFT_SPRING });
  }

  function animateModalClose(backdrop, modal, done) {
    if (isReduced()) { done(); return; }
    safeAnimate(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in' });
    const anim = safeAnimate(modal, [
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(0.94)' }
    ], { duration: 180, easing: 'ease-in' });
    if (anim) anim.finished.then(done).catch(done);
    else done();
  }

  function animateDrawerOpen(backdrop, drawer) {
    if (isReduced()) return;
    safeAnimate(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: EASE_OUT });
    safeAnimate(drawer, [
      { transform: 'translateX(104%)' },
      { transform: 'translateX(0)' }
    ], { duration: 580, easing: EASE_EXPO });
    const children = drawer ? drawer.querySelectorAll('.drawer-body > *') : [];
    children.forEach((child, i) => {
      if (i > 12) return;
      safeAnimate(child, [
        { opacity: 0, transform: 'translateY(14px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 480, delay: 110 + i * 38, easing: EASE_OUT });
    });
  }

  function animateDrawerClose(backdrop, drawer, done) {
    if (isReduced()) { done(); return; }
    safeAnimate(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-in' });
    const anim = safeAnimate(drawer, [
      { transform: 'translateX(0)' },
      { transform: 'translateX(104%)' }
    ], { duration: 310, easing: 'cubic-bezier(0.55, 0, 1, 0.45)' });
    if (anim) anim.finished.then(done).catch(done);
    else done();
  }

  function ringBell(btn) {
    if (!btn || isReduced()) return;
    const svg = btn.querySelector('svg');
    if (svg) {
      safeAnimate(svg, [
        { transform: 'rotate(0deg)' },
        { transform: 'rotate(16deg)', offset: 0.2 },
        { transform: 'rotate(-13deg)', offset: 0.42 },
        { transform: 'rotate(9deg)', offset: 0.64 },
        { transform: 'rotate(-4deg)', offset: 0.82 },
        { transform: 'rotate(0deg)' }
      ], { duration: 760, easing: 'ease-out', transformOrigin: '50% 15%' });
    }
    const badge = btn.querySelector('.notif-count-badge');
    if (badge) {
      safeAnimate(badge, [
        { transform: 'scale(0.6)' },
        { transform: 'scale(1)' }
      ], { duration: 520, easing: EASE_SPRING });
    }
  }

  function shakeError(el) {
    if (!el || isReduced()) return;
    safeAnimate(el, [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-8px)', offset: 0.2 },
      { transform: 'translateX(7px)', offset: 0.4 },
      { transform: 'translateX(-5px)', offset: 0.6 },
      { transform: 'translateX(3px)', offset: 0.8 },
      { transform: 'translateX(0)' }
    ], { duration: 420, easing: 'ease-out' });
  }

  window.MercioMotion = {
    animateThemeSwitch,
    animateRailToggle,
    bindRailTooltips,
    syncRailPill,
    syncTabsLine,
    animatePageEntrance,
    animatePopoverOpen,
    animateModalOpen,
    animateModalClose,
    animateDrawerOpen,
    animateDrawerClose,
    ringBell,
    shakeError
  };
})();
