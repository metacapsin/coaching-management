// Every module has its own API (routesModules.ts): list, one, add, replace, remove. The rules are the same as everywhere (one place: scope.ts).

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Api, COURSE, PASSWORD, batch, dropDb, makeApi, newDb, startMongo, stopMongo, student } from './helpers.ts';

before(startMongo);
after(stopMongo);

describe('The API of every module', () => {
  let api: Api;
  let db: ReturnType<typeof newDb>;
  let admin = '';
  let teacher = '';
  before(async () => {
    db = newDb();
    api = await makeApi(db);
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('POST', '/api/users', { name: 'Tina', email: 't@x.com', password: PASSWORD, role: 'teacher', subject: 'Maths', batchIds: ['b1'] }, admin);
    teacher = (await api.call('POST', '/api/auth/login', { email: 't@x.com', password: PASSWORD, portal: 'teacher' }))[1].token;
  });
  after(async () => {
    await api.close();
    await dropDb(db);
  });
  const call = (...a: Parameters<Api['call']>) => api.call(...a);

  it('1 courses: add (the server makes the id), list, read one, replace, remove', async () => {
    const [st, created] = await call('POST', '/api/courses', { code: 'NEET', name: 'NEET', category: 'Medical', duration: '1y', standardFee: 5000, description: '' }, admin);
    assert.equal(st, 200);
    const id = created.item.id as string;
    assert.ok(id.startsWith('c-'), 'the server made the id');
    const [, list] = await call('GET', '/api/courses', null, admin);
    assert.deepEqual([list.count, list.items.map((x: any) => x.id)], [1, [id]]);
    assert.equal((await call('GET', `/api/courses/${id}`, null, admin))[1].item.name, 'NEET');
    const [pst, replaced] = await call('PUT', `/api/courses/${id}`, { code: 'NEET', name: 'NEET Plus', category: 'Medical', duration: '2y', standardFee: 6000, description: '' }, admin);
    assert.equal(pst, 200);
    assert.equal(replaced.item.name, 'NEET Plus');
    assert.equal((await call('GET', `/api/courses/${id}`, null, admin))[1].item.standardFee, 6000);
    assert.equal((await call('DELETE', `/api/courses/${id}`, null, admin))[0], 200);
    assert.equal((await call('GET', `/api/courses/${id}`, null, admin))[0], 404);
    assert.equal((await call('GET', '/api/courses', null, admin))[1].count, 0);
  });

  it('2 an id that exists gives 409, a record that does not exist gives 404', async () => {
    assert.equal((await call('POST', '/api/courses', COURSE, admin))[0], 200);
    assert.equal((await call('POST', '/api/courses', COURSE, admin))[0], 409);
    assert.equal((await call('PUT', '/api/courses/none', COURSE, admin))[0], 404);
    assert.equal((await call('DELETE', '/api/courses/none', null, admin))[0], 404);
    assert.equal((await call('POST', '/api/courses', 'not an object', admin))[0], 400);
  });

  it('3 batches, students, the library, the notices, the exams: each has its own address', async () => {
    assert.equal((await call('POST', '/api/batches', batch('b1', 'A', 'Batch A', 30, 0), admin))[0], 200);
    assert.equal((await call('POST', '/api/students', student('s1', '01', 'Alice', 'b1', '+91 98000 00001'), admin))[0], 200);
    assert.equal((await call('POST', '/api/library', { id: 'bk1', title: 'Physics', author: 'A', category: 'Physics', description: '', url: 'https://example.com/p.pdf' }, admin))[0], 200);
    const notice = { id: 'an1', title: 'Holiday', body: 'Closed', audience: 'all', createdAt: '2026-11-05T09:00:00.000Z', authorId: 'x', authorName: 'P' };
    assert.equal((await call('POST', '/api/notices', notice, admin))[0], 200);
    for (const [path, count] of [['batches', 1], ['students', 1], ['library', 1], ['notices', 1], ['exams', 0], ['fees', 0], ['enquiries', 0]] as const) {
      const [st, data] = await call('GET', `/api/${path}`, null, admin);
      assert.deepEqual([path, st, data.count], [path, 200, count]);
    }
    assert.equal((await call('GET', '/api/students/s1', null, admin))[1].item.name, 'Alice');
    // the same data as the bulk route of the app
    const bulk = (await call('GET', '/api/sync', null, admin))[1].institute;
    assert.deepEqual([bulk.students.length, bulk.batches.length, bulk.books.length, bulk.announcements.length], [1, 1, 1, 1]);
  });

  it('4 nobody signed in: 401; the teacher keeps the rules of the teacher; the expenses are the principal\'s', async () => {
    assert.equal((await call('GET', '/api/students', null))[0], 401);
    assert.equal((await call('POST', '/api/students', student('s9', '09', 'X', 'b1', '+91 98000 00009')))[0], 401);
    // a teacher may not add a student
    assert.equal((await call('POST', '/api/students', student('s9', '09', 'X', 'b1', '+91 98000 00009'), teacher))[0], 403);
    // the expenses: the principal adds, the teacher neither adds nor sees
    assert.equal((await call('POST', '/api/expenses', { id: 'x1', date: '2026-10-01', title: 'Rent', category: 'rent', amount: 40000, createdAt: '' }, admin))[0], 200);
    assert.equal((await call('POST', '/api/expenses', { id: 'x2', date: '2026-10-01', title: 'Other', category: 'rent', amount: 1, createdAt: '' }, teacher))[0], 403);
    assert.deepEqual((await call('GET', '/api/expenses', null, teacher))[1].items, []);
    assert.equal((await call('GET', '/api/expenses', null, admin))[1].count, 1);
    assert.equal((await call('DELETE', '/api/expenses/x1', null, teacher))[0], 403);
  });

  it('5 the profile has its address; the homework done by the students is read only', async () => {
    const [st, data] = await call('PUT', '/api/profile', { name: 'My Coaching', currencySymbol: '₹', academicYear: '2026-2027' }, admin);
    assert.equal(st, 200);
    assert.equal(data.profile.name, 'My Coaching');
    assert.equal((await call('GET', '/api/profile', null, admin))[1].profile.academicYear, '2026-2027');
    assert.equal((await call('PUT', '/api/profile', { name: 'Hacked' }, teacher))[0], 403);
    assert.equal((await call('GET', '/api/submissions', null, admin))[0], 200);
    assert.equal((await call('POST', '/api/submissions', { id: 'sb1' }, admin))[0], 405); // written by the students themselves
    assert.equal((await call('GET', '/api/leaves', null, admin))[0], 200);
  });

  it('6 the routes that were there before still work (a notice by email, the bulk route)', async () => {
    assert.equal((await call('PUT', '/api/institute', { changes: { enquiries: { upsert: [] } } }, admin))[0], 200);
    assert.equal((await call('POST', '/api/exams/notice-email', { examId: 'none' }, admin))[0], 404);
    assert.equal((await call('GET', '/api/exams/notice-email', null, admin))[0], 405);
  });
});
