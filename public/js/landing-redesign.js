(() => {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const header = $('#siteHeader');
  const progress = $('#scrollProgress');
  const heroFrame = $('#heroFrame');

  /* ---------------- Header state, scroll progress, subtle hero parallax ---------------- */
  function applyParallax(y) {
    if (!heroFrame) return;
    if (reduceMotion || window.innerWidth <= 1040) {
      heroFrame.style.removeProperty('--hero-shift');
      return;
    }
    const offset = Math.max(-1, Math.min(1, y / 650));
    heroFrame.style.setProperty('--hero-shift', `${(offset * 12).toFixed(2)}px`);
  }

  let ticking = false;
  function updateScroll() {
    const y = window.scrollY || window.pageYOffset || 0;
    if (header) header.classList.toggle('is-scrolled', y > 12);
    if (progress) {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      progress.style.transform = `scaleX(${ratio})`;
    }
    applyParallax(y);
    ticking = false;
  }
  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateScroll);
    }
  }, { passive: true });
  window.addEventListener('resize', () => applyParallax(window.scrollY || 0));

  /* ---------------- Mobile navigation ---------------- */
  const menuBtn = $('#menuBtn');
  const mobileMenu = $('#mobileMenu');
  if (menuBtn && mobileMenu) {
    const setMenu = (open) => {
      document.body.classList.toggle('menu-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    };
    menuBtn.addEventListener('click', () => {
      setMenu(!document.body.classList.contains('menu-open'));
    });
    $$('a', mobileMenu).forEach((link) => {
      link.addEventListener('click', () => setMenu(false));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.classList.contains('menu-open')) {
        setMenu(false);
        menuBtn.focus();
      }
    });
    document.addEventListener('click', (e) => {
      if (document.body.classList.contains('menu-open') && header && !header.contains(e.target)) {
        setMenu(false);
      }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1000) setMenu(false);
    });
  }

  /* ---------------- Scroll reveal ---------------- */
  const revealEls = $$('[data-reveal]');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  } else {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' });
    revealEls.forEach((el) => revealObserver.observe(el));
  }

  /* ---------------- Active nav link tracking ---------------- */
  const navLinks = $$('.primary-nav .nav-link');
  const navSections = navLinks
    .map((link) => document.getElementById(link.dataset.nav))
    .filter(Boolean);
  if (navSections.length && 'IntersectionObserver' in window) {
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          navLinks.forEach((link) => link.classList.toggle('is-active', link.dataset.nav === id));
        }
      });
    }, { rootMargin: '-42% 0px -52% 0px', threshold: 0 });
    navSections.forEach((section) => spy.observe(section));
  }

  /* ---------------- Count-up stats (demo snapshot) ---------------- */
  const counters = $$('[data-count]');
  if (counters.length) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      counters.forEach((el) => { el.textContent = el.dataset.count; });
    } else {
      counters.forEach((el) => { el.textContent = '0'; });
      const countObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          countObserver.unobserve(el);
          const target = Number(el.dataset.count);
          if (!Number.isFinite(target)) { el.textContent = String(el.dataset.count); return; }
          const duration = 1100;
          const start = performance.now();
          const tick = (now) => {
            const p = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            el.textContent = String(Math.round(target * eased));
            if (p < 1) requestAnimationFrame(tick);
            else el.textContent = String(target);
          };
          requestAnimationFrame(tick);
        });
      }, { threshold: 0.5 });
      counters.forEach((el) => countObserver.observe(el));
    }
  }

  /* ---------------- Feature explorer tabs ---------------- */
  const tabs = $$('[data-feature-tab]');
  const panels = $$('[data-feature-panel]');
  function activateFeature(id, focusTab = false) {
    const tab = tabs.find((t) => t.dataset.featureTab === id);
    if (!tab) return;
    tabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
      t.tabIndex = active ? 0 : -1;
    });
    panels.forEach((panel) => {
      const active = panel.dataset.featurePanel === id;
      panel.classList.toggle('is-active', active);
      if (active) panel.removeAttribute('hidden');
      else panel.setAttribute('hidden', '');
    });
    if (focusTab) tab.focus();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateFeature(tab.dataset.featureTab));
    tab.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next !== null) {
        e.preventDefault();
        activateFeature(tabs[next].dataset.featureTab, true);
      }
    });
  });
  $$('[data-feature-link]').forEach((link) => {
    link.addEventListener('click', () => activateFeature(link.dataset.featureLink));
  });

  /* ---------------- Product gallery + lightbox ---------------- */
  const GALLERY = [
    {
      src: '/assets/showcase/dashboard.jpg',
      url: 'workspace / dashboard',
      title: 'Dashboard overview',
      caption: 'Receivables, collected revenue, open pipeline, sales momentum and lead funnel in one live view.'
    },
    {
      src: '/assets/showcase/crm-deals.jpg',
      url: 'workspace / crm / deals',
      title: 'CRM deals pipeline',
      caption: 'Visual pipeline stages from New to Won and Lost, with deal values, owners and expected close dates.'
    },
    {
      src: '/assets/showcase/sales-invoices.jpg',
      url: 'workspace / sales / gst-invoices',
      title: 'GST invoices',
      caption: 'Invoice list with balances, due dates, statuses, e-invoice actions and print or PDF output.'
    },
    {
      src: '/assets/showcase/finance-pnl.jpg',
      url: 'workspace / finance / profit-and-loss',
      title: 'Profit & Loss',
      caption: 'Income, expenses and net profit by account, computed from posted transactions.'
    },
    {
      src: '/assets/showcase/inventory-products.jpg',
      url: 'workspace / inventory / products',
      title: 'Inventory & products',
      caption: 'Products and services with SKU, pricing, stock levels, reorder rules and AMC status.'
    },
    {
      src: '/assets/showcase/projects.jpg',
      url: 'workspace / projects / board',
      title: 'Projects & work orders',
      caption: 'Portfolio overview with active projects, budgets, open tasks and project rows.'
    },
    {
      src: '/assets/showcase/hr-payroll.jpg',
      url: 'workspace / hr / payroll',
      title: 'HR payroll & payslips',
      caption: 'Published payroll run with employee payslips, gross and net pay, and PDF download.'
    },
    {
      src: '/assets/showcase/whatsapp-workspace.jpg',
      url: 'workspace / whatsapp / workspace',
      title: 'WhatsApp workspace',
      caption: 'Embedded inbox with CRM-synced contacts and reminders. Provider connection is not configured in the local demo.'
    },
    {
      src: '/assets/showcase/automation-builder.jpg',
      url: 'workspace / automations / builder',
      title: 'Automation builder',
      caption: 'WHEN → IF → THEN workflows for AMC renewals, low-stock escalation and overdue-invoice reminders.'
    },
    {
      src: '/assets/showcase/reports.jpg',
      url: 'workspace / reports / command',
      title: 'Report Centre',
      caption: 'Sales, receipts, invoices and ticket KPIs with customer profitability and branch comparisons.'
    },
    {
      src: '/assets/showcase/service-tickets.jpg',
      url: 'workspace / service / tickets',
      title: 'Service tickets',
      caption: 'Ticket queue with priority, assignee, SLA state and resolution workflow.'
    },
    {
      src: '/assets/showcase/admin-users.jpg',
      url: 'workspace / admin / users',
      title: 'Users & roles',
      caption: 'Administrator-managed users, roles, status and provisioning — no public signup.'
    }
  ];

  const viewport = $('#galleryViewport');
  const mainImg = $('#galleryMainImage');
  const galleryUrl = $('#galleryUrl');
  const galleryIndex = $('#galleryIndex');
  const galleryTitle = $('#galleryTitle');
  const galleryCaption = $('#galleryCaption');
  const galleryThumbs = $('#galleryThumbs');
  const thumbBtns = $$('.gallery-thumb');

  if (viewport && mainImg && galleryTitle && galleryCaption && galleryIndex && galleryUrl) {
    let current = 0;
    let loadTimer = null;
    const pad = (n) => String(n).padStart(2, '0');

    viewport.setAttribute('role', 'button');
    viewport.setAttribute('tabindex', '0');
    viewport.setAttribute('aria-label', 'Open current screenshot full-screen');

    function showSlide(index) {
      if (!GALLERY.length) return;
      current = ((index % GALLERY.length) + GALLERY.length) % GALLERY.length;
      const item = GALLERY[current];
      viewport.classList.add('is-loading');
      clearTimeout(loadTimer);
      mainImg.onload = () => viewport.classList.remove('is-loading');
      mainImg.src = item.src;
      mainImg.alt = `${item.title} — Tech Defenders One application screenshot`;
      galleryUrl.textContent = item.url;
      galleryTitle.textContent = item.title;
      galleryCaption.textContent = item.caption;
      galleryIndex.textContent = `${pad(current + 1)} / ${pad(GALLERY.length)}`;
      loadTimer = setTimeout(() => viewport.classList.remove('is-loading'), 450);

      thumbBtns.forEach((btn, i) => {
        const active = i === current;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
        btn.tabIndex = active ? 0 : -1;
      });
      const activeThumb = thumbBtns[current];
      if (galleryThumbs && activeThumb) {
        const targetLeft = activeThumb.offsetLeft - (galleryThumbs.clientWidth - activeThumb.offsetWidth) / 2;
        if (Math.abs(galleryThumbs.scrollLeft - targetLeft) > 8) {
          galleryThumbs.scrollTo({ left: Math.max(0, targetLeft), behavior: reduceMotion ? 'auto' : 'smooth' });
        }
      }
      if (lightbox && lightbox.classList.contains('is-open')) updateLightbox();
    }

    const prevBtn = $('#galleryPrev');
    const nextBtn = $('#galleryNext');
    if (prevBtn) prevBtn.addEventListener('click', () => showSlide(current - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => showSlide(current + 1));

    thumbBtns.forEach((btn) => {
      btn.addEventListener('click', () => showSlide(Number(btn.dataset.index)));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const dir = e.key === 'ArrowRight' ? 1 : -1;
          const next = (current + dir + GALLERY.length) % GALLERY.length;
          showSlide(next);
          if (thumbBtns[next]) thumbBtns[next].focus();
        }
      });
    });

    /* Lightbox */
    const lightbox = $('#lightbox');
    const lightboxImage = $('#lightboxImage');
    const lightboxCaption = $('#lightboxCaption');
    const lightboxClose = $('#lightboxClose');
    const lightboxPrev = $('#lightboxPrev');
    const lightboxNext = $('#lightboxNext');
    const expandBtn = $('#galleryExpand');
    let lastFocus = null;

    function updateLightbox() {
      const item = GALLERY[current];
      if (!item || !lightboxImage || !lightboxCaption) return;
      lightboxImage.src = item.src;
      lightboxImage.alt = `${item.title} — expanded application screenshot`;
      lightboxCaption.textContent = `${pad(current + 1)} / ${pad(GALLERY.length)} — ${item.title}: ${item.caption}`;
    }

    function openLightbox() {
      if (!lightbox) return;
      updateLightbox();
      lastFocus = document.activeElement;
      lightbox.classList.add('is-open');
      lightbox.setAttribute('aria-hidden', 'false');
      document.body.classList.add('lightbox-open');
      if (lightboxClose) {
        requestAnimationFrame(() => {
          if (lightbox.classList.contains('is-open')) lightboxClose.focus({ preventScroll: true });
        });
      }
    }

    function closeLightbox() {
      if (!lightbox) return;
      lightbox.classList.remove('is-open');
      lightbox.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('lightbox-open');
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    if (lightbox) {
      viewport.addEventListener('click', openLightbox);
      viewport.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openLightbox();
        }
      });
      if (expandBtn) {
        expandBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openLightbox();
        });
      }
      if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
      if (lightboxPrev) lightboxPrev.addEventListener('click', () => showSlide(current - 1));
      if (lightboxNext) lightboxNext.addEventListener('click', () => showSlide(current + 1));
      lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox) closeLightbox();
      });
      document.addEventListener('keydown', (e) => {
        if (!lightbox.classList.contains('is-open')) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          closeLightbox();
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          showSlide(current - 1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          showSlide(current + 1);
          return;
        }
        if (e.key === 'Tab') {
          const focusables = [lightboxClose, lightboxPrev, lightboxNext].filter(Boolean);
          if (!focusables.length) return;
          const idx = focusables.indexOf(document.activeElement);
          e.preventDefault();
          const nextIdx = e.shiftKey
            ? (idx <= 0 ? focusables.length - 1 : idx - 1)
            : (idx >= focusables.length - 1 ? 0 : idx + 1);
          focusables[nextIdx].focus();
        }
      });
    }
  }

  /* ---------------- FAQ accordion ---------------- */
  const faqItems = $$('.faq-item');
  faqItems.forEach((item) => {
    const btn = $('.faq-q', item);
    if (!btn) return;
    btn.addEventListener('click', () => {
      const willOpen = !item.classList.contains('is-open');
      faqItems.forEach((other) => {
        const open = other === item && willOpen;
        other.classList.toggle('is-open', open);
        const otherBtn = $('.faq-q', other);
        if (otherBtn) otherBtn.setAttribute('aria-expanded', String(open));
      });
    });
  });

  /* ---------------- Pause other product videos while one plays ---------------- */
  const videos = $$('.video-frame video');
  videos.forEach((video) => {
    video.addEventListener('play', () => {
      videos.forEach((other) => {
        if (other !== video && !other.paused) other.pause();
      });
    });
  });

  updateScroll();
})();
