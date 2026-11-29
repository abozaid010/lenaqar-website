/**
 * Rooms chips of the buy-request form: "N+" because matching reads `roomsCount` as a
 * floor (at least N rooms).
 */
export const ROOM_CHOICES = [1, 2, 3, 4, 5];

/**
 * The chips to show for the current value. A saved or typed minimum above the last chip
 * ("6 غرف") gets its own chip, so what is selected is what is sent: a "5+" standing in
 * for 6 would show "at least five" while matching still leaves five-room units out.
 * @param {string | number} value the form's `roomsCount`
 * @returns {{ value: string, label: string }[]}
 */
export function roomOptionsFor(value) {
  const n = Number(value);
  const choices = [...ROOM_CHOICES];
  if (Number.isInteger(n) && n > ROOM_CHOICES[ROOM_CHOICES.length - 1]) choices.push(n);
  return choices.map((count) => ({ value: String(count), label: `${count}+` }));
}
