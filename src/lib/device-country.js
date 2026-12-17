/**
 * The country a phone field starts on, from the device clock. Nothing is sent or stored.
 * Only countries we advertise in are listed; everyone else starts on Egypt, as before,
 * and can pick a country or type the number with its + code.
 */
const COUNTRY_BY_TIME_ZONE = Object.freeze({
  "Europe/Berlin": "DE",
  "Europe/Busingen": "DE",
  "Europe/Amsterdam": "NL",
  "Europe/Paris": "FR",
  "Europe/Stockholm": "SE",
  "Europe/London": "GB",
  "Europe/Belfast": "GB",
});

export const DEFAULT_PHONE_COUNTRY = "EG";

export function countryFromTimeZone(timeZone) {
  return Object.hasOwn(COUNTRY_BY_TIME_ZONE, timeZone)
    ? COUNTRY_BY_TIME_ZONE[timeZone]
    : DEFAULT_PHONE_COUNTRY;
}

/** In the browser only; the server does not know the visitor's clock. */
export function deviceCountry() {
  try {
    return countryFromTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return DEFAULT_PHONE_COUNTRY;
  }
}
