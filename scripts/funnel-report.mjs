#!/usr/bin/env node
/**
 * Anonymous ad funnel report (src/lib/funnel.js): landed → form viewed → submitted →
 * WhatsApp, per day, campaign and ad (utm_content). Counts every visitor, whatever their
 * cookie answer.
 *
 *   node scripts/funnel-report.mjs <dir> [since YYYY-MM-DD] [until YYYY-MM-DD]
 *
 * <dir> holds the `funnel/` folder. On the VPS that is the `lenaqar-cache` volume:
 *   scp -r root@76.13.144.250:/var/lib/docker/volumes/lenaqar-cache/_data/funnel /tmp/lq/
 *   node scripts/funnel-report.mjs /tmp/lq 2026-12-20
 */
import { readFunnelTotals } from "../src/lib/funnel-store.server.js";
import { FUNNEL_STEPS } from "../src/lib/funnel.js";

const [dir, since = "", until = "9999-99-99"] = process.argv.slice(2);
if (!dir) {
  console.error("usage: node scripts/funnel-report.mjs <dir> [since] [until]");
  process.exit(1);
}

const totals = await readFunnelTotals(dir, { since, until });
const rows = new Map();
for (const [day, counts] of Object.entries(totals)) {
  for (const [key, count] of Object.entries(counts)) {
    const [step, source, campaign, content] = key.split("|");
    const id = [day, source, campaign, content].join("|");
    const row = rows.get(id) || { day, source, campaign, content };
    row[step] = (row[step] || 0) + count;
    rows.set(id, row);
  }
}

const table = [...rows.values()]
  .sort((a, b) => (a.day + a.campaign + a.content).localeCompare(b.day + b.campaign + b.content))
  .map((row) => ({
    day: row.day,
    source: row.source,
    campaign: row.campaign,
    ad: row.content,
    ...Object.fromEntries(FUNNEL_STEPS.map((step) => [step, row[step] || 0])),
  }));
if (table.length) console.table(table);
else console.log("No funnel counts in that range.");
