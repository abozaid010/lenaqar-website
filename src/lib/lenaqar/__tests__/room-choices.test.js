/**
 * Rooms chips. Run with:
 * node --test src/lib/lenaqar/__tests__/room-choices.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

import { roomOptionsFor } from "../room-choices.js";

const values = (options) => options.map((option) => option.value);

test("1+ to 5+ for an empty or small value", () => {
  assert.deepEqual(values(roomOptionsFor("")), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(values(roomOptionsFor("3")), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(roomOptionsFor("")[4], { value: "5", label: "5+" });
});

test("a minimum above five gets its own chip, so the sent value is the selected one", () => {
  assert.deepEqual(values(roomOptionsFor("6")), ["1", "2", "3", "4", "5", "6"]);
  assert.deepEqual(roomOptionsFor(7).at(-1), { value: "7", label: "7+" });
});

test("no extra chip for a value that is not a whole number", () => {
  assert.deepEqual(values(roomOptionsFor("abc")), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(values(roomOptionsFor("6.5")), ["1", "2", "3", "4", "5"]);
});
