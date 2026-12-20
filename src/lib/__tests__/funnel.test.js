/**
 * Anonymous ad funnel (option B1). Run with:
 * node --test src/lib/__tests__/funnel.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  FUNNEL_STEPS,
  FUNNEL_STEP_FOR_EVENT,
  funnelDay,
  funnelHit,
  funnelLabel,
  parseFunnelHit,
} from "../funnel.js";
import { createFunnelStore, readFunnelTotals } from "../funnel-store.server.js";

const AD = {
  utm_source: "facebook",
  utm_campaign: "lenaqar_eu_premium_buyers_15m_dec2026",
  utm_content: "ad32_weather_home_44s_cash",
  utm_term: "should-not-be-sent",
  lead_code: "should-not-be-sent",
};
// 19 Dec 2026 23:30 UTC = 20 Dec 01:30 in Cairo.
const LATE = Date.UTC(2026, 11, 19, 23, 30);

async function tempDir(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "funnel-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("a hit carries only the step and three ad labels", () => {
  assert.deepEqual(funnelHit("landed", AD), {
    step: "landed",
    source: "facebook",
    campaign: "lenaqar_eu_premium_buyers_15m_dec2026",
    content: "ad32_weather_home_44s_cash",
  });
  assert.deepEqual(Object.keys(funnelHit("submitted", AD)).sort(), ["campaign", "content", "source", "step"]);
});

test("no ad campaign or an unknown step → nothing is counted", () => {
  assert.equal(funnelHit("landed", {}), null);
  assert.equal(funnelHit("landed", { utm_source: "facebook" }), null);
  assert.equal(funnelHit("purchase", AD), null);
  assert.equal(funnelHit("landed", null), null);
});

test("labels: odd characters become (other), missing become (none)", () => {
  assert.equal(funnelLabel("ad33_ready_homes_carousel"), "ad33_ready_homes_carousel");
  assert.equal(funnelLabel("  x  "), "x");
  assert.equal(funnelLabel("Ahmed 0100 123 4567"), "(other)");
  assert.equal(funnelLabel("a@b.com"), "(other)");
  assert.equal(funnelLabel("x".repeat(101)), "(other)");
  assert.equal(funnelLabel(""), "(none)");
  assert.equal(funnelLabel(42), "(none)");
  assert.equal(funnelHit("landed", { utm_campaign: "c" }).content, "(none)");
});

test("server parsing never trusts extra fields", () => {
  const hit = parseFunnelHit({ step: "whatsapp", campaign: "c1", content: "ad1", ip: "1.2.3.4", phone: "0100" });
  assert.deepEqual(hit, { step: "whatsapp", source: "(none)", campaign: "c1", content: "ad1" });
  assert.equal(parseFunnelHit("landed"), null);
  assert.equal(parseFunnelHit(null), null);
});

test("GA events map onto the four steps", () => {
  assert.deepEqual([...new Set(Object.values(FUNNEL_STEP_FOR_EVENT))].sort(), [...FUNNEL_STEPS].filter((s) => s !== "landed").sort());
});

test("the day is Cairo's", () => {
  assert.equal(funnelDay(LATE), "2026-12-20");
});

test("store: daily totals per container file; a report sums blue + green", async (t) => {
  const dir = await tempDir(t);
  const blue = createFunnelStore({ dir, instance: "lenaqar-web-blue", now: () => LATE, flushDelayMs: 10_000 });
  const green = createFunnelStore({ dir, instance: "lenaqar-web-green", now: () => LATE, flushDelayMs: 10_000 });
  await blue.add(funnelHit("landed", AD));
  await blue.add(funnelHit("landed", AD));
  await green.add(funnelHit("landed", AD));
  await green.add(funnelHit("submitted", AD));
  await blue.flush();
  await green.flush();

  assert.deepEqual((await readdir(path.join(dir, "funnel"))).sort(), [
    "2026-12-20.lenaqar-web-blue.json",
    "2026-12-20.lenaqar-web-green.json",
  ]);
  const key = "|facebook|lenaqar_eu_premium_buyers_15m_dec2026|ad32_weather_home_44s_cash";
  assert.deepEqual(await readFunnelTotals(dir), { "2026-12-20": { [`landed${key}`]: 3, [`submitted${key}`]: 1 } });
  assert.deepEqual(await readFunnelTotals(dir, { since: "2026-12-21" }), {});

  const saved = await readFile(path.join(dir, "funnel", "2026-12-20.lenaqar-web-blue.json"), "utf8");
  assert.doesNotMatch(saved, /should-not-be-sent|\d+\.\d+\.\d+\.\d+/);
});

test("store: a restarted container carries on from its saved totals", async (t) => {
  const dir = await tempDir(t);
  const first = createFunnelStore({ dir, instance: "web", now: () => LATE, flushDelayMs: 10_000 });
  await first.add(funnelHit("landed", AD));
  await first.flush();
  const restarted = createFunnelStore({ dir, instance: "web", now: () => LATE, flushDelayMs: 10_000 });
  await restarted.add(funnelHit("landed", AD));
  await restarted.flush();
  const day = (await readFunnelTotals(dir))["2026-12-20"];
  assert.equal(Object.values(day)[0], 2);
});

test("store: a broken file is skipped, not fatal", async (t) => {
  const dir = await tempDir(t);
  await mkdir(path.join(dir, "funnel"), { recursive: true });
  await writeFile(path.join(dir, "funnel", "2026-12-20.bad.json"), "{not json", "utf8");
  await writeFile(path.join(dir, "funnel", "notes.txt"), "x", "utf8");
  assert.deepEqual(await readFunnelTotals(dir), {});
  assert.deepEqual(await readFunnelTotals(path.join(dir, "missing")), {});
});

test("browser: the funnel is sent outside the consent gate, only from trackGa and the landing", () => {
  const source = readFileSync(new URL("../analytics.js", import.meta.url), "utf8");
  assert.match(source, /if \(typeof window === "undefined" \|\| !name\) return;\n(.*\n)?  if \(FUNNEL_STEP_FOR_EVENT\[name\] && params\.cta_intent !== "network"\) \{\n {4}sendFunnelStep/);
  // No cookie and no storage write in the sender.
  const sender = source.slice(source.indexOf("export function sendFunnelStep"), source.indexOf("/** The landing page"));
  assert.doesNotMatch(sender, /document\.cookie|localStorage|sessionStorage\.setItem/);
  const route = readFileSync(new URL("../../app/api/funnel/route.js", import.meta.url), "utf8");
  assert.doesNotMatch(route, /console\.(log|info)|writeFile/);
});

test("funnel route and CAPI lead key the rate limit on nginx's address, not the client-written first XFF entry", async () => {
  const { readFileSync } = await import("node:fs");
  for (const path of ["src/app/api/funnel/route.js", "src/app/(lenaqar)/_actions/track-lead.js"]) {
    const src = readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /split\(","\)\[0\]/, `${path} trusts the first X-Forwarded-For entry`);
    assert.match(src, /import \{ clientIp \} from "@\/lib\/egypt-ip"/, `${path} must use clientIp()`);
  }
});
