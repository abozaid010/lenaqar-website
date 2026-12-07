import Link from "next/link";
import { formatEgpNumber } from "@/lib/lenaqar/metrics";

/**
 * Live units for a "real units" guide (server component). Units come from the
 * LenaQar catalogue at render time, so a sold or hidden unit is never linked.
 * With the catalogue unavailable it still renders a link to all opportunities.
 */
export default function GuideRealUnits({ realUnits }) {
  if (!realUnits) return null;
  const { placeAr, units } = realUnits;

  return (
    <section className="mt-12" aria-labelledby="guide-real-units">
      <h2 id="guide-real-units" className="text-xl sm:text-2xl font-bold text-primary mb-3">
        وحدات معروضة دلوقتي على لينا عقار في {placeAr}
      </h2>
      {units?.length ? (
        <div className="my-6 overflow-x-auto rounded-xl border border-primary/15">
          <table className="min-w-full text-sm text-start">
            <thead className="bg-primary/[0.06] text-primary">
              <tr>
                <th className="px-3 py-2 font-bold text-start whitespace-nowrap">المشروع</th>
                <th className="px-3 py-2 font-bold text-start whitespace-nowrap">المساحة (م²)</th>
                <th className="px-3 py-2 font-bold text-start whitespace-nowrap">السعر المعروض (جنيه)</th>
                <th className="px-3 py-2 font-bold text-start whitespace-nowrap">الوحدة</th>
              </tr>
            </thead>
            <tbody>
              {units.map((unit) => (
                <tr key={unit.code}>
                  <td className="px-3 py-2 border-t border-primary/10 text-black/80 align-top">
                    {unit.project || "—"}
                  </td>
                  <td className="px-3 py-2 border-t border-primary/10 text-black/80 align-top tabular-nums">
                    {unit.area ?? "—"}
                  </td>
                  <td className="px-3 py-2 border-t border-primary/10 text-black/80 align-top tabular-nums" dir="ltr">
                    {formatEgpNumber(unit.totalPrice)}
                  </td>
                  <td className="px-3 py-2 border-t border-primary/10 align-top">
                    <Link
                      href={`/opportunities/${encodeURIComponent(unit.code)}`}
                      className="font-bold text-primary underline underline-offset-4"
                    >
                      {unit.code}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-black/80 leading-relaxed">
          {units
            ? `مفيش وحدات معروضة في ${placeAr} دلوقتي. الجدول بيتحدث لوحده أول ما تتضاف وحدة.`
            : "القائمة مش متاحة دلوقتي."}
        </p>
      )}
      <p className="mt-2 text-sm text-black/70">
        دي أسعار معروضة من البائعين، مش أسعار بيع مضمونة. الوحدة اللي بتتباع أو بتتشال بتختفي من القائمة
        تلقائيًا.
      </p>
      <p className="mt-4 text-sm">
        <Link href="/opportunities" className="font-bold text-primary underline underline-offset-4">
          شوف كل الفرص على لينا عقار
        </Link>
      </p>
    </section>
  );
}
