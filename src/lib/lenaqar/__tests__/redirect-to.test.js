/**
 * `redirect_to` flag. Run with:
 * node --test src/lib/lenaqar/__tests__/redirect-to.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_REDIRECT_TO,
  REDIRECT_TO,
  REDIRECT_TO_VALUES,
  normalizeRedirectTo,
  resolveRedirectTo,
} from "../redirect-to.js";

test("the enum is whatsapp and matching, whatsapp by default", () => {
  assert.deepEqual([...REDIRECT_TO_VALUES], ["whatsapp", "matching"]);
  assert.equal(DEFAULT_REDIRECT_TO, REDIRECT_TO.WHATSAPP);
});

test("normalizeRedirectTo keeps known values only", () => {
  assert.equal(normalizeRedirectTo("whatsapp"), "whatsapp");
  assert.equal(normalizeRedirectTo(" Matching "), "matching");
  assert.equal(normalizeRedirectTo("match"), "");
  assert.equal(normalizeRedirectTo(""), "");
  assert.equal(normalizeRedirectTo(undefined), "");
});

test("no env and no override: whatsapp", () => {
  assert.equal(resolveRedirectTo(), "whatsapp");
  assert.equal(resolveRedirectTo({ envValue: "", search: "" }), "whatsapp");
});

test("the env value sets the site value", () => {
  assert.equal(resolveRedirectTo({ envValue: "matching" }), "matching");
  assert.equal(resolveRedirectTo({ envValue: "whatsapp" }), "whatsapp");
});

test("an unknown env value falls back to the default", () => {
  assert.equal(resolveRedirectTo({ envValue: "sms" }), "whatsapp");
});

test("the URL override wins over the env value", () => {
  assert.equal(
    resolveRedirectTo({ envValue: "whatsapp", search: "?redirect_to=matching" }),
    "matching",
  );
  assert.equal(
    resolveRedirectTo({ envValue: "matching", search: "?utm_source=fb&redirect_to=whatsapp" }),
    "whatsapp",
  );
});

test("an unknown override is ignored", () => {
  assert.equal(
    resolveRedirectTo({ envValue: "matching", search: "?redirect_to=nope" }),
    "matching",
  );
});
