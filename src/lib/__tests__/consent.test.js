/**
 * Tracking consent gate. Run with:
 * node --test src/lib/__tests__/consent.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  CONSENT,
  CONSENT_MAX_AGE_MS,
  CONSENT_STATE,
  CONSENT_STORAGE_KEY,
  CONSENT_VERSION,
  parseStoredConsent,
  trackerCookieNames,
  zoneNeedsConsent,
} from "../consent.js";

/** A fresh module (no answer in memory) in a fake browser in `timeZone`. */
let copy = 0;
async function browser({ timeZone, storage = new Map(), throws = false }) {
  const fail = () => {
    throw new Error("blocked");
  };
  globalThis.window = {
    localStorage: {
      getItem: (key) => (throws ? fail() : storage.get(key) ?? null),
      setItem: (key, value) => (throws ? fail() : storage.set(key, value)),
    },
  };
  Intl.DateTimeFormat = () => ({ resolvedOptions: () => ({ timeZone }) });
  return import(`../consent.js?copy=${(copy += 1)}`);
}

test.afterEach(() => {
  delete globalThis.window;
});

test("the five ad countries and the rest of Europe are asked; Egypt and the Gulf are not", () => {
  for (const zone of [
    "Europe/Berlin",
    "Europe/Amsterdam",
    "Europe/Paris",
    "Europe/Stockholm",
    "Europe/London",
    "Asia/Nicosia",
    "Atlantic/Canary",
  ]) {
    assert.equal(zoneNeedsConsent(zone), true, zone);
  }
  for (const zone of ["Africa/Cairo", "Asia/Dubai", "Asia/Riyadh", "America/New_York"]) {
    assert.equal(zoneNeedsConsent(zone), false, zone);
  }
});

test("an unreadable time zone is asked, not tracked", () => {
  for (const zone of ["", undefined, null, 5]) assert.equal(zoneNeedsConsent(zone), true);
});

test("a stored answer counts only when valid, current and recent", () => {
  const now = 1_800_000_000_000;
  const raw = (over) =>
    JSON.stringify({ value: "granted", version: CONSENT_VERSION, at: now - 1000, ...over });
  assert.equal(parseStoredConsent(raw(), now), CONSENT.GRANTED);
  assert.equal(parseStoredConsent(raw({ value: "denied" }), now), CONSENT.DENIED);
  assert.equal(parseStoredConsent(raw({ value: "yes" }), now), "");
  assert.equal(parseStoredConsent(raw({ version: 0 }), now), "");
  assert.equal(parseStoredConsent(raw({ at: now - CONSENT_MAX_AGE_MS - 1 }), now), "");
  assert.equal(parseStoredConsent(raw({ at: now + 5000 }), now), "");
  assert.equal(parseStoredConsent(raw({ at: undefined }), now), "");
  for (const bad of [null, "", "{", "null", "true"]) assert.equal(parseStoredConsent(bad, now), "");
});

test("on the server nothing is allowed", async () => {
  const consent = await import("../consent.js");
  assert.equal(consent.getConsentState(), CONSENT_STATE.SERVER);
  assert.equal(consent.isTrackingAllowed(), false);
});

test("Europe: blocked until accepted, and the answer is stored and announced", async () => {
  const storage = new Map();
  const consent = await browser({ timeZone: "Europe/Berlin", storage });
  assert.equal(consent.getConsentState(), CONSENT_STATE.ASK);
  assert.equal(consent.isTrackingAllowed(), false);

  let calls = 0;
  const stop = consent.subscribeConsent(() => (calls += 1));
  consent.saveConsent(CONSENT.GRANTED);
  stop();
  assert.equal(calls, 1);
  assert.equal(consent.isTrackingAllowed(), true);

  const nextVisit = await browser({ timeZone: "Europe/Berlin", storage });
  assert.equal(nextVisit.getConsentState(), CONSENT_STATE.GRANTED);
});

test("a rejection blocks tracking on the next visit too, also outside Europe", async () => {
  const storage = new Map();
  (await browser({ timeZone: "Europe/Paris", storage })).saveConsent(CONSENT.DENIED);
  for (const timeZone of ["Europe/Paris", "Africa/Cairo"]) {
    const consent = await browser({ timeZone, storage });
    assert.equal(consent.getConsentState(), CONSENT_STATE.DENIED);
    assert.equal(consent.isTrackingAllowed(), false);
  }
});

test("Egypt keeps tracking with no question", async () => {
  const consent = await browser({ timeZone: "Africa/Cairo" });
  assert.equal(consent.getConsentState(), CONSENT_STATE.NOT_REQUIRED);
  assert.equal(consent.isTrackingAllowed(), true);
});

test("blocked storage: asked, then the answer holds for the page view", async () => {
  const consent = await browser({ timeZone: "Europe/London", throws: true });
  assert.equal(consent.isTrackingAllowed(), false);
  consent.saveConsent(CONSENT.DENIED);
  assert.equal(consent.getConsentState(), CONSENT_STATE.DENIED);
});

test("an unknown answer is ignored", async () => {
  const storage = new Map();
  const consent = await browser({ timeZone: "Europe/London", storage });
  consent.saveConsent("maybe");
  assert.equal(storage.has(CONSENT_STORAGE_KEY), false);
  assert.equal(consent.getConsentState(), CONSENT_STATE.ASK);
});

test("only the trackers' cookies are picked for deletion", () => {
  assert.deepEqual(
    trackerCookieNames("_ga=1; _ga_3QC63HK3DQ=2; lang=ar; _fbp=3; session=4; _fbc=5"),
    ["_ga", "_ga_3QC63HK3DQ", "_fbp", "_fbc"]
  );
  assert.deepEqual(trackerCookieNames(""), []);
});

test("every sender checks the gate, and no tracker is in the server HTML", () => {
  const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const pixel = read("lib/meta-pixel.js");
  const senders = pixel.match(/export async function trackMeta\w+/g);
  assert.equal(pixel.match(/if \(!canTrack\(\)\) return;/g).length, senders.length);
  assert.match(read("lib/analytics.js"), /if \(!isTrackingAllowed\(\)\) return;/);
  assert.doesNotMatch(read("app/layout.jsx"), /gtag|fbq|noscript|next\/script/i);
});
