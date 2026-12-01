// Faults found by using every role of a new coaching: the Super Admin sign in hint, the Institute Profile, results before the day of
// the test, and the contact details of a parent.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Api, BATCHES, EXAM, PASSWORD, SEED, dropDb, makeApi, newDb, startMongo, stopMongo } from './helpers.ts';

before(startMongo);
after(stopMongo);

describe('Faults found by using every role', () => {
  let api: Api;
  let db: ReturnType<typeof newDb>;
  let admin = '';
  let teacher = '';
  let parent = '';
  before(async () => {
    db = newDb();
    api = await makeApi(db);
    admin = (await api.call('POST', '/api/auth/setup', { name: 'Principal', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('POST', '/api/super/setup', { name: 'Sup', email: 'sup@x.com', password: PASSWORD });
    assert.equal((await api.call('PUT', '/api/institute', { changes: SEED }, admin))[0], 200);
    await api.call('POST', '/api/users', { name: 'Tina', email: 't@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    await api.call('POST', '/api/users', { name: 'Alice Parent', email: 'pa@x.com', password: PASSWORD, role: 'student', studentId: 's1', isParent: true, phone: '+91 98000 00001' }, admin);
    teacher = (await api.call('POST', '/api/auth/login', { email: 't@x.com', password: PASSWORD, portal: 'member' }))[1].token;
    parent = (await api.call('POST', '/api/auth/login', { email: 'pa@x.com', password: PASSWORD, portal: 'parent' }))[1].token;
  });
  after(async () => {
    await api.close();
    await dropDb(db);
  });
  const institute = async () => (await api.call('GET', '/api/sync', null, admin))[1].institute;
  const save = (changes: any, token = admin) => api.call('PUT', '/api/institute', { changes }, token);

  it('1 a Super Admin on the main sign in is sent to the page that exists, not to a tab', async () => {
    const [status, data] = await api.call('POST', '/api/auth/login', { email: 'sup@x.com', password: PASSWORD, portal: 'admin' });
    assert.equal(status, 403);
    assert.ok(data.error.includes('/super'), data.error);
    assert.ok(!data.error.includes('tab'), data.error);
  });

  it('2 the Institute Profile refuses a wrong value and saves nothing of it', async () => {
    const good = { name: 'Test Institute', academicYear: '2026-2027', currencySymbol: '₹', phone: '+91 98290 12345', email: 'office@x.example', website: 'www.x.example', upiId: 'office@okbank' };
    assert.equal((await save({ profile: good }))[0], 200);
    const wrong: Record<string, string> = { name: '  ', academicYear: 'abc', currencySymbol: '', phone: 'hello', email: 'wrong@', website: 'not a site', upiId: 'abc' };
    for (const [field, value] of Object.entries(wrong)) {
      assert.equal((await save({ profile: { ...good, [field]: value } }))[0], 400, field);
    }
    assert.equal((await save({ profile: { ...good, academicYear: '2026-2030' } }))[0], 400); // the second year is the next one
    assert.deepEqual((await institute()).profile, good);
    for (const year of ['2027-28', '2027', '2099-2100']) assert.equal((await save({ profile: { ...good, academicYear: year } }))[0], 200, year);
  });

  it('3 an older value that is already saved does not stop the next save', async () => {
    const old = { name: 'Test Institute', academicYear: 'this year', phone: 'ask at the desk', currencySymbol: '₹' };
    await api.root.setProfile(old); // (as saved before there were checks)
    assert.equal((await save({ profile: { ...old, tagline: 'New words' } }))[0], 200);
    assert.equal((await save({ profile: { ...old, tagline: 'New words', phone: 'still wrong' } }))[0], 400);
  });

  it('4 results are published only from the day of the test; a draft can be kept before it', async () => {
    const future = { ...EXAM, id: 'f1', code: 'F1', date: '2099-01-01', status: 'scheduled', results: {} };
    assert.equal((await save({ exams: { upsert: [future] } }))[0], 200);
    const marked = { ...future, results: { s1: { marksObtained: 50 } } };
    assert.equal((await save({ exams: { upsert: [marked] } }))[0], 200); // a draft
    for (const token of [admin, teacher]) {
      assert.equal((await save({ exams: { upsert: [{ ...marked, status: 'published' }] } }, token))[0], 400);
      assert.equal((await save({ exams: { upsert: [{ ...marked, id: 'f2', status: 'published' }] } }, token))[0], 400); // a new record too
    }
    assert.equal((await institute()).exams.find((e: any) => e.id === 'f1').status, 'scheduled');
    const today = { ...marked, id: 'd1', code: 'D1', date: new Date().toISOString().slice(0, 10), status: 'published' };
    assert.equal((await save({ exams: { upsert: [today] } }))[0], 200);
  });

  it('5 the new mobile and email of a parent reach the record of the child', async () => {
    assert.equal((await api.call('PUT', '/api/auth/profile', { phone: '9829099999' }, parent))[0], 200);
    assert.equal((await institute()).students.find((s: any) => s.id === 's1').parentPhone, '+91 98290 99999');
    const kid = (await institute()).students.find((s: any) => s.id === 's1');
    await save({ students: { upsert: [{ ...kid, parentEmail: 'pa@x.com' }] } });
    assert.equal((await api.call('POST', '/api/auth/change-email', { currentPassword: PASSWORD, newEmail: 'new.pa@x.com' }, parent))[0], 200);
    assert.equal((await institute()).students.find((s: any) => s.id === 's1').parentEmail, 'new.pa@x.com');
    // another child is not touched
    assert.equal((await institute()).students.find((s: any) => s.id === 's2').parentPhone, '+91 98000 00002');
  });

  it('7 a batch can name several mentors with a comma or &, but no number or other symbol', async () => {
    const mentors = (facultyName: string) => save({ batches: { upsert: [{ ...BATCHES[0], facultyName }] } });
    assert.equal((await mentors('R. Sharma, K. Verma & Team'))[0], 200);
    assert.equal((await institute()).batches.find((b: any) => b.id === 'b1').facultyName, 'R. Sharma, K. Verma & Team');
    for (const wrong of ['Sharma 2', 'R@vi', '& Sharma']) assert.equal((await mentors(wrong))[0], 400, wrong);
  });

  it('8 a teacher is not sent the fees of the students; the principal and the parent are', async () => {
    const of = async (token: string) => (await api.call('GET', '/api/sync', null, token))[1].institute.students.find((s: any) => s.id === 's1');
    const seen = await of(teacher);
    assert.deepEqual(['totalFees', 'discount', 'feePaid', 'nextDueDate'].filter((k) => k in seen), []);
    assert.ok(seen.name && seen.parentPhone); // the rest stays
    assert.equal((await api.call('GET', '/api/students', null, teacher))[0], 200);
    assert.ok(!JSON.stringify((await api.call('GET', '/api/students', null, teacher))[1]).includes('totalFees'));
    for (const token of [admin, parent]) assert.equal((await of(token)).totalFees, 1000);
    assert.equal((await institute()).students.find((s: any) => s.id === 's1').totalFees, 1000); // nothing was removed from the record
  });

  it('9 a roll call is never of a day that has not come', async () => {
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const call = (id: string, date: string, token = teacher) => save({ attendance: { upsert: [{ id, date, batchId: 'b1', records: { s1: 'present' }, markedBy: 'x', updatedAt: '' }] } }, token);
    assert.equal((await call('r1', day(0)))[0], 200);
    for (const token of [teacher, admin]) assert.equal((await call('r2', day(3), token))[0], 400);
    assert.equal((await call('r1', '2099-01-01'))[0], 400); // an old one cannot be moved there
    assert.deepEqual((await institute()).attendance.map((a: any) => a.date).filter((d: string) => d > day(1)), []);
  });

  it('10 the date of a published test cannot be moved to a day that has not come', async () => {
    const out = { ...EXAM, id: 'p1', code: 'P1', date: '2026-01-10', status: 'published', results: { s1: { marksObtained: 40 } } };
    assert.equal((await save({ exams: { upsert: [out] } }))[0], 200);
    assert.equal((await save({ exams: { upsert: [{ ...out, date: '2099-01-01' }] } }))[0], 400);
    assert.equal((await save({ exams: { upsert: [{ ...out, date: '2026-01-12' }] } }))[0], 200); // a wrong day is still put right
  });

  it('6 a different number that the principal wrote for the child stays', async () => {
    const kid = (await institute()).students.find((s: any) => s.id === 's1');
    await save({ students: { upsert: [{ ...kid, parentPhone: '+91 91111 22222', parentEmail: 'father@x.com' }] } });
    assert.equal((await api.call('PUT', '/api/auth/profile', { phone: '9829088888' }, parent))[0], 200);
    assert.equal((await api.call('POST', '/api/auth/change-email', { currentPassword: PASSWORD, newEmail: 'newer.pa@x.com' }, parent))[0], 200);
    const now = (await institute()).students.find((s: any) => s.id === 's1');
    assert.deepEqual([now.parentPhone, now.parentEmail], ['+91 91111 22222', 'father@x.com']);
  });
});
