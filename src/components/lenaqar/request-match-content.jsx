"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bot, MessageCircle, Phone } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { recordUnitInterest } from "@/app/(lenaqar)/_actions/buy-request";
import { LENAQAR_CONTACT } from "@/config/lenaqar-contact";
import { readMatchRef } from "@/lib/lenaqar/buy-request-identity";
import { placeAr, roomsLabelAr } from "@/lib/lenaqar/listing-seo";
import { formatEgpNumber } from "@/lib/lenaqar/metrics";
import { localizedPlaceName } from "@/lib/lenaqar/place-display";
import { placeKey } from "@/lib/lenaqar/request-places";
import { agentChatHref, matchRequestHref, matchUnitHref } from "@/lib/lenaqar/whatsapp";
import BuyRequestCta, { BUY_REQUEST_USER_ID_KEY } from "./buy-request-cta";
import OpportunityCard from "./opportunity-card";
import WhatsAppCta from "./whatsapp-cta";

const CALL_HREF = `tel:${LENAQAR_CONTACT.phoneE164}`;

const callClass =
  "inline-flex items-center justify-center gap-2 rounded-md border-2 border-primary bg-white px-4 py-3 text-sm font-medium text-primary transition-colors hover:bg-primary hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

/** Fewer exact matches than this and the page sends the buyer to the WhatsApp AI agent. */
const FEW_MATCHES = 3;

const summaryChipClass =
  "inline-flex min-h-8 items-center rounded-full bg-primary/5 px-3 text-sm text-primary";

/** True when this browser submitted the request the page shows. */
function useOwnsRequest(matchRef) {
  const [owns, setOwns] = useState(false);
  useEffect(() => {
    try {
      const storage = window.localStorage;
      const userId = String(storage.getItem(BUY_REQUEST_USER_ID_KEY) || "").trim();
      setOwns(Boolean(matchRef) && readMatchRef(storage, userId) === matchRef);
    } catch {
      setOwns(false);
    }
  }, [matchRef]);
  return owns;
}

function CallLink({ location, unitCode, className = "", children }) {
  return (
    <a
      href={CALL_HREF}
      data-cta-intent="call"
      data-cta-location={location}
      data-unit-code={unitCode}
      className={`${callClass} ${className}`}
    >
      <Phone aria-hidden="true" className="size-4 shrink-0" />
      {children}
    </a>
  );
}

