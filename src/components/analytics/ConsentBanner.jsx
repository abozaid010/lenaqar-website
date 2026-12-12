"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { actionButtonClass } from "@/components/ui/action-button-class";
import { useConsent } from "@/hooks/useConsent";
import { useI18n } from "@/hooks/useI18n";
import {
  CONSENT,
  CONSENT_STATE,
  checkRegion,
  clearTrackerCookies,
  onOpenConsentSettings,
  saveConsent,
} from "@/lib/consent";
import { setGoogleAnalyticsConsent } from "@/lib/analytics";
import { setMetaPixelConsent } from "@/lib/meta-pixel";

/**
 * Asks before Google Analytics and the Meta Pixel load. Accept and reject have the same
 * size, look and number of taps on purpose. It sits above the request dialog (z-70), or
 * a buyer landing on the form from an ad would never see the question.
 */
export default function ConsentBanner() {
  const { translate, direction } = useI18n();
  const state = useConsent();
  const [reopened, setReopened] = useState(false);

  useEffect(() => onOpenConsentSettings(() => setReopened(true)), []);

  useEffect(() => {
    if (state === CONSENT_STATE.CHECKING) checkRegion();
    // Also runs when the answer came from another tab: trackers already on this page are
    // silenced in place, so a half-filled form is not lost to a reload.
    if (state === CONSENT_STATE.DENIED || state === CONSENT_STATE.ASK) {
      setGoogleAnalyticsConsent(false);
      setMetaPixelConsent(false);
      clearTrackerCookies();
    }
    if (state === CONSENT_STATE.GRANTED || state === CONSENT_STATE.NOT_REQUIRED) {
      setGoogleAnalyticsConsent(true);
      setMetaPixelConsent(true);
    }
  }, [state]);

  if (state !== CONSENT_STATE.ASK && !reopened) return null;

  const answer = (value) => {
    saveConsent(value);
    setReopened(false);
  };

  const buttonClass = actionButtonClass({ variant: "secondary", className: "w-full" });

  return (
    <section
      role="region"
      aria-labelledby="lq-consent-title"
      dir={direction}
      className="fixed inset-x-0 bottom-0 z-[80] border-t border-black/10 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-black shadow-[0_-8px_24px_rgba(0,0,0,0.12)]"
    >
      <div className="mx-auto max-w-3xl">
        <p id="lq-consent-title" className="text-sm font-bold text-primary">
          {translate("lenaqar.consent.title")}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-black/75 sm:text-sm">
          {translate("lenaqar.consent.body")}{" "}
          <Link href="/privacy#cookies" className="font-semibold text-primary underline underline-offset-2">
            {translate("lenaqar.consent.more")}
          </Link>
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" className={buttonClass} onClick={() => answer(CONSENT.GRANTED)}>
            {translate("lenaqar.consent.accept")}
          </button>
          <button type="button" className={buttonClass} onClick={() => answer(CONSENT.DENIED)}>
            {translate("lenaqar.consent.reject")}
          </button>
        </div>
      </div>
    </section>
  );
}
