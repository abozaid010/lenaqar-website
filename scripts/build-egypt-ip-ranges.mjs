/**
 * Rebuild src/lib/egypt-ip-ranges.json: the IPv4 blocks registered in Egypt, from the
 * two registries that hold them (AFRINIC, RIPE NCC). Run about twice a year:
 *   node scripts/build-egypt-ip-ranges.mjs
 * A missing or moved block only means an Egyptian visitor is asked for consent.
 */
import { writeFileSync } from "node:fs";

const SOURCES = [
  "https://ftp.afrinic.net/stats/afrinic/delegated-afrinic-extended-latest",
  "https://ftp.ripe.net/pub/stats/ripencc/delegated-ripencc-extended-latest",
];
const toNumber = (ip) => ip.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);

const blocks = [];
for (const url of SOURCES) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  for (const line of (await response.text()).split("\n")) {
    // registry|country|type|first address|count|date|status
    const [, country, type, start, count, , status] = line.split("|");
    if (country !== "EG" || type !== "ipv4" || !/^(allocated|assigned)/.test(status)) continue;
    blocks.push([toNumber(start), toNumber(start) + Number(count) - 1]);
  }
}
if (blocks.length < 100) throw new Error(`only ${blocks.length} Egyptian blocks: not saved`);

blocks.sort((a, b) => a[0] - b[0]);
const ranges = [];
for (const [first, last] of blocks) {
  const previous = ranges.at(-1);
  if (previous && first <= previous[1] + 1) previous[1] = Math.max(previous[1], last);
  else ranges.push([first, last]);
}
const body = ranges.map((range) => `    [${range.join(", ")}]`).join(",\n");
writeFileSync(
  new URL("../src/lib/egypt-ip-ranges.json", import.meta.url),
  `{\n  "updated": "${new Date().toISOString().slice(0, 10)}",\n  "ranges": [\n${body}\n  ]\n}\n`
);
console.log(`${blocks.length} blocks -> ${ranges.length} ranges`);
