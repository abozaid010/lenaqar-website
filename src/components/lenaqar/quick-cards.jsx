"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { formatPrice } from "@/utils/parse-amount";

/**
 * One horizontal row of quick-pick home cards, in two labelled groups (scrolls sideways on
 * a phone). Tapping a card fills the buy-request form; tapping it again takes that back.
 * Data and the fill rules: lib/lenaqar/quick-cards.js.
 */
export default function QuickCards({ rows, selected = "", onSelect }) {
  const { translate: tr } = useI18n();
  const scroller = useRef(null);
  const leadSlug = rows[0]?.cards[0]?.slug;

  // A ?card= link moves its card to the front after the first render; scroll-snap would
  // otherwise stay on the card that led before, leaving the picked one off-screen.
  useEffect(() => {
    scroller.current?.scrollTo({ left: 0 });
  }, [leadSlug]);

  return (
    <section aria-labelledby="quick-cards-title" className="-mx-4 space-y-2">
      <h3 id="quick-cards-title" className="px-4 text-sm font-semibold text-gray-800">
        {tr("lenaqar.quickCards.title")}
      </h3>
      <div
        ref={scroller}
        className="flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
      >
        {rows.map((group) => (
          <div key={group.id} role="group" aria-labelledby={`quick-group-${group.id}`} className="shrink-0">
            <p
              id={`quick-group-${group.id}`}
              className={`mb-1.5 text-xs font-bold ${
                group.id === "ready" ? "text-quick-ready" : "text-quick-accent"
              }`}
            >
              {tr(group.labelKey)}
            </p>
            <ul className="flex gap-2">
              {group.cards.map((card, index) => {
                const active = card.slug === selected;
                return (
                  <li key={card.slug} className="snap-start">
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelect?.(card)}
                      className={`relative block h-40 w-36 overflow-hidden rounded-xl border-2 bg-gray-200 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-quick-accent/40 ${
                        active ? "border-quick-accent" : "border-black/10 hover:border-quick-accent/50"
                      }`}
                    >
                      {card.image ? (
                        // Pre-sized local webp (~15 KB): a plain img loads faster than the optimizer.
                        // The photo fills the whole card; the text sits on a light dark strip over it.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={card.image}
                          alt=""
                          width={288}
                          height={320}
                          loading={index < 3 ? "eager" : "lazy"}
                          decoding="async"
                          className="absolute inset-0 size-full object-cover"
                        />
                      ) : (
                        <span aria-hidden="true" className="absolute inset-0 bg-quick-accent" />
                      )}
                      <span className="absolute inset-x-0 bottom-0 block bg-black/50 px-2 pb-1.5 pt-1 text-white">
                        <span className="block truncate text-sm font-bold">{card.name_ar}</span>
                        <span className="block truncate text-xs text-white/85">{card.area}</span>
                        <span className="mt-0.5 block truncate text-xs font-semibold">
                          {card.down_payment != null
                            ? tr("lenaqar.quickCards.downPayment").replace(
                                "{amount}",
                                formatPrice(card.down_payment),
                              )
                            : card.max_price != null
                              ? tr("lenaqar.quickCards.price").replace(
                                  "{amount}",
                                  formatPrice(card.max_price),
                                )
                              : tr("lenaqar.quickCards.noPrice")}
                        </span>
                      </span>
                      {active ? (
                        <span className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-quick-accent text-white shadow">
                          <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {selected ? (
        <p role="status" className="px-4 text-xs text-quick-ready">
          {tr("lenaqar.quickCards.selectedHint")}
        </p>
      ) : null}
    </section>
  );
}
