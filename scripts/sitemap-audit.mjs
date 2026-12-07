#!/usr/bin/env node
/**
 * Post-deploy sitemap + privacy audit (Search Console plan v7, W6).
 *
 *   node scripts/sitemap-audit.mjs                       # production
 *   node scripts/sitemap-audit.mjs --base http://localhost:3002
 *   node scripts/sitemap-audit.mjs --out REPORT/gsc/sitemap-audit-2026-12-08.json
 *
 * Checks (FAIL → exit code 1):
 * 1. Every sitemap URL answers 200, is indexable (no noindex meta or X-Robots-Tag)
 *    and its canonical is itself.
 * 2. No internal link on those pages points at a 404 or a redirect.
 * 3. The 12 guides indexed on 2026-12-06 are in the sitemap.
 * 4. Privacy: no unit page (HTML incl. the RSC payload) contains an owner/contact
 *    field name, and no phone number except LenaQar's own WhatsApp numbers.
 *
 * Read-only GETs, concurrency 4, Googlebot user agent (simulated from this IP).
 * Run it after a deploy, not on every push: one run fetches every page once.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const BASE = (arg("--base") || "https://www.lenaqar.com").replace(/\/$/, "");
const CANONICAL_ORIGIN = (arg("--canonical-origin") || "https://www.lenaqar.com").replace(/\/$/, "");
const OUT = arg("--out");
const CONCURRENCY = 4;
const UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const GSC_GUIDES = [
  "/guides/sheikh-zayed/pros-cons",
  "/guides/6th-of-october/pros-cons",
  "/guides/fifth-settlement/pros-cons",
  "/guides/madinaty/pros-cons",
  "/guides/new-cairo/pros-cons",
  "/guides/mostakbal-city/pros-cons",
  "/guides/mostakbal-city/real-units",
  "/guides/compare/el-shorouk-vs-fifth-settlement",
  "/guides/compare/madinaty-vs-mostakbal-city",
  "/guides/compare/sheikh-zayed-vs-6th-of-october",
  "/guides/buying/buying-resale-step-by-step",
  "/guides/buying/youth-social-housing-resale",
];

// LenaQar's own numbers (src/config/lenaqar-contact.js), last 10 digits.
const SITE_PHONES = new Set(["1002891933", "1016080323"]);
const OWNER_FIELDS =
  /(owner_name|owner_mobile|owner_whatsapp|owner_phone|owner_type|submitted_by_user_id|dashboard_record_id|extra_info|\\?"author\\?"\s*:|\\?"notes\\?"\s*:|\\?"clientId\\?"\s*:|\\?"_client\\?"\s*:)/g;
const PHONE = /(?<!\d)(?:\+?20|0020)?0?1[0125]\d{8}(?!\d)/g;

const norm = (u) => u.replace(/\/+$/, "") || "/";

async function get(url, { redirect = "manual" } = {}) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, { redirect, headers: { "user-agent": UA } });
      const body = response.status === 200 ? await response.text() : "";
      return { status: response.status, headers: response.headers, body };
    } catch (error) {
      if (attempt) return { status: 0, headers: new Headers(), body: "", error: String(error) };
    }
  }
}

async function pool(items, worker) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await worker(items[i]);
      }
    }),
  );
  return out;
}

async function sitemapUrls() {
  const queue = [`${BASE}/sitemap.xml`];
  const urls = [];
  while (queue.length) {
    const res = await get(queue.shift(), { redirect: "follow" });
    if (res.status !== 200) throw new Error(`sitemap ${res.status}`);
    const locs = [...res.body.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
    if (/<sitemapindex/i.test(res.body)) queue.push(...locs.map((l) => l.replace(CANONICAL_ORIGIN, BASE)));
    else urls.push(...locs);
  }
  return [...new Set(urls)];
}

function pageFacts(html) {
  const robots = [...html.matchAll(/<meta[^>]+name=["']robots["'][^>]*content=["']([^"']+)["']/gi)].map((m) => m[1]);
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1] || null;
  const links = new Set();
  for (const m of html.matchAll(/href=["']([^"'#]+)["']/g)) {
    let href = m[1].replace(/&amp;/g, "&");
    if (href.startsWith(CANONICAL_ORIGIN)) href = href.slice(CANONICAL_ORIGIN.length) || "/";
    if (/^https?:\/\/(www\.)?lenaqar\.com/i.test(href)) {
      links.add(href); // apex or other-origin self link: checked as-is
      continue;
    }
    if (!href.startsWith("/") || href.startsWith("//") || href.startsWith("/_next/")) continue;
    links.add(href.split("?")[0]);
  }
  return { robots, canonical, links };
}

function privacyHits(html) {
  const fields = new Set([...html.matchAll(OWNER_FIELDS)].map((m) => m[1].replace(/[\\"\s:]/g, "")));
  const phones = new Set(
    [...html.matchAll(PHONE)].map((m) => m[0].replace(/\D/g, "").slice(-10)).filter((p) => !SITE_PHONES.has(p)),
  );
  return { fields: [...fields], phones: [...phones].map((p) => `${p.slice(0, 3)}*****${p.slice(-2)}`) };
}

const fails = [];
const fail = (check, url, detail) => fails.push({ check, url, detail });

const urls = await sitemapUrls();
const inSitemap = new Set(urls.map((u) => norm(u.replace(CANONICAL_ORIGIN, ""))));
console.log(`sitemap: ${urls.length} URLs`);

const allLinks = new Map(); // link -> first page that has it
let unitPages = 0;
await pool(urls, async (url) => {
  const res = await get(url.replace(CANONICAL_ORIGIN, BASE));
  if (res.status !== 200) return fail("sitemap-200", url, res.status || res.error);
  const xRobots = res.headers.get("x-robots-tag") || "";
  const { robots, canonical, links } = pageFacts(res.body);
  if (/noindex/i.test(xRobots) || robots.some((r) => /noindex/i.test(r))) fail("indexable", url, robots.join(" | ") || xRobots);
  if (robots.length > 1) fail("one-robots-meta", url, robots.join(" | "));
  if (!canonical || norm(canonical) !== norm(url)) fail("self-canonical", url, canonical);
  for (const link of links) if (!allLinks.has(link)) allLinks.set(link, url);
  if (url.includes("/opportunities/")) {
    unitPages += 1;
    const hits = privacyHits(res.body);
    if (hits.fields.length) fail("privacy-fields", url, hits.fields.join(","));
    if (hits.phones.length) fail("privacy-phone", url, hits.phones.join(","));
  }
});

const offSitemap = [...allLinks.keys()].filter((l) => !l.startsWith("http") && !inSitemap.has(norm(l)));
// pageFacts keeps only LenaQar links: relative ones, plus absolute apex/other-scheme LenaQar URLs (e.g. an
// https://lenaqar.com/… link that 301s to www). Third-party links (wa.me, maps, …) never reach this check.
const absoluteSelf = [...allLinks.keys()].filter((l) => l.startsWith("http"));
await pool([...offSitemap, ...absoluteSelf], async (link) => {
  const res = await get(link.startsWith("http") ? link : `${BASE}${link}`);
  if (res.status === 404 || res.status === 410) fail("internal-link-404", link, `on ${allLinks.get(link)}`);
  else if (res.status >= 300 && res.status < 400) fail("internal-link-redirect", link, `${res.status} → ${res.headers.get("location")} on ${allLinks.get(link)}`);
});

for (const guide of GSC_GUIDES) if (!inSitemap.has(norm(guide))) fail("gsc-guides-in-sitemap", guide, "missing");

const byCheck = fails.reduce((acc, f) => ({ ...acc, [f.check]: (acc[f.check] || 0) + 1 }), {});
console.log(`unit pages scanned for privacy: ${unitPages}`);
console.log(`internal links outside the sitemap checked: ${offSitemap.length + absoluteSelf.length}`);
console.log(fails.length ? `FAIL ${JSON.stringify(byCheck)}` : "PASS: all checks");
for (const f of fails.slice(0, 30)) console.log(`  ${f.check} ${f.url} ${f.detail ?? ""}`);
if (OUT) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ base: BASE, at: new Date().toISOString(), urls: urls.length, unitPages, fails }, null, 2));
}
process.exit(fails.length ? 1 : 0);
