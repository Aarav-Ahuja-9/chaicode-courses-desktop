/* Lightweight SPA navigation guard and offline fallback banner.
 * No heavy subtree MutationObserver loops. */
(() => {
  if (window.__CHAICODE_RENDERER_READY__) return;
  window.__CHAICODE_RENDERER_READY__ = true;

  // Tag document root with current OS platform for seamless titlebar CSS rules
  const desktopPlatform =
    (window.chaicodeDesktop && window.chaicodeDesktop.platform) ||
    (navigator.userAgent.includes('Windows')
      ? 'win32'
      : navigator.userAgent.includes('Macintosh')
        ? 'darwin'
        : 'linux');
  document.documentElement.dataset.platform = desktopPlatform;

  const isMac = desktopPlatform === 'darwin';

  // Windows/Linux only: dedicated 32px top titlebar drag bar (never injected on macOS)
  function ensureDragBar() {
    if (isMac || !document.body || document.getElementById('chaicode-drag-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'chaicode-drag-bar';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
  }

  // On Windows/Linux, offset sticky/fixed top headers by 32px below #chaicode-drag-bar.
  // On macOS, tag the inner container of the top header/nav so padding-left clears traffic lights.
  function offsetTopBar() {
    if (!document.body) return;
    const minWidth = window.innerWidth * 0.7;

    if (isMac) {
      document.querySelectorAll('[data-chaicode-topbar-inner="true"]').forEach((node) => {
        node.removeAttribute('data-chaicode-topbar-inner');
      });

      const macBar =
        document.querySelector('header') ||
        document.querySelector('body > div > nav:first-child') ||
        document.querySelector('nav');
      if (macBar) {
        const inner =
          Array.from(macBar.children).find((child) => {
            const cs = window.getComputedStyle(child);
            const cr = child.getBoundingClientRect();
            return (
              (cs.display === 'flex' || cs.display === 'inline-flex' || cs.display === 'grid') &&
              cr.width >= macBar.getBoundingClientRect().width * 0.6 &&
              cr.height >= 32
            );
          }) || macBar.firstElementChild;
        if (inner instanceof HTMLElement) {
          inner.setAttribute('data-chaicode-topbar-inner', 'true');
        }
      }
      return;
    }

    document.querySelectorAll('[data-chaicode-topbar-offset="true"]').forEach((node) => {
      node.removeAttribute('data-chaicode-topbar-offset');
    });

    const candidates = document.querySelectorAll('header, nav');
    candidates.forEach((el) => {
      const style = window.getComputedStyle(el);
      if (style.position !== 'fixed' && style.position !== 'sticky') return;
      const rect = el.getBoundingClientRect();
      if (rect.width >= minWidth && rect.height >= 32 && rect.height <= 140 && rect.top <= 40) {
        el.setAttribute('data-chaicode-topbar-offset', 'true');
      }
    });

    // Fallback: inspect element just below the 32px drag bar
    const probe = document.elementFromPoint(Math.floor(window.innerWidth / 2), 40);
    let el = probe;
    while (el && el !== document.body && el !== document.documentElement) {
      const style = window.getComputedStyle(el);
      if (style.position === 'fixed' || style.position === 'sticky') {
        const rect = el.getBoundingClientRect();
        if (rect.width >= minWidth && rect.height >= 32 && rect.height <= 140 && rect.top <= 40) {
          el.setAttribute('data-chaicode-topbar-offset', 'true');
          break;
        }
      }
      el = el.parentElement;
    }
  }

  // Run right away and re-check lightly after layout settles / resize / SPA route change
  ensureDragBar();
  offsetTopBar();
  window.addEventListener('resize', offsetTopBar, { passive: true });
  setTimeout(() => {
    ensureDragBar();
    offsetTopBar();
  }, 400);
  setTimeout(() => {
    ensureDragBar();
    offsetTopBar();
  }, 1200);

  const BANNER_ID = 'chaicode-desktop-offline-banner';

  function showOfflineBanner() {
    if (document.getElementById(BANNER_ID)) return;
    if (!document.body) return;

    const banner = document.createElement('div');
    banner.id = BANNER_ID;
    banner.setAttribute('role', 'status');
    banner.style.cssText = [
      'position:fixed',
      'bottom:16px',
      'left:50%',
      'transform:translateX(-50%)',
      'z-index:2147483647',
      'display:flex',
      'align-items:center',
      'gap:12px',
      'padding:10px 16px',
      'border-radius:10px',
      'background:#18181B',
      'color:#FAFAFA',
      'border:1px solid #3F3F46',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'font-size:13px',
      'box-shadow:0 8px 24px rgba(0,0,0,0.4)',
    ].join(';');

    const text = document.createElement('span');
    text.textContent = 'You appear to be offline.';

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.textContent = 'Retry';
    retryBtn.style.cssText = [
      'background:#F97316',
      'color:#09090B',
      'border:none',
      'border-radius:6px',
      'padding:4px 12px',
      'font-size:12px',
      'font-weight:600',
      'cursor:pointer',
    ].join(';');
    retryBtn.addEventListener('click', () => {
      window.location.reload();
    });

    banner.appendChild(text);
    banner.appendChild(retryBtn);
    document.body.appendChild(banner);
  }

  function hideOfflineBanner() {
    const existing = document.getElementById(BANNER_ID);
    if (existing) existing.remove();
  }

  const LEARN_URL = 'https://courses.chaicode.com/learn';

  function enforceLearnRoute() {
    if (window.location.hostname !== 'courses.chaicode.com') return false;
    const normalizedPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (normalizedPath === '/') {
      window.location.replace(LEARN_URL);
      return true;
    }
    return false;
  }

  function notifySpaNavigation() {
    if (enforceLearnRoute()) return;
    if (!navigator.onLine) {
      showOfflineBanner();
    } else {
      hideOfflineBanner();
    }
    setTimeout(() => {
      ensureDragBar();
      offsetTopBar();
    }, 150);
  }

  // Redirect immediately if loaded directly on /
  enforceLearnRoute();

  // Wrap History API safely so SPA route changes update connectivity state and lock / to /learn
  const origPushState = history.pushState;
  history.pushState = function (...args) {
    const result = origPushState.apply(this, args);
    notifySpaNavigation();
    return result;
  };

  const origReplaceState = history.replaceState;
  history.replaceState = function (...args) {
    const result = origReplaceState.apply(this, args);
    notifySpaNavigation();
    return result;
  };

  window.addEventListener('popstate', notifySpaNavigation);
  window.addEventListener('offline', showOfflineBanner);
  window.addEventListener('online', hideOfflineBanner);

  if (!navigator.onLine) {
    showOfflineBanner();
  }
})();
