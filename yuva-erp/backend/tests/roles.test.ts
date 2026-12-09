// Ported from server_py/tests/test_api.py: expenses, homework, library, parents, the website, and the Super Admins.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Api, BATCHES, EXAM, PASSWORD, STUDENTS, captureMail, dropDb, makeApi, newDb, startMongo, stopMongo } from './helpers.ts';
import * as mailer from '../src/mailer.ts';
import { open } from '../src/secretBox.ts';

before(startMongo);
after(stopMongo);

/** A fresh server and database for one group of tests; closes and drops them afterwards. */
function withServer(setUp: (api: Api) => Promise<void>) {
  const holder: { api: Api; db: ReturnType<typeof newDb> } = {} as any;
  before(async () => {
    holder.db = newDb();
    holder.api = await makeApi(holder.db);
    await setUp(holder.api);
  });
  after(async () => {
    await holder.api.close();
    await dropDb(holder.db);
  });
  return holder;
}

const tokenOf = async (api: Api, email: string, portal: string, password = PASSWORD) =>
  (await api.call('POST', '/api/auth/login', { email, password, portal }))[1].token as string;

describe('Expenses: for the principal only', () => {
  let admin = '';
  let teacher = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    for (const [role, email] of [['teacher', 't@x.com']]) {
      await api.call('POST', '/api/users', { name: role, email, password: PASSWORD, role, batchIds: ['b1'] }, admin);
    }
    teacher = await tokenOf(api, 't@x.com', 'teacher');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);

  it('1 the principal keeps the expenses', async () => {
    const rent = { id: 'x1', date: '2026-10-01', title: 'Rent', category: 'rent', amount: 40000, createdAt: '' };
    assert.equal((await call('PUT', '/api/institute', { changes: { expenses: { upsert: [rent] } } }, admin))[0], 200);
    const seen = (await call('GET', '/api/sync', null, admin))[1].institute;
    assert.deepEqual(seen.expenses.map((e: any) => e.title), ['Rent']);
    const pay = { id: 'sal1', name: 'Teacher One', role: 'teacher', monthlySalary: 30000, active: true };
    assert.equal((await call('PUT', '/api/institute', { changes: { salaries: { upsert: [pay] } } }, admin))[0], 200);
    assert.equal((await call('GET', '/api/sync', null, admin))[1].institute.salaries.length, 1);
  });

  it('2 teachers neither see nor change them', async () => {
    assert.deepEqual((await call('GET', '/api/sync', null, teacher))[1].institute.salaries, []);
    assert.equal((await call('PUT', '/api/institute', { changes: { salaries: { remove: ['sal1'] } } }, teacher))[0], 403);
    assert.deepEqual((await call('GET', '/api/sync', null, teacher))[1].institute.expenses, []);
    const change = { changes: { expenses: { remove: ['x1'] } } };
    assert.equal((await call('PUT', '/api/institute', change, teacher))[0], 403);
    assert.equal((await call('GET', '/api/sync', null, admin))[1].institute.expenses.length, 1);
  });

  it('2b staff attendance is for the principal only', async () => {
    const row = { id: 'sat1', date: '2026-10-29', records: { sal1: 'leave' }, updatedAt: '' };
    assert.equal((await call('PUT', '/api/institute', { changes: { staffAttendance: { upsert: [row] } } }, admin))[0], 200);
    assert.deepEqual((await call('GET', '/api/sync', null, admin))[1].institute.staffAttendance[0].records, { sal1: 'leave' });
    assert.deepEqual((await call('GET', '/api/sync', null, teacher))[1].institute.staffAttendance, []);
    const change = { changes: { staffAttendance: { remove: ['sat1'] } } };
    assert.equal((await call('PUT', '/api/institute', change, teacher))[0], 403);
  });

  it('3 the teacher / student tab is for teachers and students only', async () => {
    const login = (email: string, portal: string) => call('POST', '/api/auth/login', { email, password: PASSWORD, portal });
    assert.equal((await login('t@x.com', 'member'))[0], 200); // a teacher on the Teacher / Student tab
    const [status, data] = await login('p@x.com', 'member'); // the principal is not a member
    assert.equal(status, 403);
    assert.ok(data.error.includes('Coaching Admin'));
    assert.equal((await login('t@x.com', 'admin'))[0], 403); // and a teacher is not an admin
  });

  it('3b everybody can change the own login email', async () => {
    const login = (email: string, portal = 'member', pw = PASSWORD) => call('POST', '/api/auth/login', { email, password: pw, portal });
    const token = (await login('t@x.com'))[1].token;
    const change = (body: any, tok = token) => call('POST', '/api/auth/change-email', body, tok);
    assert.equal((await change({ currentPassword: 'wrong', newEmail: 'new@x.com' }))[0], 400); // the password is asked
    assert.equal((await change({ currentPassword: PASSWORD, newEmail: 'not-an-email' }))[0], 400);
    assert.equal((await change({ currentPassword: PASSWORD, newEmail: 'p@x.com' }))[0], 409); // taken by the principal
    assert.equal((await change({ currentPassword: PASSWORD, newEmail: 'T@x.com' }))[0], 400); // the same
    const [status, data] = await change({ currentPassword: PASSWORD, newEmail: 'Teacher.New@X.com' });
    assert.deepEqual([status, data.user.email], [200, 'teacher.new@x.com']);
    assert.equal((await login('t@x.com'))[0], 401); // the old email does not work anymore
    assert.equal((await login('teacher.new@x.com'))[0], 200);
    // and back, for the next tests
    const back = (await login('teacher.new@x.com'))[1].token;
    assert.equal((await change({ currentPassword: PASSWORD, newEmail: 't@x.com' }, back))[0], 200);
  });

  it('4 an account the principal made has to change its password', async () => {
    const [status, data] = await call('POST', '/api/auth/login', { email: 't@x.com', password: PASSWORD, portal: 'member' });
    assert.equal(status, 200);
    assert.ok(data.user.mustChangePassword); // the principal chose it, so the teacher chooses an own one
    const token = data.token;
    assert.equal((await call('POST', '/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'Mine12345pw' }, token))[0], 200);
    assert.ok(!(await call('GET', '/api/auth/me', null, token))[1].user.mustChangePassword);
  });
});

describe('Homework: a student marks it as done, nobody can fake it', () => {
  let admin = '';
  let student = '';
  let teacher = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    const hw = { id: 'hw1', title: 'Chapter 3', description: '', type: 'homework', batchId: 'b1', batchName: 'Batch A', subject: 'Maths', createdAt: '', authorId: 'x', authorName: 'P' };
    const other = { ...hw, id: 'hw2', batchId: 'b2' };
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS }, materials: { upsert: [hw, other] } } }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    await api.call('POST', '/api/users', { name: 'T', email: 't@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    student = await tokenOf(api, 'alice@x.com', 'member');
    teacher = await tokenOf(api, 't@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);

  it('1 the student marks and unmarks', async () => {
    assert.equal((await call('PUT', '/api/homework/hw1', { done: true }, student))[0], 200);
    const mine = (await call('GET', '/api/sync', null, student))[1].institute.submissions;
    assert.deepEqual(mine.map((x: any) => [x.materialId, x.studentId]), [['hw1', 's1']]);
    // the teacher of the batch sees who did it
    const seen = (await call('GET', '/api/sync', null, teacher))[1].institute.submissions;
    assert.equal(seen.length, 1);
    assert.equal((await call('PUT', '/api/homework/hw1', { done: false }, student))[0], 200);
    assert.deepEqual((await call('GET', '/api/sync', null, student))[1].institute.submissions, []);
  });

  it('2 nobody can fake it', async () => {
    assert.equal((await call('PUT', '/api/homework/hw2', { done: true }, student))[0], 404); // another batch
    assert.equal((await call('PUT', '/api/homework/nope', { done: true }, student))[0], 404);
    assert.equal((await call('PUT', '/api/homework/hw1', { done: true }, teacher))[0], 403); // only a student
    assert.equal((await call('PUT', '/api/homework/hw1', { done: true }, admin))[0], 403);
    const fake = { id: 'x', materialId: 'hw1', studentId: 's2', doneAt: '' };
    assert.equal((await call('PUT', '/api/institute', { changes: { submissions: { upsert: [fake] } } }, admin))[0], 403);
    assert.equal((await call('PUT', '/api/institute', { changes: { submissions: { upsert: [fake] } } }, student))[0], 403);
  });
});

describe('Library: the principal adds the books, everybody reads them', () => {
  let admin = '';
  let teacher = '';
  let student = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    for (const [role, email] of [['teacher', 't@x.com']]) {
      await api.call('POST', '/api/users', { name: role, email, password: PASSWORD, role, batchIds: ['b1'] }, admin);
    }
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    teacher = await tokenOf(api, 't@x.com', 'member');
    student = await tokenOf(api, 'alice@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);

  it('1 the principal adds books and everybody reads them', async () => {
    const book = { id: 'bk1', title: 'Physics', author: 'A', category: 'Physics', description: '', url: 'https://example.com/physics.pdf' };
    assert.equal((await call('PUT', '/api/institute', { changes: { books: { upsert: [book] } } }, admin))[0], 200);
    const second = { ...book, id: 'bk2', title: 'Chemistry' };
    assert.equal((await call('PUT', '/api/institute', { changes: { books: { upsert: [second] } } }, admin))[0], 200);
    for (const token of [admin, teacher, student]) {
      const view = (await call('GET', '/api/sync', null, token))[1].institute;
      assert.deepEqual(view.books.map((b: any) => b.title).sort(), ['Chemistry', 'Physics']);
      // the newest book is the first one (also after a reload: the server keeps the newest first)
      assert.deepEqual(view.books.map((b: any) => b.title), ['Chemistry', 'Physics']);
    }
  });

  it('2 teachers and students cannot change books', async () => {
    for (const token of [teacher, student]) {
      for (const change of [{ remove: ['bk1'] }, { upsert: [{ id: 'bk9', title: 'Fake', url: 'https://x.com' }] }]) {
        assert.equal((await call('PUT', '/api/institute', { changes: { books: change } }, token))[0], 403);
      }
    }
    assert.equal((await call('GET', '/api/sync', null, admin))[1].institute.books.length, 2);
  });

  it('3 a book can be deleted', async () => {
    assert.equal((await call('PUT', '/api/institute', { changes: { books: { remove: ['bk2'] } } }, admin))[0], 200);
    assert.deepEqual((await call('GET', '/api/sync', null, student))[1].institute.books.map((b: any) => b.id), ['bk1']);
  });

  it('4 the removed lists are gone', async () => {
    const change = { transportRoutes: { upsert: [{ id: 'r1' }] } };
    assert.equal((await call('PUT', '/api/institute', { changes: change }, admin))[0], 400);
  });
});

describe('Parents: the child\'s data only, read only', () => {
  let admin = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    const hw = { id: 'hw1', title: 'Chapter 3', description: '', type: 'homework', batchId: 'b1', batchName: 'Batch A', subject: 'Maths', createdAt: '', authorId: 'x', authorName: 'P' };
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS }, materials: { upsert: [hw] } } }, admin);
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const make = (email: string, parent: boolean) => {
    const body: any = { name: parent ? 'Parent of Alice' : 'Alice', email, password: PASSWORD, role: 'student', studentId: 's1' };
    if (parent) body.isParent = true;
    return call('POST', '/api/users', body, admin);
  };
  const login = (email: string) => tokenOf(s.api, email, 'parent');

  it('1 a parent and a student login live side by side', async () => {
    assert.equal((await make('alice@x.com', false))[0], 200);
    const [status, data] = await make('mum@x.com', true);
    assert.equal(status, 200);
    assert.ok(data.user.isParent);
    assert.equal((await make('dad@x.com', true))[0], 409); // one parent login per student
    assert.equal((await make('alice2@x.com', false))[0], 409); // and one student login
    const users = (await call('GET', '/api/sync', null, admin))[1].users;
    const pairs = users.filter((u: any) => u.role === 'student').map((u: any) => [u.email, Boolean(u.isParent)]).sort();
    assert.deepEqual(pairs, [['alice@x.com', false], ['mum@x.com', true]]);
  });

  it('2 the parent sees the child only', async () => {
    const token = await login('mum@x.com');
    const view = (await call('GET', '/api/sync', null, token))[1];
    assert.ok(view.user.isParent);
    assert.deepEqual(view.institute.students.map((x: any) => x.id), ['s1']);
    assert.deepEqual(view.institute.expenses, []);
    assert.deepEqual(view.institute.enquiries, []);
  });

  it('3 the parent cannot change anything or mark homework', async () => {
    const token = await login('mum@x.com');
    const change = { changes: { students: { remove: ['s1'] } } };
    assert.equal((await call('PUT', '/api/institute', change, token))[0], 403);
    assert.equal((await call('PUT', '/api/homework/hw1', { done: true }, token))[0], 403);
    assert.ok([401, 403, 404, 405].includes((await call('GET', '/api/users', null, token))[0]));
    // the student can still mark it
    assert.equal((await call('PUT', '/api/homework/hw1', { done: true }, await tokenOf(s.api, 'alice@x.com', 'member')))[0], 200);
    // and the parent sees that the child did it
    const seen = (await call('GET', '/api/sync', null, token))[1].institute.submissions;
    assert.deepEqual(seen.map((x: any) => x.studentId), ['s1']);
  });

  it('3b the library is for the students, not for a parent', async () => {
    const book = { id: 'bkp', title: 'Physics', author: 'A', category: 'Physics', description: '', url: 'https://example.com/b.pdf', createdAt: '2026-11-01T00:00:00Z' };
    assert.equal((await call('PUT', '/api/institute', { changes: { books: { upsert: [book] } } }, admin))[0], 200);
    const parent = await login('mum@x.com');
    assert.deepEqual((await call('GET', '/api/sync', null, parent))[1].institute.books, []);
    const student = await tokenOf(s.api, 'alice@x.com', 'member');
    assert.deepEqual((await call('GET', '/api/sync', null, student))[1].institute.books.map((b: any) => b.id), ['bkp']);
    await call('PUT', '/api/institute', { changes: { books: { remove: ['bkp'] } } }, admin);
  });

  it('4 a parent signs in on the Parent tab, the others on their own tabs', async () => {
    const login = (email: string, portal: string) => call('POST', '/api/auth/login', { email, password: PASSWORD, portal });
    assert.equal((await login('mum@x.com', 'parent'))[0], 200);
    const [status, data] = await login('mum@x.com', 'member');
    assert.equal(status, 403);
    assert.ok(data.error.includes('Parent'), 'the message names the Parent tab');
    assert.equal((await login('alice@x.com', 'parent'))[0], 403);
    assert.equal((await login('alice@x.com', 'member'))[0], 200);
  });

  it('5 a parent creates an own account with the roll number of the child and the parent mobile of the admission', async () => {
    const body = { rollNo: '02', phone: '9800000002', email: 'bobmum@x.com', password: PASSWORD };
    assert.equal((await call('POST', '/api/auth/register-parent', { ...body, phone: '9111111111' }))[0], 400); // not the number of the admission
    assert.equal((await call('POST', '/api/auth/register-parent', { ...body, rollNo: '99' }))[0], 400); // no such child
    assert.equal((await call('POST', '/api/auth/register-parent', { ...body, password: 'short' }))[0], 400);
    const [status, data] = await call('POST', '/api/auth/register-parent', body);
    assert.equal(status, 200);
    assert.ok(data.user.isParent);
    assert.equal((await call('POST', '/api/auth/register-parent', { ...body, email: 'other@x.com' }))[0], 409); // one parent account for each child
    // the new parent sees the child only
    const token = await tokenOf(s.api, 'bobmum@x.com', 'parent');
    assert.deepEqual((await call('GET', '/api/sync', null, token))[1].institute.students.map((x: any) => x.id), ['s2']);
  });
});

