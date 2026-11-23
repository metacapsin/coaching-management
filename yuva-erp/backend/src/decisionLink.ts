// The Approve / Reject buttons in the email of a new coaching request.
//
// A link carries a signed note: which coaching, approve or reject, which Super Admin it was written for and until when it is good. Nobody can
// change the note (it is signed with the secret of the server, like the secret box), the link stops working after DAYS days, and it does
// nothing once the request was decided (the coaching is not "pending" any more). Opening the link only shows a page; the decision is made when
// the Super Admin presses the button on that page (so a program that "reads" the links of an email cannot approve anything).

import crypto from 'node:crypto';

export const DAYS = 7;

export interface Decision {
  org: string; // the coaching that asked
  action: 'approve' | 'reject';
  by: string; // the Super Admin the email was written for
  exp: number; // milliseconds
}

const secret = (): string => `academiaos-decision:${process.env.APP_SECRET || process.env.MONGODB_URI || 'development-only'}`;
const signature = (body: string): string => crypto.createHmac('sha256', secret()).update(body).digest('base64url');

export function signDecision(org: string, action: Decision['action'], by: string, now = Date.now()): string {
  const note: Decision = { org, action, by, exp: now + DAYS * 24 * 60 * 60 * 1000 };
  const body = Buffer.from(JSON.stringify(note)).toString('base64url');
  return `${body}.${signature(body)}`;
}

/** The note of a link, or null when it was changed, is not a link of ours or is too old. */
export function readDecision(token: string, now = Date.now()): Decision | null {
  const [body, sig, extra] = String(token || '').split('.');
  if (!body || !sig || extra !== undefined) return null;
  const good = Buffer.from(signature(body));
  const given = Buffer.from(sig);
  if (good.length !== given.length || !crypto.timingSafeEqual(good, given)) return null;
  try {
    const note = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8'));
    if (typeof note?.org !== 'string' || typeof note?.by !== 'string' || !['approve', 'reject'].includes(note?.action)) return null;
    if (typeof note.exp !== 'number' || note.exp < now) return null;
    return note as Decision;
  } catch {
    return null;
  }
}
