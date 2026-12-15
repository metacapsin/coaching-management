// What the Institute Profile may hold. Only a value that is being CHANGED is checked: an older value that is already saved
// never stops a save (the app saves the profile by itself too, for example the day of the last fee reminders).
// The same rules are in the other half of the app: backend/src/profileRules.ts and frontend/src/components/utils/profileRules.ts.

const yearIsGood = (v: string): boolean => {
  const m = /^(\d{4})(?:\s*[-–/]\s*(\d{2}|\d{4}))?$/.exec(v);
  if (!m) return false;
  if (!m[2]) return true;
  const next = Number(m[1]) + 1;
  return Number(m[2]) === (m[2].length === 2 ? next % 100 : next);
};

/** A link of Google Maps (the place of a coaching, or its "write a review" link). Only https and only Google's own addresses. */
export const isMapLink = (v: string): boolean =>
  /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.page|g\.co|maps\.google\.(com|co\.in)|(www\.)?google\.(com|co\.in)\/maps|search\.google\.com\/local\/writereview)([/?#]\S*)?$/i.test(v);

// field -> [is the new value good?, what to say when it is not]. An empty value is good unless the rule itself says no.
const RULES: Record<string, [(v: string) => boolean, string]> = {
  name: [(v) => v !== '', 'Write the name of the institute.'],
  academicYear: [yearIsGood, 'Write the session year like 2026-2027.'],
  currencySymbol: [(v) => v !== '' && v.length <= 5, 'Write the currency symbol, like ₹.'],
  phone: [(v) => v === '' || (/^[0-9+()/,.\s-]+$/.test(v) && v.replace(/\D/g, '').length >= 6), 'The phone number can have only numbers (and + - / , ), at least 6 of them.'],
  email: [(v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Write a full email address, like office@example.com.'],
  website: [(v) => v === '' || /^(https?:\/\/)?([^\s/.]+\.)+[^\s/.]{2,}([/?#]\S*)?$/i.test(v), 'Write the website like www.example.com.'],
  mapLink: [(v) => v === '' || isMapLink(v), 'Paste the link from Google Maps (Share, then Copy link).'],
  upiId: [(v) => v === '' || /^[\w.-]{2,}@[a-z][a-z0-9.-]*$/i.test(v), 'Write the UPI ID like name@bank.'],
};

/** What is wrong in the changed fields: field -> sentence. Empty when everything may be saved. */
export function profileProblems(next: object, saved: object | null | undefined): Record<string, string> {
  const now = next as Record<string, unknown>;
  const before = (saved ?? {}) as Record<string, unknown>;
  const problems: Record<string, string> = {};
  for (const [field, [good, message]] of Object.entries(RULES)) {
    if (!(field in now)) continue;
    const value = String(now[field] ?? '');
    if (value === String(before[field] ?? '')) continue;
    if (!good(value.trim())) problems[field] = message;
  }
  return problems;
}
