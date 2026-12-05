/**
 * Floor types — ground / typical / top — as the backend stores them: a unit's derived
 * `floorType`, and the floors a buyer accepts (`floor_types` on a requirement).
 */

export const FLOOR_TYPES = Object.freeze(["ground", "typical", "top"]);

/** The known floor types in `value` (a list or one name), lowercased, in order, without repeats. */
export function floorTypeValues(value) {
  const items = Array.isArray(value) ? value : [value];
  const names = [];
  for (const item of items) {
    const name = String(item ?? "").trim().toLowerCase();
    if (FLOOR_TYPES.includes(name) && !names.includes(name)) names.push(name);
  }
  return names;
}

/** `list` with `type` added (kept in ground / typical / top order) or removed. */
export function toggleFloorType(list, type) {
  const current = floorTypeValues(list);
  return current.includes(type)
    ? current.filter((name) => name !== type)
    : FLOOR_TYPES.filter((name) => name === type || current.includes(name));
}

/**
 * A unit's floor as one value: "أرضي" for 0, "5 · أخير" when the backend knows it is the
 * top floor, else the number; null when no floor is recorded.
 * @param {(key: string, fallback?: string) => string} translate
 */
export function unitFloorText(floor, floorType, translate) {
  if (floor === "" || floor == null) return null;
  const n = Number(floor);
  if (!Number.isInteger(n) || n < 0) return null;
  if (n === 0) return translate("lenaqar.floorType.ground");
  const [kind] = floorTypeValues(floorType);
  return kind && kind !== "ground"
    ? `${n} · ${translate(`lenaqar.floorType.${kind}`)}`
    : String(n);
}
