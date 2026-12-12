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
} from "../consent.js";
import { clientIp, isEgyptianIp } from "../egypt-ip.js";

const realFetch = globalThis.fetch;
const inRegion = (egypt) => async () => ({ ok: true, json: async () => ({ egypt }) });

/**
 * One open tab: a fresh module in a fake browser. Tabs given the same `storage` share it,
 * and like a real browser, a write fires `storage` in the other tabs only.
 */
let copy = 0;
const tabs = new Set();
async function openTab({ timeZone, storage = new Map(), throws = false, fetch = inRegion(false) }) {
  const fail = () => {
    throw new Error("blocked");
  };
  const tab = new EventTarget();
  tab.storage = storage;
  tab.localStorage = {
    getItem: (key) => (throws === true ? fail() : storage.get(key) ?? null),
    setItem: (key, value) => {
      if (throws) fail();
      storage.set(key, value);
      for (const other of tabs) {
        if (other === tab || other.storage !== storage) continue;
        activate(other);
        other.dispatchEvent(Object.assign(new Event("storage"), { key }));
      }
      activate(tab);
    },
  };
  const activate = (target) => {
    globalThis.window = target;
    globalThis.fetch = target.fetch;
    Intl.DateTimeFormat = () => ({ resolvedOptions: () => ({ timeZone: target.timeZone }) });
  };
  Object.assign(tab, { fetch, timeZone });
  tabs.add(tab);
  activate(tab);
  const consent = await import(`../consent.js?copy=${(copy += 1)}`);
  return { ...consent, focus: () => activate(tab) };
}

test.afterEach(() => {
  delete globalThis.window;
  globalThis.fetch = realFetch;
  tabs.clear();
});

test("every time zone outside Egypt is asked, and so is an unreadable one", async () => {
  for (const timeZone of ["Europe/Berlin", "Europe/London", "Asia/Dubai", "America/New_York", "", undefined]) {
    const consent = await openTab({ timeZone });
    assert.equal(consent.getConsentState(), CONSENT_STATE.ASK, String(timeZone));
    assert.equal(consent.isTrackingAllowed(), false);
  }
});

test("a phone in Europe left on Cairo time is asked, and its held events are dropped", async () => {
  const consent = await openTab({ timeZone: "Africa/Cairo", fetch: inRegion(false) });
  const sent = [];
  consent.whenTrackingAllowed(() => sent.push("early"));
  assert.equal(consent.getConsentState(), CONSENT_STATE.CHECKING);
  assert.equal(consent.isTrackingAllowed(), false);
  await consent.checkRegion();
  assert.equal(consent.getConsentState(), CONSENT_STATE.ASK);
  consent.saveConsent(CONSENT.GRANTED);
  consent.whenTrackingAllowed(() => sent.push("after accept"));
  assert.deepEqual(sent, ["after accept"]);
});

test("Egypt (clock and address): no question, and held events are sent once", async () => {
  let requests = 0;
  const fetch = async () => ((requests += 1), inRegion(true)());
  const consent = await openTab({ timeZone: "Africa/Cairo", fetch });
  const sent = [];
  consent.whenTrackingAllowed(() => sent.push("early"));
  assert.deepEqual(sent, []);
  await Promise.all([consent.checkRegion(), consent.checkRegion()]);
  await consent.checkRegion();
  assert.equal(requests, 1);
  assert.equal(consent.getConsentState(), CONSENT_STATE.NOT_REQUIRED);
  assert.deepEqual(sent, ["early"]);
});

test("when the address check fails, the visitor is asked", async () => {
  const failures = [
    async () => ({ ok: false, json: async () => ({ egypt: true }) }),
    async () => ({ ok: true, json: async () => ({}) }),
    async () => ({ ok: true, json: async () => null }),
    async () => {
      throw new Error("offline");
    },
  ];
  for (const fetch of failures) {
    const consent = await openTab({ timeZone: "Africa/Cairo", fetch });
    await consent.checkRegion();
    assert.equal(consent.getConsentState(), CONSENT_STATE.ASK);
  }
});

test("rejecting in one tab stops another open tab at once, and tells it", async () => {
  const storage = new Map();
  const first = await openTab({ timeZone: "Europe/Berlin", storage });
  first.saveConsent(CONSENT.GRANTED);
  const states = [];
  first.subscribeConsent(() => states.push(first.getConsentState()));
  assert.equal(first.isTrackingAllowed(), true);

  const second = await openTab({ timeZone: "Europe/Berlin", storage });
  second.saveConsent(CONSENT.DENIED);

  first.focus();
  assert.deepEqual(states, [CONSENT_STATE.DENIED]);
  assert.equal(first.isTrackingAllowed(), false);
  const sent = [];
  first.whenTrackingAllowed(() => sent.push("late"));
  assert.deepEqual(sent, []);
});

