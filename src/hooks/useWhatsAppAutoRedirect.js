"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Opens `href` (a wa.me link) after `delayMs`, counting the seconds down.
 * `onAutoRedirect` runs just before the automatic open (tracking). A tap on the
 * link calls `markRedirected()`, so the timer does not open WhatsApp a second time.
 */
export function useWhatsAppAutoRedirect({ href, delayMs, onAutoRedirect }) {
  const redirectedRef = useRef(false);
  const onAutoRedirectRef = useRef(onAutoRedirect);
  onAutoRedirectRef.current = onAutoRedirect;
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(1, Math.ceil(delayMs / 1000)),
  );

  useEffect(() => {
    if (!href) return undefined;
    redirectedRef.current = false;
    setSecondsLeft(Math.max(1, Math.ceil(delayMs / 1000)));

    const startedAt = Date.now();
    const tickId = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setSecondsLeft(Math.max(0, Math.ceil((delayMs - elapsed) / 1000)));
    }, 250);

    const redirectId = window.setTimeout(() => {
      if (redirectedRef.current) return;
      redirectedRef.current = true;
      onAutoRedirectRef.current?.();
      window.location.assign(href);
    }, delayMs);

    return () => {
      window.clearInterval(tickId);
      window.clearTimeout(redirectId);
    };
  }, [href, delayMs]);

  return {
    secondsLeft,
    markRedirected: () => {
      redirectedRef.current = true;
    },
  };
}
