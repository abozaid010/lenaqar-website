"use client";

import Script from "next/script";
import { getGAConfig, getGAScriptUrl } from "@/constants/analytics";
import { useConsent } from "@/hooks/useConsent";
import { CONSENT_STATE } from "@/lib/consent";

/** Loads gtag.js, but only where tracking is allowed (see src/lib/consent.js). */
export default function GoogleAnalytics() {
  const state = useConsent();
  if (state !== CONSENT_STATE.GRANTED && state !== CONSENT_STATE.NOT_REQUIRED) return null;

  return (
    <>
      <Script src={getGAScriptUrl()} strategy="afterInteractive" />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){window.dataLayer.push(arguments);}
          window.gtag = gtag;
          gtag('js', new Date());
          gtag('config', '${getGAConfig()}', {
            page_location: window.location.href
          });
        `}
      </Script>
    </>
  );
}
