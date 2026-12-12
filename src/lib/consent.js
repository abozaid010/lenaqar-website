/**
 * Tracking consent (Google Analytics + Meta Pixel).
 *
 * Visitors in Europe and the UK are asked first: nothing loads and no event is sent or
 * queued until they accept. Everyone else keeps the behaviour from before this file.
 *
 * Where the visitor is comes from the device time zone, because pages are served from a
 * shared cache and the server sends no country. An unreadable time zone counts as
 * Europe, so a doubt never turns into tracking without consent.
 */

export const CONSENT = Object.freeze({ GRANTED: "granted", DENIED: "denied" });

/** What the UI shows. SERVER = not known yet (server HTML and hydration). */
export const CONSENT_STATE = Object.freeze({
  SERVER: "server",
  NOT_REQUIRED: "not_required",
  ASK: "ask",
  GRANTED: CONSENT.GRANTED,
  DENIED: CONSENT.DENIED,
});

export const CONSENT_STORAGE_KEY = "lenaqar_tracking_consent";
/** Raise it when a new tracker is added: every stored answer is then asked again. */
export const CONSENT_VERSION = 1;
/** An answer is asked again after six months. */
export const CONSENT_MAX_AGE_MS = 182 * 24 * 60 * 60 * 1000;

/** EU / EEA / UK places whose time zone name does not start with "Europe/". */
const EXTRA_CONSENT_ZONES = new Set([
  "Africa/Ceuta",
  "America/Cayenne",
  "America/Guadeloupe",
  "America/Marigot",
  "America/Martinique",
  "Arctic/Longyearbyen",
  "Asia/Famagusta",
  "Asia/Nicosia",
  "Atlantic/Azores",
  "Atlantic/Canary",
  "Atlantic/Madeira",
  "Atlantic/Reykjavik",
  "Indian/Mayotte",
  "Indian/Reunion",
]);

export function zoneNeedsConsent(timeZone) {
  const zone = typeof timeZone === "string" ? timeZone.trim() : "";
  if (!zone) return true;
  return zone.startsWith("Europe/") || EXTRA_CONSENT_ZONES.has(zone);
}

/** A stored answer → "granted" | "denied", or "" when missing, old or unreadable. */
export function parseStoredConsent(raw, now = Date.now()) {
  try {
    const saved = JSON.parse(raw);
    if (saved?.version !== CONSENT_VERSION) return "";
    if (!Object.values(CONSENT).includes(saved.value)) return "";
    const age = now - saved.at;
    if (!Number.isFinite(age) || age < 0 || age > CONSENT_MAX_AGE_MS) return "";
    return saved.value;
  } catch {
    return "";
  }
}

// The answer for this page view: covers private mode, where storage can throw.
let memoryAnswer = "";
const listeners = new Set();

function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "";
  }
}

function readAnswer() {
  if (memoryAnswer) return memoryAnswer;
  try {
    return parseStoredConsent(window.localStorage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    return "";
  }
}

export function getConsentState() {
  if (typeof window === "undefined") return CONSENT_STATE.SERVER;
  // A saved "no" is respected everywhere, also after the visitor leaves Europe.
  const answer = readAnswer();
  if (answer) return answer;
  return zoneNeedsConsent(deviceTimeZone()) ? CONSENT_STATE.ASK : CONSENT_STATE.NOT_REQUIRED;
}

export const getServerConsentState = () => CONSENT_STATE.SERVER;

/** The single gate every tracker checks before it loads or sends anything. */
export function isTrackingAllowed() {
  const state = getConsentState();
  return state === CONSENT_STATE.GRANTED || state === CONSENT_STATE.NOT_REQUIRED;
}

export function subscribeConsent(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function saveConsent(value) {
  if (typeof window === "undefined" || !Object.values(CONSENT).includes(value)) return;
  memoryAnswer = value;
  try {
    window.localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({ value, version: CONSENT_VERSION, at: Date.now() })
    );
  } catch {
    // private mode / quota: the answer holds for this page view
  }
  listeners.forEach((listener) => listener());
}

const TRACKER_COOKIE = /^(_ga|_gid|_gat|_gcl|_fbp|_fbc)/;

/** Names of our trackers' cookies in a `document.cookie` string. */
export function trackerCookieNames(cookieString) {
  return String(cookieString || "")
    .split(";")
    .map((part) => part.split("=")[0].trim())
    .filter((name) => TRACKER_COOKIE.test(name));
}

/** Delete the trackers' first-party cookies, on this host and its parent domain. */
export function clearTrackerCookies() {
  if (typeof document === "undefined") return;
  const host = window.location.hostname;
  const domains = ["", host, `.${host}`, `.${host.split(".").slice(-2).join(".")}`];
  for (const name of trackerCookieNames(document.cookie)) {
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ""}`;
    }
  }
}

const OPEN_EVENT = "lenaqar:open-consent";

/** Footer / privacy page link: show the banner again so the answer can be changed. */
export function openConsentSettings() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onOpenConsentSettings(handler) {
  window.addEventListener(OPEN_EVENT, handler);
  return () => window.removeEventListener(OPEN_EVENT, handler);
}
