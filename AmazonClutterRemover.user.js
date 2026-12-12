// ==UserScript==
// @name         Amazon Clutter & Tracker Cleaner
// @namespace    https://local.userscript/amazon-cleaner
// @version      1.1.0
// @description  Clean Amazon product URLs, hide sponsored listings, and block telemetry/beacon domains.
// @match        *://*.amazon.com/*
// @match        *://*.amazon.ca/*
// @match        *://*.amazon.co.uk/*
// @match        *://*.amazon.de/*
// @match        *://*.amazon.fr/*
// @match        *://*.amazon.co.jp/*
// @match        *://*.amazon.com.au/*
// @match        *://*.amazon.in/*
// @match        *://*.amazon.com.br/*
// @match        *://*.amazon.nl/*
// @match        *://*.amazon.se/*
// @match        *://*.amazon.sg/*
// @match        *://*.amazon.es/*
// @match        *://*.amazon.it/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // 1. Telemetry / beacon / ad hosts to neutralize in-page
  const BLOCKED_HOSTS = [
    'fls-na.amazon.com',
    'fls-eu.amazon.com',
    'fls-fe.amazon.com',
    'unagi-na.amazon.com',
    'unagi-eu.amazon.com',
    'unagi-fe.amazon.com',
    'unagi.amazon.com',
    'aax-us-east.amazon-adsystem.com',
    'aax-us-west.amazon-adsystem.com',
    'aax-eu.amazon-adsystem.com',
    'aax-fe.amazon-adsystem.com',
    'aan.amazon.com',
    'mads.amazon.com',
    's.amazon-adsystem.com',
    'ir-na.amazon-adsystem.com',
    'ir-uk.amazon-adsystem.com',
    'ir-ca.amazon-adsystem.com',
    'c.amazon-adsystem.com',
    'amazon-adsystem.com'
  ];

  const isBlockedUrl = (urlStr) => {
    if (!urlStr) return false;
    try {
      const u = new URL(urlStr, location.origin);
      if (BLOCKED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))) {
        return true;
      }
      // Common Amazon beacon / telemetry endpoints
      if (/\/(uedata|gp\/uedata|af\/rt|api\/j\/|hz\/p\/|gp\/b\/)/.test(u.pathname) &&
          (u.searchParams.has('id') || u.searchParams.has('u') || u.hostname.includes('fls') || u.hostname.includes('unagi'))) {
        return true;
      }
    } catch (_) {
      return false;
    }
    return false;
  };

  // Block sendBeacon telemetry
  if (navigator.sendBeacon) {
    const origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (isBlockedUrl(url)) return true;
      return origBeacon(url, data);
    };
  }

  // Block fetch to telemetry/ad endpoints
  if (window.fetch) {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url);
      if (isBlockedUrl(url)) {
        return Promise.resolve(new Response('', { status: 204, statusText: 'No Content' }));
      }
      return origFetch(input, init);
    };
  }

  // Block XHR to telemetry/ad endpoints
  if (window.XMLHttpRequest) {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      this.__blockedTelemetry = isBlockedUrl(url);
      if (this.__blockedTelemetry) {
        return;
      }
      return origOpen.call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.send = function (body) {
      if (this.__blockedTelemetry) return;
      return origSend.call(this, body);
    };
  }

  // 2. Clean Amazon URLs: strip ?..., &..., and /ref=... segments
  const cleanAmazonUrl = (rawHref) => {
    if (!rawHref) return rawHref;

    // Unwrap /gp/slredirect/ or /sspa/click redirects if present
    let target = rawHref;
    try {
      const parsed = new URL(rawHref, location.origin);
      const innerUrl = parsed.searchParams.get('url') || parsed.searchParams.get('u');
      if (innerUrl && (parsed.pathname.includes('/slredirect/') || parsed.pathname.includes('/sspa/click'))) {
        target = decodeURIComponent(innerUrl);
      }
    } catch (_) {}

    // Cut everything from ? or & onward
    let cleaned = target.split(/[?&]/)[0];

    // Remove /ref=... or /ref_... path segments while preserving /dp/<ASIN> or /gp/product/<ASIN>
    cleaned = cleaned.replace(/\/ref[=_-][^/?#]*/gi, '');

    // If it's a product URL, keep up to the 10-char ASIN
    const asinMatch = cleaned.match(/^(.*?\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/ASIN)\/[A-Z0-9]{10})(?:\/.*)?$/i);
    if (asinMatch) {
      cleaned = asinMatch[1];
    }

    return cleaned;
  };

  // Clean current address bar URL without reloading if it has query params or /ref=
  const cleanCurrentLocation = () => {
    const cleaned = cleanAmazonUrl(location.href);
    if (cleaned && cleaned !== location.href) {
      try {
        history.replaceState(history.state, '', cleaned);
      } catch (_) {}
    }
  };

  // Clean links on demand & on click
  const cleanAnchor = (anchor) => {
    if (!anchor || !anchor.href) return;
    const cleaned = cleanAmazonUrl(anchor.href);
    if (cleaned && cleaned !== anchor.href) {
      anchor.setAttribute('href', cleaned);
    }
  };

  document.addEventListener('click', (e) => {
    const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (anchor) {
      cleanAnchor(anchor);
    }
  }, true);

  // 3. Hide sponsored search cards, sponsored badges, and ad carousels
  const injectCleanupCss = () => {
    if (document.getElementById('amz-cleaner-css')) return;
    const style = document.createElement('style');
    style.id = 'amz-cleaner-css';
    style.textContent = `
      /* Sponsored search result cards */
      [data-component-type="sp-sponsored-result"],
      .AdHolder,
      .s-sponsored-list-header,
      .s-sponsored-header,
      [cel_widget_id*="MAIN-SHOPPING_ADVISER"],
      [cel_widget_id*="ad-"],
      [cel_widget_id*="-ADS-"],
      [data-cel-widget*="sp_"],
      .a-declarative[data-ad-feedback],
      [data-ad-feedback] {
        display: none !important;
      }

      /* Sponsored carousels / banners on product & search pages */
      [id^="sp_detail"],
      [id^="sp_hsa"],
      [id^="sp_atf"],
      [id^="sp_btf"],
      [id^="ape_"],
      [data-asin][data-component-type="s-search-result"]:has(.puis-sponsored-label-text),
      [data-asin][data-component-type="s-search-result"]:has([aria-label="Sponsored"]),
      [data-asin][data-component-type="s-search-result"]:has(span.s-label-popover-default + span.a-color-secondary:only-child) {
        display: none !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  };

  const hideSponsoredNodes = (root = document) => {
    if (!root || !root.querySelectorAll) return;

    // Catch cards containing "Sponsored" text badges that lack standard classes
    const candidates = root.querySelectorAll(
      '[data-component-type="s-search-result"], .s-result-item, [data-asin]'
    );
    for (const el of candidates) {
      if (el.dataset.amzCleaned === '1') continue;
      const badge = el.querySelector(
        '.puis-sponsored-label-text, [aria-label="Sponsored"], [data-component-type="sp-sponsored-result"]'
      );
      const hasSponsoredText = Array.from(el.querySelectorAll('span, a')).some(
        (node) => node.children.length === 0 && /^\s*Sponsored\s*$/i.test(node.textContent || '')
      );
      if (badge || hasSponsoredText) {
        el.style.setProperty('display', 'none', 'important');
        el.dataset.amzCleaned = '1';
      }
    }

    // Clean product links inside visible results
    const links = root.querySelectorAll('a[href*="/dp/"], a[href*="/gp/product/"], a[href*="/sspa/click"], a[href*="/gp/slredirect/"]');
    for (const a of links) {
      cleanAnchor(a);
    }
  };

  // Observe dynamically loaded search pages & carousels
  const startObserver = () => {
    if (!document.body) return;
    hideSponsoredNodes(document.body);
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === 1) {
            hideSponsoredNodes(node);
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  };

  injectCleanupCss();
  cleanCurrentLocation();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      cleanCurrentLocation();
      startObserver();
    });
  } else {
    startObserver();
  }
})();