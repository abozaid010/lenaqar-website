import test from "node:test";
import assert from "node:assert/strict";
import { decideListingState, isLenaqarInventory, removedUnitPath } from "../listing-state.js";

const toUnit = async (raw) => (raw.totalPrice > 0 ? { code: raw.code, totalPrice: raw.totalPrice } : null);

function lookup(body) {
  const calls = [];
  const fn = async (code) => {
    calls.push(code);
    if (body instanceof Error) throw body;
    return body;
  };
  fn.calls = calls;
  return fn;
}

test("a code in the catalogue renders with no backend call", async () => {
  const lookupState = lookup(null);
  const out = await decideListingState({ code: "A1", catalog: [{ code: "A1" }], lookupState, toUnit });
  assert.deepEqual(out, { state: "live", unit: { code: "A1" } });
  assert.equal(lookupState.calls.length, 0);
});

test("not in the catalogue, backend live → render (created in the last poll interval)", async () => {
  const body = { status: true, data: { state: "live", listing: { code: "N1", totalPrice: 5 } } };
  const out = await decideListingState({ code: "N1", catalog: [], lookupState: lookup(body), toUnit });
  assert.deepEqual(out, { state: "live", unit: { code: "N1", totalPrice: 5 } });
});

test("backend live but not listable → not_found", async () => {
  const body = { status: true, data: { state: "live", listing: { code: "N1", totalPrice: 0 } } };
  const out = await decideListingState({ code: "N1", catalog: [], lookupState: lookup(body), toUnit });
  assert.deepEqual(out, { state: "not_found" });
});

test("removed → removed with its location", async () => {
  const location = { project: "Mountain View iCity", city: "Cairo", district: "New Cairo" };
  const body = { status: true, data: { state: "removed", location } };
  const out = await decideListingState({ code: "R1", catalog: [], lookupState: lookup(body), toUnit });
  assert.deepEqual(out, { state: "removed", location });
});

test("not_found → not_found", async () => {
  const body = { status: true, data: { state: "not_found", location: null } };
  assert.deepEqual(
    await decideListingState({ code: "X1", catalog: null, lookupState: lookup(body), toUnit }),
    { state: "not_found" },
  );
});

for (const [name, body] of [
  ["null body (network error, 429, non-OK)", null],
  ["backend 503 body", { status: false, code: 503 }],
  ["unknown state", { status: true, data: { state: "maybe" } }],
  ["thrown error", new Error("timeout")],
]) {
  test(`backend error → throws, never 404 or redirect: ${name}`, async () => {
    await assert.rejects(decideListingState({ code: "E1", catalog: null, lookupState: lookup(body), toUnit }));
  });
}

test("empty code → not_found with no backend call", async () => {
  const lookupState = lookup(null);
  assert.deepEqual(await decideListingState({ code: "", catalog: null, lookupState, toUnit }), { state: "not_found" });
  assert.equal(lookupState.calls.length, 0);
});

test("removed unit goes to its project page when LenaQar publishes one", () => {
  const find = (slug) => (slug === "mountain-view-icity" ? { slug } : null);
  assert.equal(
    removedUnitPath({ project: "Mountain View iCity", city: "Cairo", district: "New Cairo" }, find),
    "/projects/mountain-view-icity",
  );
});

test("removed unit without a project page goes to the most specific area page", () => {
  assert.equal(removedUnitPath({ project: "Unknown", city: "New Cairo", district: "Fifth Settlement" }), "/apartments-for-sale/fifth-settlement");
  assert.equal(removedUnitPath({ city: "Cairo", district: "Madinaty" }), "/apartments-for-sale/madinaty");
  assert.equal(removedUnitPath({ city: "Giza", district: "Sheikh Zayed" }), "/apartments-for-sale/sheikh-zayed");
  assert.equal(removedUnitPath({ city: "New Cairo" }), "/apartments-for-sale/new-cairo");
});

test("removed unit with no known place goes to /opportunities", () => {
  assert.equal(removedUnitPath({ project: "X", city: "Aswan", district: "" }), "/opportunities");
  assert.equal(removedUnitPath({}), "/opportunities");
  assert.equal(removedUnitPath(undefined), "/opportunities");
});

test("LenaQar inventory rule matches the walk's equality filters", () => {
  const inv = { purpose: "sell", isPrimary: false };
  assert.equal(isLenaqarInventory({ purpose: "sell", is_primary: false }, inv), true);
  assert.equal(isLenaqarInventory({ purpose: "sell", isPrimary: false }, inv), true);
  assert.equal(isLenaqarInventory({ purpose: "rent", is_primary: false }, inv), false);
  assert.equal(isLenaqarInventory({ purpose: "sell", is_primary: true }, inv), false);
  assert.equal(isLenaqarInventory({ purpose: "sell" }, inv), false); // missing is_primary: the walk's == false skips it too
  assert.equal(isLenaqarInventory(null, inv), false);
});
