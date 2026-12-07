import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { hasUnverifiedMarkers, isSearchIndexable } from "../guides/seo-trust.js";
import { REAL_UNITS_GUIDES, realUnitsConfigForGuide, selectRealUnits } from "../guides/real-units.js";

const CONTENT_ROOT = path.join(process.cwd(), "content", "guides");

/** Owner decision 2026-12-06: these 12 guides are indexed and linked (Search Console "noindex" fix). */
const GSC_GUIDES = [
  "sheikh-zayed/pros-cons",
  "6th-of-october/pros-cons",
  "fifth-settlement/pros-cons",
  "madinaty/pros-cons",
  "new-cairo/pros-cons",
  "mostakbal-city/pros-cons",
  "mostakbal-city/real-units",
  "compare/el-shorouk-vs-fifth-settlement",
  "compare/madinaty-vs-mostakbal-city",
  "compare/sheikh-zayed-vs-6th-of-october",
  "buying/buying-resale-step-by-step",
  "buying/youth-social-housing-resale",
];

function readGuide(rel) {
  const { data, content } = matter(fs.readFileSync(path.join(CONTENT_ROOT, `${rel}.md`), "utf8"));
  return { ...data, body: content.trim() };
}

const PHONE_RE = /(?<!\d)(?:\+?20|0020)?0?1[0125][\s-]?\d{3,4}[\s-]?\d{4}(?!\d)/;

for (const rel of GSC_GUIDES) {
  test(`${rel} is indexable, with no review placeholder and no phone number`, () => {
    const guide = readGuide(rel);
    assert.equal(isSearchIndexable(guide), true);
    assert.equal(hasUnverifiedMarkers(guide), false);
    const text = JSON.stringify(guide);
    assert.ok(!text.includes("تحت المراجعة"), "تحت المراجعة");
    assert.ok(!text.includes("needs_numbers"), "internal status word");
    assert.ok(!PHONE_RE.test(text), "phone number");
  });
}

test("real-units guides carry no hard-coded unit links (the live table lists them)", () => {
  for (const guidePath of Object.keys(REAL_UNITS_GUIDES)) {
    const guide = readGuide(guidePath.replace("/guides/", ""));
    assert.ok(!/\/opportunities\/[A-Za-z0-9]/.test(guide.body), guidePath);
  }
});

test("selectRealUnits matches the place by city/district token, priced units only, display fields only", () => {
  const config = realUnitsConfigForGuide("/guides/fifth-settlement/real-units/");
  const units = [
    { code: "F1", city: "new cairo", district: "Fifth Settlement", project: "Mivida", totalPrice: 5, landArea: 120, owner_mobile: "0100" },
    { code: "M1", city: "new cairo", district: "madinaty", project: "Madinaty", totalPrice: 6 },
    { code: "F2", city: "new cairo", district: "fifth settlement", totalPrice: 0 },
    { code: "F3", city: "new cairo", district: "fifth settlement", projectAr: "ميفيدا", totalPrice: 9 },
    { code: "F1", city: "new cairo", district: "fifth settlement", totalPrice: 5 },
  ];
  assert.deepEqual(selectRealUnits(units, config), [
    { code: "F1", project: "Mivida", area: 120, totalPrice: 5 },
    { code: "F3", project: "ميفيدا", area: null, totalPrice: 9 },
  ]);
  assert.equal(selectRealUnits(units, config, 1).length, 1);
  assert.deepEqual(selectRealUnits(units, null), []);
  const zayed = realUnitsConfigForGuide("/guides/sheikh-zayed/real-units");
  assert.deepEqual(selectRealUnits([{ code: "Z1", city: "Sheikh Zayed", district: "new zayed", totalPrice: 7 }], zayed).map((u) => u.code), ["Z1"]);
});

/** Owner decision 2026-12-07: index every guide. A guide that is not ready stays out of content/guides. */
function allGuideFiles(dir = CONTENT_ROOT, rel = "") {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith("_")) return [];
    const next = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return allGuideFiles(path.join(dir, entry.name), next);
    return entry.name.endsWith(".md") ? [next.slice(0, -3)] : [];
  });
}

test("every guide is published and indexable", () => {
  const files = allGuideFiles();
  assert.ok(files.length >= 54, `found ${files.length} guides`);
  const notIndexed = files.filter((rel) => {
    const guide = readGuide(rel);
    return guide.status !== "published" || !isSearchIndexable(guide);
  });
  assert.deepEqual(notIndexed, []);
});
