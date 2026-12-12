/**
 * Tracking consent (Google Analytics + Meta Pixel).
 *
 * Every visitor is asked first, and nothing loads or is sent until they accept. The one
 * exception is a visitor who is clearly in Egypt: the device clock AND the internet
 * address both say so. One signal alone is not enough, because a phone in Europe can be
 * left on Cairo time. Any doubt (no answer, error, slow network) means we ask.
 */

export const CONSENT = Object.freeze({ GRANTED: "granted", DENIED: "denied" });

/** What the UI shows. SERVER = not known yet (server HTML and hydration). */
export const CONSENT_STATE = Object.freeze({
  SERVER: "server",
  /** Cairo clock; waiting for the internet address check. Nothing is loaded or sent. */
  CHECKING: "checking",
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

const REGION_URL = "/api/region";
const REGION_TIMEOUT_MS = 4000;
const MAX_WAITING = 50;

export const isEgyptTimeZone = (timeZone) => timeZone === "Africa/Cairo" || timeZone === "Egypt";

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

// Used only when storage cannot be written (private mode): the answer for this page view.
let memoryAnswer = "";
/** true / false once the internet address was checked, null before. */
let addressInEgypt = null;
let regionCheck = null;
/** Events that happened while CHECKING. Kept in memory, sent or dropped when it ends. */
let waiting = [];
const listeners = new Set();
const notify = () => listeners.forEach((listener) => listener());

function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "";
  }
}

// Read on every call, so an answer given in another tab counts here at once.
function readAnswer() {
  // Set only when the newest answer could not be saved, so it beats an older saved one.
  if (memoryAnswer) return memoryAnswer;
  try {
    return parseStoredConsent(window.localStorage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    return "";
  }
}

export function getConsentState() {
  if (typeof window === "undefined") return CONSENT_STATE.SERVER;
  const answer = readAnswer();
  if (answer) return answer;
  if (!isEgyptTimeZone(deviceTimeZone())) return CONSENT_STATE.ASK;
  if (addressInEgypt === null) return CONSENT_STATE.CHECKING;
  return addressInEgypt ? CONSENT_STATE.NOT_REQUIRED : CONSENT_STATE.ASK;
}

export const getServerConsentState = () => CONSENT_STATE.SERVER;

export function isTrackingAllowed() {
  const state = getConsentState();
  return state === CONSENT_STATE.GRANTED || state === CONSENT_STATE.NOT_REQUIRED;
}

/**
 * The single gate every tracker goes through: run `send` now when tracking is allowed,
 * hold it while the address is being checked, drop it otherwise. Dropped means dropped:
 * a later "accept" never sends what happened before it.
 */
export function whenTrackingAllowed(send) {
  if (isTrackingAllowed()) send();
  else if (getConsentState() === CONSENT_STATE.CHECKING && waiting.length < MAX_WAITING) {
    waiting.push(send);
  }
}

async function fetchAddressInEgypt() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REGION_TIMEOUT_MS);
  try {
    const response = await fetch(REGION_URL, { cache: "no-store", signal: controller.signal });
    return response.ok && (await response.json())?.egypt === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Check the internet address, once per page load and only when it can change the result. */
export function checkRegion() {
  if (getConsentState() !== CONSENT_STATE.CHECKING) return Promise.resolve();
  regionCheck ??= fetchAddressInEgypt().then((inEgypt) => {
    addressInEgypt = inEgypt;
    const held = waiting;
    waiting = [];
    if (isTrackingAllowed()) held.forEach((send) => send());
    notify();
  });
  return regionCheck;
}

/** Calls `listener` when the answer changes, in this tab or in another one. */
export function subscribeConsent(listener) {
  const onStorage = (event) => {
    // key is null when the whole storage was cleared
    if (event.key === null || event.key === CONSENT_STORAGE_KEY) listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  // A page restored by the back button got no storage events while it was frozen.
  window.addEventListener("pageshow", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pageshow", listener);
  };
}

export function saveConsent(value) {
  if (typeof window === "undefined" || !Object.values(CONSENT).includes(value)) return;
  waiting = [];
  memoryAnswer = "";
  try {
    window.localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({ value, version: CONSENT_VERSION, at: Date.now() })
    );
  } catch {
    memoryAnswer = value;
  }
  notify();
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
