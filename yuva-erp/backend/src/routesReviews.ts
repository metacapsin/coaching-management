// Reviews of BatchSetu.
//
//   GET    /api/public/reviews     anybody: what is shown on the /reviews page
//   GET    /api/reviews/mine       the own review (or null)
//   PUT    /api/reviews/mine       write or change it (a teacher, a student or a parent; one review for each account)
//   DELETE /api/reviews/mine       take it back
//   GET    /api/super/reviews      the Super Admin: all of them, also the hidden ones
//   PUT    /api/super/reviews/<id> the Super Admin: hide or show one (for abuse or spam)
//
// A review is nobody else's business until it is written: nothing here asks or reminds anybody to write one, a coaching has
// no route to see who did, and the public list says neither the role of a writer nor the coaching (only the first name).

import crypto from 'node:crypto';
import { route, ok, nowIso } from './http.ts';
import type { Ctx } from './http.ts';
import { HttpError } from './errors.ts';
import { text } from './validate.ts';

const MAX_COMMENT = 500;
const MAX_SHOWN = 200;

const firstName = (name: unknown): string => String(name ?? '').trim().split(/\s+/)[0].slice(0, 30) || 'User';

/** What everybody may see of a review (never the account or the coaching it came from). */
const shown = (r: any) => ({ id: r.id, name: r.name, stars: r.stars, comment: r.comment, date: r.updatedAt.slice(0, 10) });

const own = (r: any) => (r ? { stars: r.stars, comment: r.comment, hidden: Boolean(r.hidden) } : null);

/** Only a teacher, a student or a parent writes: the people who use the app, not the one who sells the classes. */
function writerOnly(c: Ctx): void {
  if (c.user.role !== 'teacher' && c.user.role !== 'student') throw new HttpError(403, 'Only a teacher, a student or a parent can write a review.');
}

route('/api/public/reviews', ['GET'], 'public', async (c) => {
  const { count, average } = await c.root.reviewSummary();
  return { count, average, reviews: (await c.root.reviewList(false, MAX_SHOWN)).map(shown) };
});

route('/api/reviews/mine', ['GET'], 'user', async (c) => {
  writerOnly(c);
  return { review: own(await c.root.reviewOf(c.user.id)) };
});

route('/api/reviews/mine', ['PUT'], 'user', async (c) => {
  writerOnly(c);
  const data = c.body();
  const stars = data.stars;
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new HttpError(400, 'Please choose 1 to 5 stars.');
  if (typeof data.comment === 'string' && data.comment.trim().length > MAX_COMMENT) {
    throw new HttpError(400, `The comment can have at most ${MAX_COMMENT} characters.`);
  }
  const before = await c.root.reviewOf(c.user.id);
  const review = {
    id: before?.id ?? `rv-${crypto.randomBytes(9).toString('base64url')}`, // the public id says nothing about the account
    userId: c.user.id,
    orgId: c.store.org,
    name: firstName(c.user.name),
    stars,
    comment: text(data.comment, MAX_COMMENT),
    createdAt: before?.createdAt ?? nowIso(),
    updatedAt: nowIso(),
    hidden: Boolean(before?.hidden), // writing again does not undo what the Super Admin hid
  };
  await c.root.reviewSave(review);
  return { review: own(review) };
});

route('/api/reviews/mine', ['DELETE'], 'user', async (c) => {
  writerOnly(c);
  // a hidden review stays, so that taking it back and writing it new does not bring it back
  const review = await c.root.reviewOf(c.user.id);
  if (review?.hidden) throw new HttpError(409, 'This review is not shown publicly, so there is nothing to remove.');
  await c.root.reviewRemove(c.user.id);
  return ok();
});

route('/api/super/reviews', ['GET'], 'super', async (c) => ({
  reviews: (await c.root.reviewList(true, MAX_SHOWN)).map((r) => ({ ...shown(r), hidden: Boolean(r.hidden) })),
}));

route('/api/super/reviews/<review_id>', ['PUT'], 'super', async (c) => {
  const hidden = c.body().hidden;
  if (typeof hidden !== 'boolean') throw new HttpError(400, 'Say whether the review is hidden.');
  if (!(await c.root.reviewHide(String(c.req.params.review_id), hidden))) throw new HttpError(404, 'This review was not found.');
  return ok();
});
