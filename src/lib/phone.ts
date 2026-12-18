// Indian mobile helpers shared by the business form (client) and the server schema.
const MOBILE = /^(?:\+91|91|0)?([6-9]\d{9})$/;

export const PHONE_ERROR = "Enter a 10-digit Indian mobile number (+91 allowed)";

export const isValidIndianMobile = (value: string) => MOBILE.test(value.replace(/[\s\-().]/g, ""));

/** The bare 10 digits of an Indian mobile ("+91 95103-45341", "095103 45341" -> "9510345341"); null when it is not a valid mobile. */
export const normalizeIndianMobile = (value: string): string | null => MOBILE.exec(value.replace(/[\s\-().]/g, ""))?.[1] ?? null;

/**
 * An Indian number as the 12 digits of E.164 without the plus ("919825020630"): spaces, dashes, brackets, a leading + / 0 / 00 are
 * dropped, and a bare 10-digit number gets the 91 country code. A landline with its 0 + STD code works too ("079 2658 1234").
 * Null when it does not look like an Indian number (another country's number is not touched by callers: they keep it as typed).
 */
export function indianNumberDigits(value: string | null | undefined): string | null {
  let d = (value ?? "").replace(/\D/g, "");
  if (d.startsWith("0091")) d = d.slice(2); // 0091 98250 20630
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith("0")) return `91${d.slice(1)}`;
  if (d.length === 12 && d.startsWith("91")) return d;
  if (d.length === 13 && d.startsWith("091")) return d.slice(1);
  return null;
}

/** "+919825020630" for tel: links and structured data; null when it is not an Indian number. */
export const indianE164 = (value: string | null | undefined): string | null => {
  const d = indianNumberDigits(value);
  return d ? `+${d}` : null;
};

/** tel: link, always with the country code for an Indian number ("tel:+919825020630"); any other number keeps its digits and plus. */
export const telHref = (value: string) => {
  const e164 = indianE164(value);
  return e164 ? `tel:${e164}` : `tel:${value.replace(/[^\d+]/g, "")}`;
};

/** wa.me link for an Indian number ("95103 45341", "+91 95103-45341", "095103 45341" all give wa.me/919510345341); null when it is not one. */
export const whatsappHref = (value: string | null | undefined, text?: string): string | null => {
  const d = indianNumberDigits(value);
  return d ? `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ""}` : null;
};