describe('Website: "Book a demo"', () => {
  let sup = '';
  let admin = '';
  const s = withServer(async (api) => {
    sup = (await api.call('POST', '/api/super/setup', { name: 'S', email: 's@x.com', password: PASSWORD }))[1].token;
    const org = (await api.call('POST', '/api/super/orgs', { coachingName: 'Star', adminName: 'P', email: 'p@x.com', password: PASSWORD, phone: '9876543210' }, sup))[1].org;
    await api.call('POST', `/api/super/orgs/${org.id}/approve`, {}, sup);
    admin = await tokenOf(api, 'p@x.com', 'admin');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);

  it('1 a visitor sends a request and wrong ones are refused', async () => {
    const good = { name: 'Ravi Kumar', email: 'Ravi@Example.com', phone: '9876543210', coaching: 'Star Classes', message: 'Show me the fees part' };
    assert.equal((await call('POST', '/api/public/demo-request', good))[0], 200);
    for (const bad of [{ ...good, name: '' }, { ...good, email: 'nope' }, { ...good, phone: '123' }]) {
      assert.equal((await call('POST', '/api/public/demo-request', bad))[0], 400);
    }
  });

  it('2 only the super admin reads and deletes them', async () => {
    const [status, data] = await call('GET', '/api/super/leads', null, sup);
    assert.equal(status, 200);
    assert.deepEqual(data.leads.map((l: any) => [l.name, l.email, l.coaching]), [['Ravi Kumar', 'ravi@example.com', 'Star Classes']]);
    assert.ok([401, 403].includes((await call('GET', '/api/super/leads', null, admin))[0])); // a principal cannot
    assert.equal((await call('GET', '/api/super/leads'))[0], 401); // nor a visitor
    const leadId = data.leads[0].id;
    assert.ok([401, 403].includes((await call('DELETE', `/api/super/leads/${leadId}`, null, admin))[0]));
    assert.equal((await call('DELETE', `/api/super/leads/${leadId}`, null, sup))[0], 200);
    assert.deepEqual((await call('GET', '/api/super/leads', null, sup))[1].leads, []);
    assert.equal((await call('DELETE', `/api/super/leads/${leadId}`, null, sup))[0], 404);
  });

  it('3 the request shows in the activity log', async () => {
    await call('POST', '/api/public/demo-request', { name: 'Mina', email: 'm@example.com', phone: '9876543211' });
    const entries = (await call('GET', '/api/super/audit', null, sup))[1].entries;
    assert.ok(entries.some((e: any) => e.action === 'demo-requested'));
  });
});

describe('Super Admin recovery: only on the server computer', () => {
  let token = '';
  const s = withServer(async (api) => {
    token = (await api.call('POST', '/api/super/setup', { name: 'S', email: 's@x.com', password: PASSWORD }))[1].token;
  });
  const reset = (email: string, password = 'NewPass12345', headers?: Record<string, string>) =>
    s.api.call('POST', '/api/super/forgot-password', { email, newPassword: password }, null, headers);

  it('1 not from another computer', async () => {
    // a request that comes through a proxy from somewhere else is refused
    const [status, data] = await reset('s@x.com', 'NewPass12345', { 'X-Forwarded-For': '8.8.8.8' });
    assert.equal(status, 403);
    assert.ok(data.error.includes('server computer'));
    assert.equal((await s.api.call('GET', '/api/auth/me', null, token))[0], 200); // nothing changed
  });

  // a proxy writes the real address AFTER whatever the caller had written itself: only the last one may be believed
  it('1b not by pretending to be the server computer', async () => {
    for (const written of ['127.0.0.1, 8.8.8.8', '::1, 8.8.8.8', '127.0.0.1, 127.0.0.1, 192.168.1.7']) {
      assert.equal((await reset('s@x.com', 'NewPass12345', { 'X-Forwarded-For': written }))[0], 403, written);
    }
    assert.equal((await s.api.call('GET', '/api/auth/me', null, token))[0], 200); // nothing changed
  });

  it('1c wrong passwords are counted for the real address, whatever the caller writes before it', async () => {
    const answers: number[] = [];
    for (let i = 1; i <= 8; i++) {
      const headers = { 'X-Forwarded-For': `10.0.0.${i}, 8.8.4.4` };
      answers.push((await s.api.call('POST', '/api/auth/login', { email: 's@x.com', password: 'Wrong#12345', portal: 'super' }, null, headers))[0]);
    }
    assert.deepEqual(answers, [401, 401, 401, 401, 401, 429, 429, 429]);
  });

  it('2 a wrong email or a weak password changes nothing', async () => {
    assert.equal((await reset('nobody@x.com'))[0], 404);
    assert.equal((await reset('s@x.com', 'weak'))[0], 400);
  });

  it('3 on the server computer it works', async () => {
    assert.equal((await reset('S@X.com'))[0], 200);
    assert.equal((await s.api.call('GET', '/api/auth/me', null, token))[0], 401); // signed out everywhere
    const login = (pw: string) => s.api.call('POST', '/api/auth/login', { email: 's@x.com', password: pw, portal: 'super' });
    assert.equal((await login(PASSWORD))[0], 401);
    assert.equal((await login('NewPass12345'))[0], 200);
  });
});

describe('Super Admins: there is only one', () => {
  let one = '';
  let principal = '';
  const s = withServer(async (api) => {
    one = (await api.call('POST', '/api/super/setup', { name: 'One', email: 'one@x.com', password: PASSWORD }))[1].token;
    const org = (await api.call('POST', '/api/super/orgs', { coachingName: 'Alpha', city: 'T', adminName: 'Principal', phone: '+91 98000 11111', email: 'p@x.com', password: PASSWORD }, one))[1].org;
    await api.call('POST', `/api/super/orgs/${org.id}/approve`, {}, one);
    principal = await tokenOf(api, 'p@x.com', 'admin');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);

  it('1 a second Super Admin cannot be created, not by setup and not by the Super Admin', async () => {
    // setup works once only
    const again = await call('POST', '/api/super/setup', { name: 'Two', email: 'two@x.com', password: PASSWORD });
    assert.equal(again[0], 409);
    // the routes that added, reset and removed other Super Admins do not exist anymore
    const added = { name: 'Two', email: 'two@x.com', password: 'Temp12345pw' };
    for (const token of [one, principal, '']) {
      assert.equal((await call('POST', '/api/super/admins', added, token || undefined))[0] >= 400, true);
      assert.notEqual((await call('POST', '/api/super/admins', added, token || undefined))[0], 200);
    }
    assert.equal((await call('GET', '/api/super/admins', null, one))[0], 404);
    // no account with the role super was made
    assert.equal((await call('POST', '/api/auth/login', { email: 'two@x.com', password: 'Temp12345pw', portal: 'super' }))[0], 401);
  });
});

describe('The notification bell: new students and teachers', () => {
  let admin = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const bell = async () => ((await call('GET', '/api/sync', null, admin))[1].institute.notificationLogs ?? []).filter((l: any) => l.channel === 'app');

  it('1 a teacher added by the principal appears in the bell; a student login does not (the admission already told it)', async () => {
    assert.equal((await call('POST', '/api/users', { name: 'Neha Teacher', email: 'neha@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin))[0], 200);
    assert.equal((await call('POST', '/api/users', { name: 'Alice Student', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin))[0], 200);
    const lines = await bell();
    assert.deepEqual(lines.map((l: any) => [l.type, l.studentName]), [['new_teacher', 'Neha Teacher']]); // one line, not two for the student
    assert.ok(lines.every((l: any) => l.timestamp && l.content));
  });

  it('2 a teacher who asks to join appears in the bell, a parent account does not', async () => {
    const asked = await call('POST', '/api/auth/register-teacher', { name: 'Ravi Joiner', email: 'ravi@x.com', phone: '9876543210', subject: 'Maths', password: PASSWORD });
    assert.equal(asked[0], 200);
    assert.ok((await bell()).some((l: any) => l.type === 'new_teacher' && l.studentName === 'Ravi Joiner'));
    const before = (await bell()).length;
    await call('POST', '/api/users', { name: 'Parent Of Two', email: 'parent2@x.com', password: PASSWORD, role: 'student', studentId: 's2', isParent: true }, admin);
    assert.equal((await bell()).length, before);
  });

  it('3 the principal can delete a notification and clear the list', async () => {
    const lines = await bell();
    const one = lines[0].id;
    assert.equal((await call('PUT', '/api/institute', { changes: { notificationLogs: { remove: [one] } } }, admin))[0], 200);
    assert.equal((await bell()).some((l: any) => l.id === one), false);
    const rest = (await bell()).map((l: any) => l.id);
    assert.equal((await call('PUT', '/api/institute', { changes: { notificationLogs: { remove: rest } } }, admin))[0], 200);
    assert.equal((await bell()).length, 0);
  });
});

describe('Teacher and student bells', () => {
  let admin = '';
  let teacherA = '';
  let teacherB = '';
  let student = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Teacher A', email: 'ta@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    await api.call('POST', '/api/users', { name: 'Teacher B', email: 'tb@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b2'] }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    teacherA = await tokenOf(api, 'ta@x.com', 'member');
    teacherB = await tokenOf(api, 'tb@x.com', 'member');
    student = await tokenOf(api, 'alice@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const seen = async (token: string, list: string) => (await call('GET', '/api/sync', null, token))[1].institute[list] as any[];

  it('1 a notice for the teachers only (a meeting) reaches the teachers and no student', async () => {
    const meeting = { id: 'an1', title: 'Teachers meeting', body: 'Friday 4 pm', audience: 'teachers', createdAt: '2026-11-05T08:00:00.000Z', authorId: 'x', authorName: 'P' };
    const everybody = { id: 'an2', title: 'Holiday', body: 'Closed', audience: 'all', createdAt: '2026-11-05T09:00:00.000Z', authorId: 'x', authorName: 'P' };
    assert.equal((await call('PUT', '/api/institute', { changes: { announcements: { upsert: [meeting, everybody] } } }, admin))[0], 200);
    for (const token of [teacherA, teacherB]) assert.deepEqual((await seen(token, 'announcements')).map((a) => a.id).sort(), ['an1', 'an2']);
    assert.deepEqual((await seen(student, 'announcements')).map((a) => a.id), ['an2']);
  });

  it('2 a teacher cannot post a notice for all the teachers', async () => {
    const note = { id: 'an3', title: 'x', body: 'y', audience: 'teachers', createdAt: '2026-11-05T10:00:00.000Z', authorId: 'x', authorName: 'T' };
    assert.equal((await call('PUT', '/api/institute', { changes: { announcements: { upsert: [note] } } }, teacherA))[0], 403);
  });

  it('3 a new student of a batch is told to the teacher of that batch only', async () => {
    const course = { id: 'c1', code: 'C1', name: 'Course', fee: 1000, durationMonths: 12, status: 'active' };
    await call('PUT', '/api/institute', { changes: { courses: { upsert: [course] }, batches: { upsert: [{ ...BATCHES[1], courseId: 'c1', status: 'active' }] } } }, admin);
    const orgId = (await call('GET', '/api/auth/me', null, admin))[1].user.orgId;
    const joined = await call('POST', '/api/auth/register-new-student', {
      orgId, name: 'Newbie Kid', phone: '9876500001', parentName: 'Pa', parentPhone: '9876500002', email: 'newbie@x.com', password: PASSWORD, courseId: 'c1', batchId: 'b2', grade: 'Class 12',
    });
    assert.equal(joined[0], 200, JSON.stringify(joined[1]));
    const forB = (await seen(teacherB, 'notificationLogs')).filter((l) => l.type === 'new_student');
    assert.deepEqual(forB.map((l) => l.studentName), ['Newbie Kid']);
    assert.ok(forB[0].content.includes('Batch B'));
    assert.deepEqual((await seen(teacherA, 'notificationLogs')).filter((l) => l.type === 'new_student'), []);
    // the principal sees it too, in the own bell
    assert.ok((await seen(admin, 'notificationLogs')).some((l) => l.type === 'new_student' && l.studentName === 'Newbie Kid'));
  });
});

describe('Who is told about a new student: the subject and the class', () => {
  let admin = '';
  let english12 = '';
  let maths12 = '';
  let english10 = '';
  let nobody = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    const course = { id: 'c1', code: 'C1', name: 'Course', fee: 1000, durationMonths: 12, status: 'active' };
    const b12 = { ...BATCHES[0], id: 'b12', name: 'Class 12 Batch', courseId: 'c1', subjects: ['English', 'Maths'], status: 'ongoing', maxCapacity: 30 };
    const b10 = { ...BATCHES[1], id: 'b10', name: 'Class 10 Batch', courseId: 'c1', subjects: ['English', 'Science'], status: 'ongoing', maxCapacity: 30 };
    const old12 = { ...STUDENTS[0], id: 'o12', batchId: 'b12', grade: 'Class 12' };
    const old10 = { ...STUDENTS[2], id: 'o10', batchId: 'b10', grade: 'Class 10' };
    await api.call('PUT', '/api/institute', { changes: { courses: { upsert: [course] }, batches: { upsert: [b12, b10] }, students: { upsert: [old12, old10] } } }, admin);
    const make = async (name: string, email: string, subject: string, batchIds: string[]) => {
      await api.call('POST', '/api/users', { name, email, password: PASSWORD, role: 'teacher', subject, batchIds }, admin);
      return tokenOf(api, email, 'member');
    };
    english12 = await make('English Twelve', 'e12@x.com', 'English', ['b12']);
    maths12 = await make('Maths Twelve', 'm12@x.com', 'Maths', ['b12']);
    english10 = await make('English Ten', 'e10@x.com', 'english', ['b10']);
    nobody = await make('No batch', 'nb@x.com', 'English', []);
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const told = async (token: string) =>
    ((await call('GET', '/api/sync', null, token))[1].institute.notificationLogs as any[]).filter((l) => l.type === 'new_student').map((l) => l.studentName);

  const join = (name: string, email: string, batchId: string, grade: string, subjectsOfBatch?: string[]) =>
    call('POST', '/api/auth/register-new-student', {
      orgId: undefined, name, phone: '9876500010', parentName: 'Pa', parentPhone: '9876500011', email, password: PASSWORD, courseId: 'c1', batchId, grade, subjectsOfBatch,
    });

  it('1 a new student of class 12 with English goes to the English teacher of class 12 and the Maths teacher of the same batch', async () => {
    const orgId = (await call('GET', '/api/auth/me', null, admin))[1].user.orgId;
    const r = await call('POST', '/api/auth/register-new-student', {
      orgId, name: 'Twelfth Kid', phone: '9876500010', parentName: 'Pa', parentPhone: '9876500011', email: 'k12@x.com', password: PASSWORD, courseId: 'c1', batchId: 'b12', grade: 'Class 12',
    });
    assert.equal(r[0], 200, JSON.stringify(r[1]));
    assert.deepEqual(await told(english12), ['Twelfth Kid']); // subject and class match
    assert.deepEqual(await told(maths12), ['Twelfth Kid']); // the batch has Maths too, and the class is the same
    assert.deepEqual(await told(english10), []); // an English teacher, but of class 10
    assert.deepEqual(await told(nobody), []); // no batch, no class on record
  });

  it('2 a new student of class 10 does not go to the teachers of class 12', async () => {
    const orgId = (await call('GET', '/api/auth/me', null, admin))[1].user.orgId;
    const r = await call('POST', '/api/auth/register-new-student', {
      orgId, name: 'Tenth Kid', phone: '9876500020', parentName: 'Pa', parentPhone: '9876500021', email: 'k10@x.com', password: PASSWORD, courseId: 'c1', batchId: 'b10', grade: 'Class 10',
    });
    assert.equal(r[0], 200, JSON.stringify(r[1]));
    assert.deepEqual(await told(english10), ['Tenth Kid']);
    assert.deepEqual(await told(english12), ['Twelfth Kid']); // still only the first one
    assert.deepEqual(await told(maths12), ['Twelfth Kid']);
  });

  it('3 a Maths teacher is not told about a batch that has no Maths', async () => {
    const orgId = (await call('GET', '/api/auth/me', null, admin))[1].user.orgId;
    const mathsTen = (await call('POST', '/api/users', { name: 'Maths Ten', email: 'm10@x.com', password: PASSWORD, role: 'teacher', subject: 'Maths', batchIds: ['b10'] }, admin))[0];
    assert.equal(mathsTen, 200);
    const token = await tokenOf(s.api, 'm10@x.com', 'member');
    const r = await call('POST', '/api/auth/register-new-student', {
      orgId, name: 'Tenth Two', phone: '9876500030', parentName: 'Pa', parentPhone: '9876500031', email: 'k10b@x.com', password: PASSWORD, courseId: 'c1', batchId: 'b10', grade: 'Class 10',
    });
    assert.equal(r[0], 200, JSON.stringify(r[1]));
    assert.deepEqual(await told(token), []); // batch b10 teaches English and Science, not Maths
    assert.ok((await told(english10)).includes('Tenth Two'));
  });
});

describe('A message to a parent goes to the parent account', () => {
  let admin = '';
  let student = '';
  let parent = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    await api.call('POST', '/api/users', { name: 'Mrs Alice', email: 'mrs@x.com', password: PASSWORD, role: 'student', studentId: 's1', isParent: true }, admin);
    student = await tokenOf(api, 'alice@x.com', 'member');
    parent = await tokenOf(api, 'mrs@x.com', 'parent');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const logsOf = async (token: string) => ((await call('GET', '/api/sync', null, token))[1].institute.notificationLogs as any[]).map((l) => l.id);

  it('1 the parent of the child gets it, the student does not, the parent of another child does not', async () => {
    const mine = { id: 'm1', timestamp: '2026-11-05 11:17', type: 'attendance_absent', channel: 'whatsapp', recipientName: 'P', recipientPhone: '+91 98000 00001', studentId: 's1', studentName: 'Alice', content: 'Alice was absent', status: 'pending' };
    const other = { ...mine, id: 'm2', studentId: 's2', studentName: 'Bob', content: 'Bob was absent' };
    assert.equal((await call('PUT', '/api/institute', { changes: { notificationLogs: { upsert: [mine, other] } } }, admin))[0], 200);
    assert.deepEqual(await logsOf(parent), ['m1']); // only about the own child
    assert.deepEqual(await logsOf(student), []); // the message is for the parent
  });

  it('2 a parent only reads: cannot send a message or a notice', async () => {
    const msg = { id: 'm9', timestamp: '2026-11-05 12:00', type: 'general_announcement', channel: 'whatsapp', recipientName: 'x', recipientPhone: '1', studentName: 'Alice', content: 'hi', status: 'pending' };
    assert.equal((await call('PUT', '/api/institute', { changes: { notificationLogs: { upsert: [msg] } } }, parent))[0], 403);
    const notice = { id: 'n9', title: 't', body: 'b', audience: 'all', createdAt: '2026-11-05T11:00:00.000Z', authorId: 'x', authorName: 'P' };
    assert.equal((await call('PUT', '/api/institute', { changes: { announcements: { upsert: [notice] } } }, parent))[0], 403);
  });
});

describe('Homework and tests: the notice to all the parents of the batch', () => {
  let admin = '';
  let teacher = '';
  let parentA = '';
  let parentB = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Teacher A', email: 'ta@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    await api.call('POST', '/api/users', { name: 'Mrs Alice', email: 'pa@x.com', password: PASSWORD, role: 'student', studentId: 's1', isParent: true }, admin); // batch b1
    await api.call('POST', '/api/users', { name: 'Mrs Carol', email: 'pc@x.com', password: PASSWORD, role: 'student', studentId: 's3', isParent: true }, admin); // batch b2
    teacher = await tokenOf(api, 'ta@x.com', 'member');
    parentA = await tokenOf(api, 'pa@x.com', 'parent');
    parentB = await tokenOf(api, 'pc@x.com', 'parent');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const logs = async (token: string) => (await call('GET', '/api/sync', null, token))[1].institute.notificationLogs as any[];
  const log = (id: string, type: string, studentId: string, studentName: string, channel = 'whatsapp') => ({
    id, timestamp: '2026-11-05 12:00', type, channel, recipientName: 'Parent', recipientPhone: '+91 98000 00001', studentId, studentName, content: `${type} for ${studentName}`, status: 'pending',
  });

  it('1 a teacher gives homework: the parents of the batch get it, the parents of another batch do not, the principal is told', async () => {
    const changes = { notificationLogs: { upsert: [
      log('h-s1', 'homework', 's1', 'Alice'),
      log('h-s2', 'homework', 's2', 'Bob'),
      log('h-app', 'homework', '', 'Batch A', 'app'),
    ] } };
    assert.equal((await call('PUT', '/api/institute', { changes }, teacher))[0], 200);
    assert.deepEqual((await logs(parentA)).map((l) => l.id), ['h-s1']); // only about the own child
    assert.deepEqual(await logs(parentB), []); // the other batch hears nothing
    const seenByPrincipal = await logs(admin);
    assert.ok(seenByPrincipal.some((l) => l.id === 'h-app' && l.channel === 'app')); // the line of the bell
    assert.ok(seenByPrincipal.some((l) => l.id === 'h-s1')); // and the message waits in Parent Broadcasts
    assert.ok(!(await logs(teacher)).some((l) => l.id === 'h-s1')); // the teacher does not read the messages of the parents
  });

  it('2 a test for the batch reaches every parent of the batch; the same message is never made twice', async () => {
    const test = (id: string, studentId: string, name: string) => log(id, 'test_notice', studentId, name);
    const changes = { notificationLogs: { upsert: [test('log-testrem-e1-s1', 's1', 'Alice'), test('log-testrem-e1-s2', 's2', 'Bob')] } };
    assert.equal((await call('PUT', '/api/institute', { changes }, admin))[0], 200);
    assert.ok((await logs(parentA)).some((l) => l.id === 'log-testrem-e1-s1' && l.type === 'test_notice'));
    assert.equal((await call('PUT', '/api/institute', { changes }, teacher))[0], 200); // sent again by somebody else: not doubled
    assert.equal((await logs(admin)).filter((l) => l.id === 'log-testrem-e1-s1').length, 1);
  });
});

describe('What a teacher may tell the parents and the students', () => {
  let admin = '';
  let teacher = '';
  let student = '';
  let parent = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Teacher A', email: 'ta@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    await api.call('POST', '/api/users', { name: 'Mrs Alice', email: 'pa@x.com', password: PASSWORD, role: 'student', studentId: 's1', isParent: true }, admin);
    teacher = await tokenOf(api, 'ta@x.com', 'member');
    student = await tokenOf(api, 'alice@x.com', 'member');
    parent = await tokenOf(api, 'pa@x.com', 'parent');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const put = (changes: any, token: string) => call('PUT', '/api/institute', { changes }, token);
  const log = (id: string, type: string, studentId: string, channel: string) => ({
    id, timestamp: '2026-11-05 12:00', type, channel, recipientName: 'x', recipientPhone: '', studentId, studentName: 'n', content: `${type} ${channel}`, status: 'sent',
  });
  const logsOf = async (token: string) => ((await call('GET', '/api/sync', null, token))[1].institute.notificationLogs as any[]).map((l) => l.id);

  it('1 a teacher tells the parents ONLY about homework and tests, of the own batches', async () => {
    assert.equal((await put({ notificationLogs: { upsert: [log('ok1', 'homework', 's1', 'whatsapp'), log('ok2', 'test_notice', 's2', 'student')] } }, teacher))[0], 200);
    for (const type of ['fee_due', 'general_announcement']) { // (absent / late: see the class teacher tests)
      assert.equal((await put({ notificationLogs: { upsert: [log(`no-${type}`, type, 's1', 'whatsapp')] } }, teacher))[0], 403, type); // not a notice of a teacher
    }
    assert.equal((await put({ notificationLogs: { upsert: [log('other-batch', 'homework', 's3', 'whatsapp')] } }, teacher))[0], 403); // s3 is in batch b2
    assert.equal((await put({ notificationLogs: { upsert: [log('ok3', 'homework', 's1', 'whatsapp')] } }, admin))[0], 200); // the principal can send anything
  });

  it('2 the student gets the notice written for the student, the parent the one written for the parent', async () => {
    await put({ notificationLogs: { upsert: [log('s1-student', 'homework', 's1', 'student')] } }, teacher);
    assert.ok((await logsOf(student)).includes('s1-student')); // channel student
    assert.ok(!(await logsOf(student)).includes('ok1')); // the message to the parent is not the student's
    assert.ok((await logsOf(parent)).includes('ok1'));
    assert.ok(!(await logsOf(parent)).includes('s1-student')); // the copy for the student is not the parent's
  });

  it('3 a notice that a teacher writes (a holiday, anything) is for the students, not for the parents; the notices of the principal are for both', async () => {
    const note = (id: string, by: string) => ({ id, title: id, body: 'text', audience: 'batch', batchId: 'b1', batchName: 'Batch A', createdAt: '2026-11-05T09:00:00.000Z', authorId: by, authorName: by });
    assert.equal((await put({ announcements: { upsert: [note('teacher-note', 'x')] } }, teacher))[0], 200);
    assert.equal((await put({ announcements: { upsert: [{ ...note('principal-note', 'y'), audience: 'all' }] } }, admin))[0], 200);
    const ids = async (token: string) => ((await call('GET', '/api/sync', null, token))[1].institute.announcements as any[]).map((a) => a.id).sort();
    assert.deepEqual(await ids(student), ['principal-note', 'teacher-note']);
    assert.deepEqual(await ids(parent), ['principal-note']); // the parent does not get the notice of the teacher
  });

  it('4 a teacher can write a notice for the "students & parents" of the own batches: both see it; the others do not', async () => {
    const sp = { id: 'sp-note', title: 'sp', body: 'text', audience: 'students', createdAt: '2026-11-06T09:00:00.000Z', authorId: 'x', authorName: 'x' };
    assert.equal((await put({ announcements: { upsert: [sp] } }, teacher))[0], 200);
    const ids = async (token: string) => ((await call('GET', '/api/sync', null, token))[1].institute.announcements as any[]).map((a) => a.id);
    assert.ok((await ids(student)).includes('sp-note'));
    assert.ok((await ids(parent)).includes('sp-note')); // the parent gets it too (unlike the other notices of a teacher)
    assert.ok((await ids(teacher)).includes('sp-note')); // the author sees it
    assert.ok((await ids(admin)).includes('sp-note'));
    // a notice for everybody is still not for a teacher to write
    assert.equal((await put({ announcements: { upsert: [{ ...sp, id: 'sp2', audience: 'all' }] } }, teacher))[0], 403);
  });
});

describe('Absent and late students: only the class teacher or the principal tells the parents', () => {
  let admin = '';
  let classTeacher = '';
  let otherTeacher = '';
  let parent = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    const mk = async (name: string, email: string) =>
      (await api.call('POST', '/api/users', { name, email, password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin))[1].user.id as string;
    const classId = await mk('Class Teacher', 'ct@x.com');
    await mk('Other Teacher', 'ot@x.com'); // teaches the same batch, is not the class teacher
    // the principal chooses the class teacher of batch b1
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: [{ ...BATCHES[0], classTeacherId: classId }] } } }, admin);
    await api.call('POST', '/api/users', { name: 'Mrs Alice', email: 'pa@x.com', password: PASSWORD, role: 'student', studentId: 's1', isParent: true }, admin);
    classTeacher = await tokenOf(api, 'ct@x.com', 'member');
    otherTeacher = await tokenOf(api, 'ot@x.com', 'member');
    parent = await tokenOf(api, 'pa@x.com', 'parent');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const put = (logs: any[], token: string) => call('PUT', '/api/institute', { changes: { notificationLogs: { upsert: logs } } }, token);
  const log = (id: string, type: string, studentId: string) => ({
    id, timestamp: '2026-11-05 12:00', type, channel: 'whatsapp', recipientName: 'x', recipientPhone: '1', studentId, studentName: 'n', content: `${type} ${studentId}`, status: 'pending',
  });

  it('1 the class teacher tells the parents about an absent and a late student of the own class', async () => {
    assert.equal((await put([log('a1', 'attendance_absent', 's1')], classTeacher))[0], 200);
    assert.equal((await put([log('l1', 'attendance_late', 's2')], classTeacher))[0], 200);
    const mine = ((await call('GET', '/api/sync', null, parent))[1].institute.notificationLogs as any[]).map((l) => l.id);
    assert.deepEqual(mine, ['a1']); // the parent of s1 gets the absent notice (the late one is about s2)
  });

  it('2 another teacher of the same batch cannot, and nobody can for a batch that is not his', async () => {
    assert.equal((await put([log('a2', 'attendance_absent', 's1')], otherTeacher))[0], 403);
    assert.equal((await put([log('l2', 'attendance_late', 's1')], otherTeacher))[0], 403);
    assert.equal((await put([log('a3', 'attendance_absent', 's3')], classTeacher))[0], 403); // s3 is in batch b2
    assert.equal((await put([log('a4', 'attendance_absent', 's1')], admin))[0], 200); // the principal always can
  });

  it('3 homework and tests are still for every teacher of the batch', async () => {
    assert.equal((await put([log('h9', 'homework', 's1')], otherTeacher))[0], 200);
  });
});

describe('Absent and late students: a batch without a class teacher is the work of the principal', () => {
  let admin = '';
  let teacher = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Teacher Bee', email: 'tb@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b2'] }, admin);
    teacher = await tokenOf(api, 'tb@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const log = (id: string, studentId: string) => ({ id, timestamp: '2026-11-05 12:00', type: 'attendance_late', channel: 'whatsapp', recipientName: 'x', recipientPhone: '1', studentId, studentName: 'n', content: 'late', status: 'pending' });
  const put = (logs: any[], token: string) => call('PUT', '/api/institute', { changes: { notificationLogs: { upsert: logs } } }, token);

  it('1 no class teacher chosen: no teacher can tell the parents about absent / late students, the principal does it', async () => {
    assert.equal((await put([log('no1', 's3')], teacher))[0], 403); // a teacher of the batch, but no class teacher is chosen
    assert.equal((await put([log('no2', 's1')], teacher))[0], 403); // another batch
    assert.equal((await put([log('by-principal', 's3')], admin))[0], 200);
  });

  it('2 once a class teacher is chosen, only that teacher can', async () => {
    const other = (await call('GET', '/api/sync', null, admin))[1].users.find((u: any) => u.email === 'tb@x.com').id;
    await call('PUT', '/api/institute', { changes: { batches: { upsert: [{ ...BATCHES[1], classTeacherId: 'somebody-else' }] } } }, admin);
    assert.equal((await put([log('blocked', 's3')], teacher))[0], 403);
    await call('PUT', '/api/institute', { changes: { batches: { upsert: [{ ...BATCHES[1], classTeacherId: other }] } } }, admin);
    assert.equal((await put([log('allowed', 's3')], teacher))[0], 200);
  });
});

describe('Homework and tests: only the teacher of that subject tells the parents', () => {
  let admin = '';
  let physics = '';
  let noSubject = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Physics Teacher', email: 'ph@x.com', password: PASSWORD, role: 'teacher', subject: 'Physics', batchIds: ['b1'] }, admin);
    await api.call('POST', '/api/users', { name: 'No Subject', email: 'ns@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    physics = await tokenOf(api, 'ph@x.com', 'member');
    noSubject = await tokenOf(api, 'ns@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const log = (id: string, type: string, subject?: string, channel = 'whatsapp') => ({
    id, timestamp: '2026-11-05 12:00', type, channel, recipientName: 'x', recipientPhone: '1', studentId: 's1', studentName: 'n', content: 'x', status: 'pending', ...(subject ? { subject } : {}),
  });
  const put = (logs: any[], token: string) => call('PUT', '/api/institute', { changes: { notificationLogs: { upsert: logs } } }, token);

  it('1 a Physics teacher tells about Physics homework and tests, not about Maths', async () => {
    assert.equal((await put([log('hw', 'homework', 'Physics')], physics))[0], 200);
    assert.equal((await put([log('t1', 'test_notice', 'physics', 'student')], physics))[0], 200);
    assert.equal((await put([log('line', 'homework', 'Physics', 'app')], physics))[0], 200); // the line for the principal
    assert.equal((await put([log('hw-m', 'homework', 'Maths')], physics))[0], 403);
    assert.equal((await put([log('t-m', 'test_notice', 'Maths')], physics))[0], 403);
    assert.equal((await put([log('hw-none', 'homework')], physics))[0], 403); // no subject written: cannot be checked
  });

  it('2 the principal tells about any subject; a teacher with no subject on record is not limited', async () => {
    assert.equal((await put([log('p1', 'homework', 'Maths')], admin))[0], 200);
    assert.equal((await put([log('n1', 'homework', 'Maths')], noSubject))[0], 200);
  });
});

describe('Results, and the teacher confirming a test of the principal', () => {
  let admin = '';
  let physics = '';
  let teacherId = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    teacherId = (await api.call('POST', '/api/users', { name: 'Physics Teacher', email: 'ph@x.com', password: PASSWORD, role: 'teacher', subject: 'Physics', batchIds: ['b1'] }, admin))[1].user.id;
    physics = await tokenOf(api, 'ph@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const put = (changes: any, token: string) => call('PUT', '/api/institute', { changes }, token);
  const result = (id: string, subject: string) => ({
    id, timestamp: '2026-11-05 12:00', type: 'exam_result', channel: 'whatsapp', recipientName: 'x', recipientPhone: '1', studentId: 's1', studentName: 'n', content: 'result', status: 'pending', subject,
  });

  it('1 a teacher tells the result of the own subject only', async () => {
    assert.equal((await put({ notificationLogs: { upsert: [result('r1', 'Physics')] } }, physics))[0], 200);
    assert.equal((await put({ notificationLogs: { upsert: [result('r2', 'Maths')] } }, physics))[0], 403);
    assert.equal((await put({ notificationLogs: { upsert: [result('r3', 'Maths')] } }, admin))[0], 200); // the principal: any subject
  });

  it('2 the principal makes a test for a teacher (waiting), the teacher confirms it', async () => {
    const exam = { ...EXAM, id: 'e-wait', batchId: 'b1', subject: 'Physics', teacherId, teacherName: 'Physics Teacher', confirmed: false, results: {}, status: 'scheduled' };
    assert.equal((await put({ exams: { upsert: [exam] } }, admin))[0], 200);
    const seen = ((await call('GET', '/api/sync', null, physics))[1].institute.exams as any[]).find((e) => e.id === 'e-wait');
    assert.equal(seen.confirmed, false); // the teacher sees it, waiting
    assert.equal((await put({ exams: { upsert: [{ ...seen, confirmed: true }] } }, physics))[0], 200); // the teacher confirms
    const after = ((await call('GET', '/api/sync', null, admin))[1].institute.exams as any[]).find((e) => e.id === 'e-wait');
    assert.equal(after.confirmed, true); // the principal sees it confirmed
  });

  it('3 a homework of the principal is confirmed by its own teacher only, not by another teacher', async () => {
    await call('POST', '/api/users', { name: 'Maths Teacher', email: 'mt@x.com', password: PASSWORD, role: 'teacher', subject: 'Maths', batchIds: ['b1'] }, admin);
    const maths = await tokenOf(s.api, 'mt@x.com', 'member');
    const hw = { id: 'hw-wait', title: 'Optics', description: 'x', type: 'homework', batchId: 'b1', batchName: 'Batch A', subject: 'Physics', teacherId, teacherName: 'Physics Teacher', confirmed: false, createdAt: '2026-11-05T09:00:00.000Z', authorId: 'p', authorName: 'P' };
    assert.equal((await put({ materials: { upsert: [hw] } }, admin))[0], 200);
    assert.equal((await put({ materials: { upsert: [{ ...hw, confirmed: true }] } }, maths))[0], 403); // another teacher
    assert.equal((await put({ materials: { upsert: [{ ...hw, confirmed: true }] } }, physics))[0], 200); // its own teacher
  });
});

describe('Leave of a student: the student asks, the principal calls the parent and decides', () => {
  let admin = '';
  let student = '';
  let other = '';
  let teacher = '';
  let parent = '';
  const day = (add: number) => {
    const d = new Date(Date.now() + add * 86400000);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    await api.call('POST', '/api/users', { name: 'Bob', email: 'bob@x.com', password: PASSWORD, role: 'student', studentId: 's2' }, admin);
    await api.call('POST', '/api/users', { name: 'T', email: 't@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    await api.call('POST', '/api/users', { name: 'Alice Parent', email: 'pa@x.com', password: PASSWORD, role: 'student', studentId: 's1', isParent: true }, admin);
    student = await tokenOf(api, 'alice@x.com', 'member');
    other = await tokenOf(api, 'bob@x.com', 'member');
    teacher = await tokenOf(api, 't@x.com', 'member');
    parent = await tokenOf(api, 'pa@x.com', 'parent');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const reason = 'My grandmother is ill and the whole family has to travel to the village.';
  let id = '';

  it('1 the student needs dates and the full reason', async () => {
    const ask = (b: any, tok = student) => call('POST', '/api/leaves', { declaration: true, signature: 'Alice Verma', ...b }, tok);
    assert.equal((await ask({ fromDate: day(2), toDate: day(3), reason: 'sick' }))[0], 400); // too short
    assert.equal((await ask({ fromDate: day(2), toDate: day(3), reason: '' }))[0], 400);
    assert.equal((await ask({ fromDate: day(-1), toDate: day(1), reason }))[0], 400); // already over
    assert.equal((await ask({ fromDate: day(3), toDate: day(2), reason }))[0], 400); // backwards
    assert.equal((await ask({ fromDate: 'tomorrow', reason }))[0], 400);
    assert.equal((await ask({ fromDate: day(2), toDate: day(60), reason }))[0], 400); // too long
    assert.equal((await ask({ fromDate: day(2), toDate: day(3), reason }, admin))[0], 403); // the principal does not ask
    assert.equal((await call('POST', '/api/leaves', { fromDate: day(2), toDate: day(3), reason }, student))[0], 400); // no declaration, no signature
    assert.equal((await call('POST', '/api/leaves', { fromDate: day(2), toDate: day(3), reason, declaration: true, signature: 'x' }, student))[0], 400);
    assert.equal((await ask({ fromDate: day(2), toDate: day(3), reason }, parent))[0], 403); // a parent only reads
    const [status, data] = await ask({ fromDate: day(2), toDate: day(3), reason });
    assert.equal(status, 200);
    id = data.id;
    assert.equal((await ask({ fromDate: day(3), toDate: day(4), reason }))[0], 409); // the days overlap
  });

  it('2 the principal sees the request with the parent phone; a teacher, another student cannot', async () => {
    const mine = (await call('GET', '/api/sync', null, admin))[1].institute.leaveRequests;
    assert.deepEqual(mine.map((l: any) => [l.studentName, l.status, l.reason]), [['Alice', 'pending', reason]]);
    assert.ok('parentPhone' in mine[0]);
    assert.deepEqual((await call('GET', '/api/sync', null, teacher))[1].institute.leaveRequests, []); // not approved yet
    assert.deepEqual((await call('GET', '/api/sync', null, other))[1].institute.leaveRequests, []);
    assert.equal((await call('GET', '/api/sync', null, student))[1].institute.leaveRequests.length, 1);
    assert.deepEqual((await call('GET', '/api/sync', null, parent))[1].institute.leaveRequests, []); // not the parent either
  });

  it('3 nobody writes it through the normal data sync', async () => {
    const fake = { id: 'x', studentId: 's1', status: 'approved', fromDate: day(2), toDate: day(2) };
    for (const tok of [admin, teacher, student]) {
      assert.equal((await call('PUT', '/api/institute', { changes: { leaveRequests: { upsert: [fake] } } }, tok))[0], 403);
    }
  });

  it('4 only the principal decides; approving needs the call to the parent, rejecting needs a reason', async () => {
    const decide = (b: any, tok = admin) => call('PUT', `/api/leaves/${id}`, b, tok);
    assert.equal((await decide({ decision: 'approved', parentConfirmed: true }, student))[0], 403);
    assert.equal((await decide({ decision: 'approved', parentConfirmed: true }, teacher))[0], 404); // not his request
    assert.equal((await decide({ decision: 'approved', parentConfirmed: true }, parent))[0], 403); // a parent only reads
    assert.equal((await decide({ decision: 'cancelled' }, parent))[0], 403);
    assert.equal((await decide({ decision: 'approved', parentConfirmed: true }, other))[0], 404); // not his request
    assert.equal((await decide({ decision: 'approved' }))[0], 400); // the parent was not called
    assert.equal((await decide({ decision: 'rejected', note: '' }))[0], 400); // no reason
    assert.equal((await decide({ decision: 'maybe' }))[0], 400);
    assert.equal((await decide({ decision: 'approved', parentConfirmed: true, note: 'Parent said yes on the phone' }))[0], 200);
    assert.equal((await decide({ decision: 'rejected', note: 'changed my mind' }))[0], 409); // answered once
    const seen = (await call('GET', '/api/sync', null, student))[1].institute.leaveRequests[0];
    assert.deepEqual([seen.status, seen.decisionNote, seen.decidedBy], ['approved', 'Parent said yes on the phone', 'P']);
  });

  it('5 a teacher and a parent never get it, also after the approval', async () => {
    assert.deepEqual((await call('GET', '/api/sync', null, teacher))[1].institute.leaveRequests, []);
    assert.deepEqual((await call('GET', '/api/sync', null, parent))[1].institute.leaveRequests, []);
  });

  it('6 a rejected request, and a student takes back a waiting request', async () => {
    const [, a] = await call('POST', '/api/leaves', { fromDate: day(10), toDate: day(10), reason, declaration: true, signature: 'Alice Verma' }, student);
    assert.equal((await call('PUT', `/api/leaves/${a.id}`, { decision: 'rejected', note: 'Test week, please come' }, admin))[0], 200);
    const [, b] = await call('POST', '/api/leaves', { fromDate: day(12), toDate: day(12), reason, declaration: true, signature: 'Alice Verma' }, student);
    assert.equal((await call('PUT', `/api/leaves/${b.id}`, { decision: 'cancelled' }, other))[0], 404); // not his
    assert.equal((await call('PUT', `/api/leaves/${b.id}`, { decision: 'approved', parentConfirmed: true }, student))[0], 403);
    assert.equal((await call('PUT', `/api/leaves/${b.id}`, { decision: 'cancelled' }, student))[0], 200);
    const list = (await call('GET', '/api/sync', null, admin))[1].institute.leaveRequests;
    assert.deepEqual(list.map((l: any) => l.status).sort(), ['approved', 'cancelled', 'rejected']);
  });

  it('7 the parent gets the same news as a text: asked, approved, not given (with the reason); the student and the teacher do not', async () => {
    const logs = (await call('GET', '/api/sync', null, parent))[1].institute.notificationLogs.filter((l: any) => l.type === 'leave');
    const texts = logs.map((l: any) => l.content as string);
    const asked = texts.filter((t) => t.includes('has sent a notice to the principal'));
    assert.equal(asked.length, 3); // three requests were made
    assert.ok(asked.some((t) => t.includes('Alice') && t.includes(reason) && t.includes('may call you')));
    assert.ok(texts.some((t) => t.includes('has approved the leave')));
    assert.ok(texts.some((t) => t.includes('did not give the leave') && t.includes('Test week, please come')));
    assert.ok(logs.every((l: any) => l.channel === 'whatsapp' && l.studentId === 's1'));
    // the student has the own list, not the parent's text; the teacher gets nothing about it; the principal has the request itself
    assert.equal((await call('GET', '/api/sync', null, student))[1].institute.notificationLogs.filter((l: any) => l.type === 'leave').length, 0);
    assert.equal((await call('GET', '/api/sync', null, teacher))[1].institute.notificationLogs.filter((l: any) => l.type === 'leave').length, 0);
    assert.equal((await call('GET', '/api/sync', null, other))[1].institute.notificationLogs.filter((l: any) => l.type === 'leave').length, 0);
  });
  it('8 a teacher asks for the own leave: only the principal gets it, no parent text, no parent call', async () => {
    const ask = (b: any, tok = teacher) => call('POST', '/api/leaves', { declaration: true, signature: 'Tina Teacher', ...b }, tok);
    assert.equal((await ask({ fromDate: day(20), toDate: day(21), reason: 'short' }))[0], 400);
    assert.equal((await ask({ fromDate: day(20), toDate: day(21), reason, kind: 'Casual', signature: '' }))[0], 400);
    const [status, data] = await ask({ fromDate: day(20), toDate: day(21), reason, kind: 'Casual', hasProof: true });
    assert.equal(status, 200);
    assert.equal((await ask({ fromDate: day(21), toDate: day(22), reason }))[0], 409); // the days overlap
    const mine = (await call('GET', '/api/sync', null, teacher))[1].institute.leaveRequests;
    assert.deepEqual(mine.map((l: any) => [l.role, l.studentName, l.kind, l.hasProof, l.parentName]), [['teacher', 'T', 'Casual', false, undefined]]); // proof only for a sick leave
    // the principal sees it; no student and no parent sees it; the parent got no text about it
    const seen = (await call('GET', '/api/sync', null, admin))[1].institute.leaveRequests.filter((l: any) => l.role === 'teacher');
    assert.equal(seen.length, 1);
    for (const tok of [student, other, parent]) {
      assert.ok((await call('GET', '/api/sync', null, tok))[1].institute.leaveRequests.every((l: any) => l.role !== 'teacher'));
    }
    const texts = (await call('GET', '/api/sync', null, parent))[1].institute.notificationLogs.filter((l: any) => l.type === 'leave').map((l: any) => l.content as string);
    assert.ok(texts.every((t) => !t.includes('Casual')));
    // only the principal decides; approving needs no call to a parent
    assert.equal((await call('PUT', `/api/leaves/${data.id}`, { decision: 'approved' }, teacher))[0], 403);
    assert.equal((await call('PUT', `/api/leaves/${data.id}`, { decision: 'approved' }, student))[0], 404);
    assert.equal((await call('PUT', `/api/leaves/${data.id}`, { decision: 'approved' }, admin))[0], 200);
    const after = (await call('GET', '/api/sync', null, teacher))[1].institute.leaveRequests[0];
    assert.deepEqual([after.status, after.parentConfirmedBy], ['approved', undefined]);
    // the texts to the parents are still only about the students
    const parentTexts = (await call('GET', '/api/sync', null, parent))[1].institute.notificationLogs.filter((l: any) => l.type === 'leave');
    assert.equal(parentTexts.length, texts.length);
  });

  it('10 the same news goes by email: a student asks (principal, parent, teachers of the batch), the answer (student, parent, teachers)', async () => {
    // a teacher of ANOTHER batch must not be told
    await call('POST', '/api/users', { name: 'T Two', email: 't2@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b2'] }, admin);
    const to = (m: ReturnType<typeof captureMail>) => m.sent.map((x) => x[0]).sort();
    const mail = captureMail();
    let id = '';
    try {
      const [status, data] = await call('POST', '/api/leaves', { fromDate: day(40), toDate: day(41), reason, kind: 'Family function', declaration: true, signature: 'Alice Verma' }, student);
      assert.equal(status, 200);
      id = data.id;
    } finally {
      mail.stop();
    }
    // the principal, the parent (login) and the teacher of the batch of Alice; not the teacher of another batch, not Alice herself
    assert.deepEqual(to(mail), ['p@x.com', 'pa@x.com', 't@x.com']);
    const principalMail = mail.sent.find((m) => m[0] === 'p@x.com')!;
    assert.ok(principalMail[1].includes('Leave request') && principalMail[2].includes(reason) && principalMail[2].includes('call the parent'));
    assert.ok(principalMail[1].includes('alice@x.com'), principalMail[1]); // the email of the student is in the SUBJECT: it shows in every inbox
    const teacherMail = mail.sent.find((m) => m[0] === 't@x.com')!;
    assert.ok(teacherMail[2].includes('Alice') && teacherMail[2].includes(reason) && teacherMail[2].includes('not answered yet')); // why she is not in the class
    assert.ok(mail.sent.find((m) => m[0] === 'pa@x.com')![2].includes('If this is not true'));
    for (const m of mail.sent) assert.ok(m[2].includes('http'), m[1]); // every email has a link

    // the principal approves: Alice, the parent and the teacher of the batch are told
    const mail2 = captureMail();
    try {
      assert.equal((await call('PUT', `/api/leaves/${id}`, { decision: 'approved', parentConfirmed: true, note: 'Parent said yes' }, admin))[0], 200);
    } finally {
      mail2.stop();
    }
    assert.deepEqual(to(mail2), ['alice@x.com', 'pa@x.com', 't@x.com']);
    assert.ok(mail2.sent.every((m) => m[1].includes('approved') || m[1].includes('on leave')));
    assert.ok(mail2.sent.find((m) => m[0] === 'alice@x.com')![2].includes('Parent said yes'));

    // not given: Alice and the parent, NOT the teachers
    const mail3 = captureMail();
    try {
      const [, d] = await call('POST', '/api/leaves', { fromDate: day(50), toDate: day(50), reason, declaration: true, signature: 'Alice Verma' }, student);
      mail3.sent.length = 0;
      assert.equal((await call('PUT', `/api/leaves/${d.id}`, { decision: 'rejected', note: 'Test on that day' }, admin))[0], 200);
    } finally {
      mail3.stop();
    }
    assert.deepEqual(to(mail3), ['alice@x.com', 'pa@x.com']);
    assert.ok(mail3.sent[0][1].includes('not given'));
  });

  it('12 a medical certificate (a photo) can be attached to a SICK leave only; only the principal and the student get its address', async () => {
    // a 1 x 1 PNG
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const ask = (b: any, tok = student) => call('POST', '/api/leaves', { declaration: true, signature: 'Alice Verma', reason, ...b }, tok);
    assert.equal((await ask({ fromDate: day(70), toDate: day(70), kind: 'Travel', proof: PNG }))[0], 400); // not a sick leave
    assert.equal((await ask({ fromDate: day(70), toDate: day(70), kind: 'Sick', proof: 'data:text/html;base64,PGI+aGk8L2I+' }))[0], 400); // not an image
    assert.equal((await ask({ fromDate: day(70), toDate: day(70), kind: 'Sick', proof: 'not a photo' }))[0], 400);
    const big = 'data:image/png;base64,' + Buffer.alloc(1_600_000, 1).toString('base64');
    assert.equal((await ask({ fromDate: day(70), toDate: day(70), kind: 'Sick', proof: big }))[0], 413); // too big
    // nothing was written by the refused ones
    assert.equal((await call('GET', '/api/sync', null, admin))[1].institute.leaveRequests.filter((l: any) => l.fromDate === day(70)).length, 0);
    // the tick alone (a certificate exists, no photo) is kept for a sick leave only
    const [, ticked] = await ask({ fromDate: day(75), toDate: day(75), kind: 'Sick', hasProof: true });
    const [, casual] = await ask({ fromDate: day(76), toDate: day(76), kind: 'Casual', hasProof: true });
    const list = (await call('GET', '/api/sync', null, student))[1].institute.leaveRequests;
    assert.deepEqual([list.find((l: any) => l.id === ticked.id).hasProof, list.find((l: any) => l.id === ticked.id).proofUrl], [true, undefined]);
    assert.equal(list.find((l: any) => l.id === casual.id).hasProof, false);
    // a sick leave needs NO certificate at all (a person in a hospital cannot send one): no tick and no photo is accepted
    const [noProofStatus, noProof] = await ask({ fromDate: day(77), toDate: day(77), kind: 'Sick' });
    assert.equal(noProofStatus, 200);
    const noProofRow = (await call('GET', '/api/sync', null, student))[1].institute.leaveRequests.find((l: any) => l.id === noProof.id);
    assert.deepEqual([noProofRow.kind, noProofRow.hasProof, noProofRow.proofUrl], ['Sick', false, undefined]);
    // a good one
    const [status, data] = await ask({ fromDate: day(70), toDate: day(70), kind: 'Sick', proof: PNG });
    assert.equal(status, 200);
    const mineNow = (await call('GET', '/api/sync', null, student))[1].institute.leaveRequests.find((l: any) => l.id === data.id);
    assert.equal(mineNow.hasProof, true);
    assert.match(mineNow.proofUrl, /^\/api\/photos\/proof-leave-/);
    assert.equal(mineNow.proof, undefined); // the image itself is not in the list
    // the principal has the same address and can open the picture
    const seen = (await call('GET', '/api/sync', null, admin))[1].institute.leaveRequests.find((l: any) => l.id === data.id);
    assert.equal(seen.proofUrl, mineNow.proofUrl);
    const picture = await s.api.raw(mineNow.proofUrl);
    assert.equal(picture.status, 200);
    assert.equal(picture.headers.get('content-type'), 'image/png');
    assert.equal((await s.api.raw(mineNow.proofUrl.replace(/\/[^/]+$/, '/wrongtoken'))).status, 404); // the address cannot be guessed
    // a teacher and the parent never get the address
    for (const tok of [teacher, parent, other]) {
      const inst = (await call('GET', '/api/sync', null, tok))[1].institute;
      assert.ok(inst.leaveRequests.every((l: any) => l.id !== data.id));
      assert.ok(inst.notificationLogs.every((l: any) => !String(l.content).includes('proof-leave')));
    }
  });

  it('11 a teacher asks for leave: the email goes to the principal only; the answer to the teacher only', async () => {
    const mail = captureMail();
    let id = '';
    try {
      const [, d] = await call('POST', '/api/leaves', { fromDate: day(60), toDate: day(60), reason, declaration: true, signature: 'T Teacher' }, teacher);
      id = d.id;
    } finally {
      mail.stop();
    }
    assert.deepEqual(mail.sent.map((m) => m[0]), ['p@x.com']); // no parent, no student, no other teacher
    // no other teacher can read it, take it back or answer it; no student, no parent; the bells and the messages have nothing about it
    const other = await tokenOf(s.api, 't2@x.com', 'member');
    assert.deepEqual((await call('GET', '/api/sync', null, other))[1].institute.leaveRequests, []);
    assert.equal((await call('PUT', `/api/leaves/${id}`, { decision: 'cancelled' }, other))[0], 404);
    assert.equal((await call('PUT', `/api/leaves/${id}`, { decision: 'approved' }, other))[0], 404);
    for (const tok of [student, parent]) {
      const inst = (await call('GET', '/api/sync', null, tok))[1].institute;
      assert.ok(inst.leaveRequests.every((l: any) => l.role !== 'teacher'));
      assert.ok(inst.notificationLogs.every((l: any) => !String(l.content).includes('T Teacher') && l.studentName !== 'T'));
    }
    const board = (await call('GET', '/api/sync', null, other))[1].institute;
    assert.ok(board.notificationLogs.every((l: any) => l.type !== 'leave'));
    assert.ok(mail.sent[0][1].includes('Leave request') && mail.sent[0][1].includes('t@x.com'), mail.sent[0][1]); // the email of the teacher is in the subject
    const mail2 = captureMail();
    try {
      assert.equal((await call('PUT', `/api/leaves/${id}`, { decision: 'approved' }, admin))[0], 200);
    } finally {
      mail2.stop();
    }
    assert.deepEqual(mail2.sent.map((m) => m[0]), ['t@x.com']);
  });

  it('9 a teacher takes back a waiting request; nobody else can; a teacher cannot read the leave of a student', async () => {
    const [, d] = await call('POST', '/api/leaves', { fromDate: day(30), toDate: day(30), reason, kind: 'Sick', declaration: true, signature: 'Tina Teacher' }, teacher);
    assert.equal((await call('PUT', `/api/leaves/${d.id}`, { decision: 'cancelled' }, student))[0], 404);
    assert.equal((await call('PUT', `/api/leaves/${d.id}`, { decision: 'cancelled' }, teacher))[0], 200);
    assert.ok((await call('GET', '/api/sync', null, teacher))[1].institute.leaveRequests.every((l: any) => l.role === 'teacher'));
  });
});

describe('My Account: a student, a parent and a teacher change the password, the email or the mobile number, the principal is told', () => {
  let admin = '';
  let teacher = '';
  let student = '';
  let parent = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Tina', email: 't@x.com', password: PASSWORD, role: 'teacher', subject: 'Maths', batchIds: ['b1'], phone: '9800000001' }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    await api.call('POST', '/api/users', { name: 'Alice Parent', email: 'pa@x.com', password: PASSWORD, role: 'student', studentId: 's1', isParent: true }, admin);
    teacher = await tokenOf(api, 't@x.com', 'member');
    student = await tokenOf(api, 'alice@x.com', 'member');
    parent = await tokenOf(api, 'pa@x.com', 'parent');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);

  it('1 the mobile number: the principal gets an email with the old and the new number, only when it really changed', async () => {
    const mail = captureMail();
    try {
      assert.equal((await call('PUT', '/api/auth/profile', { phone: '9811122233' }, teacher))[0], 200);
      assert.equal((await call('PUT', '/api/auth/profile', { phone: '9811122233' }, teacher))[0], 200); // the same number: nothing to tell
    } finally {
      mail.stop();
    }
    assert.deepEqual(mail.sent.map((m) => m[0]), ['p@x.com']);
    assert.ok(mail.sent[0][1].includes('Tina') && mail.sent[0][1].includes('mobile number') && mail.sent[0][1].includes('t@x.com'), mail.sent[0][1]);
    assert.ok(mail.sent[0][2].includes('9800000001') && mail.sent[0][2].includes('9811122233') && mail.sent[0][2].includes('Teacher'));
    assert.ok(mail.sent[0][2].includes('http')); // a link to sign in
  });

  it('2 the password: the principal is told, the password itself is never in the email', async () => {
    const mail = captureMail();
    try {
      assert.equal((await call('POST', '/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'Brand-New-pw-98765' }, student))[0], 200);
    } finally {
      mail.stop();
    }
    assert.deepEqual(mail.sent.map((m) => m[0]), ['p@x.com']);
    assert.ok(mail.sent[0][1].includes('Alice') && mail.sent[0][1].includes('password'));
    assert.ok(!mail.sent[0][2].includes('Brand-New-pw-98765') && !mail.sent[0][2].includes(PASSWORD));
    // a wrong current password changes nothing and tells nobody
    const mail2 = captureMail();
    try {
      assert.equal((await call('POST', '/api/auth/change-password', { currentPassword: 'wrong', newPassword: 'Another-pw-12345' }, teacher))[0], 400);
    } finally {
      mail2.stop();
    }
    assert.equal(mail2.sent.length, 0);
  });

  it('3 the email of the login: the principal gets the old and the new email; a parent is called Parent', async () => {
    const mail = captureMail();
    try {
      assert.equal((await call('POST', '/api/auth/change-email', { currentPassword: PASSWORD, newEmail: 'tina.new@x.com' }, teacher))[0], 200);
      assert.equal((await call('PUT', '/api/auth/profile', { phone: '9822233344' }, parent))[0], 200);
    } finally {
      mail.stop();
    }
    assert.deepEqual(mail.sent.map((m) => m[0]), ['p@x.com', 'p@x.com']);
    assert.ok(mail.sent[0][2].includes('t@x.com') && mail.sent[0][2].includes('tina.new@x.com'));
    assert.ok(mail.sent[1][1].includes('Parent') && mail.sent[1][1].includes('mobile number'));
  });

  it('4 the name and the subject cannot be changed by a student, a parent or a teacher; the principal changes his own name without telling anybody', async () => {
    for (const tok of [teacher, student, parent]) {
      assert.equal((await call('PUT', '/api/auth/profile', { name: 'Somebody Else' }, tok))[0], 403);
    }
    assert.equal((await call('PUT', '/api/auth/profile', { subject: 'Physics' }, teacher))[0], 403);
    const users = (await call('GET', '/api/sync', null, admin))[1].users;
    assert.equal(users.find((u: any) => u.id !== undefined && u.email === 'tina.new@x.com').subject, 'Maths'); // the subject is still his own
    const mail = captureMail();
    try {
      assert.equal((await call('PUT', '/api/auth/profile', { name: 'Principal Rakesh', phone: '9833344455' }, admin))[0], 200);
    } finally {
      mail.stop();
    }
    assert.equal(mail.sent.length, 0);
  });
});

describe('Emails show WHO they come from: the name of the person as sender, Reply goes to the person', () => {
  let admin = '';
  let teacher = '';
  let student = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'Rakesh', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { profile: undefined, batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Tina', email: 't@x.com', password: PASSWORD, role: 'teacher', subject: 'Maths', batchIds: ['b1'] }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    teacher = await tokenOf(api, 't@x.com', 'member');
    student = await tokenOf(api, 'alice@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const day = (add: number) => {
    const d = new Date(Date.now() + add * 86400000);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  it('1 a student asks for leave: the principal and the teacher get it FROM the student (name + Reply-To + the email in the text)', async () => {
    const mail = captureMail();
    try {
      assert.equal((await call('POST', '/api/leaves', { fromDate: day(3), toDate: day(3), reason: 'A family function in another city, we leave a day before.', kind: 'Family function', declaration: true, signature: 'Alice' }, student))[0], 200);
    } finally {
      mail.stop();
    }
    assert.ok(mail.sent.length >= 2);
    for (const m of mail.sent) {
      assert.ok(m[4], `${m[0]} has a sender`);
      assert.ok(m[4]!.name.startsWith('Alice (Student'), m[4]!.name);
      assert.ok(!m[4]!.name.includes('@'), m[4]!.name); // Gmail hides a name that has an address inside: the email is in the subject and the box instead
      assert.equal(m[4]!.replyTo, 'alice@x.com'); // Reply writes to the student
      assert.ok(m[2].includes('alice@x.com') && m[2].includes('press Reply'), m[0]); // the email of the student is in the text
      assert.ok(m[3]!.includes('alice@x.com')); // and in the HTML
    }
  });

  it('2 the principal answers: the answer comes FROM the principal; a teacher changing the phone: the principal gets it FROM the teacher', async () => {
    const list = (await call('GET', '/api/sync', null, admin))[1].institute.leaveRequests;
    const mail = captureMail();
    try {
      assert.equal((await call('PUT', `/api/leaves/${list[0].id}`, { decision: 'approved', parentConfirmed: true }, admin))[0], 200);
      assert.equal((await call('PUT', '/api/auth/profile', { phone: '9811122233' }, teacher))[0], 200);
    } finally {
      mail.stop();
    }
    const answers = mail.sent.filter((m) => m[1].includes('leave'));
    assert.ok(answers.length >= 1);
    for (const m of answers) assert.deepEqual([m[4]!.name.startsWith('Rakesh (Principal'), m[4]!.replyTo], [true, 'p@x.com']);
    const phone = mail.sent.find((m) => m[1].includes('mobile number'))!;
    assert.deepEqual([phone[0], phone[4]!.name.startsWith('Tina (Teacher'), phone[4]!.replyTo], ['p@x.com', true, 't@x.com']);
  });

  it('3 the account the principal makes: the welcome email comes FROM the principal; a reset code has no person (BatchSetu)', async () => {
    const mail = captureMail();
    try {
      assert.equal((await call('POST', '/api/users', { name: 'Neha', email: 'neha@x.com', password: PASSWORD, role: 'teacher', batchIds: [] }, admin))[0], 200);
      assert.equal((await call('POST', '/api/auth/forgot-password', { email: 'neha@x.com' }))[0], 200);
    } finally {
      mail.stop();
    }
    const welcome = mail.sent.find((m) => m[1].includes('Your BatchSetu account'))!;
    assert.deepEqual([welcome[4]!.name.startsWith('Rakesh (Principal'), welcome[4]!.replyTo], [true, 'p@x.com']);
    const code = mail.sent.find((m) => m[1].includes('password reset code'))!;
    assert.equal(code[4], undefined); // the system: BatchSetu
    assert.ok(!code[2].includes('press Reply'));
  });

  it('4 a student forgot the password: the code goes to the student, AND the principal is told FROM the student (once in 10 minutes); the new password is told too, never shown', async () => {
    const mail = captureMail();
    let code = '';
    try {
      assert.equal((await call('POST', '/api/auth/forgot-password', { email: 'alice@x.com' }))[0], 200);
      assert.equal((await call('POST', '/api/auth/forgot-password', { email: 'alice@x.com' }))[0], 200); // asked again at once
    } finally {
      mail.stop();
    }
    const toStudent = mail.sent.filter((m) => m[0] === 'alice@x.com');
    assert.equal(toStudent.length, 2); // a code each time
    assert.ok(toStudent[0][2].includes('Account: alice@x.com')); // the account the code was asked for is written in the email
    code = /Your code: (\d{6})/.exec(toStudent[1][2])![1];
    const toPrincipal = mail.sent.filter((m) => m[0] === 'p@x.com');
    assert.equal(toPrincipal.length, 1); // the principal is told once, not twice
    assert.ok(toPrincipal[0][1].includes('Alice') && toPrincipal[0][1].includes('forgot the password'));
    assert.deepEqual([toPrincipal[0][4]!.name.startsWith('Alice (Student'), toPrincipal[0][4]!.replyTo], [true, 'alice@x.com']);
    assert.ok(toPrincipal[0][2].includes('alice@x.com') && !toPrincipal[0][2].includes(code)); // the code itself never goes to the principal
    // the student sets a new password with the code: the principal is told, the password is not in the email
    const mail2 = captureMail();
    try {
      assert.equal((await call('POST', '/api/auth/reset-with-code', { email: 'alice@x.com', code, password: 'Brand-New-pw-98765' }))[0], 200);
    } finally {
      mail2.stop();
    }
    assert.deepEqual(mail2.sent.map((m) => m[0]), ['p@x.com']);
    assert.ok(mail2.sent[0][1].includes('set a new password') && !mail2.sent[0][2].includes('Brand-New-pw-98765'));
    // the principal himself asks: nobody else is emailed about it
    const mail3 = captureMail();
    try {
      assert.equal((await call('POST', '/api/auth/forgot-password', { email: 'p@x.com' }))[0], 200);
    } finally {
      mail3.stop();
    }
    assert.deepEqual(mail3.sent.map((m) => m[0]), ['p@x.com']); // only his own code
  });
});

describe('The own Gmail of a coaching: its emails go out from that address', () => {
  let admin = '';
  let student = '';
  const GOOD = 'abcd efgh ijkl mnop'; // an app password, as Gmail shows it
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'Rakesh', email: 'rakesh@gmail.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    student = await tokenOf(api, 'alice@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  /** Collects what the mailer would send (with the account it would use). */
  const watch = () => {
    const sent: any[] = [];
    mailer.setDelivery((m) => {
      sent.push(m);
      return true;
    }, 1);
    mailer.overrideVerify(async ({ password }) => {
      if (password !== 'abcdefghijklmnop') throw new Error('Username and Password not accepted');
    });
    return {
      sent,
      stop: async () => {
        await mailer.idle();
        mailer.setDelivery(null);
        mailer.overrideVerify(null);
      },
    };
  };

  it('1 only the principal sets it; a wrong app password is refused; the right one is saved SEALED and never shown again', async () => {
    const w = watch();
    try {
      assert.equal((await call('PUT', '/api/mail-settings', { email: 'rakesh@gmail.com', appPassword: GOOD }, student))[0], 403);
      assert.equal((await call('GET', '/api/mail-settings', null, student))[0], 403);
      assert.equal((await call('PUT', '/api/mail-settings', { email: 'rakesh@gmail.com', appPassword: 'wrongwrongwrong' }, admin))[0], 400);
      assert.equal((await call('PUT', '/api/mail-settings', { email: 'not-an-email', appPassword: GOOD }, admin))[0], 400);
      assert.equal((await call('PUT', '/api/mail-settings', { email: 'rakesh@gmail.com', appPassword: 'short' }, admin))[0], 400);
      const [status, data] = await call('PUT', '/api/mail-settings', { email: 'Rakesh@Gmail.com', appPassword: GOOD }, admin);
      assert.equal(status, 200);
      assert.deepEqual([data.email, data.connected], ['rakesh@gmail.com', true]);
      const got = await call('GET', '/api/mail-settings', null, admin);
      assert.ok(!JSON.stringify(got[1]).includes('abcd') && !JSON.stringify(data).includes('abcd')); // the password is never sent back
      // in the database the password is sealed (not readable without the server secret), and it opens to the right one
      const stored = await s.api.root.forOrg('default').getMailSettings();
      assert.ok(!JSON.stringify(stored).includes('abcdefgh'));
      assert.equal(open(stored.passwordSealed), 'abcdefghijklmnop');
      const [ivPart, tagPart, dataPart] = stored.passwordSealed.split('.');
      const flipped = (x: string) => (x[0] === 'A' ? 'B' : 'A') + x.slice(1); // a really different first character
      assert.equal(open([ivPart, tagPart, flipped(dataPart)].join('.')), null); // a changed value is refused
      assert.equal(open([ivPart, flipped(tagPart), dataPart].join('.')), null);
      // and it is not in the backup / the sync that other people get
      assert.ok(!JSON.stringify((await call('GET', '/api/sync', null, student))[1]).includes('abcdefgh'));
    } finally {
      await w.stop();
    }
  });

  it('2 the emails of this coaching go out FROM the Gmail of the principal (welcome, leave, forgot password)', async () => {
    const w = watch();
    try {
      assert.equal((await call('POST', '/api/users', { name: 'Tina', email: 'tina@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin))[0], 200);
      assert.equal((await call('POST', '/api/leaves', { fromDate: '2099-01-10', toDate: '2099-01-10', reason: 'A family function in another city, we leave a day before.', kind: 'Travel', declaration: true, signature: 'Alice' }, student))[0], 200);
      assert.equal((await call('POST', '/api/auth/forgot-password', { email: 'alice@x.com' }))[0], 200);
    } finally {
      await w.stop();
    }
    assert.ok(w.sent.length >= 4);
    for (const m of w.sent) assert.equal(m.org?.email, 'rakesh@gmail.com', `${m.to}: ${m.subject}`); // the account that sends it
    const welcome = w.sent.find((m) => m.to === 'tina@x.com')!;
    assert.ok(welcome.sender.name.startsWith('Rakesh (Principal'));
    const code = w.sent.find((m) => m.subject.includes('password reset code'))!;
    assert.equal(code.sender, undefined); // no person: the name of the coaching is shown
    assert.equal(typeof code.org.fromName, 'string'); assert.ok(code.org.fromName.length > 0); // the name of the coaching
  });

  it('3 a test email goes to the principal from the connected Gmail; after Remove the emails go from the platform account again', async () => {
    const w = watch();
    try {
      const [st, data] = await call('POST', '/api/mail-settings/test', {}, admin);
      assert.deepEqual([st, data.to], [200, 'rakesh@gmail.com']);
      assert.equal((await call('DELETE', '/api/mail-settings', null, admin))[0], 200);
      assert.equal((await call('GET', '/api/mail-settings', null, admin))[1].connected, false);
      assert.equal((await call('POST', '/api/mail-settings/test', {}, admin))[0], 200);
    } finally {
      await w.stop();
    }
    assert.equal(w.sent[0].org?.email, 'rakesh@gmail.com');
    assert.equal(w.sent[1].org, null); // no own Gmail now
  });
});

describe('The own Gmail is given right when the coaching is made', () => {
  let sup = '';
  const s = withServer(async (api) => {
    sup = (await api.call('POST', '/api/super/setup', { name: 'Super', email: 'super@x.com', password: PASSWORD }))[1].token;
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const form = (extra: any = {}) => ({ coachingName: 'Sunrise', city: 'Patna', adminName: 'Rakesh', phone: '9811100001', email: 'principal@gmail.com', password: 'Rakesh12345pw', ...extra });
  const verify = () => mailer.overrideVerify(async ({ password }) => {
    if (password !== 'abcdefghijklmnop') throw new Error('Username and Password not accepted');
  });

  it('1 a wrong app password makes nothing; the right one connects the Gmail of the new coaching (sealed)', async () => {
    verify();
    try {
      // wrong: refused, and NOTHING was made (the same email can register again)
      assert.equal((await call('POST', '/api/super/orgs', form({ appPassword: 'wrongwrongwrong' }), sup))[0], 400);
      // not a Gmail address: refused
      assert.equal((await call('POST', '/api/super/orgs', form({ email: 'principal@yopmail.com', appPassword: 'abcdefghijklmnop' }), sup))[0], 400);
      // right: made, with the own Gmail
      assert.equal((await call('POST', '/api/super/orgs', form({ appPassword: 'abcd efgh ijkl mnop' }), sup))[0], 200);
    } finally {
      mailer.overrideVerify(null);
    }
    const user = await s.api.root.userByEmail('principal@gmail.com');
    assert.ok(user);
    const stored = await s.api.root.forOrg(user.orgId).getMailSettings();
    assert.equal(stored.email, 'principal@gmail.com');
    assert.equal(stored.fromName, 'Sunrise');
    assert.ok(!JSON.stringify(stored).includes('abcdefgh') && open(stored.passwordSealed) === 'abcdefghijklmnop');
  });

  it('2 without the app password the coaching is made as before (no own Gmail yet)', async () => {
    assert.equal((await call('POST', '/api/super/orgs', form({ coachingName: 'Plain', email: 'plain@x.com' }), sup))[0], 200);
    const user = await s.api.root.userByEmail('plain@x.com');
    assert.equal(await s.api.root.forOrg(user.orgId).getMailSettings(), null);
  });
});

describe('Names of people have no symbols (any role)', () => {
  let admin = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'Rakesh', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const account = (name: string, n: number, role = 'teacher') => call('POST', '/api/users', { name, email: `n${n}@x.com`, password: PASSWORD, role, batchIds: [] }, admin);

  it('1 an account (teacher, student, parent) needs a name without symbols; letters of any language and . \' - are fine', async () => {
    for (const bad of ['Ravi@Kumar', 'Ravi#1!', 'R$avi', 'Ravi %', 'Ravi^&*', 'Ravi (Kumar)', '<b>Ravi</b>', '@Ravi', 'Ravi_Kumar', 'Ravi 2', 'R4vi', '123']) {
      const [status, data] = await account(bad, 1);
      assert.equal(status, 400, bad);
      assert.ok(String(data.error).includes('not allowed'), bad);
    }
    let n = 10;
    for (const good of ['Ravi Kumar', 'Md. Sahil', "Anna D'Souza", 'Mary-Ann', 'राहुल शर्मा', 'José Müller']) {
      assert.equal((await account(good, n++))[0], 200, good);
    }
  });

  it('2 the principal changes the own name only without symbols', async () => {
    assert.equal((await call('PUT', '/api/auth/profile', { name: 'Rakesh $' }, admin))[0], 400);
    assert.equal((await call('PUT', '/api/auth/profile', { name: 'Rakesh P.' }, admin))[0], 200);
  });

  it('3 a student, a parent and an enquiry: a new or changed name has no symbol; a name that was not changed can stay', async () => {
    const put = (name: string, upsert: any[]) => call('PUT', '/api/institute', { changes: { [name]: { upsert } } }, admin);
    const s1 = { ...STUDENTS[0], id: 'sx1' };
    assert.equal((await put('students', [{ ...s1, name: 'Bob!' }]))[0], 400);
    assert.equal((await put('students', [{ ...s1, name: 'Bob', parentName: 'P&Q' }]))[0], 400);
    assert.equal((await put('students', [{ ...s1, name: 'Bob Khan', parentName: "Mr. D'Souza" }]))[0], 200);
    // a record that already has an old name with a symbol can still be edited (a fee), but not renamed to another symbol name
    await s.api.root.forOrg('default').applyList('students', [{ ...STUDENTS[1], id: 'sx2', name: 'Old#Name' }], []);
    assert.equal((await put('students', [{ ...STUDENTS[1], id: 'sx2', name: 'Old#Name', feePaid: 900 }]))[0], 200);
    assert.equal((await put('students', [{ ...STUDENTS[1], id: 'sx2', name: 'New#Name' }]))[0], 400);
    assert.equal((await put('students', [{ ...STUDENTS[1], id: 'sx2', name: 'Clean Name' }]))[0], 200);
    // enquiries
    assert.equal((await put('enquiries', [{ id: 'en1', name: 'Lead*', phone: '9811100000' }]))[0], 400);
    assert.equal((await put('enquiries', [{ id: 'en1', name: 'Lead Kumar', phone: '9811100000' }]))[0], 200);
  });

  it('4 a coaching asks to join: the name of the principal has no symbol', async () => {
    const form = (adminName: string, email: string) => ({ coachingName: 'Sunrise', city: 'Patna', adminName, phone: '9811100001', email, password: 'Rakesh12345pw' });
    assert.equal((await call('POST', '/api/public/register-coaching', form('Anita @ Verma', 'a1@x.com')))[0], 400);
    assert.equal((await call('POST', '/api/public/register-coaching', form('Anita Verma', 'a1@x.com')))[0], 200);
    // the name of the coaching itself
    const named = (coachingName: string, email: string) => ({ coachingName, city: 'Patna', adminName: 'Anita Verma', phone: '9811100001', email, password: 'Rakesh12345pw' });
    assert.equal((await call('POST', '/api/public/register-coaching', named('Sun@rise #1 Classes', 'a2@x.com')))[0], 400);
    assert.equal((await call('POST', '/api/public/register-coaching', named('Sunrise Classes 2', 'a2@x.com')))[0], 200);
  });

  it('5 the name of the institute, a program, a batch and the teacher of a batch: no symbol when new or changed', async () => {
    const put = (list: string, upsert: any[]) => call('PUT', '/api/institute', { changes: { [list]: { upsert } } }, admin);
    assert.equal((await call('PUT', '/api/institute', { changes: { profile: { name: 'Apex & Co.' } } }, admin))[0], 400);
    assert.equal((await call('PUT', '/api/institute', { changes: { profile: { name: 'Apex Pinnacle Academy' } } }, admin))[0], 200);
    assert.equal((await put('courses', [{ id: 'cx1', name: 'JEE (Main + Adv)', fee: 1 }]))[0], 400);
    assert.equal((await put('courses', [{ id: 'cx1', name: 'JEE Foundation', fee: 1 }]))[0], 200);
    assert.equal((await put('batches', [{ ...BATCHES[0], id: 'bx1', name: 'Batch #9' }]))[0], 400);
    assert.equal((await put('batches', [{ ...BATCHES[0], id: 'bx1', name: 'Batch 9', facultyName: 'Dr. R@jesh' }]))[0], 400); // the teacher of the batch
    assert.equal((await put('batches', [{ ...BATCHES[0], id: 'bx1', name: 'Batch 9', facultyName: 'Dr. Rajesh Sharma' }]))[0], 200);
    // the same name as the saved one is left alone (an old name with a symbol can stay while something else is edited)
    await s.api.root.forOrg('default').applyList('courses', [{ id: 'cx2', name: 'Class 12 (Board & Target)', fee: 1 }], []);
    assert.equal((await put('courses', [{ id: 'cx2', name: 'Class 12 (Board & Target)', fee: 5 }]))[0], 200);
    assert.equal((await put('courses', [{ id: 'cx2', name: 'Class 12 (Board & Target) 2', fee: 5 }]))[0], 400);
  });
});

describe('Teacher registration details (the principal writes them when a teacher joins)', () => {
  let admin = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'Pri', email: 'pri@x.com', password: PASSWORD }))[1].token;
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const body = (email: string, details: any) => ({ name: 'Rahul Kumar Sharma', email, password: 'Teach#12345', role: 'teacher', phone: '9876543210', subject: 'Physics', batchIds: [], details });
  const good = {
    firstName: 'Rahul', middleName: 'Kumar', lastName: 'Sharma', guardianName: 'Mohan Sharma', alternatePhone: '9876500000',
    address: { line: '12 Main Road', district: 'Kota', state: 'Rajasthan', pin: '324001' }, dateOfBirth: '1990-05-10',
    qualifications: ['M.Sc', 'B.Ed', 'Ph.D'], termsAccepted: true, idImage: 'data:image/png;base64,iVBORw0KGgo=', workHistory: 'Taught at ABC for 5 years',
    payType: 'per_lecture', payAmount: '500', payNotes: 'Paid on the 5th of each month',
    registeredOn: '2000-01-01', // (ignored: the server writes the date of the day)
  };

  it('1 a teacher is added with all the details; they stay out of the list of the accounts and only the principal reads them', async () => {
    const [status, data] = await call('POST', '/api/users', body('t1@x.com', good), admin);
    assert.equal(status, 200);
    assert.equal(data.user.details, undefined); // not in what the browser gets about the account
    const list = (await call('GET', '/api/sync', null, admin))[1].users.find((u: any) => u.email === 't1@x.com');
    assert.equal(list.details, undefined);
    const [ds, dd] = await call('GET', `/api/users/${data.user.id}/details`, null, admin);
    assert.equal(ds, 200);
    assert.equal(dd.details.idNumber, undefined); // there is no identity number: only the photo of the card
    assert.deepEqual([dd.details.firstName, dd.details.middleName, dd.details.lastName], ['Rahul', 'Kumar', 'Sharma']);
    assert.equal(dd.details.availability, 'online'); // always online: nothing to choose
    assert.equal(dd.details.idImage, 'data:image/png;base64,iVBORw0KGgo='); // the photo of the ID is kept, for the principal only
    assert.equal(dd.details.payAmount, 500);
    assert.deepEqual(dd.details.qualifications, ['M.Sc', 'B.Ed', 'Ph.D']); // more than one degree
    assert.equal(dd.details.qualification, 'M.Sc'); // the first is the highest
    assert.equal(dd.details.termsAccepted, true);
    assert.equal(dd.details.termsAcceptedOn, new Date().toLocaleDateString('en-CA'));
    assert.equal(dd.details.address.pin, '324001');
    assert.equal(dd.details.registeredOn, new Date().toLocaleDateString('en-CA')); // the day of the registration, written by the server
    // a teacher cannot read them (not even his own), and the teacher does not see them in his own account
    const teacher = (await call('POST', '/api/auth/login', { email: 't1@x.com', password: 'Teach#12345', portal: 'member' }))[1].token;
    assert.equal((await call('GET', `/api/users/${data.user.id}/details`, null, teacher))[0], 403);
    assert.equal((await call('GET', '/api/auth/me', null, teacher))[1].user.details, undefined);
  });

  it('2 what is written must be right: PIN, mobile, date of birth, names, the photo of the ID', async () => {
    assert.equal((await call('POST', '/api/users', { ...body('p1@x.com', good), phone: '98765432101' }, admin))[0], 400); // the contact number has exactly 10 digits
    assert.equal((await call('POST', '/api/users', { ...body('p2@x.com', good), phone: '98765' }, admin))[0], 400);
    const bad = async (email: string, change: any) => (await call('POST', '/api/users', body(email, { ...good, ...change }), admin))[0];
    assert.equal((await call('POST', '/api/users', { ...body('b1@x.com', { ...good, idNumber: '123456789012' }), phone: '9000000011' }, admin))[0], 200); // an identity number that is sent is not kept
    assert.equal(await bad('b2@x.com', { address: { ...good.address, pin: '12' } }), 400);
    assert.equal(await bad('b3@x.com', { alternatePhone: '123' }), 400);
    assert.equal(await bad('b4@x.com', { dateOfBirth: '2015-01-01' }), 400); // too young
    assert.equal(await bad('b6@x.com', { firstName: 'Ra@hul' }), 400); // no symbols in a name
    // the photo of the ID: only a small picture (it can be added with or without the number)
    assert.equal(await bad('i1@x.com', { idImage: 'data:text/html;base64,PGI+' }), 400);
    assert.equal(await bad('i2@x.com', { idImage: 'data:image/png;base64,' + 'A'.repeat(710_000) }), 400);
    const [ws, wd] = await call('POST', '/api/users', { ...body('i3@x.com', { ...good, idImage: 'data:image/png;base64,iVBORw0KGgo=' }), phone: '9000000013' }, admin);
    assert.equal(ws, 200); // the photo alone, without the number
    assert.equal((await call('GET', `/api/users/${wd.user.id}/details`, null, admin))[1].details.idImage, 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(await bad('b7@x.com', { guardianName: 'Mo#han' }), 400);
    assert.equal(await bad('c1@x.com', { lastName: '' }), 400); // the last name is needed
    assert.equal(await bad('c3@x.com', { termsAccepted: false }), 400); // the teacher must agree to the terms and conditions
    assert.equal(await bad('c4@x.com', { termsAccepted: undefined }), 400);
    assert.equal(await bad('d1@x.com', { alternatePhone: '98765432101' }), 400); // 11 digits
    assert.equal(await bad('d2@x.com', { country: 'Narnia' }), 400); // only a country of the list
    const [bs] = await call('POST', '/api/users', { ...body('d4@x.com', { ...good, country: 'Brazil', address: { ...good.address, pin: '01001-000' } }), phone: '9000000004' }, admin);
    assert.equal(bs, 200); // every country of the world is in the list
    // another country: the dial code is written before the 10 digits, and the postal code and the ID are not the Indian ones
    const [fs, fd] = await call('POST', '/api/users', { ...body('f1@x.com', { ...good, country: 'United Arab Emirates', address: { line: 'Street 4', district: 'Dubai', state: 'Dubai', pin: 'A1 2BC' } }), phone: '5012345678' }, admin);
    assert.equal(fs, 200);
    assert.equal(fd.user.phone, '+971 5012345678');
    assert.equal(await bad('d3@x.com', { address: { ...good.address, pin: '12345' } }), 400); // India: 6 digits
    // the contact number is needed, and one teacher is not added twice (the same number, or the same identity number)
    assert.equal((await call('POST', '/api/users', { ...body('e1@x.com', good), phone: '' }, admin))[0], 400);
    assert.equal((await call('POST', '/api/users', body('e2@x.com', good), admin))[0], 409); // the number of the teacher of the first test
    // the middle name, the guardian and the photo of the ID can stay empty
    const [ok] = await call('POST', '/api/users', { ...body('c2@x.com', { firstName: 'Anil', lastName: 'Rao', middleName: '', termsAccepted: true }), phone: '9000000002' }, admin);
    assert.equal(ok, 200);
  });
});

describe('The place of a postal code', () => {
  let admin = '';
  let teacher = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'Pri', email: 'pri@x.com', password: PASSWORD }))[1].token;
    await api.call('POST', '/api/users', { name: 'Tina Teacher', email: 'tina@x.com', password: 'Teach#12345', role: 'teacher', phone: '', subject: 'Physics', batchIds: [] }, admin);
    teacher = (await api.call('POST', '/api/auth/login', { email: 'tina@x.com', password: 'Teach#12345', portal: 'member' }))[1].token;
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const real = globalThis.fetch;
  const calls: string[] = [];
  // (the test itself calls the server with fetch: only the two public services are answered here)
  const stub = async (url: any, init?: any) => {
    const u = String(url);
    if (!u.startsWith('https://api.') && !u.startsWith('https://nominatim.')) return (real as any)(url, init);
    calls.push(u);
    if (u.includes('postalpincode.in/pincode/305624')) return { ok: true, json: async () => [{ Status: 'Success', PostOffice: [{ Name: 'Badi', Block: 'Nasirabad', District: 'Ajmer', State: 'Rajasthan' }, { Name: 'Bijainagar', Block: 'Bijainagar', District: 'Ajmer', State: 'Rajasthan' }] }] };
    if (u.includes('postalpincode.in')) return { ok: true, json: async () => [{ Status: 'Error', PostOffice: null }] };
    if (u.includes('postcodes.io/postcodes/SW1A1AA')) return { ok: true, json: async () => ({ status: 200, result: { admin_district: 'Westminster', region: 'London', country: 'England' } }) };
    if (u.includes('zippopotam.us/np/')) return { ok: true, json: async () => ({}) }; // (this service has no data for Nepal: the map data answers)
    if (u.includes('nominatim.openstreetmap.org') && u.includes('postalcode=44600') && u.includes('country=np')) return { ok: true, json: async () => [{ address: { city: 'Kathmandu', county: 'Kathmandu District', state: 'Bagmati Province' } }] };
    if (u.includes('nominatim.openstreetmap.org')) return { ok: true, json: async () => [] };
    if (u.includes('zippopotam.us/us/90210')) return { ok: true, json: async () => ({ places: [{ 'place name': 'Beverly Hills', state: 'California' }] }) };
    return { ok: false, json: async () => ({}) };
  };

  it('a PIN code gives the district and the state, a ZIP code the city and the state; an unknown code is not found; only the principal asks', async () => {
    (globalThis as any).fetch = stub;
    try {
      const india = await call('GET', '/api/postal/India/305624', null, admin);
      assert.deepEqual([india[0], india[1].district, india[1].state, india[1].city], [200, 'Ajmer', 'Rajasthan', 'Bijainagar']); // the main town of the PIN code too
      const us = await call('GET', '/api/postal/United%20States/90210', null, admin);
      assert.deepEqual([us[0], us[1].district, us[1].state], [200, 'Beverly Hills', 'California']);
      const nepal = await call('GET', '/api/postal/Nepal/44600', null, admin); // a country that the first service does not know: the map data
    assert.deepEqual([nepal[0], nepal[1].city, nepal[1].district, nepal[1].state], [200, 'Kathmandu', 'Kathmandu District', 'Bagmati Province']);
    const uk = await call('GET', '/api/postal/United%20Kingdom/SW1A%201AA', null, admin);
    assert.deepEqual([uk[0], uk[1].district, uk[1].state], [200, 'Westminster', 'London']);
    const sg = await call('GET', '/api/postal/Singapore/238823', null, admin); // a city-state: no service has data, it is its own district and state
    assert.deepEqual([sg[0], sg[1].district, sg[1].state], [200, 'Singapore', 'Singapore']);
    const brazil = await call('GET', '/api/postal/Brazil/01001000', null, admin); // every country of the world is in the list
    assert.equal(brazil[0], 404); // (not in this test's answers, but not an error of the country)
    assert.equal((await call('GET', '/api/postal/India/999999', null, admin))[0], 404);
      assert.equal((await call('GET', '/api/postal/Narnia/12345', null, admin))[0], 404); // only a country of the list
      assert.equal((await call('GET', '/api/postal/India/12%2F34', null, admin))[0], 404); // nothing odd goes to the service
      assert.equal((await call('GET', '/api/postal/India/305624', null, teacher))[0], 403);
      assert.equal((await call('GET', '/api/postal/India/305624', null, null))[0], 401);
      // the same code is asked of the service once
      const before = calls.length;
      await call('GET', '/api/postal/India/305624', null, admin);
      assert.equal(calls.length, before);
      assert.ok(calls.every((u) => u.startsWith('https://api.postalpincode.in/') || u.startsWith('https://api.zippopotam.us/') || u.startsWith('https://api.postcodes.io/') || u.startsWith('https://nominatim.openstreetmap.org/')));
    } finally {
      (globalThis as any).fetch = real;
    }
  });
});

describe('Rules and regulations of the teachers', () => {
  let admin = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'Pri', email: 'pri@x.com', password: PASSWORD }))[1].token;
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const form = (email: string, phone: string) => ({
    name: 'Rahul Kumar Sharma', email, password: 'Teach#12345', role: 'teacher', phone, subject: 'Physics', batchIds: [],
    details: { firstName: 'Rahul', lastName: 'Sharma', termsAccepted: true, qualifications: ['M.Sc'], payType: 'monthly' },
  });

  it('1 the teacher gets the account and, with it, all the rules by email; a teacher added without the tick is not added', async () => {
    const mail = captureMail();
    let status = 0;
    let user: any;
    try {
      [status, { user }] = await call('POST', '/api/users', form('r1@x.com', '9876543210'), admin);
    } finally {
      mail.stop();
    }
    assert.equal(status, 200);
    assert.equal(user.mustAcceptRules, true);
    const rules = mail.sent.find((m) => m[1].includes('Rules and regulations'))!;
    assert.equal(rules[0], 'r1@x.com');
    assert.ok(rules[2].includes('1. Appointment and conduct') && rules[2].includes('12. Discipline and end of the work'), 'every part of the rules is in the email');
    assert.ok(rules[2].length > 6000, 'it is a long text (two or three pages)');
    assert.ok(mail.sent.some((m) => m[1].includes('Your BatchSetu account')), 'and the welcome email with the first password');
    // without the tick of the principal: nothing is added and nothing is sent
    const bad = captureMail();
    try {
      const noTick = form('r2@x.com', '9876543211');
      (noTick.details as any).termsAccepted = false;
      assert.equal((await call('POST', '/api/users', noTick, admin))[0], 400);
    } finally {
      bad.stop();
    }
    assert.equal(bad.sent.length, 0);
  });

  it('2 the teacher reads the rules and agrees at the first sign in; the principal is told; the page of the rules is for the principal and the teachers only', async () => {
    const teacher = (await call('POST', '/api/auth/login', { email: 'r1@x.com', password: 'Teach#12345', portal: 'member' }))[1].token;
    const [rs, rd] = await call('GET', '/api/rules', null, teacher);
    assert.equal(rs, 200);
    assert.equal(rd.mustAccept, true);
    assert.ok(rd.rules.sections.length >= 10);
    assert.equal((await call('GET', '/api/rules', null, admin))[0], 200);
    // no agreement without the tick
    assert.equal((await call('POST', '/api/rules/accept', {}, teacher))[0], 400);
    assert.equal((await call('POST', '/api/rules/accept', { agree: true }, admin))[0], 403); // only a teacher agrees
    const mail = captureMail();
    let me: any;
    try {
      const [as, ad] = await call('POST', '/api/rules/accept', { agree: true }, teacher);
      assert.equal(as, 200);
      me = ad.user;
    } finally {
      mail.stop();
    }
    assert.equal(me.mustAcceptRules, undefined);
    assert.ok(me.rulesAcceptedAt);
    assert.deepEqual(mail.sent.map((m) => m[0]).sort(), ['pri@x.com', 'r1@x.com']); // the principal is told, and the teacher gets the proof
    assert.ok(mail.sent.find((m) => m[0] === 'pri@x.com')![1].includes('agreed to the rules'));
    assert.ok(mail.sent.find((m) => m[0] === 'r1@x.com')![1].includes('You agreed to the rules'));
    // the principal sees the date of the agreement with the details of the teacher
    const list = (await call('GET', '/api/sync', null, admin))[1].users.find((u: any) => u.email === 'r1@x.com');
    const details = (await call('GET', `/api/users/${list.id}/details`, null, admin))[1];
    assert.ok(details.rulesAcceptedAt && details.details.rulesAcceptedByTeacher);
    // a teacher who agreed can read the rules again
    assert.equal((await call('GET', '/api/rules', null, teacher))[1].mustAccept, false);
  });
});

describe('An enquiry becomes Enrolled by itself', () => {
  let admin = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'Pri', email: 'pri@x.com', password: PASSWORD }))[1].token;
    const enquiry = (id: string, phone: string, extra: any = {}) => ({ id, name: 'Enq ' + id.replace(/\d/g, (d) => 'abcdefghij'[Number(d)]), phone, email: '', source: 'call', status: 'new', notes: '', createdAt: '2026-11-01T10:00:00', followUpDate: '2026-11-20', ...extra });
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS }, enquiries: { upsert: [enquiry('q1', '98000 00001'), enquiry('q2', '9999999999'), enquiry('q3', '+91 98000 00002', { status: 'lost' })] } } }, admin);
    await api.call('POST', '/api/users', { name: 'Alice Verma', email: 'alice@x.com', password: 'Alice#12345', role: 'student', studentId: 's1' }, admin);
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const status = async (id: string) => (await call('GET', '/api/sync', null, admin))[1].institute.enquiries.find((e: any) => e.id === id);

  it('1 it stays New after the first sign in of the student, and becomes Enrolled (linked to the student) at the second; other enquiries do not change', async () => {
    const signIn = () => call('POST', '/api/auth/login', { email: 'alice@x.com', password: 'Alice#12345', portal: 'member' });
    assert.equal((await signIn())[0], 200);
    assert.equal((await status('q1')).status, 'new');
    assert.equal((await signIn())[0], 200);
    const q1 = await status('q1');
    assert.equal(q1.status, 'enrolled');
    assert.equal(q1.convertedStudentId, 's1');
    assert.equal(q1.followUpDate, undefined); // no follow-up for somebody who joined
    assert.equal((await status('q2')).status, 'new'); // another phone number: no change
    assert.equal((await status('q3')).status, 'lost'); // the enquiry of another student (not signed in)
  });
});

describe('Documents of a student (Aadhaar card, TC...): only the principal', () => {
  let admin = '';
  let teacher = '';
  let student = '';
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Alice', email: 'alice@x.com', password: PASSWORD, role: 'student', studentId: 's1' }, admin);
    await api.call('POST', '/api/users', { name: 'T', email: 't@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    student = await tokenOf(api, 'alice@x.com', 'member');
    teacher = await tokenOf(api, 't@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);

  it('1 the principal adds and reads them; a teacher, a student and a stranger cannot', async () => {
    assert.equal((await call('POST', '/api/students/s1/documents', { kind: 'aadhaar', image: PNG }, admin))[0], 200);
    assert.equal((await call('POST', '/api/students/s1/documents', { kind: 'tc', image: PNG }, admin))[0], 200);
    assert.equal((await call('POST', '/api/students/s1/documents', { kind: 'other', label: 'Caste certificate', image: PNG }, admin))[0], 200);
    const docs = (await call('GET', '/api/students/s1/documents', null, admin))[1].documents;
    assert.deepEqual(docs.map((d: any) => d.label).sort(), ['Aadhaar card', 'Caste certificate', 'Transfer certificate (TC)']);
    assert.equal((await call('POST', '/api/students/s1/documents', { kind: 'aadhaar', image: PNG }, admin))[0], 200); // a new Aadhaar replaces the old one
    assert.equal((await call('GET', '/api/students/s1/documents', null, admin))[1].documents.length, 3);
    for (const who of [teacher, student, '']) {
      assert.notEqual((await call('GET', '/api/students/s1/documents', null, who))[0], 200);
      assert.notEqual((await call('POST', '/api/students/s1/documents', { kind: 'tc', image: PNG }, who))[0], 200);
    }
    // the documents are not in the list of the student that everybody gets
    const mine = (await call('GET', '/api/sync', null, student))[1].institute.students[0];
    assert.ok(!JSON.stringify(mine).includes('doc-'));
  });

  it('2 wrong requests are refused', async () => {
    assert.equal((await call('POST', '/api/students/s1/documents', { kind: 'passport', image: PNG }, admin))[0], 400); // an unknown kind
    assert.equal((await call('POST', '/api/students/s1/documents', { kind: 'tc', image: 'data:text/html;base64,PGI+' }, admin))[0], 400); // not a picture
    assert.equal((await call('POST', '/api/students/s1/documents', { kind: 'tc' }, admin))[0], 400);
    assert.equal((await call('POST', '/api/students/nobody/documents', { kind: 'tc', image: PNG }, admin))[0], 404);
  });

  it('3 the documents go when the student is removed', async () => {
    await call('PUT', '/api/institute', { changes: { students: { remove: ['s1'] } } }, admin);
    await call('PUT', '/api/institute', { changes: { students: { upsert: STUDENTS } } }, admin);
    assert.equal((await call('GET', '/api/students/s1/documents', null, admin))[1].documents.length, 0);
  });
});

describe('Rules and regulations of the students and parents', () => {
  let admin = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    const kid = { ...STUDENTS[0], email: 'alice@x.com', parentName: 'Alice Father', parentEmail: 'dad@x.com' };
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: [kid, { ...STUDENTS[1], email: 'made.up@example.com' }] } } }, admin);
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);

  it('1 the rules go to the student and the parent by email, and they are not the rules of the teachers', async () => {
    const mail = captureMail();
    try {
      const [status, data] = await call('POST', '/api/students/s1/send-rules', {}, admin);
      assert.equal(status, 200);
      assert.deepEqual(data.sent.sort(), ['alice@x.com', 'dad@x.com']);
      const rules = mail.sent.filter((m) => /Rules and regulations of/.test(m[1]));
      assert.deepEqual(rules.map((m) => m[0]).sort(), ['alice@x.com', 'dad@x.com']);
      assert.ok(rules[0][2].includes('Students and Parents'));
      assert.ok(!rules[0][2].includes('every teacher who works')); // not the text of the teachers
      // an invented address (the admission form fills one when no email is written) is not mailed
      assert.deepEqual((await call('POST', '/api/students/s2/send-rules', {}, admin))[1].sent, []);
    } finally {
      mail.stop();
    }
    assert.equal((await call('POST', '/api/students/nobody/send-rules', {}, admin))[0], 404);
  });

  it('2 a student and a parent read and agree to them at the first sign in', async () => {
    for (const [email, studentId, isParent] of [['alice@x.com', 's1', false], ['dad@x.com', 's1', true]] as const) {
      assert.equal((await call('POST', '/api/users', { name: 'X', email, password: PASSWORD, role: 'student', studentId, isParent, acceptRules: true }, admin))[0], 200);
      const portal = isParent ? 'parent' : 'member';
      const [, login] = await call('POST', '/api/auth/login', { email, password: PASSWORD, portal });
      assert.equal(login.user.mustAcceptRules, true);
      const token = login.token;
      const [rs, rd] = await call('GET', '/api/rules', null, token);
      assert.equal(rs, 200);
      assert.equal(rd.audience, 'student');
      assert.ok(rd.rules.title.includes('Students and Parents'));
      assert.equal(rd.mustAccept, true);
      assert.equal((await call('POST', '/api/rules/accept', {}, token))[0], 400); // the box has to be ticked
      const mail = captureMail();
      let ad: any;
      try {
        const [as, d] = await call('POST', '/api/rules/accept', { agree: true }, token);
        assert.equal(as, 200);
        ad = d;
        // the principal is told by email that the student (or the parent) agreed
        await new Promise((r) => setTimeout(r, 300));
        const told = mail.sent.filter((m) => m[0] === 'p@x.com' && /agreed to the rules/.test(m[1]));
        assert.equal(told.length, 1);
        assert.ok(told[0][1].includes(isParent ? 'parent of' : 'X'));
        const proof = mail.sent.filter((m) => m[0] === email && /You agreed to the rules/.test(m[1])); // the person gets the proof too
        assert.equal(proof.length, 1);
      } finally {
        mail.stop();
      }
      assert.ok(!ad.user.mustAcceptRules);
      assert.equal((await call('POST', '/api/auth/login', { email, password: PASSWORD, portal }))[1].user.mustAcceptRules, undefined); // not asked again
    }
  });

  it('2b the principal changes the rules for students and parents (and resets them); the teacher rules cannot be changed', async () => {
    const std = (await call('GET', '/api/rules?for=student', null, admin))[1];
    assert.equal(std.custom, false);
    const mine = { title: 'My rules', intro: 'Hello', sections: [{ title: '1. Fees', items: ['Pay on time.', '  '] }], closing: 'Agree.' };
    const [ps, pd] = await call('PUT', '/api/rules/student', { rules: mine }, admin);
    assert.equal(ps, 200);
    assert.equal(pd.custom, true);
    const after = (await call('GET', '/api/rules?for=student', null, admin))[1];
    assert.equal(after.rules.title, 'My rules');
    assert.deepEqual(after.rules.sections[0].items, ['Pay on time.']);
    assert.ok((await call('GET', '/api/rules', null, admin))[1].rules.title.includes('Teachers'));
    assert.equal((await call('PUT', '/api/rules/student', { rules: { ...mine, sections: [] } }, admin))[0], 400);
    assert.equal((await call('PUT', '/api/rules/student', { rules: mine }, ''))[0], 401);
    assert.equal((await call('PUT', '/api/rules/student', { reset: true }, admin))[0], 200);
    assert.ok((await call('GET', '/api/rules?for=student', null, admin))[1].rules.title.includes('Students and Parents'));
  });

  it('3 a login made without the box has no gate; the principal reads both kinds of rules; the teacher rules are unchanged', async () => {
    await call('POST', '/api/users', { name: 'Bob', email: 'bob@x.com', password: PASSWORD, role: 'student', studentId: 's2' }, admin);
    assert.equal((await call('POST', '/api/auth/login', { email: 'bob@x.com', password: PASSWORD, portal: 'member' }))[1].user.mustAcceptRules, undefined);
    assert.ok((await call('GET', '/api/rules', null, admin))[1].rules.title.includes('Teachers'));
    assert.ok((await call('GET', '/api/rules?for=student', null, admin))[1].rules.title.includes('Students and Parents'));
    // only the principal sends the rules
    const bob = (await call('POST', '/api/auth/login', { email: 'bob@x.com', password: PASSWORD, portal: 'member' }))[1].token;
    assert.notEqual((await call('POST', '/api/students/s1/send-rules', {}, bob))[0], 200);
  });
});


describe('Attendance: each teacher marks the own subject', () => {
  let admin = '';
  let maths = '';
  let physics = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: STUDENTS } } }, admin);
    await api.call('POST', '/api/users', { name: 'Maths Sir', email: 'maths@x.com', password: PASSWORD, role: 'teacher', subject: 'Maths', batchIds: ['b1'] }, admin);
    await api.call('POST', '/api/users', { name: 'Physics Madam', email: 'phy@x.com', password: PASSWORD, role: 'teacher', subject: 'Physics', batchIds: ['b1'] }, admin);
    maths = await tokenOf(api, 'maths@x.com', 'member');
    physics = await tokenOf(api, 'phy@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const rec = (id: string, subject: string, batchId = 'b1') => ({ changes: { attendance: { upsert: [{ id, date: '2026-11-18', batchId, subject, records: { s1: 'present', s2: 'late' }, markedBy: 'x', updatedAt: '' }] } } });

  it('1 a teacher marks the own subject; the server writes the teacher on it', async () => {
    assert.equal((await call('PUT', '/api/institute', rec('a-m', 'Maths'), maths))[0], 200);
    assert.equal((await call('PUT', '/api/institute', rec('a-p', 'Physics'), physics))[0], 200);
    const all = (await call('GET', '/api/sync', null, admin))[1].institute.attendance;
    const m = all.find((a: any) => a.id === 'a-m');
    assert.deepEqual([m.subject, m.teacherName, m.markedBy], ['Maths', 'Maths Sir', 'Maths Sir']);
    assert.ok(m.teacherId);
  });

  it('2 a teacher cannot mark another subject, another batch, or the class of another teacher', async () => {
    assert.equal((await call('PUT', '/api/institute', rec('a-x', 'Physics'), maths))[0], 403); // not the subject of this teacher
    assert.equal((await call('PUT', '/api/institute', rec('a-y', ''), maths))[0], 200); // no subject written: the own subject of the teacher is put on it
    assert.equal((await call('GET', '/api/sync', null, admin))[1].institute.attendance.find((a: any) => a.id === 'a-y').subject, 'Maths');
    assert.equal((await call('PUT', '/api/institute', rec('a-z', 'Maths', 'b2'), maths))[0], 403); // not an own batch
    assert.equal((await call('PUT', '/api/institute', rec('a-m', 'Maths'), physics))[0], 403); // the record of the Maths teacher
  });

  it('3 each teacher sees the own marks only; the principal sees all of them (the history)', async () => {
    const mine = (await call('GET', '/api/sync', null, maths))[1].institute.attendance.map((a: any) => a.id).sort();
    assert.deepEqual(mine, ['a-m', 'a-y']);
    const all = (await call('GET', '/api/sync', null, admin))[1].institute.attendance.map((a: any) => a.id).sort();
    assert.deepEqual(all, ['a-m', 'a-p', 'a-y']);
  });

  it('4 the parent is told in which class the child was absent', async () => {
    await call('PUT', '/api/institute', { changes: { students: { upsert: [{ ...STUDENTS[0], parentEmail: 'dad@x.com' }] } } }, admin);
    const today = new Date().toISOString().slice(0, 10);
    const mail = captureMail();
    try {
      const body = { changes: { attendance: { upsert: [{ id: 'a-today', date: today, batchId: 'b1', subject: 'Maths', records: { s1: 'absent' }, markedBy: 'x', updatedAt: '' }] } } };
      assert.equal((await call('PUT', '/api/institute', body, maths))[0], 200);
      await new Promise((r) => setTimeout(r, 300));
      const told = mail.sent.filter((m) => m[0] === 'dad@x.com');
      assert.equal(told.length, 1);
      assert.ok(told[0][2].includes('Maths'));
    } finally {
      mail.stop();
    }
  });
});


