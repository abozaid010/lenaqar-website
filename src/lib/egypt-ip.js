import data from "./egypt-ip-ranges.json" with { type: "json" };

function toNumber(ip) {
  const parts = ip.split(".");
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) < 256)) {
    return null;
  }
  return parts.reduce((sum, part) => sum * 256 + Number(part), 0);
}

/** True only for an IPv4 address registered in Egypt. IPv6 and unreadable values: false. */
export function isEgyptianIp(value) {
  const ip = toNumber(String(value ?? "").trim().replace(/^::ffff:/i, ""));
  if (ip === null) return false;
  let low = 0;
  let high = data.ranges.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const [first, last] = data.ranges[middle];
    if (ip < first) high = middle - 1;
    else if (ip > last) low = middle + 1;
    else return true;
  }
  return false;
}

/**
 * The visitor's address as nginx saw it. `x-real-ip` is set by nginx; in
 * `x-forwarded-for` only the last entry is, the ones before it can be invented.
 */
export function clientIp(headers) {
  return headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "";
}
