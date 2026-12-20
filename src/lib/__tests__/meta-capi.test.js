/**
 * Server-side Lead (Meta Conversions API) and Consent Mode v2 signals. Run with:
 * node --test src/lib/__tests__/meta-capi.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  DEFAULT_GRAPH_API_VERSION,
  buildMetaLeadEvent,
  fbcFromUrl,
  metaCapiConfig,
  ownPageUrl,
  sendMetaEvent,
} from "../meta-capi.js";
import { CONSENT_MODE_DEFAULT, consentModeFor } from "../consent-mode.js";
import { CONSENT_STATE } from "../consent.js";

const NOW = 1_766_150_000_000;
const EVENT_ID = "3f1c2b9e-1d2a-4c55-9a77-0b1f2e3d4c5b";
const PAGE = "https://www.lenaqar.com/?utm_campaign=eu&fbclid=IwAR0abc_DEF-123#buy-request";

const config = (extra = {}) => ({
  ...metaCapiConfig({ META_CAPI_ACCESS_TOKEN: "test-token", ...extra }),
});

function recorder(response = { ok: true, status: 200 }) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (response instanceof Error) throw response;
    return response;
  };
  return { calls, fetchImpl };
}

test("config: no token means disabled; a bad API version falls back", () => {
  assert.equal(metaCapiConfig({}).enabled, false);
  assert.equal(metaCapiConfig({ META_CAPI_ACCESS_TOKEN: "  " }).enabled, false);
  const on = metaCapiConfig({ META_CAPI_ACCESS_TOKEN: "x", META_GRAPH_API_VERSION: "latest" });
  assert.equal(on.enabled, true);
  assert.equal(on.pixelId, "2373227956826089");
  assert.equal(on.apiVersion, DEFAULT_GRAPH_API_VERSION);
  assert.equal(metaCapiConfig({ META_CAPI_ACCESS_TOKEN: "x", META_GRAPH_API_VERSION: "v23.0" }).apiVersion, "v23.0");
});

test("page url: only our own https pages, without the #fragment", () => {
  assert.equal(ownPageUrl(PAGE), "https://www.lenaqar.com/?utm_campaign=eu&fbclid=IwAR0abc_DEF-123");
  assert.equal(ownPageUrl("https://lenaqar.com/opportunities"), "https://lenaqar.com/opportunities");
  assert.equal(ownPageUrl("https://evil.com/?x=lenaqar.com"), "");
  assert.equal(ownPageUrl("https://lenaqar.com.evil.com/"), "");
  assert.equal(ownPageUrl("http://www.lenaqar.com/"), "");
  assert.equal(ownPageUrl("not a url"), "");
  assert.equal(ownPageUrl(`https://www.lenaqar.com/?q=${"a".repeat(2100)}`), "");
});

test("fbc is built from the ad click id when there is no _fbc cookie", () => {
  assert.equal(fbcFromUrl(PAGE, NOW), `fb.1.${NOW}.IwAR0abc_DEF-123`);
  assert.equal(fbcFromUrl("https://www.lenaqar.com/", NOW), "");
  assert.equal(fbcFromUrl("https://www.lenaqar.com/?fbclid=<script>", NOW), "");
});

test("lead event: only the pixel's own signals, no personal details", () => {
  const event = buildMetaLeadEvent({
    eventId: EVENT_ID,
    pageUrl: PAGE,
    ip: "85.10.1.2",
    userAgent: "Mozilla/5.0",
    fbp: "fb.1.1766000000000.123456789",
    fbc: "",
    now: NOW,
  });
  assert.deepEqual(event, {
    event_name: "Lead",
    event_time: Math.floor(NOW / 1000),
    event_id: EVENT_ID,
    action_source: "website",
    event_source_url: "https://www.lenaqar.com/?utm_campaign=eu&fbclid=IwAR0abc_DEF-123",
    user_data: {
      client_ip_address: "85.10.1.2",
      client_user_agent: "Mozilla/5.0",
      fbp: "fb.1.1766000000000.123456789",
      fbc: `fb.1.${NOW}.IwAR0abc_DEF-123`,
    },
    custom_data: { content_name: "buyer_request", content_category: "buy" },
  });
  const keys = JSON.stringify(event);
  for (const pii of ["phone", "ph", "em", "fn", "ln", "name\""]) {
    assert.equal(keys.includes(`"${pii}"`), false, `no ${pii} in the event`);
  }
});

test("lead event: a real _fbc cookie wins; malformed cookies and ids are dropped", () => {
  const cookieFbc = "fb.1.1766000000000.IwAR_cookie";
  assert.equal(buildMetaLeadEvent({ eventId: EVENT_ID, pageUrl: PAGE, fbc: cookieFbc, now: NOW }).user_data.fbc, cookieFbc);
  const bad = buildMetaLeadEvent({ eventId: EVENT_ID, pageUrl: "", ip: "unknown", fbp: "x", fbc: "y", now: NOW });
  assert.deepEqual(bad.user_data, {});
  assert.equal("event_source_url" in bad, false);
  assert.equal(buildMetaLeadEvent({ eventId: "", pageUrl: PAGE }), null);
  assert.equal(buildMetaLeadEvent({ eventId: "bad id!", pageUrl: PAGE }), null);
});

test("send: token in the body, never in the address; test code passed through", async () => {
  const { calls, fetchImpl } = recorder();
  const event = buildMetaLeadEvent({ eventId: EVENT_ID, pageUrl: PAGE, now: NOW });
  const ok = await sendMetaEvent(event, config({ META_CAPI_TEST_EVENT_CODE: "TEST123" }), fetchImpl);
  assert.equal(ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://graph.facebook.com/${DEFAULT_GRAPH_API_VERSION}/2373227956826089/events`);
  assert.equal(calls[0].url.includes("test-token"), false);
  assert.equal(calls[0].body.access_token, "test-token");
  assert.equal(calls[0].body.test_event_code, "TEST123");
  assert.deepEqual(calls[0].body.data, [event]);
});

test("send: nothing without a token or an event; failures return false, never throw", async () => {
  const { calls, fetchImpl } = recorder();
  const event = buildMetaLeadEvent({ eventId: EVENT_ID, pageUrl: PAGE, now: NOW });
  assert.equal(await sendMetaEvent(event, metaCapiConfig({}), fetchImpl), false);
  assert.equal(await sendMetaEvent(null, config(), fetchImpl), false);
  assert.equal(calls.length, 0);

  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal(await sendMetaEvent(event, config(), recorder({ ok: false, status: 400 }).fetchImpl), false);
    assert.equal(await sendMetaEvent(event, config(), recorder(new Error("offline")).fetchImpl), false);
  } finally {
    console.error = quiet;
  }
});

test("consent mode: Egypt all granted, banner yes = analytics only, else all denied", () => {
  assert.deepEqual(consentModeFor(CONSENT_STATE.NOT_REQUIRED), {
    ad_storage: "granted",
    ad_user_data: "granted",
    ad_personalization: "granted",
    analytics_storage: "granted",
  });
  assert.deepEqual(consentModeFor(CONSENT_STATE.GRANTED), { ...CONSENT_MODE_DEFAULT, analytics_storage: "granted" });
  for (const state of [CONSENT_STATE.DENIED, CONSENT_STATE.ASK, CONSENT_STATE.CHECKING, CONSENT_STATE.SERVER, ""]) {
    assert.deepEqual(consentModeFor(state), CONSENT_MODE_DEFAULT);
  }
  assert.equal(Object.values(CONSENT_MODE_DEFAULT).every((value) => value === "denied"), true);
});

test("the server Lead is sent only from inside the consent gate", () => {
  const source = readFileSync(new URL("../analytics.js", import.meta.url), "utf8");
  const call = source.indexOf("sendBuyRequestLead(");
  const gate = source.lastIndexOf("whenTrackingAllowed(", call);
  assert.ok(call > 0 && gate > 0, "sendBuyRequestLead is called in analytics.js");
  assert.ok(call - gate < 120, "the call sits right inside whenTrackingAllowed");
  assert.equal(source.split("sendBuyRequestLead(").length, 2, "called in exactly one place");
});