describe('The fee receipt goes to the parent as a PDF', () => {
  let admin = '';
  let teacher = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    const kid = { ...STUDENTS[0], parentName: 'Alice Father', parentEmail: 'dad@x.com', totalFees: 5000, feePaid: 1000 };
    const tx = { id: 'tx1', receiptNo: 'REC-2026-0001', studentId: 's1', studentName: 'Alice', studentRollNo: '01', batchName: 'Batch A', amount: 1000, paymentMethod: 'UPI', date: '2026-11-18', installmentNo: 1, balanceAfter: 4000 };
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: [kid, STUDENTS[1]] }, transactions: { upsert: [tx, { ...tx, id: 'tx2', receiptNo: 'REC-2026-0002', studentId: 's2', status: 'cancelled' }] } } }, admin);
    await api.call('POST', '/api/users', { name: 'T', email: 't@x.com', password: PASSWORD, role: 'teacher', batchIds: ['b1'] }, admin);
    teacher = await tokenOf(api, 't@x.com', 'member');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 'x')]).toString('base64');

  it('1 the PDF is attached to the email to the parent', async () => {
    const mail = captureMail();
    try {
      const [status, data] = await call('POST', '/api/transactions/tx1/email-receipt', { pdf }, admin);
      assert.equal(status, 200);
      assert.equal(data.sent, true);
      const sent = mail.sent.filter((m) => m[0] === 'dad@x.com');
      assert.equal(sent.length, 1);
      assert.ok(sent[0][1].includes('REC-2026-0001'));
      const files = sent[0][5]!;
      assert.equal(files.length, 1);
      assert.equal(files[0].contentType, 'application/pdf');
      assert.equal(files[0].filename, 'Receipt-REC-2026-0001.pdf');
      assert.ok(files[0].content.subarray(0, 5).toString() === '%PDF-');
    } finally {
      mail.stop();
    }
  });

  it('2 only the principal, only a real PDF, only a receipt that is not cancelled; a parent with no email gets nothing', async () => {
    assert.notEqual((await call('POST', '/api/transactions/tx1/email-receipt', { pdf }, teacher))[0], 200);
    assert.equal((await call('POST', '/api/transactions/tx1/email-receipt', { pdf: Buffer.from('not a pdf at all, only some text here').toString('base64') }, admin))[0], 400);
    assert.equal((await call('POST', '/api/transactions/tx1/email-receipt', {}, admin))[0], 400);
    assert.equal((await call('POST', '/api/transactions/nobody/email-receipt', { pdf }, admin))[0], 404);
    assert.equal((await call('POST', '/api/transactions/tx2/email-receipt', { pdf }, admin))[0], 400); // cancelled
    await call('PUT', '/api/institute', { changes: { students: { upsert: [{ ...STUDENTS[0], parentEmail: '', totalFees: 5000, feePaid: 1000 }] } } }, admin);
    const [status, data] = await call('POST', '/api/transactions/tx1/email-receipt', { pdf }, admin);
    assert.equal(status, 200);
    assert.equal(data.sent, false);
    assert.equal(data.reason, 'no-email');
  });
});

