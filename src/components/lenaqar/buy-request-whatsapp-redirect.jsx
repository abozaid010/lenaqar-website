"use client";

import { CheckCircle2, MessageCircle } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { useWhatsAppAutoRedirect } from "@/hooks/useWhatsAppAutoRedirect";
import { trackWhatsAppClick } from "@/lib/analytics";

const REDIRECT_DELAY_MS = 2000;

/**
 * `redirect_to=whatsapp`: the request is saved; WhatsApp opens with the request written
 * out after a short countdown. The countdown lets the Lead pixel and GA hits leave
 * before the page goes, and the button stays for a buyer who comes back from WhatsApp
 * or whose browser blocked the automatic open.
 */
export default function BuyRequestWhatsAppRedirect({
  href,
  trackingLocation = "buy_request_success",
  delayMs = REDIRECT_DELAY_MS,
}) {
  const { translate } = useI18n();
  const t = (key) => translate(`lenaqar.buyRequest.${key}`);
  const { secondsLeft, markRedirected } = useWhatsAppAutoRedirect({
    href,
    delayMs,
    onAutoRedirect: () =>
      trackWhatsAppClick({
        intent: "buy",
        location: trackingLocation,
        source: "auto_redirect",
      }),
  });

  if (!href) return null;

  return (
    <div
      role="status"
      className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 text-center sm:p-6"
    >
      <CheckCircle2 aria-hidden="true" className="mx-auto size-9 text-emerald-600" />
      <p className="mt-2 text-sm text-black/70 sm:text-base">{t("whatsappRedirectBody")}</p>
      <p className="mt-1 text-xs text-black/55 sm:text-sm">
        {t("whatsappRedirectCountdown").replace("{seconds}", String(secondsLeft))}
      </p>
      <div className="mx-auto mt-4 flex w-full max-w-md flex-col items-stretch">
        <a
          href={href}
          data-cta-intent="buy"
          data-cta-location={trackingLocation}
          onClick={markRedirected}
          className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-center text-sm font-bold leading-snug text-white sm:text-base shadow-lg shadow-[#25D366]/30 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#20BA5A] active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/50 focus-visible:ring-offset-2"
        >
          <MessageCircle aria-hidden="true" className="size-5 shrink-0" />
          {t("whatsappRedirectCta")}
        </a>
      </div>
    </div>
  );
}
