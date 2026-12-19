// ==UserScript==
// @name         FC Portables – AntiAdBlock Bypass
// @namespace    https://github.com/
// @version      1.0
// @description  Blocks the AntiAdBlock Core wall on fcportables.com
// @match        https://www.fcportables.com/*
// @match        https://fcportables.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // 1. Pre-set the gate constants before the site's script reads them
  window.__aabcL = 1;
  window.__tlm   = 1;
  window.__tlx   = 1;

  // 2. Block the cloaked loader subdomain (z9snqc.fcportables.com)
  //    and the vendor CDN by intercepting script insertion.
  const BAD_HOSTS = [
    /z9snqc\.fcportables\.com/,
    /antiadblockcore\.(com|org)/,
  ];

  const origCreate = document.createElement.bind(document);
  document.createElement = function (tag) {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === 'script') {
      const origSet = el.setAttribute.bind(el);
      el.setAttribute = function (name, value) {
        if (name === 'src' && BAD_HOSTS.some(r => r.test(value))) {
          return; // silently drop the src
        }
        return origSet(name, value);
      };
      // Also intercept direct .src assignment
      let _src;
      Object.defineProperty(el, 'src', {
        get() { return _src; },
        set(v) {
          if (BAD_HOSTS.some(r => r.test(v))) return;
          _src = v;
        },
        configurable: true,
      });
    }
    return el;
  };

  // 3. Strip onerror/onload from any script that still gets them
  const observer = new MutationObserver(muts => {
    for (const m of muts) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        // Remove detection handlers
        node.querySelectorAll?.('script[onerror], script[onload]')
          .forEach(s => { s.removeAttribute('onerror'); s.removeAttribute('onload'); });
        if (node.tagName === 'SCRIPT' && (node.onerror || node.onload)) {
          node.removeAttribute('onerror');
          node.removeAttribute('onload');
        }
        // Remove any injected ai_adb text
        if (node.textContent?.includes('ai_adb')) {
          node.textContent = '';
        }
      }
    }
  });

  // 4. Fallback: if the shadow-root modal still appears, remove its host
  function killWall() {
    // The host is a <div> directly under <body> that contains an anchor
    // to antiadblockcore.com, or has a shadowRoot
    const body = document.body;
    if (!body) return;

    for (const child of Array.from(body.children)) {
      // Check for shadow root (open or closed via attribute)
      if (child.shadowRoot) {
        child.remove();
        continue;
      }
      // Check for link to antiadblockcore.com inside
      if (child.querySelector?.('a[href*="antiadblockcore"]')) {
        child.remove();
        continue;
      }
      // Check for the known ID pattern (random, starts with "c", ends with "k")
      if (/^c[a-f0-9]+k$/.test(child.id) && child.className?.endsWith('h')) {
        child.remove();
      }
    }

    // Restore body scroll and pointer-events if locked
    if (body.style.overflow === 'hidden') body.style.overflow = '';
    if (body.style.pointerEvents === 'none') body.style.pointerEvents = '';
    if (document.documentElement.style.overflow === 'hidden')
      document.documentElement.style.overflow = '';
  }

  // Start observing once DOM is available
  function init() {
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Run the kill pass a few times to catch delayed injection
    [500, 1500, 3000].forEach(t => setTimeout(killWall, t));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();