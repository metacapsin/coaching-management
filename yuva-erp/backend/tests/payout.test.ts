import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startMongo, stopMongo, newDb, dropDb, makeApi, PASSWORD } from './helpers.ts';

const bank = { holder: 'Ravi Kumar', accountNumber: '123456789012', ifsc: 'sbin0001234', bankName: 'State Bank' };

describe('the salary account of a teacher', () => {
  let db: any;
  let api: any;
  let admin = '';
  let teacher = '';
  let other = '';
  let teacherId = '';

  before(async () => {
    await startMongo();
    db = newDb();
    api = await makeApi(db);
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    const made = await api.call('POST', '/api/users', { name: 'Ravi', email: 't@x.com', password: PASSWORD, role: 'teacher', payout: { upiId: 'ravi@okbank' } }, admin);
    teacherId = made[1].user.id;
    await api.call('POST', '/api/users', { name: 'Neha', email: 'n@x.com', password: PASSWORD, role: 'teacher' }, admin);
    const login = async (email: string) => (await api.call('POST', '/api/auth/login', { email, password: PASSWORD, portal: 'member' }))[1].token;
    teacher = await login('t@x.com');
    other = await login('n@x.com');
  });
  after(async () => {
    await api.close();
    await dropDb(db);
    await stopMongo();
  });

  it('is saved with the new teacher and is never in the list of accounts', async () => {
    assert.equal((await api.call('GET', `/api/users/${teacherId}/payout`, null, admin))[1].payout.upiId, 'ravi@okbank');
    const sync = (await api.call('GET', '/api/sync', null, admin))[1];
    assert.ok(!JSON.stringify(sync).includes('ravi@okbank'));
    assert.ok(!JSON.stringify((await api.call('GET', '/api/auth/me', null, teacher))[1]).includes('ravi@okbank'));
  });

  it('only the principal and the teacher read it', async () => {
    assert.equal((await api.call('GET', `/api/users/${teacherId}/payout`, null, other))[0], 403);
    assert.equal((await api.call('PUT', `/api/users/${teacherId}/payout`, { upiId: 'bad@bank' }, other))[0], 403);
    assert.equal((await api.call('GET', '/api/auth/payout', null, other))[1].payout, null);
    assert.equal((await api.call('GET', '/api/auth/payout', null, admin))[0], 403);
    assert.equal((await api.call('GET', '/api/auth/payout', null, teacher))[1].payout.upiId, 'ravi@okbank');
  });

  it('a teacher changes it only with the password, and what is written must be right', async () => {
    const put = (body: any) => api.call('PUT', '/api/auth/payout', body, teacher);
    assert.equal((await put({ ...bank, currentPassword: 'wrong-password' }))[0], 400);
    assert.equal((await put({ upiId: 'not-a-upi', currentPassword: PASSWORD }))[0], 400);
    assert.equal((await put({ ...bank, ifsc: '123', currentPassword: PASSWORD }))[0], 400);
    assert.equal((await put({ ...bank, accountNumber: '12', currentPassword: PASSWORD }))[0], 400);
    const [status, out] = await put({ ...bank, upiId: 'ravi@okbank', currentPassword: PASSWORD });
    assert.equal(status, 200);
    assert.equal(out.payout.ifsc, 'SBIN0001234');
    assert.equal((await api.call('GET', `/api/users/${teacherId}/details`, null, admin))[1].payout.accountNumber, bank.accountNumber);
  });

  it('empty values remove it', async () => {
    assert.equal((await api.call('PUT', `/api/users/${teacherId}/payout`, {}, admin))[1].payout, null);
    assert.equal((await api.call('GET', '/api/auth/payout', null, teacher))[1].payout, null);
  });
});
