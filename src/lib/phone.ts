/**
 * Rwanda mobile numbers. The API normalises too (API-M0.md); this is for
 * instant feedback and for sending a canonical value.
 * Accepts `078…`, `25078…`, `+25078…` with spaces or dashes.
 */
const E164 = /^\+2507[2389]\d{7}$/;

export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '');
  let candidate = digits;
  if (/^07\d{8}$/.test(digits)) candidate = `+250${digits.slice(1)}`;
  else if (/^2507\d{8}$/.test(digits)) candidate = `+${digits}`;
  return E164.test(candidate) ? candidate : null;
}

/** +250788123456 → +250 788 123 456 */
export function formatPhone(e164: string): string {
  const m = /^\+250(\d{3})(\d{3})(\d{3})$/.exec(e164);
  return m ? `+250 ${m[1]} ${m[2]} ${m[3]}` : e164;
}
