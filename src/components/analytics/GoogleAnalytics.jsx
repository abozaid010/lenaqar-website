"use client";

import Script from "next/script";
import { useEffect } from "react";
import { getGAScriptUrl } from "@/constants/analytics";
import { useConsent } from "@/hooks/useConsent";
import { initGoogleAnalytics } from "@/lib/analytics";
import { CONSENT_STATE } from "@/lib/consent";

/** Loads gtag.js, but only where tracking is allowed (see src/lib/consent.js). */
export default function GoogleAnalytics() {
  const state = useConsent();
  const allowed = state === CONSENT_STATE.GRANTED || state === CONSENT_STATE.NOT_REQUIRED;

  useEffect(() => {
    if (allowed) initGoogleAnalytics();
  }, [allowed]);

  return allowed ? <Script src={getGAScriptUrl()} strategy="afterInteractive" /> : null;
}
