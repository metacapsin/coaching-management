// Reviews of a coaching, written on the website by anybody (a teacher, a student or a parent who was there): no sign in.
//
//   GET    /api/public/reviews/<org_id>  what is shown for this coaching
//   POST   /api/public/reviews/<org_id>  { name, stars, comment }: a new review
//   GET    /api/super/reviews            the Super Admin: all of them, also the hidden ones
//   PUT    /api/super/reviews/<id>       the Super Admin: hide or show one (for abuse or spam)
//
// Nothing here asks or reminds anybody to write one, and a coaching has no route to change or remove what was written.

import crypto from 'node:crypto';
import { route, ok, nowIso } from './http.ts';
import type { Ctx } from './http.ts';
import { HttpError } from './errors.ts';
import { text } from './validate.ts';

const MAX_NAME = 40;
const MAX_COMMENT = 500;
const MAX_SHOWN = 200;
const LINK = /https?:\/\/|www\./i;

/** What everybody may see of a review. */
const shown = (r: any) => ({ id: r.id, name: r.name, stars: r.stars, comment: r.comment, date: r.createdAt.slice(0, 10) });

async function activeCoaching(c: Ctx): Promise<any> {
  const org = await c.root.orgGet(String(c.req.params.org_id));
  if (!org || org.status !== 'active') throw new HttpError(404, 'Coaching not found.');
  return org;
}

const answer = async (c: Ctx, orgId: string) => ({
  ...(await c.root.reviewSummary(orgId)),
  reviews: (await c.root.reviewList(orgId, false, MAX_SHOWN)).map(shown),
});

route('/api/public/reviews/<org_id>', ['GET'], 'public', async (c) => answer(c, (await activeCoaching(c)).id));

route('/api/public/reviews/<org_id>', ['POST'], 'public', async (c) => {
  const org = await activeCoaching(c);
  const data = c.body();
  // a hidden field that only a robot fills: it gets the same answer, and nothing is saved
  if (typeof data.website === 'string' && data.website.trim() !== '') return answer(c, org.id);
  const name = text(data.name, MAX_NAME + 1);
  const comment = text(data.comment, MAX_COMMENT + 1);
  if (name.length < 2 || name.length > MAX_NAME) throw new HttpError(400, `Please write your name (2 to ${MAX_NAME} characters).`);
  if (!Number.isInteger(data.stars) || data.stars < 1 || data.stars > 5) throw new HttpError(400, 'Please choose 1 to 5 stars.');
  if (comment.length > MAX_COMMENT) throw new HttpError(400, `The comment can have at most ${MAX_COMMENT} characters.`);
  if (LINK.test(name) || LINK.test(comment)) throw new HttpError(400, 'Links are not allowed in a review.');

  // nobody signs in here, so one address can write only a few in an hour
  const ip = c.ip();
  if (c.limiters.review.check(ip) !== null) throw new HttpError(429, 'Too many reviews from here. Please try again later.');
  c.limiters.review.fail(ip);

  await c.root.reviewAdd({ id: `rv-${crypto.randomBytes(9).toString('base64url')}`, orgId: org.id, name, stars: data.stars, comment, createdAt: nowIso(), hidden: false });
  return answer(c, org.id);
});

route('/api/super/reviews', ['GET'], 'super', async (c) => {
  const names = new Map((await c.root.orgList()).map((o) => [o.id, o.name]));
  return { reviews: (await c.root.reviewList(null, true, MAX_SHOWN)).map((r) => ({ ...shown(r), coaching: names.get(r.orgId) ?? '', hidden: Boolean(r.hidden) })) };
});

route('/api/super/reviews/<review_id>', ['PUT'], 'super', async (c) => {
  const hidden = c.body().hidden;
  if (typeof hidden !== 'boolean') throw new HttpError(400, 'Say whether the review is hidden.');
  if (!(await c.root.reviewHide(String(c.req.params.review_id), hidden))) throw new HttpError(404, 'This review was not found.');
  return ok();
});
