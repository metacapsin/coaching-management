import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, dropDb, makeApi, newDb, startMongo, stopMongo } from './helpers.ts';
import type { Api } from './helpers.ts';
import { buildUser } from '../src/auth.ts';

describe('public reviews of a coaching', () => {
  let db: ReturnType<typeof newDb>;
  let api: Api;
  let boss = '';

  before(async () => {
    await startMongo();
    db = newDb();
    api = await makeApi(db);
    await api.root.addUser(buildUser({ name: 'Asha Principal', email: 'admin@x.com', role: 'admin', password: PASSWORD }, 'active'));
    await api.root.ensureDefaultOrg();
    await api.root.forOrg('__platform__').addUser(buildUser({ name: 'Boss', email: 'boss@x.com', role: 'super', password: PASSWORD }, 'active'));
    boss = (await api.call('POST', '/api/auth/login', { email: 'boss@x.com', password: PASSWORD, portal: 'super' }))[1].token;
  });

  after(async () => {
    await api.close();
    await dropDb(db);
    await stopMongo();
  });

  const url = '/api/public/reviews/default';
  const write = (body: any) => api.call('POST', url, body);

  it('is written without signing in, and shows the name, stars, comment and date', async () => {
    const [status, out] = await write({ name: ' Mohan ', stars: 4, comment: 'Good teachers' });
    assert.equal(status, 200);
    assert.equal(out.count, 1);
    assert.equal(out.average, 4);
    assert.deepEqual(Object.keys(out.reviews[0]).sort(), ['comment', 'date', 'id', 'name', 'stars']);
    assert.equal(out.reviews[0].name, 'Mohan');
    const [, list] = await api.call('GET', '/api/public/coachings');
    assert.deepEqual(list.coachings[0].rating, { count: 1, average: 4 });
  });

  it('turns away what is not a review', async () => {
    for (const body of [{ stars: 5 }, { name: 'A', stars: 5 }, { name: 'Ravi', stars: 0 }, { name: 'Ravi', stars: '5' }, { name: 'Ravi', stars: 5, comment: 'x'.repeat(501) }, { name: 'Ravi', stars: 5, comment: 'see www.spam.com' }]) {
      assert.equal((await write(body))[0], 400, JSON.stringify(body).slice(0, 60));
    }
    assert.equal((await api.call('POST', '/api/public/reviews/nothing', { name: 'Ravi', stars: 5 }))[0], 404);
  });

  it('lets only the Super Admin hide one', async () => {
    const id = (await api.call('GET', url))[1].reviews[0].id;
    assert.equal((await api.call('PUT', `/api/super/reviews/${id}`, { hidden: true }))[0], 401);
    assert.equal((await api.call('PUT', `/api/super/reviews/${id}`, { hidden: true }, boss))[0], 200);
    assert.equal((await api.call('GET', url))[1].count, 0);
    const [, all] = await api.call('GET', '/api/super/reviews', undefined, boss);
    assert.equal(all.reviews[0].hidden, true);
    assert.ok(all.reviews[0].coaching);
  });

  it('accepts only a few in an hour from one address', async () => {
    api.limiters.review.reset('127.0.0.1');
    const answers: number[] = [];
    for (let i = 0; i < 6; i++) answers.push((await write({ name: 'Ravi', stars: 5 }))[0]);
    assert.deepEqual(answers, [200, 200, 200, 200, 200, 429]);
  });

  it('gives the map link of a coaching only when it is a link of Google Maps', async () => {
    const link = async (mapLink: string) => {
      await api.root.setProfile({ name: 'My Coaching', mapLink });
      return (await api.call('GET', '/api/public/coachings'))[1].coachings[0].mapLink;
    };
    assert.equal(await link('https://maps.app.goo.gl/abc123'), 'https://maps.app.goo.gl/abc123');
    assert.equal(await link('javascript:alert(1)'), '');
    assert.equal(await link('https://google.com.evil.com/maps'), '');
  });
});
