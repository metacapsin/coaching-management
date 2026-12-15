import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, dropDb, makeApi, newDb, startMongo, stopMongo } from './helpers.ts';
import type { Api } from './helpers.ts';
import { buildUser } from '../src/auth.ts';

const PORTAL: Record<string, string> = { admin: 'admin', teacher: 'member', student: 'member', parent: 'parent', boss: 'super' };

describe('reviews of BatchSetu', () => {
  let db: ReturnType<typeof newDb>;
  let api: Api;
  const tokens: Record<string, string> = {};

  before(async () => {
    await startMongo();
    db = newDb();
    api = await makeApi(db);
    const people: [string, string, string, boolean][] = [
      ['admin', 'Asha Principal', 'admin', false],
      ['teacher', 'Ravi Kumar', 'teacher', false],
      ['student', 'Alice Sharma', 'student', false],
      ['parent', 'Mohan Lal', 'student', true],
    ];
    for (const [key, name, role, isParent] of people) {
      await api.root.addUser(buildUser({ name, email: `${key}@x.com`, role, isParent, password: PASSWORD }, 'active'));
    }
    await api.root.ensureDefaultOrg();
    await api.root.forOrg('__platform__').addUser(buildUser({ name: 'Boss', email: 'boss@x.com', role: 'super', password: PASSWORD }, 'active'));
    for (const key of ['admin', 'teacher', 'student', 'parent', 'boss']) {
      const [status, out] = await api.call('POST', '/api/auth/login', { email: `${key}@x.com`, password: PASSWORD, portal: PORTAL[key] });
      assert.equal(status, 200, `${key}: ${out.error}`);
      tokens[key] = out.token;
    }
  });

  after(async () => {
    await api.close();
    await dropDb(db);
    await stopMongo();
  });

  const write = (who: string, body: any) => api.call('PUT', '/api/reviews/mine', body, tokens[who]);
  const publicList = async () => (await api.call('GET', '/api/public/reviews'))[1];

  it('is written by a teacher, a student and a parent, but not by the principal or a stranger', async () => {
    for (const who of ['teacher', 'student', 'parent']) assert.equal((await write(who, { stars: 4, comment: 'Good' }))[0], 200);
    assert.equal((await write('admin', { stars: 5 }))[0], 403);
    assert.equal((await write('boss', { stars: 5 }))[0], 403);
    assert.equal((await api.call('PUT', '/api/reviews/mine', { stars: 5 }))[0], 401);
    for (const stars of [0, 6, 4.5, '5', undefined]) assert.equal((await write('student', { stars }))[0], 400);
    assert.equal((await write('student', { stars: 5, comment: 'x'.repeat(501) }))[0], 400);
  });

  it('shows the first name, stars, comment and date, and nothing that says who the writer is', async () => {
    await write('student', { stars: 1, comment: 'Changed my mind', name: 'Somebody Else' });
    const out = await publicList();
    assert.equal(out.count, 3); // one for each account
    assert.equal(out.average, 3);
    assert.deepEqual(out.reviews.map((r: any) => r.name).sort(), ['Alice', 'Mohan', 'Ravi']);
    for (const r of out.reviews) assert.deepEqual(Object.keys(r).sort(), ['comment', 'date', 'id', 'name', 'stars']);
  });

  it('lets only the Super Admin hide one, and writing again does not bring it back', async () => {
    const id = (await publicList()).reviews.find((r: any) => r.name === 'Alice').id;
    assert.equal((await api.call('PUT', `/api/super/reviews/${id}`, { hidden: true }, tokens.admin))[0], 403);
    assert.equal((await api.call('PUT', `/api/super/reviews/${id}`, { hidden: true }, tokens.boss))[0], 200);
    assert.equal((await publicList()).count, 2);
    assert.equal((await api.call('DELETE', '/api/reviews/mine', undefined, tokens.student))[0], 409);
    await write('student', { stars: 5 });
    assert.equal((await publicList()).count, 2);
    assert.equal((await api.call('GET', '/api/reviews/mine', undefined, tokens.student))[1].review.hidden, true);
    assert.equal((await api.call('GET', '/api/super/reviews', undefined, tokens.boss))[1].reviews.length, 3);
  });

  it('can be taken back, and goes with a removed account', async () => {
    assert.equal((await api.call('DELETE', '/api/reviews/mine', undefined, tokens.teacher))[0], 200);
    assert.equal((await api.call('GET', '/api/reviews/mine', undefined, tokens.teacher))[1].review, null);
    const parent = await api.root.userByEmail('parent@x.com');
    await api.root.removeUser(parent.id);
    assert.equal((await publicList()).count, 0);
  });
});