test("other storage keys do not wake the listener; clearing everything does", async () => {
  const consent = await openTab({ timeZone: "Europe/Berlin" });
  let calls = 0;
  const stop = consent.subscribeConsent(() => (calls += 1));
  const fire = (key) => window.dispatchEvent(Object.assign(new Event("storage"), { key }));
  fire("cart");
  assert.equal(calls, 0);
  fire(null);
  assert.equal(calls, 1);
  stop();
  fire(CONSENT_STORAGE_KEY);
  assert.equal(calls, 1);
});

test("a rejection that cannot be saved still beats an older saved acceptance", async () => {
  const storage = new Map();
  (await openTab({ timeZone: "Europe/Berlin", storage })).saveConsent(CONSENT.GRANTED);
  const consent = await openTab({ timeZone: "Europe/Berlin", storage, throws: "on write" });
  assert.equal(consent.isTrackingAllowed(), true);
  consent.saveConsent(CONSENT.DENIED);
  assert.equal(consent.isTrackingAllowed(), false);
});

test("only addresses registered in Egypt count, at the exact edges of a block", () => {
  const { ranges, updated } = JSON.parse(
    readFileSync(new URL("../egypt-ip-ranges.json", import.meta.url), "utf8")
  );
  const toIp = (n) => [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join(".");
  assert.match(updated, /^\d{4}-\d{2}-\d{2}$/);
  ranges.forEach(([first, last], index) => {
    assert.ok(first <= last && (index === 0 || first > ranges[index - 1][1] + 1), `range ${index}`);
    assert.equal(isEgyptianIp(toIp(first)), true);
    assert.equal(isEgyptianIp(toIp(last)), true);
    assert.equal(isEgyptianIp(toIp(first - 1)), false);
    assert.equal(isEgyptianIp(toIp(last + 1)), false);
  });
  assert.equal(isEgyptianIp(`::ffff:${toIp(ranges[0][0])}`), true);
  for (const other of ["8.8.8.8", "127.0.0.1", "2a00:1450::1", "999.1.1.1", "1.2.3", "", null, undefined]) {
    assert.equal(isEgyptianIp(other), false, String(other));
  }
});

test("the address comes from nginx, not from a value the visitor can add", () => {
  assert.equal(clientIp(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" })), "1.1.1.1");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "9.9.9.9, 2.2.2.2" })), "2.2.2.2");
  assert.equal(clientIp(new Headers()), "");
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
  const consent = await openTab({ timeZone: "Europe/Berlin", storage });
  assert.equal(consent.getConsentState(), CONSENT_STATE.ASK);
  assert.equal(consent.isTrackingAllowed(), false);

  let calls = 0;
  const stop = consent.subscribeConsent(() => (calls += 1));
  consent.saveConsent(CONSENT.GRANTED);
  stop();
  assert.equal(calls, 1);
  assert.equal(consent.isTrackingAllowed(), true);

  const nextVisit = await openTab({ timeZone: "Europe/Berlin", storage });
  assert.equal(nextVisit.getConsentState(), CONSENT_STATE.GRANTED);
});

test("a rejection blocks tracking on the next visit too, also outside Europe", async () => {
  const storage = new Map();
  (await openTab({ timeZone: "Europe/Paris", storage })).saveConsent(CONSENT.DENIED);
  for (const timeZone of ["Europe/Paris", "Africa/Cairo"]) {
    const consent = await openTab({ timeZone, storage });
    assert.equal(consent.getConsentState(), CONSENT_STATE.DENIED);
    assert.equal(consent.isTrackingAllowed(), false);
  }
});

test("blocked storage: asked, then the answer holds for the page view", async () => {
  const consent = await openTab({ timeZone: "Europe/London", throws: true });
  assert.equal(consent.isTrackingAllowed(), false);
  consent.saveConsent(CONSENT.DENIED);
  assert.equal(consent.getConsentState(), CONSENT_STATE.DENIED);
});

test("an unknown answer is ignored", async () => {
  const storage = new Map();
  const consent = await openTab({ timeZone: "Europe/London", storage });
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

test("every sender goes through the gate, and no tracker is in the server HTML", () => {
  const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const pixel = read("lib/meta-pixel.js");
  const senders = pixel.match(/export function trackMeta\w+\([^)]*\) \{\n {2}send\(/g);
  assert.equal(senders.length, pixel.match(/export (async )?function trackMeta/g).length);
  assert.equal(pixel.match(/window\.fbq\(/g).length, 1);
  const ga = read("lib/analytics.js");
  assert.match(ga, /whenTrackingAllowed\(\(\) => \{\s+initGoogleAnalytics\(\);\s+window\.gtag\("event"/);
  assert.equal(ga.match(/window\.gtag\("event"/g).length, 1);
  assert.doesNotMatch(read("app/layout.jsx"), /gtag|fbq|noscript|next\/script/i);
});
