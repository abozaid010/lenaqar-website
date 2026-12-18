/**
 * `redirect_to` flag. Run with:
 * node --test src/lib/lenaqar/__tests__/redirect-to.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  DEFAULT_REDIRECT_TO,
  REDIRECT_TO,
  REDIRECT_TO_VALUES,
  SITE_REDIRECT_TO,
  URL_OVERRIDE_ENABLED,
  normalizeRedirectTo,
  postSubmitRedirect,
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

test("no site value and no override: whatsapp", () => {
  assert.equal(resolveRedirectTo(), "whatsapp");
  assert.equal(resolveRedirectTo({ siteValue: "", search: "" }), "whatsapp");
});

test("the site value is used when the URL has no override", () => {
  assert.equal(resolveRedirectTo({ siteValue: "matching" }), "matching");
  assert.equal(resolveRedirectTo({ siteValue: "whatsapp" }), "whatsapp");
});

test("an unknown site value falls back to the default", () => {
  assert.equal(resolveRedirectTo({ siteValue: "sms" }), "whatsapp");
});

test("the URL override is off: an ad link's redirect_to=matching still goes to WhatsApp", () => {
  assert.equal(URL_OVERRIDE_ENABLED, false);
  const adSearch =
    "?utm_source=meta&utm_medium=paid_social&utm_content=ad32&redirect_to=matching&card=district-5";
  assert.equal(resolveRedirectTo({ search: adSearch }), "whatsapp");
  assert.equal(resolveRedirectTo({ siteValue: "whatsapp", search: "?redirect_to=matching" }), "whatsapp");
});

test("when enabled, the URL override wins over the site value", () => {
  const on = { allowUrlOverride: true };
  assert.equal(
    resolveRedirectTo({ ...on, siteValue: "whatsapp", search: "?redirect_to=matching" }),
    "matching",
  );
  assert.equal(
    resolveRedirectTo({ ...on, siteValue: "matching", search: "?utm_source=fb&redirect_to=whatsapp" }),
    "whatsapp",
  );
});

test("when enabled, an unknown override is ignored", () => {
  assert.equal(
    resolveRedirectTo({ allowUrlOverride: true, siteValue: "matching", search: "?redirect_to=nope" }),
    "matching",
  );
});

test("a new request follows the flag, on any page", () => {
  const saveResult = { isEdit: false, matchRef: "K7Q2M9XD" };
  assert.equal(postSubmitRedirect({ flag: "whatsapp", pathname: "/", saveResult }), "whatsapp");
  assert.equal(postSubmitRedirect({ flag: "matching", pathname: "/", saveResult }), "matching");
  // "اكتب طلب جديد" on a match page, even one that shows the same reference.
  assert.equal(
    postSubmitRedirect({ flag: "whatsapp", pathname: "/requests/match/K7Q2M9XD", saveResult }),
    "whatsapp",
  );
});

test("an edit of the request its match page shows stays on that page", () => {
  assert.equal(
    postSubmitRedirect({
      flag: "whatsapp",
      pathname: "/requests/match/K7Q2M9XD",
      saveResult: { isEdit: true, matchRef: "K7Q2M9XD" },
    }),
    "matching",
  );
});

test("an edit sent from anywhere else follows the flag", () => {
  const saveResult = { isEdit: true, matchRef: "K7Q2M9XD" };
  assert.equal(postSubmitRedirect({ flag: "whatsapp", pathname: "/", saveResult }), "whatsapp");
  assert.equal(
    postSubmitRedirect({ flag: "whatsapp", pathname: "/requests/match/AAAAAAAA", saveResult }),
    "whatsapp",
  );
});

test("an unknown flag falls back to whatsapp", () => {
  assert.equal(postSubmitRedirect({ flag: "x", pathname: "/" }), "whatsapp");
});

test("the site value is a code constant: whatsapp", () => {
  assert.equal(SITE_REDIRECT_TO, "whatsapp");
  assert.equal(resolveRedirectTo(), "whatsapp");
});

test("the flag is never read from an environment variable", () => {
  const source = readFileSync(new URL("../redirect-to.js", import.meta.url), "utf8");
  assert.equal(/process\.env/.test(source), false, "redirect-to.js must not read process.env");
  const example = readFileSync(new URL("../../../../.env.example", import.meta.url), "utf8");
  assert.equal(/REDIRECT_TO/.test(example), false, ".env.example must not list the flag");
});
