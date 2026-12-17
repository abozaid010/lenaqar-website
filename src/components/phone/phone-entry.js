/**
 * What a visitor typed in the phone box, and the number they meant. Plain JS so the
 * Node 20 test run in CI can import it.
 */
import { getCountryCallingCode, parsePhoneNumberFromString } from "libphonenumber-js/min";

/** Arabic-Indic digits (U+0660–U+0669) */
const ARABIC_INDIC_DIGITS = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";
/** Persian / Eastern-Arabic digits (U+06F0–U+06F9) */
const EXTENDED_ARABIC_INDIC_DIGITS = "\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9";

/** @returns {Record<string, string>} */
function buildDigitMap() {
  const map = /** @type {Record<string, string>} */ ({});
  for (let i = 0; i < 10; i += 1) {
    map[ARABIC_INDIC_DIGITS[i]] = String(i);
    map[EXTENDED_ARABIC_INDIC_DIGITS[i]] = String(i);
  }
  return map;
}

const UNICODE_DIGIT_TO_ASCII = buildDigitMap();

/**
 * Converts Arabic-Indic and Persian (Eastern Arabic) numerals to ASCII 0–9.
 * Other code units are left unchanged.
 * @param {string} input
 */
export function normalizeDigits(input) {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    out += UNICODE_DIGIT_TO_ASCII[ch] ?? ch;
  }
  return out;
}

/**
 * What the phone box holds after a keystroke, paste or autofill → "+" and digits.
 * The box always starts with the selected country's code, so people write the code a
 * second time ("+20 +49…", "+20 0049…"): the code they wrote wins. A number without any
 * code gets the selected country's.
 * @param {string} raw
 * @param {string} [callingCode]
 */
export function toInternationalDigits(raw, callingCode) {
  let text = normalizeDigits(raw).replace(/[^\d+]/g, "");
  text = text.slice(Math.max(0, text.lastIndexOf("+")));
  if (!text) return "";
  if (text[0] === "+") {
    return callingCode && text.startsWith(`+${callingCode}00`)
      ? `+${text.slice(callingCode.length + 3)}`
      : text;
  }
  if (text.startsWith("00")) return `+${text.slice(2)}`;
  return callingCode ? `+${callingCode}${text}` : text;
}

/** National part of an Egyptian mobile: 10, 11, 12 or 15, then eight digits. */
const EGYPT_MOBILE = /^1[0125]\d{8}$/;

/**
 * The number the visitor meant, in E.164, or `null` while it is empty or not usable.
 * An Egyptian mobile typed while the field started on another country stays Egyptian:
 * many buyers abroad keep their Egyptian number.
 * @param {string | undefined} value
 * @param {{ defaultCountry?: import("libphonenumber-js").CountryCode, egyptMobileOnly?: boolean }} [options]
 *   defaultCountry: the country the field started on. egyptMobileOnly: refuse a +20 number
 *   that is not a mobile (a European number typed under Egypt).
 * @returns {string | null}
 */
export function resolvePhoneEntry(
  value,
  { defaultCountry = "EG", egyptMobileOnly = false } = {},
) {
  const text = value?.trim();
  if (!text) return null;
  const startCode = String(getCountryCallingCode(defaultCountry));
  const national = text.startsWith(`+${startCode}`)
    ? text.slice(startCode.length + 1).replace(/^0/, "")
    : "";
  // Before the length check: in some countries an Egyptian mobile is also too long.
  if (EGYPT_MOBILE.test(national)) return `+20${national}`;

  let parsed = parsePhoneNumberFromString(text, defaultCountry);
  if (!parsed?.isValid() && national.startsWith(startCode)) {
    // The code written twice without a plus: "+20 2010…".
    const inner = parsePhoneNumberFromString(`+${national}`);
    if (inner?.isValid()) parsed = inner;
  }
  if (!parsed?.isPossible()) return null;
  if (
    egyptMobileOnly &&
    parsed.countryCallingCode === "20" &&
    !EGYPT_MOBILE.test(String(parsed.nationalNumber))
  ) {
    return null;
  }
  return parsed.number;
}
