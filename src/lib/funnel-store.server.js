import { hostname } from "node:os";
import path from "node:path";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { funnelDay, funnelKey } from "./funnel.js";

/**
 * Daily totals of the anonymous ad funnel (src/lib/funnel.js), kept on disk.
 *
 * One file per day and per container: `<dir>/funnel/<YYYY-MM-DD>.<instance>.json` =
 * `{ "<step>|<source>|<campaign>|<content>": count }`. The blue and green containers
 * share the volume but never write the same file, so a switch-over loses nothing; a report
 * sums every file of a day. Only totals are written, never a single visit.
 */

const MAX_KEYS_PER_DAY = 2000;
const FLUSH_DELAY_MS = 5000;

const safeInstance = (value) => String(value || "web").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "web";

export function createFunnelStore({ dir, instance = hostname(), now = () => Date.now(), flushDelayMs = FLUSH_DELAY_MS }) {
  const folder = path.join(dir, "funnel");
  const me = safeInstance(instance);
  /** day → { counts: Map, loaded: Promise } */
  const days = new Map();
  let timer = null;
  let flushing = Promise.resolve();

  const fileFor = (day) => path.join(folder, `${day}.${me}.json`);

  function dayEntry(day) {
    let entry = days.get(day);
    if (!entry) {
      const counts = new Map();
      // A restarted container keeps its name: carry on from what it saved, never restart at 0.
      const loaded = readFile(fileFor(day), "utf8")
        .then((text) => {
          for (const [key, value] of Object.entries(JSON.parse(text))) {
            if (Number.isInteger(value) && value > 0) counts.set(key, (counts.get(key) || 0) + value);
          }
        })
        .catch(() => {});
      entry = { counts, loaded };
      days.set(day, entry);
    }
    return entry;
  }

  async function writeDay(day, counts) {
    await mkdir(folder, { recursive: true });
    const file = fileFor(day);
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(Object.fromEntries(counts)), "utf8");
    await rename(tmp, file);
  }

  async function flush() {
    timer = null;
    const today = funnelDay(now());
    for (const [day, entry] of days) {
      await entry.loaded;
      await writeDay(day, entry.counts);
      if (day !== today) days.delete(day);
    }
  }

  function scheduleFlush() {
    if (timer) return;
    timer = setTimeout(() => {
      flushing = flushing.then(flush).catch((error) => {
        console.error("[funnel] save failed", error?.code || "error");
      });
    }, flushDelayMs);
    timer.unref?.();
  }

  return {
    /** Add one to a hit's daily total. false when the day already has too many labels. */
    async add(hit) {
      const entry = dayEntry(funnelDay(now()));
      await entry.loaded;
      const key = funnelKey(hit);
      if (!entry.counts.has(key) && entry.counts.size >= MAX_KEYS_PER_DAY) return false;
      entry.counts.set(key, (entry.counts.get(key) || 0) + 1);
      scheduleFlush();
      return true;
    },
    /** Write now (tests, shutdown). */
    async flush() {
      if (timer) clearTimeout(timer);
      flushing = flushing.then(flush);
      return flushing;
    },
  };
}

/** Sum every container's file for the given days: { day: { key: count } }. */
export async function readFunnelTotals(dir, { since = "", until = "9999-99-99" } = {}) {
  const folder = path.join(dir, "funnel");
  let names = [];
  try {
    names = await readdir(folder);
  } catch {
    return {};
  }
  const totals = {};
  for (const name of names.sort()) {
    const match = /^(\d{4}-\d{2}-\d{2})\.[A-Za-z0-9_-]+\.json$/.exec(name);
    if (!match || match[1] < since || match[1] > until) continue;
    try {
      const counts = JSON.parse(await readFile(path.join(folder, name), "utf8"));
      const day = (totals[match[1]] ||= {});
      for (const [key, value] of Object.entries(counts)) {
        if (Number.isInteger(value) && value > 0) day[key] = (day[key] || 0) + value;
      }
    } catch {
      // half-written or foreign file: skip it
    }
  }
  return totals;
}

let shared = null;

/** The running server's store, on the shared Docker volume (LENAQAR_CACHE_DIR). */
export function funnelStore() {
  shared ??= createFunnelStore({
    dir: process.env.LENAQAR_CACHE_DIR || path.join(process.cwd(), ".next", "cache", "lenaqar"),
  });
  return shared;
}
