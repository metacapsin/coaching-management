// Where the salary of a teacher is sent: a UPI id, a bank account, or both. It is kept inside the account of the teacher,
// is never in the list of the accounts, and is read only by the principal and by that teacher.

import { HttpError } from './errors.ts';
import { checkName, text } from './validate.ts';

const UPI_ID = /^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]{1,}$/;

/** Checked and cleaned. Nothing written at all = null (the details are optional, and can be removed). */
export function cleanPayout(raw: any): Record<string, string> | null {
  const b = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const upiId = text(b.upiId, 80);
  const holder = text(b.holder, 120);
  const accountNumber = String(b.accountNumber ?? '').replace(/[\s-]/g, '');
  const ifsc = text(b.ifsc, 20).toUpperCase();
  const bankName = text(b.bankName, 120);

  if (upiId && !UPI_ID.test(upiId)) throw new HttpError(400, 'Write the UPI ID like name@bank.');
  if (holder) checkName(holder, 'account holder name');
  if (holder || accountNumber || ifsc || bankName) {
    if (!holder) throw new HttpError(400, 'Write the name of the account holder.');
    if (!/^\d{9,18}$/.test(accountNumber)) throw new HttpError(400, 'The bank account number must have 9 to 18 digits.');
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new HttpError(400, 'The IFSC code has 11 characters, like SBIN0001234.');
  }
  if (!upiId && !accountNumber) return null;
  return { upiId, holder, accountNumber, ifsc, bankName, updatedAt: new Date().toISOString() };
}
