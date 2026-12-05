/**
 * Floor types on the buy request and the unit page. Run with:
 * node --test src/lib/lenaqar/__tests__/floor-types.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

import { buildPublicBuyRequirement } from "../buy-request-payload.js";
import { floorTypeValues, toggleFloorType, unitFloorText } from "../floor-types.js";

const labels = { "lenaqar.floorType.ground": "أرضي", "lenaqar.floorType.top": "أخير" };
const t = (key) => labels[key] ?? key;
const form = { places: [{ city: "cairo", district: "new cairo" }], buildingType: "apartment", max_price: 3000000 };

test("floor types keep only known names; a tap adds or removes one, in order", () => {
  assert.deepEqual(floorTypeValues(["Top", "roof", "ground", "top"]), ["top", "ground"]);
  assert.deepEqual(toggleFloorType(["top"], "ground"), ["ground", "top"]);
  assert.deepEqual(toggleFloorType(["ground", "top"], "top"), ["ground"]);
});

test("the request sends the floors picked, [] when a saved choice was un-picked, nothing otherwise", () => {
  const picked = buildPublicBuyRequirement({ ...form, floor_types: ["typical", "top"] });
  assert.deepEqual(picked.requirement.floor_types, ["typical", "top"]);
  const cleared = buildPublicBuyRequirement({ ...form, floor_types: [], loadedFloorTypes: ["ground"] });
  assert.deepEqual(cleared.requirement.floor_types, []);
  assert.equal("floor_types" in buildPublicBuyRequirement({ ...form, floor_types: [] }).requirement, false);
});

test("a unit's floor reads ground for 0 and names the top floor beside its number", () => {
  assert.equal(unitFloorText(0, null, t), "أرضي");
  assert.equal(unitFloorText("5", "top", t), "5 · أخير");
  assert.equal(unitFloorText(2, null, t), "2");
  assert.equal(unitFloorText("", "top", t), null);
});