describe('The attendance of the month: each parent gets only the record of the own child', () => {
  let admin = '';
  let parentA = '';
  let parentB = '';
  let parentC = '';
  const s = withServer(async (api) => {
    admin = (await api.call('POST', '/api/auth/setup', { name: 'P', email: 'p@x.com', password: PASSWORD }))[1].token;
    const kids = STUDENTS.map((st: any) => ({ ...st, parentEmail: `parent-of-${st.id}@x.com`, parentName: `Parent of ${st.name}` }));
    const days = ['2026-10-05', '2026-10-06'].map((date, i) => ({
      id: `att-${i}`, date, batchId: 'b1', records: { s1: 'present', s2: i === 0 ? 'absent' : 'present' },
    }));
    await api.call('PUT', '/api/institute', { changes: { batches: { upsert: BATCHES }, students: { upsert: kids }, attendance: { upsert: days } } }, admin);
    await api.call('POST', '/api/users', { name: 'Mrs Alice', email: 'pa@x.com', password: PASSWORD, role: 'student', studentId: 's1', isParent: true }, admin);
    await api.call('POST', '/api/users', { name: 'Mr Bob', email: 'pb@x.com', password: PASSWORD, role: 'student', studentId: 's2', isParent: true }, admin);
    await api.call('POST', '/api/users', { name: 'Mrs Carol', email: 'pc@x.com', password: PASSWORD, role: 'student', studentId: 's3', isParent: true }, admin); // another batch
    parentA = await tokenOf(api, 'pa@x.com', 'parent');
    parentB = await tokenOf(api, 'pb@x.com', 'parent');
    parentC = await tokenOf(api, 'pc@x.com', 'parent');
  });
  const call = (...a: Parameters<Api['call']>) => s.api.call(...a);
  const logs = async (token: string) => ((await call('GET', '/api/sync', null, token))[1].institute.notificationLogs as any[]).filter((l) => String(l.id).startsWith('log-attmonth-'));

  it('1 the email and the bell of a parent are about the own child only', async () => {
    const mail = captureMail();
    let out: any;
    try {
      out = (await call('POST', '/api/attendance/monthly-email', { month: '2026-10' }, admin))[1];
    } finally {
      mail.stop();
    }
    assert.equal(out.bell, 2);
    // the emails: each goes to the own parent, and says nothing about the other child
    const toA = mail.sent.filter((x) => x[0] === 'parent-of-s1@x.com');
    const toB = mail.sent.filter((x) => x[0] === 'parent-of-s2@x.com');
    assert.equal(toA.length, 1);
    assert.equal(toB.length, 1);
    assert.ok(!toA[0][2].includes('Bob') && !toA[0][2].includes('Carol'));
    assert.ok(!toB[0][2].includes('Alice') && !toB[0][2].includes('Carol'));
    assert.equal(mail.sent.length, 2); // nobody else got one
    // the bell: the parent of Alice reads only the line of Alice, the parent of Bob only that of Bob, another batch nothing
    assert.deepEqual((await logs(parentA)).map((l) => [l.studentId, l.studentName]), [['s1', 'Alice']]);
    assert.deepEqual((await logs(parentB)).map((l) => [l.studentId, l.studentName]), [['s2', 'Bob']]);
    assert.deepEqual(await logs(parentC), []);
    assert.ok(!(await logs(parentA))[0].content.includes('Bob'));
  });
});