function Notice({ title, body, children }) {
  return (
    <div className="container py-10 sm:py-14">
      <div className="mx-auto max-w-xl rounded-2xl border border-black/10 bg-white p-6 text-center">
        <h1 className="lq-display text-xl font-bold text-primary sm:text-2xl">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-black/70">{body}</p>
        <div className="mt-5 flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * The WhatsApp AI agent pitch, for a request with no or few exact matches. The
 * opener carries the request reference, so the agent already knows the request,
 * and its `— AGENT` code makes the backend answer with the agent, not the match link.
 */
function AgentPitch({ t, matchRef, title, location }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <span className="inline-flex size-10 items-center justify-center rounded-full bg-[#25D366]/15 text-[#128C7E]">
        <Bot aria-hidden="true" className="size-5" />
      </span>
      <div>
        <p className="text-base font-bold text-primary">{title}</p>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-black/70">{t("agentBody")}</p>
      </div>
      <WhatsAppCta
        href={agentChatHref(matchRef)}
        intent="buy"
        location={location}
        className="w-full sm:w-auto sm:px-6"
      >
        <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
        {t("agentCta")}
      </WhatsAppCta>
    </div>
  );
}

export default function RequestMatchContent({ result }) {
  const { translate, locale } = useI18n();
  const t = (key) => translate(`lenaqar.matchPage.${key}`);
  const matchRef = result?.matchRef || "";
  const ownsRequest = useOwnsRequest(matchRef);
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  // A retry that ended and left this notice on screen: say so, instead of looking idle.
  const [retryFailed, setRetryFailed] = useState(false);
  const wasRetrying = useRef(false);
  useEffect(() => {
    if (wasRetrying.current && !retrying) setRetryFailed(true);
    wasRetrying.current = retrying;
  }, [retrying]);

  if (result?.status === "not_found") {
    return (
      <Notice title={t("notFoundTitle")} body={t("notFoundBody")}>
        <BuyRequestCta label={t("newRequest")} trackingLocation="match_page_not_found" />
      </Notice>
    );
  }

  if (result?.status !== "ok") {
    return (
      <Notice title={t("unavailableTitle")} body={t("unavailableBody")}>
        {/* The request is saved; reading the units again is all a retry does. */}
        <button
          type="button"
          disabled={retrying}
          aria-busy={retrying}
          onClick={() => {
            setRetryFailed(false);
            startRetry(() => router.refresh());
          }}
          className={`${callClass} disabled:opacity-60`}
        >
          {retrying ? t("retrying") : t("retry")}
        </button>
        {/* The buyer can still correct the request (new places, another budget). */}
        <BuyRequestCta
          label={ownsRequest ? t("edit") : t("newRequest")}
          variant="secondary"
          size="compact"
          trackingLocation="match_page_unavailable_edit"
        />
        <WhatsAppCta
          href={matchRequestHref(matchRef)}
          intent="buy"
          location="match_page_unavailable"
        >
          <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
          {t("barWhatsapp")}
        </WhatsAppCta>
        <CallLink location="match_page_unavailable">{t("barCall")}</CallLink>
        {retryFailed && !retrying ? (
          <p role="status" className="text-sm text-black/70 sm:basis-full">
            {t("retryStillFailing")}
          </p>
        ) : null}
      </Notice>
    );
  }

  const { matches, closest, summary, suggestion } = result;
  // An older backend sends no fallback list.
  const fallback = Array.isArray(result.fallback) ? result.fallback : [];
  const egp = translate("lenaqar.unit.egp");
  const amount = (value) => `${formatEgpNumber(value)} ${egp}`;
  const placeName = (place) => {
    if (place.project) return place.project;
    const token = place.sub_district || place.district || place.city;
    return localizedPlaceName(token, place.labelAr || placeAr(token), locale);
  };

  const missLabel = (match) =>
    match.months
      ? t("miss.deliveryMonths").replace("{months}", String(match.months))
      : t(`miss.${match.labelKey}`).replace(
          "{amount}",
          match.amount != null ? amount(match.amount) : "",
        );

  const unknownLine = (unit) =>
    unit.unknown?.length
      ? t("notRecorded").replace(
          "{fields}",
          unit.unknown.map((field) => t(`unknown.${field}`)).join(t("listSeparator")),
        )
      : null;

  const badge = (unit) => (
    <div className="flex flex-col items-start gap-1">
      {unit.match?.kind === "fallback" && unit.match.role ? (
        <p className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
          {t(`fallbackRole.${unit.match.role}`)}
        </p>
      ) : null}
      {unit.match?.kind === "closest" || unit.match?.kind === "fallback" ? (
        unit.match.badges.map((match) => (
          <p
            key={match.labelKey}
            className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900"
          >
            {missLabel(match)}
          </p>
        ))
      ) : (
        <p className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
          {t("matchBadge")}
        </p>
      )}
      {unknownLine(unit) ? <p className="text-xs text-black/60">{unknownLine(unit)}</p> : null}
    </div>
  );

  const suggestionText = suggestion
    ? t(`suggest.${suggestion.labelKey}`)
        .replace("{value}", suggestion.isMoney ? amount(suggestion.value) : String(suggestion.value ?? ""))
        .replace("{count}", String(suggestion.count))
    : null;

  // A tap on WhatsApp or Call tells the team which unit this buyer asked about.
  // Not awaited: the link opens at once whatever the answer.
  const noteInterest = (unit, event) => {
    const intent = event.target.closest?.("a[data-cta-intent]")?.dataset.ctaIntent;
    if (!intent) return;
    recordUnitInterest({
      matchRef,
      unitCode: unit.code,
      channel: intent === "call" ? "call" : "whatsapp",
    }).catch(() => {});
  };

  const actions = (unit) => (
    <div
      className="mt-auto grid grid-cols-2 gap-2"
      onClickCapture={(event) => noteInterest(unit, event)}
    >
      <WhatsAppCta
        href={matchUnitHref(unit, matchRef)}
        intent="buy"
        location="match_page_card"
        unitCode={unit.code}
        className="w-full"
      >
        <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
        {t("unitWhatsapp")}
      </WhatsAppCta>
      <CallLink location="match_page_card" unitCode={unit.code} className="w-full">
        {t("unitCall")}
      </CallLink>
    </div>
  );

  const grid = (units) => (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {units.map((unit) => (
        <li key={unit.code} className="flex">
          <div className="flex w-full flex-col [&>article]:grow">
            <OpportunityCard unit={unit} badge={badge(unit)} actions={actions(unit)} />
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="container py-6 sm:py-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="lq-display flex flex-wrap items-center gap-2 text-2xl font-bold text-primary sm:text-3xl">
            {t("title")}
            <span
              aria-label={`${t("countLabel")}: ${matches.length}`}
              className="inline-flex min-w-8 items-center justify-center rounded-full bg-primary px-2.5 py-0.5 text-base font-bold tabular-nums text-white"
            >
              {matches.length}
            </span>
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-black/70">{t("yourRequest")}:</span>
            {summary.places.map((place) => (
              <span key={placeKey(place)} className={summaryChipClass}>
                {placeName(place)}
              </span>
            ))}
            {summary.propertyTypes.map((type) => (
              <span key={type} className={summaryChipClass}>
                {translate(`buildingTypes.${type}`, type)}
              </span>
            ))}
            {summary.maxPrice ? (
              <span className={summaryChipClass}>
                {t("budgetUpTo").replace("{amount}", amount(summary.maxPrice))}
              </span>
            ) : null}
            {summary.rooms ? (
              <span className={summaryChipClass}>{roomsLabelAr(summary.rooms)}</span>
            ) : null}
            <BuyRequestCta
              label={ownsRequest ? t("edit") : t("newRequest")}
              variant="secondary"
              size="compact"
              trackingLocation="match_page_edit"
            />
          </div>
        </div>

        {/* Desktop: the two ways to reach us. Phones get the bar at the bottom. */}
        <div className="hidden shrink-0 gap-2 lg:flex">
          <WhatsAppCta href={matchRequestHref(matchRef)} intent="buy" location="match_page_header">
            <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
            {t("barWhatsapp")}
          </WhatsAppCta>
          <CallLink location="match_page_header">{t("barCall")}</CallLink>
        </div>
      </header>

      <section aria-label={t("title")} className="mt-6">
        {matches.length ? (
          grid(matches)
        ) : (
          <div className="rounded-2xl border border-black/10 bg-black/[0.02] p-6 text-center">
            <p className="text-lg font-bold text-primary">{t("emptyTitle")}</p>
            <p className="mt-1 text-sm leading-relaxed text-black/70">{t("emptyBody")}</p>
            {!closest.length && suggestionText ? (
              <p className="mt-2 text-sm font-semibold text-primary">{suggestionText}</p>
            ) : null}
            <div className="mt-5 border-t border-black/10 pt-5">
              <AgentPitch
                t={t}
                matchRef={matchRef}
                title={t("agentTitle")}
                location="match_page_agent_empty"
              />
            </div>
          </div>
        )}
      </section>

      {matches.length > 0 && matches.length < FEW_MATCHES ? (
        <section className="mt-6 rounded-2xl border border-[#25D366]/30 bg-[#25D366]/[0.04] p-6">
          <AgentPitch
            t={t}
            matchRef={matchRef}
            title={t("agentFewTitle")}
            location="match_page_agent_few"
          />
        </section>
      ) : null}

      {closest.length ? (
        <section aria-labelledby="match-closest-title" className="mt-10">
          <h2 id="match-closest-title" className="lq-display text-xl font-bold text-primary">
            {t("closestTitle")}
          </h2>
          <p className="mt-1 text-sm text-black/70">{t("closestHint")}</p>
          <div className="mt-4">{grid(closest)}</div>
        </section>
      ) : null}

      {fallback.length ? (
        <section aria-labelledby="match-fallback-title" className="mt-10">
          <h2 id="match-fallback-title" className="lq-display text-xl font-bold text-primary">
            {t("fallbackTitle")}
          </h2>
          <p className="mt-1 text-sm text-black/70">{t("fallbackHint")}</p>
          <div className="mt-4">{grid(fallback)}</div>
        </section>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-2 gap-2 border-t border-black/10 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <WhatsAppCta
          href={matchRequestHref(matchRef)}
          intent="buy"
          location="match_page_bar"
          className="w-full"
        >
          <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
          {t("barWhatsapp")}
        </WhatsAppCta>
        <CallLink location="match_page_bar" className="w-full">
          {t("barCall")}
        </CallLink>
      </div>
    </div>
  );
}
