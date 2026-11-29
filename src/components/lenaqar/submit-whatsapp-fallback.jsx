"use client";

import { useEffect, useRef } from "react";
import { ANALYTICS, FORM_INTENT } from "@/constants/analytics";
import { useWhatsAppAutoRedirect } from "@/hooks/useWhatsAppAutoRedirect";
import { trackGa, trackWhatsAppClick } from "@/lib/analytics";
import { getWhatsAppFallbackDelayMs } from "@/lib/lenaqar/whatsapp-fallback";

/**
 * Inline failure panel: shows error, WhatsApp CTA, and auto-opens WhatsApp after delay.
 */
export default function SubmitWhatsAppFallback({
  href,
  title,
  body,
  countdownLabel,
  ctaLabel,
  delayMs = getWhatsAppFallbackDelayMs(),
  formId,
  onRedirect,
}) {
  const panelRef = useRef(null);
  const { secondsLeft, markRedirected } = useWhatsAppAutoRedirect({
    href,
    delayMs,
    onAutoRedirect: () => {
      trackWhatsAppClick({
        intent: FORM_INTENT[formId] || "general",
        location: "form_fallback",
        source: "auto_redirect",
      });
      onRedirect?.();
    },
  });

  useEffect(() => {
    if (href) trackGa(ANALYTICS.EVENTS.FORM_FALLBACK_SHOWN, { form_id: formId });
  }, [href, formId]);

  useEffect(() => {
    panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [href]);

  if (!href) return null;

  return (
    <div
      ref={panelRef}
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-3"
    >
      <div className="space-y-1.5">
        <p className="font-semibold text-red-900">{title}</p>
        <p className="leading-relaxed text-red-800/90">{body}</p>
        <p className="text-red-700/90">
          {countdownLabel.replace("{seconds}", String(secondsLeft))}
        </p>
      </div>
      <a
        href={href}
        className="inline-flex items-center justify-center gap-2 rounded-md bg-[#25D366] hover:bg-[#20BA5A] text-white font-medium px-4 py-2.5 text-sm shadow-sm transition-colors"
        data-cta-intent={FORM_INTENT[formId] || "general"}
        data-cta-location="form_fallback"
        onClick={() => {
          markRedirected();
          onRedirect?.();
        }}
      >
        {ctaLabel}
      </a>
    </div>
  );
}
