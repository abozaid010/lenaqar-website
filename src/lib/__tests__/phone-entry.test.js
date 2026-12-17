/**
 * Phone numbers of buyers abroad. Run with:
 * node --test src/lib/__tests__/phone-entry.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

import { resolvePhoneEntry, toInternationalDigits } from "../../components/phone/phone-entry.js";
import { countryFromTimeZone } from "../device-country.js";

const buyForm = (defaultCountry) => ({ defaultCountry, egyptMobileOnly: true });

test("the code a visitor writes wins over the selected country's", () => {
  for (const raw of ["+4915123456789", "004915123456789", "+20 +4915123456789", "+20 004915123456789"]) {
    assert.equal(toInternationalDigits(raw, "20"), "+4915123456789", raw);
  }
  assert.equal(toInternationalDigits("01001234567", "20"), "+2001001234567");
  assert.equal(toInternationalDigits("٠١٠٠١٢٣٤٥٦٧", "20"), "+2001001234567");
  assert.equal(toInternationalDigits("", "20"), "");
});

test("a European number under the Egypt flag is refused, never saved as Egyptian", () => {
  for (const value of ["+20612345678", "+20701234567", "+207400123456", "+2015123456789"]) {
    assert.equal(resolvePhoneEntry(value, buyForm("EG")), null, value);
  }
  assert.equal(resolvePhoneEntry("+201001234567", buyForm("EG")), "+201001234567");
});

test("an Egyptian landline is still accepted where mobiles are not required", () => {
  assert.equal(resolvePhoneEntry("+20223456789"), "+20223456789");
});

test("an Egyptian mobile typed in Europe stays Egyptian", () => {
  for (const [country, code] of [["DE", "49"], ["NL", "31"], ["FR", "33"], ["SE", "46"], ["GB", "44"]]) {
    for (const prefix of ["100", "110", "120", "155"]) {
      const national = `${prefix}1234567`;
      const got = resolvePhoneEntry(`+${code}0${national}`, buyForm(country));
      assert.equal(got, `+20${national}`, `${country} ${prefix}`);
    }
  }
});

test("a code written twice without a plus is read once", () => {
  assert.equal(resolvePhoneEntry("+20201001234567", buyForm("EG")), "+201001234567");
  assert.equal(resolvePhoneEntry("+3131612345678", buyForm("NL")), "+31612345678");
});

test("the field starts on the advertised countries, else Egypt", () => {
  assert.equal(countryFromTimeZone("Europe/Berlin"), "DE");
  assert.equal(countryFromTimeZone("Europe/London"), "GB");
  assert.equal(countryFromTimeZone("Africa/Cairo"), "EG");
  assert.equal(countryFromTimeZone("toString"), "EG");
  assert.equal(countryFromTimeZone(undefined), "EG");
});
