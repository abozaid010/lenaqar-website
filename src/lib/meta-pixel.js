'use client';

import {
  META_PIXEL,
  getMetaPixelId,
  isMetaPixelEnabled,
} from '@/constants/analytics';
import { isTrackingAllowed, whenTrackingAllowed } from '@/lib/consent';

const INIT_FLAG = '__lenaMetaPixelInitialized';

function runFbq(...args) {
  if (typeof window === 'undefined' || typeof window.fbq !== 'function') return;
  if (process.env.NEXT_PUBLIC_ANALYTICS_DEBUG === '1') console.info('[analytics:meta]', ...args);
  window.fbq(...args);
}

/**
 * Load Meta Pixel base script once (client-only). Safe to call multiple times.
 */
export function initMetaPixel() {
  if (typeof window === 'undefined' || !isMetaPixelEnabled() || !isTrackingAllowed()) {
    return Promise.resolve();
  }

  if (window.fbq) {
    return Promise.resolve();
  }

  if (window[INIT_FLAG]) {
    return window[INIT_FLAG];
  }

  window[INIT_FLAG] = new Promise((resolve) => {
    const id = getMetaPixelId();

    /* eslint-disable */
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = !0;
      n.version = '2.0';
      n.queue = [];
      t = b.createElement(e);
      t.async = !0;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, 'script', META_PIXEL.SCRIPT_URL);
    /* eslint-enable */

    runFbq('init', id);
    resolve();
  });

  return window[INIT_FLAG];
}

/** Every pixel event goes through here, and so through the consent gate. */
function send(...args) {
  if (!isMetaPixelEnabled()) return;
  whenTrackingAllowed(() => {
    initMetaPixel();
    runFbq(...args);
  });
}

/** Silence or wake a pixel that is already on the page. */
export function setMetaPixelConsent(allowed) {
  runFbq('consent', allowed ? 'grant' : 'revoke');
}

export function trackMetaPageView() {
  send('track', META_PIXEL.EVENTS.PAGE_VIEW);
}

export function trackMetaViewContent(params = {}) {
  send('track', META_PIXEL.EVENTS.VIEW_CONTENT, params);
}

export function trackMetaContact(params = {}) {
  send('track', META_PIXEL.EVENTS.CONTACT, params);
}

/** `options.eventID`: shared with the server copy (src/lib/meta-capi.js) for dedup. */
export function trackMetaLead(params = {}, options) {
  send('track', META_PIXEL.EVENTS.LEAD, params, ...(options?.eventID ? [{ eventID: options.eventID }] : []));
}

export function trackMetaCustom(name, params = {}) {
  send('trackCustom', name, params);
}

export function trackMetaCompleteRegistration(params = {}) {
  send('track', META_PIXEL.EVENTS.COMPLETE_REGISTRATION, params);
}
