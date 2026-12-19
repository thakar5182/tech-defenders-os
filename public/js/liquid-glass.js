/* Liquid Glass runtime.
   1. Feature-detects SVG refraction in backdrop-filter and flags the document.
   2. Drives the pointer-follow specular light (--mx / --my) on glass surfaces.
   No layout, data or behaviour changes. */
(function () {
  var doc = document.documentElement;
  var supports = false;
  try {
    supports = CSS.supports('backdrop-filter', 'url(#lg-refract)') ||
      CSS.supports('-webkit-backdrop-filter', 'url(#lg-refract)');
  } catch (e) { supports = false; }
  doc.classList.add(supports ? 'lg-refract' : 'lg-norefract');

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  var SURFACES = [
    '.landing .site-header .header-inner', '.landing .hero-frame', '.landing .float-card', '.landing .float-chip',
    '.landing .capability-strip', '.landing .hero-eyebrow', '.landing .browser-frame', '.landing .feature-tabs',
    '.landing .feature-panel', '.landing .module-card', '.landing .solution-card', '.landing .integration-card',
    '.landing .video-card', '.landing .faq-contact-card', '.landing .map-card', '.landing .demo-snapshot',
    '.landing .mobile-menu',
    '.login-card', '.preview-frame', '.preview-float', '.showcase-footer',
    '.rail', '.top .global-search', '.top .top-pill', '.top .top-circle', '.top .user-pill', '.top .org-chip',
    '.card', '.mercio-kpi-card', '.kpi', '.modal', '.drawer', '.top .dropdown', '.top .search-pop',
    '.customer-workspace', '.import-hero', '.package-hero', '.integration-hero', '.automation-guide', '.wa-shell'
  ].join(',');

  var last = null;
  var pending = null;
  var raf = 0;

  function apply() {
    raf = 0;
    if (!pending) return;
    pending.el.style.setProperty('--mx', pending.x + 'px');
    pending.el.style.setProperty('--my', pending.y + 'px');
    pending = null;
  }

  document.addEventListener('pointermove', function (event) {
    if (event.pointerType === 'touch') return;
    var el = event.target && event.target.closest ? event.target.closest(SURFACES) : null;
    if (last && last !== el) {
      last.style.removeProperty('--mx');
      last.style.removeProperty('--my');
      last = null;
    }
    if (!el) return;
    last = el;
    var rect = el.getBoundingClientRect();
    pending = { el: el, x: Math.round(event.clientX - rect.left), y: Math.round(event.clientY - rect.top) };
    if (!raf) raf = requestAnimationFrame(apply);
  }, { passive: true });
})();
