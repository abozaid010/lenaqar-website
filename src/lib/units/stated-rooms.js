/**
 * Bedrooms a buyer may be shown. The backend keeps a count guessed at import (area bands) for search only and
 * marks it `roomsCountSource: "inferred"` (LENAAI-Agent src/utils/unit_rooms.py): it is never shown as a fact.
 */
export function isInferredRooms(unit) {
  return unit?.roomsCountSource === "inferred" || unit?.rooms_count_source === "inferred";
}
