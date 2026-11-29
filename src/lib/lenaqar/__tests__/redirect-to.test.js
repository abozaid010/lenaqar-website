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
