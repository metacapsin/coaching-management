// Ported from server_py/tests/test_api.py: several coachings in one database, managed by a Super Admin,
// and the emails the routes write (captured, never sent).

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import * as mailer from '../src/mailer.ts';
import { signDecision } from '../src/decisionLink.ts';
import { Store } from '../src/store.ts';
import { Api, PASSWORD, SEED, STUDENTS, captureMail, dropDb, makeApi, newDb, startMongo, stopMongo } from './helpers.ts';

before(startMongo);
after(stopMongo);

describe('Coachings', () => {
  let db: ReturnType<typeof newDb>;
  let api: Api;
  let sup = '';
  let adminA = '';
  let adminB = '';
  let orgA = '';
  let orgB = '';
  const call = (...a: Parameters<Api['call']>) => api.call(...a);

  before(async () => {
    db = newDb();
    api = await makeApi(db);
  });
  after(async () => {
    await api.close();
    await dropDb(db);
  });

  const login = (email: string, password = PASSWORD, portal = 'admin') => call('POST', '/api/auth/login', { email, password, portal });
  const loginTo = (email: string, orgId: string, password = PASSWORD) => call('POST', '/api/auth/login', { email, password, portal: 'admin', orgId });
  const coaching = (name: string, email: string) => ({ coachingName: name, city: 'Bijainagar', adminName: `${name} Admin`, email, phone: '+91 98000 11111', password: PASSWORD });
  const orgs = async () => (await call('GET', '/api/super/orgs', null, sup))[1].orgs as any[];
  const orgId = async (name: string) => (await orgs()).find((o) => o.name === name).id as string;

  it('01 super admin setup and limits', async () => {
    assert.equal((await call('GET', '/api/super/status'))[1].hasSuper, false);
    const [status, data] = await call('POST', '/api/super/setup', { name: 'Super', email: 'super@x.com', password: PASSWORD });
    assert.equal(status, 200);
    assert.equal(data.user.role, 'super');
    sup = data.token;
    assert.equal((await call('POST', '/api/super/setup', { name: 'Evil', email: 'e@x.com', password: PASSWORD }))[0], 409);
    // nobody can create a coaching principal through the first-run page, bypassing the approval
    assert.equal((await call('GET', '/api/auth/status'))[1].hasUsers, true);
    assert.equal((await call('POST', '/api/auth/setup', { name: 'Evil', email: 'e2@x.com', password: PASSWORD }))[0], 409);
    // one login page with two tabs: the super admin has its own, the principals use the other
    assert.equal((await login('super@x.com', PASSWORD, 'super'))[0], 200);
    const [s2, d2] = await login('super@x.com', PASSWORD, 'admin');
    assert.equal(s2, 403);
    assert.ok(d2.error.includes('Super Admin'));
    assert.equal((await call('GET', '/api/auth/status'))[1].hasSuper, true);
    // the super admin cannot open the data of a coaching
    assert.equal((await call('GET', '/api/sync', null, sup))[0], 403);
    for (const [method, url] of [['GET', '/api/backups'], ['GET', '/api/backup'], ['GET', '/api/audit'], ['POST', '/api/users'], ['PUT', '/api/institute']]) {
      assert.equal((await call(method, url, {}, sup))[0], 403, url);
    }
    assert.equal((await call('GET', '/api/auth/me', null, sup))[0], 200);
  });

  it('01b the Super Admin signs in in two steps: the password, then the code from the email', async () => {
    process.env.SUPER_OTP = 'on';
    try {
      const signIn = async () => {
        const mail = captureMail();
        try {
          const [status, data] = await call('POST', '/api/auth/login', { email: 'super@x.com', password: PASSWORD, portal: 'super' });
          return { status, data, mails: mail.sent };
        } finally {
          mail.stop();
        }
      };
      const codeOf = (mails: any[]) => (mails[0][2].match(/\b\d{6}\b/) || [''])[0];
      // a wrong password: no code at all
      const mailBad = captureMail();
      try {
        assert.equal((await call('POST', '/api/auth/login', { email: 'super@x.com', password: 'wrong-password', portal: 'super' }))[0], 401);
      } finally {
        mailBad.stop();
      }
      assert.equal(mailBad.sent.length, 0);
      // the right password: no session yet, the code goes to the email of the Super Admin
      let r = await signIn();
      assert.equal(r.status, 200);
      assert.equal(r.data.otpRequired, true);
      assert.equal(r.data.token, undefined);
      assert.ok(r.data.email.includes('*') && r.data.email.endsWith('@x.com'));
      assert.deepEqual(r.mails.map((x) => x[0]), ['super@x.com']);
      const code = codeOf(r.mails);
      assert.match(code, /^\d{6}$/);
      const verify = (c: string, email = 'super@x.com') => call('POST', '/api/auth/verify-login-code', { email, code: c, remember: true });
      // a wrong code and a code for another email do not open it
      assert.equal((await verify(code === '000000' ? '000001' : '000000'))[0], 400);
      assert.equal((await verify(code, 'a@x.com'))[0], 400);
      // the right code opens the session; the same code works only once
      const [vs, vd] = await verify(code);
      assert.equal(vs, 200);
      assert.equal(vd.user.role, 'super');
      assert.equal((await call('GET', '/api/auth/me', null, vd.token))[0], 200);
      assert.equal((await verify(code))[0], 400);
      // a new code is not sent again at once; five wrong tries kill a code
      r = await signIn();
      assert.equal((await call('POST', '/api/auth/resend-login-code', { email: 'super@x.com' }))[0], 429);
      const second = codeOf(r.mails);
      for (let i = 0; i < 5; i++) assert.equal((await verify(second === '111111' ? '222222' : '111111'))[0], 400);
      assert.equal((await verify(second))[0], 400, 'after five wrong tries the code is dead');
      // nobody can ask for a code without the password
      assert.equal((await call('POST', '/api/auth/resend-login-code', { email: 'super@x.com' }))[0], 400);
      // the Super Admin who is a principal's account (not super) is not asked for a code, and SUPER_OTP=off turns it off
      process.env.SUPER_OTP = 'off';
      assert.equal((await call('POST', '/api/auth/login', { email: 'super@x.com', password: PASSWORD, portal: 'super' }))[1].user.role, 'super');
    } finally {
      delete process.env.SUPER_OTP;
    }
  });

  it('02 a new coaching waits for approval', async () => {
    assert.equal((await call('POST', '/api/public/register-coaching', coaching('Alpha', 'a@x.com')))[0], 200);
    assert.equal((await call('POST', '/api/public/register-coaching', coaching('Dup', 'a@x.com')))[0], 409);
    const [status, data] = await login('a@x.com');
    assert.equal(status, 403);
    assert.ok(data.error.includes('super admin'));
    const alpha = (await orgs()).find((o) => o.name === 'Alpha');
    assert.equal(alpha.status, 'pending');
    assert.equal(alpha.admin.email, 'a@x.com');
    assert.equal((await call('POST', `/api/super/orgs/${alpha.id}/approve`, null, sup))[0], 200);
    const [s2, d2] = await login('a@x.com');
    assert.equal(s2, 200);
    adminA = d2.token;
    orgA = alpha.id;
    assert.equal((await call('GET', '/api/super/orgs', null, adminA))[0], 403); // a principal is not a super admin
    assert.equal((await call('GET', '/api/super/audit', null, adminA))[0], 403);
    const actions = (await call('GET', '/api/super/audit', null, sup))[1].entries.map((e: any) => e.action);
    assert.ok(actions.includes('coaching-approve'));
    assert.ok(actions.includes('coaching-requested'));
  });

  it('02b the principal is told about the decision', async () => {
    // approved: an email goes to the principal
    await call('POST', '/api/public/register-coaching', coaching('Mailco', 'mail@x.com'));
    const mail = captureMail();
    let status: number, data: any;
    try {
      [status, data] = await call('POST', `/api/super/orgs/${await orgId('Mailco')}/approve`, null, sup);
    } finally {
      mail.stop();
    }
    assert.deepEqual([status, data.notified], [200, 'sent']);
    const [to, subject, body, html] = mail.sent[mail.sent.length - 1];
    assert.ok(html!.includes('<html')); // a good looking version next to the plain text
    assert.equal(to, 'mail@x.com');
    assert.ok(subject.includes('approved'));
    assert.ok(body.includes('You can sign in now'));

    // rejected with a reason, and email is not set up: the same words come back to be sent on WhatsApp
    await call('POST', '/api/public/register-coaching', coaching('Nomail', 'no@x.com'));
    mailer.overrideSend(() => false);
    try {
      [status, data] = await call('POST', `/api/super/orgs/${await orgId('Nomail')}/reject`, { reason: 'Wrong city' }, sup);
    } finally {
      mailer.overrideSend(null);
    }
    assert.deepEqual([status, data.notified], [200, 'no-email']);
    assert.ok(data.message.includes('not approved'));
    assert.ok(data.message.includes('Reason: Wrong city'));
    assert.equal(data.phone, '+91 98000 11111');
    // the request is gone, so that email can register again
    assert.equal((await call('POST', '/api/public/register-coaching', coaching('Nomail', 'no@x.com')))[0], 200);
    await call('POST', `/api/super/orgs/${await orgId('Nomail')}/reject`, {}, sup);
    // the two coachings of this test are removed again, the next tests count on the coachings that were there
    await call('DELETE', `/api/super/orgs/${await orgId('Mailco')}`, { confirmName: 'Mailco', password: PASSWORD }, sup);
  });

  it('02b2 when the Super Admin deletes a coaching, its principal gets an email too (and so does every Super Admin)', async () => {
    await call('POST', '/api/public/register-coaching', coaching('Goneco', 'gone@x.com'));
    const id = await orgId('Goneco');
    await call('POST', `/api/super/orgs/${id}/approve`, null, sup);
    const mail = captureMail();
    let status: number, data: any;
    try {
      [status, data] = await call('DELETE', `/api/super/orgs/${id}`, { confirmName: 'Goneco', password: PASSWORD }, sup);
    } finally {
      mail.stop();
    }
    assert.deepEqual([status, data.notified], [200, 'sent']);
    const to = mail.sent.map((m) => m[0]);
    assert.ok(to.includes('gone@x.com'), 'the principal of the deleted coaching is told');
    const principalMail = mail.sent.find((m) => m[0] === 'gone@x.com') as any;
    assert.ok(principalMail[1].includes('Goneco was deleted'));
    assert.ok(mail.sent.some((m) => m[0] !== 'gone@x.com' && m[1].startsWith('Coaching deleted: Goneco')), 'the Super Admin is told too');
    assert.equal((await login('gone@x.com'))[0], 401);
  });

  it('02b3 the email of a new request has Approve and Reject buttons (a link only shows a page; the button decides; once)', async () => {
    api.limiters.register.entries.clear(); // (one address may only send so many sign-ups per hour)
    // a request without the city is refused (the form of the website does not let it go either)
    assert.equal((await call('POST', '/api/public/register-coaching', { ...coaching('Nocity', 'nocity@x.com'), city: '' }))[0], 400);
    const mail = captureMail();
    try {
      await call('POST', '/api/public/register-coaching', coaching('Linkco', 'link@x.com'));
      await call('POST', '/api/public/register-coaching', coaching('Linkno', 'linkno@x.com'));
    } finally {
      mail.stop();
    }
    const linksOf = (name: string) => {
      const m = mail.sent.find((x) => x[1] === `New coaching request: ${name}`) as any;
      assert.ok(m, 'the Super Admin gets the request by email');
      const path = (label: string) => {
        const url = new RegExp(label + ': (\\S+)').exec(m[2]);
        assert.ok(url, label + ' link in the email');
        const u = new URL((url as RegExpExecArray)[1]);
        return u.pathname + u.search; // (the page of the link is asked from the test server)
      };
      return { approve: path('Approve'), reject: path('Reject'), html: m[3] as string };
    };
    const link = linksOf('Linkco');
    assert.ok(link.approve.startsWith('/api/super/decision?t=') && link.reject.startsWith('/api/super/decision?t='));
    assert.ok(link.html.includes('Approve') && link.html.includes('Reject'));
    const token = (l: string) => decodeURIComponent(l.split('t=')[1]);
    const decide = (t: string, extra: any = {}) => call('POST', '/api/super/decision', { t, ...extra });
    // opening the link (a mail program may do it) shows a page and decides nothing
    const page = await api.raw(link.approve);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes('Approve this coaching?'));
    assert.equal((await orgs()).find((o) => o.name === 'Linkco').status, 'pending');
    // a changed or a foreign link does nothing
    assert.equal((await decide(token(link.approve).slice(0, -3) + 'abc'))[0], 400);
    assert.equal((await decide('nonsense'))[0], 400);
    assert.ok((await (await api.raw('/api/super/decision?t=nonsense')).text()).includes('does not work'));
    // the button approves: the principal can sign in and is told
    const told = captureMail();
    let result: [number, any];
    try {
      result = await decide(token(link.approve));
    } finally {
      told.stop();
    }
    assert.deepEqual([result[0], result[1].action, result[1].notified], [200, 'approve', 'sent']);
    assert.ok(told.sent.some((x) => x[0] === 'link@x.com' && x[1].includes('Linkco is approved')));
    assert.equal((await login('link@x.com'))[0], 200);
    // once only: the same link again (or the reject link of the same request) does nothing
    assert.equal((await decide(token(link.approve)))[0], 409);
    assert.equal((await decide(token(link.reject)))[0], 409);
    assert.ok((await (await api.raw(link.approve)).text()).includes('already decided'));
    // reject with a reason: the request is gone and the principal reads the reason
    const no = linksOf('Linkno');
    const told2 = captureMail();
    let res2: [number, any];
    try {
      res2 = await decide(token(no.reject), { reason: 'Wrong city' });
    } finally {
      told2.stop();
    }
    assert.deepEqual([res2[0], res2[1].action], [200, 'reject']);
    assert.ok(told2.sent.some((x) => x[0] === 'linkno@x.com' && x[2].includes('Wrong city')));
    assert.equal((await orgs()).some((o) => o.name === 'Linkno'), false);
    // an old link (more than 7 days) does not work
    const old = signDecision('whatever', 'approve', 'x', Date.now() - 8 * 24 * 60 * 60 * 1000);
    assert.equal((await decide(old))[0], 400);
    // the coaching of this test is removed again (the next tests count the coachings)
    await call('DELETE', `/api/super/orgs/${await orgId('Linkco')}`, { confirmName: 'Linkco', password: PASSWORD }, sup);
  });

  it('02c without an email service nothing is sent and nothing breaks', () => {
    mailer.setDelivery(null);
    try {
      assert.equal(mailer.configured(), false);
      assert.equal(mailer.send('a@b.com', 'hi', 'text'), false);
    } finally {
      mailer.setDelivery(() => true, 0);
    }
  });

  it('02d a forgotten password is set with the emailed code', async () => {
    const mail = captureMail();
    try {
      assert.equal((await call('POST', '/api/auth/forgot-password', { email: 'a@x.com' }))[0], 200);
      assert.equal((await call('POST', '/api/auth/forgot-password', { email: 'nobody@x.com' }))[0], 200); // the same answer, nobody can search emails
      assert.deepEqual(mail.sent.map((m) => m[0]), ['a@x.com']);
      let code = /Your code: (\d{6})/.exec(mail.sent[0][2])![1];
      const wrong = code !== '000000' ? '000000' : '111111';
      assert.equal((await call('POST', '/api/auth/reset-with-code', { email: 'a@x.com', code: wrong, password: 'NewPass#456' }))[0], 400);
      assert.equal((await call('POST', '/api/auth/reset-with-code', { email: 'a@x.com', code, password: 'short' }))[0], 400); // a weak password is refused
      assert.equal((await call('POST', '/api/auth/reset-with-code', { email: 'a@x.com', code, password: 'NewPass#456' }))[0], 200);
      assert.equal((await login('a@x.com'))[0], 401); // the old password is gone
      assert.equal((await call('POST', '/api/auth/login', { email: 'a@x.com', password: 'NewPass#456', remember: false, portal: 'admin' }))[0], 200);
      // a code works once
      assert.equal((await call('POST', '/api/auth/reset-with-code', { email: 'a@x.com', code, password: 'Other#7890' }))[0], 400);
      // put the password back for the tests that follow
      await call('POST', '/api/auth/forgot-password', { email: 'a@x.com' });
      code = /Your code: (\d{6})/.exec(mail.sent[mail.sent.length - 1][2])![1];
      assert.equal((await call('POST', '/api/auth/reset-with-code', { email: 'a@x.com', code, password: PASSWORD }))[0], 200);
    } finally {
      mail.stop();
    }
    const [status, data] = await login('a@x.com');
    assert.equal(status, 200);
    adminA = data.token; // the reset signed the old sessions out
  });

  it('02e a new request is told to the principal and the super admin', async () => {
    const mail = captureMail();
    try {
      assert.equal((await call('POST', '/api/public/register-coaching', coaching('Zeta', 'z@x.com')))[0], 200);
    } finally {
      mail.stop();
    }
    const to = mail.sent.map((m) => m[0]);
    assert.ok(to.includes('z@x.com'));
    assert.ok(to.includes('super@x.com'));
    const superMail = mail.sent.find((m) => m[0] === 'super@x.com')!;
    assert.ok(superMail[2].includes('z@x.com')); // who asked
    assert.ok(superMail[2].includes('Approve or Reject')); // what to do
    assert.ok(superMail[2].includes('http')); // where to go
    await call('POST', `/api/super/orgs/${await orgId('Zeta')}/reject`, {}, sup);
  });

  it('02f the people of a coaching get their emails', async () => {
    const mail = captureMail();
    try {
      // the principal adds a teacher: the teacher is told the email, the first password and where to sign in
      const added = await call('POST', '/api/users', { name: 'Tina Teacher', email: 'tina@x.com', password: 'Teach#12345', role: 'teacher', subject: 'Physics', batchIds: [] }, adminA);
      assert.equal(added[0], 200);
      // a teacher asks to join by the sign up form: the teacher and the principal are told
      const asked = await call('POST', '/api/auth/register-teacher', { orgId: orgA, name: 'Rita Teacher', email: 'rita@x.com', phone: '9876500077', password: 'Teach#12345', subject: 'Maths' });
      assert.equal(asked[0], 200);
    } finally {
      mail.stop();
    }
    const tina = mail.sent.find((m) => m[0] === 'tina@x.com')!;
    assert.ok(tina[1].includes('Your AcademiaOS account'));
    assert.ok(tina[2].includes('teacher'));
    assert.ok(tina[2].includes('Teach#12345')); // the first password the principal chose
    assert.ok(tina[2].includes('portal=member')); // the button opens the teacher / student form
    assert.ok(mail.sent.map((m) => m[0]).includes('rita@x.com')); // "we received your request"
    for (const m of mail.sent) assert.ok(m[2].includes('http'), m[1]); // every email has a link (and a button)
    assert.ok(mail.sent.map((m) => m[0]).includes('a@x.com')); // the principal: "a teacher asks to join"
    // the principal approves her: she is told
    const ritaId = (await call('GET', '/api/sync', null, adminA))[1].users.find((u: any) => u.email === 'rita@x.com').id;
    const mail2 = captureMail();
    try {
      assert.equal((await call('POST', `/api/users/${ritaId}/approve`, { batchIds: [] }, adminA))[0], 200);
    } finally {
      mail2.stop();
    }
    assert.deepEqual(mail2.sent.map((m) => m[0]), ['rita@x.com']);
    assert.ok(mail2.sent[0][1].includes('approved'));
    assert.ok(mail2.sent[0][2].includes('http')); // every email has a link
  });

  it('02g "Send to Parent" of Parent Broadcasts emails the message to the parent of each student (only the principal)', async () => {
    const base = { id: 'bs1', rollNo: '01', name: 'Cast Student', email: '', phone: '9811122233', parentName: 'Cast Parent', parentEmail: 'castparent@x.com', parentPhone: '9811100000', grade: 'Class 12', courseId: 'c1', batchId: 'b1', targetExam: 'JEE', dateOfAdmission: '2026-11-01', status: 'active', photoUrl: '/avatar.svg', address: '', totalFees: 50000, discount: 0, feePaid: 10000 };
    const noMail = { ...base, id: 'bs2', name: 'No Mail Student', parentEmail: '' };
    assert.equal((await call('PUT', '/api/institute', { changes: { students: { upsert: [base, noMail] } } }, adminA))[0], 200);
    const mail = captureMail();
    let result: any;
    try {
      const items = [
        { studentId: 'bs1', message: 'Dear Cast Parent, your ward was absent today.\nPlease call the office.' },
        { studentId: 'bs2', message: 'Dear Parent, hello.' },
        { studentId: 'nobody', message: 'Ignored: no such student.' }
      ];
      const [status, data] = await call('POST', '/api/broadcast/email', { title: 'Absent Alert', items }, adminA);
      assert.equal(status, 200);
      result = data;
    } finally {
      mail.stop();
    }
    assert.deepEqual([result.sent, result.noEmail], [1, 1]);
    assert.deepEqual(mail.sent.map((m) => m[0]), ['castparent@x.com']);
    assert.ok(mail.sent[0][1].includes('Absent Alert'), 'the subject has the title');
    assert.ok(mail.sent[0][2].includes('was absent today'), 'the message is in the email');
    assert.ok(mail.sent[0][2].includes('Please call the office'), 'the second line too');
    assert.ok(mail.sent[0][2].includes('http'), 'every email has a link');
    // nobody but the principal may send it, and an empty send is refused
    assert.equal((await call('POST', '/api/broadcast/email', { items: [] }, adminA))[0], 400);
    assert.equal((await call('POST', '/api/broadcast/email', { items: [{ studentId: 'bs1', message: 'x' }] }, null))[0], 401);
    await call('PUT', '/api/institute', { changes: { students: { remove: ['bs1', 'bs2'] } } }, adminA);
  });

  it('02h the office emails the parent a fee notice, with a Pay now button when the UPI id is written', async () => {
    const base = { id: 'fs1', rollNo: '01', name: 'Fee Student', email: '', phone: '9811122233', parentName: 'Fee Parent', parentEmail: 'feeparent@x.com', parentPhone: '9811100000', grade: 'Class 12', courseId: 'c1', batchId: 'b1', targetExam: 'JEE', dateOfAdmission: '2026-11-01', status: 'active', photoUrl: '/avatar.svg', address: '', totalFees: 50000, discount: 0, feePaid: 10000 };
    assert.equal((await call('PUT', '/api/institute', { changes: { students: { upsert: [base] } } }, adminA))[0], 200);
    let mail = captureMail();
    try {
      const [status, data] = await call('POST', '/api/fees/notice-email', { studentId: 'fs1' }, adminA);
      assert.deepEqual([status, data.notified], [200, 'sent']);
    } finally {
      mail.stop();
    }
    assert.deepEqual(mail.sent.map((m) => m[0]), ['feeparent@x.com']);
    assert.ok(mail.sent[0][2].includes('40,000'), 'the pending amount');
    assert.ok(!mail.sent[0][2].includes('/pay?'), 'no UPI id yet: no Pay now link');
    // the principal writes the UPI id: the email has the Pay now button
    assert.equal((await call('PUT', '/api/institute', { changes: { profile: { name: 'Alpha', currencySymbol: '₹', upiId: 'alpha@okbank' } } }, adminA))[0], 200);
    mail = captureMail();
    try {
      await call('POST', '/api/fees/notice-email', { studentId: 'fs1' }, adminA);
    } finally {
      mail.stop();
    }
    assert.ok(/\/pay\?pa=alpha%40okbank&pn=.*&am=40000/.test(mail.sent[0][2]), 'the Pay now link carries the UPI id and the amount');
    // a student without a parent email, a fully paid student, and a person who may not send it
    await call('PUT', '/api/institute', { changes: { students: { upsert: [{ ...base, id: 'fs2', parentEmail: '' }, { ...base, id: 'fs3', feePaid: 50000 }] } } }, adminA);
    assert.equal((await call('POST', '/api/fees/notice-email', { studentId: 'fs2' }, adminA))[1].notified, 'none');
    assert.equal((await call('POST', '/api/fees/notice-email', { studentId: 'fs3' }, adminA))[0], 400);
    assert.equal((await call('POST', '/api/fees/notice-email', { studentId: 'fs1' }, null))[0], 401);
    // the test leaves the coaching as it found it (the next tests count its students)
    await call('PUT', '/api/institute', { changes: { students: { remove: ['fs1', 'fs2', 'fs3'] } } }, adminA);
  });

  it('02i the parents of a batch are emailed about a test that is coming', async () => {
    const kid = (id: string, parentEmail: string) => ({ id, rollNo: id, name: 'Kid ' + id, email: '', phone: '9811122233', parentName: 'Parent ' + id, parentEmail, parentPhone: '9811100000', grade: 'Class 12', courseId: 'c1', batchId: 'bx', targetExam: 'JEE', dateOfAdmission: '2026-11-01', status: 'active', photoUrl: '/avatar.svg', address: '', totalFees: 1000, discount: 0, feePaid: 0 });
    const exam = { id: 'ex9', code: 'EX9', title: 'Unit Test 9', batchId: 'bx', batchName: 'Batch X', subject: 'Physics', date: '2026-12-01', maxMarks: 100, passMarks: 35, status: 'scheduled', syllabusTopics: ['Motion', 'Force'], results: {} };
    await call('PUT', '/api/institute', { changes: { students: { upsert: [kid('k1', 'k1parent@x.com'), kid('k2', '')] }, exams: { upsert: [exam] } } }, adminA);
    const mail = captureMail();
    let data: any;
    try {
      data = (await call('POST', '/api/exams/notice-email', { examId: 'ex9' }, adminA))[1];
    } finally {
      mail.stop();
    }
    assert.deepEqual([data.sent, data.noEmail], [1, 1]);
    assert.deepEqual(mail.sent.map((m) => m[0]), ['k1parent@x.com']);
    assert.ok(mail.sent[0][2].includes('Unit Test 9') && mail.sent[0][2].includes('Motion, Force') && mail.sent[0][2].includes('2026-12-01'));
    assert.ok(mail.sent[0][2].includes('/parent'), 'the button opens the Parent sign in');
    assert.equal((await call('POST', '/api/exams/notice-email', { examId: 'nope' }, adminA))[0], 404);
    assert.equal((await call('POST', '/api/exams/notice-email', { examId: 'ex9' }, null))[0], 401);
    await call('PUT', '/api/institute', { changes: { students: { remove: ['k1', 'k2'] }, exams: { remove: ['ex9'] } } }, adminA);
  });

  it('02i2 a test notice and a notice of the Notice Board reach the students, the parents and the teachers (the principal and the teacher can send)', async () => {
    const kid = (id: string, email: string, parentEmail: string) => ({ id, rollNo: id, name: 'Kid ' + id, email, phone: '9811122233', parentName: 'Parent ' + id, parentEmail, parentPhone: '9811100000', grade: 'Class 12', courseId: 'c1', batchId: 'bx', targetExam: 'JEE', dateOfAdmission: '2026-11-01', status: 'active', photoUrl: '/avatar.svg', address: '', totalFees: 1000, discount: 0, feePaid: 0 });
    const exam = (id: string, subject: string, batchId = 'bx') => ({ id, code: id, title: 'Test ' + id, batchId, batchName: 'Batch X', subject, date: '2026-12-01', maxMarks: 100, passMarks: 35, status: 'scheduled', syllabusTopics: ['Motion'], results: {} });
    await call('PUT', '/api/institute', { changes: { students: { upsert: [kid('n1', 'n1s@x.com', 'n1p@x.com'), kid('n2', '', '')] }, exams: { upsert: [exam('exp', 'Physics'), exam('exm', 'Maths'), exam('exo', 'Physics', 'other')] } } }, adminA);
    const tinaId = (await call('GET', '/api/sync', null, adminA))[1].users.find((u: any) => u.email === 'tina@x.com').id;
    assert.equal((await call('PUT', `/api/users/${tinaId}/batches`, { batchIds: ['bx'] }, adminA))[0], 200);
    const [ls, ld] = await call('POST', '/api/auth/login', { email: 'tina@x.com', password: 'Teach#12345', portal: 'member' });
    assert.equal(ls, 200);
    const tina = ld.token;
    const to = (m: any[]) => m.map((x) => x[0]).sort();
    const send = async (examId: string, token: string) => {
      const mail = captureMail();
      try {
        const [status, data] = await call('POST', '/api/exams/notice-email', { examId }, token);
        return { status, data, to: to(mail.sent) };
      } finally {
        mail.stop();
      }
    };
    // the teacher sends the test of the own subject: the student and the parent (not himself)
    let r = await send('exp', tina);
    assert.equal(r.status, 200);
    assert.deepEqual(r.to, ['n1p@x.com', 'n1s@x.com']);
    assert.equal(r.data.noEmail, 1); // Kid n2: nobody has an email
    // the principal sends it: the same, and the teacher of the batch too (not the principal)
    r = await send('exp', adminA);
    assert.deepEqual(r.to, ['n1p@x.com', 'n1s@x.com', 'tina@x.com']);
    // a teacher cannot send the test of another subject or of a batch that is not his
    assert.equal((await send('exm', tina)).status, 403);
    assert.equal((await send('exo', tina)).status, 403);
    // a notice of the Notice Board: everybody gets it once; saving it again does not mail again
    const notice = (id: string, audience: string, extra: any = {}) => ({ id, title: 'Holiday ' + id, body: 'The coaching is closed on Monday.', audience, date: '2026-11-12', ...extra });
    const put = async (changes: any, token: string) => {
      const mail = captureMail();
      try {
        const [status] = await call('PUT', '/api/institute', { changes }, token);
        return { status, to: to(mail.sent) };
      } finally {
        mail.stop();
      }
    };
    r = (await put({ announcements: { upsert: [notice('na1', 'all')] } }, adminA)) as any;
    assert.equal(r.status, 200);
    assert.deepEqual(r.to.filter((x: string) => ['n1p@x.com', 'n1s@x.com', 'tina@x.com', 'a@x.com'].includes(x)), ['n1p@x.com', 'n1s@x.com', 'tina@x.com']);
    assert.deepEqual((await put({ announcements: { upsert: [notice('na1', 'all', { body: 'Changed' })] } }, adminA)).to, []);
    assert.deepEqual((await put({ announcements: { upsert: [notice('na2', 'teachers')] } }, adminA)).to.filter((x: string) => ['n1p@x.com', 'n1s@x.com', 'tina@x.com'].includes(x)), ['tina@x.com']);
    // a teacher posts a notice to the own batch: the students and the parents (not himself, not the other teachers' batches)
    assert.deepEqual((await put({ announcements: { upsert: [notice('na3', 'batch', { batchId: 'bx', batchName: 'Batch X' })] } }, tina)).to, ['n1p@x.com', 'n1s@x.com']);
    await call('PUT', '/api/institute', { changes: { students: { remove: ['n1', 'n2'] }, exams: { remove: ['exp', 'exm', 'exo'] }, announcements: { remove: ['na1', 'na2', 'na3'] } } }, adminA);
    await call('PUT', `/api/users/${tinaId}/batches`, { batchIds: [] }, adminA);
  });

  it('02i3 homework notice: the students, the parents and the batch teachers get it (the principal, or the teacher of the subject)', async () => {
    const kid = { id: 'h1', rollNo: 'h1', name: 'Kid h1', email: 'h1s@x.com', phone: '9811122233', parentName: 'Parent h1', parentEmail: 'h1p@x.com', parentPhone: '9811100000', grade: 'Class 12', courseId: 'c1', batchId: 'bh', targetExam: 'JEE', dateOfAdmission: '2026-11-01', status: 'active', photoUrl: '/avatar.svg', address: '', totalFees: 1000, discount: 0, feePaid: 0 };
    const work = (id: string, subject: string, batchId = 'bh') => ({ id, title: 'Chapter ' + id, description: 'Solve the sums.', type: 'homework', batchId, batchName: 'Batch H', subject, dueDate: '2026-12-05', confirmed: true, createdAt: '2026-11-12T10:00:00Z', authorId: 'x', authorName: 'x' });
    await call('PUT', '/api/institute', { changes: { students: { upsert: [kid] }, materials: { upsert: [work('hwp', 'Physics'), work('hwm', 'Maths'), work('hwo', 'Physics', 'other')] } } }, adminA);
    const tinaId = (await call('GET', '/api/sync', null, adminA))[1].users.find((u: any) => u.email === 'tina@x.com').id;
    await call('PUT', `/api/users/${tinaId}/batches`, { batchIds: ['bh'] }, adminA);
    const tina = (await call('POST', '/api/auth/login', { email: 'tina@x.com', password: 'Teach#12345', portal: 'member' }))[1].token;
    const send = async (id: string, token: string | null) => {
      const mail = captureMail();
      try {
        const [status, data] = await call('POST', '/api/homework/notice-email', { materialId: id }, token);
        return { status, data, mails: mail.sent };
      } finally {
        mail.stop();
      }
    };
    let r = await send('hwp', adminA);
    assert.equal(r.status, 200);
    assert.deepEqual(r.mails.map((x) => x[0]).sort(), ['h1p@x.com', 'h1s@x.com', 'tina@x.com']);
    assert.ok(r.mails[0][1].startsWith('Homework notice: Chapter hwp (Physics)'), 'the subject says what it is');
    assert.ok(r.mails[0][2].includes('only to tell you'), 'only to read');
    r = await send('hwp', tina);
    assert.deepEqual(r.mails.map((x) => x[0]).sort(), ['h1p@x.com', 'h1s@x.com']); // not himself
    assert.equal((await send('hwm', tina)).status, 403); // another subject
    assert.equal((await send('hwo', tina)).status, 403); // not his batch
    assert.equal((await send('nope', adminA)).status, 404);
    assert.equal((await send('hwp', null)).status, 401);
    await call('PUT', '/api/institute', { changes: { students: { remove: ['h1'] }, materials: { remove: ['hwp', 'hwm', 'hwo'] } } }, adminA);
    await call('PUT', `/api/users/${tinaId}/batches`, { batchIds: [] }, adminA);
  });

  it('02i4 a new homework goes by email at once (the parent too); an edit does not; a homework that waits for its teacher goes when it is confirmed', async () => {
    const kid = { id: 'h2', rollNo: 'h2', name: 'Kid h2', email: 'h2s@x.com', phone: '9811122234', parentName: 'Parent h2', parentEmail: 'h2p@x.com', parentPhone: '9811100001', grade: 'Class 12', courseId: 'c1', batchId: 'bh', targetExam: 'JEE', dateOfAdmission: '2026-11-01', status: 'active', photoUrl: '/avatar.svg', address: '', totalFees: 1000, discount: 0, feePaid: 0 };
    const work = (extra: any = {}) => ({ id: 'hwa', title: 'Auto homework', description: 'Do it.', type: 'homework', batchId: 'bh', batchName: 'Batch H', subject: 'Physics', dueDate: '2026-12-05', confirmed: true, createdAt: '2026-11-12T10:00:00Z', authorId: 'x', authorName: 'x', ...extra });
    const put = async (changes: any) => {
      const mail = captureMail();
      try {
        const [status] = await call('PUT', '/api/institute', { changes }, adminA);
        return { status, to: mail.sent.map((x) => x[0]).filter((t) => t.startsWith('h2')).sort(), subjects: mail.sent.map((x) => x[1]) };
      } finally {
        mail.stop();
      }
    };
    await call('PUT', '/api/institute', { changes: { students: { upsert: [kid] } } }, adminA);
    let r = await put({ materials: { upsert: [work()] } });
    assert.deepEqual([r.status, r.to], [200, ['h2p@x.com', 'h2s@x.com']]);
    assert.ok(r.subjects.some((x) => x.startsWith('Homework notice: Auto homework')));
    assert.deepEqual((await put({ materials: { upsert: [work({ description: 'Changed' })] } })).to, []); // an edit does not send again
    await call('PUT', '/api/institute', { changes: { materials: { remove: ['hwa'] } } }, adminA);
    assert.deepEqual((await put({ materials: { upsert: [work({ confirmed: false })] } })).to, []); // waits for the teacher
    assert.deepEqual((await put({ materials: { upsert: [work({ confirmed: true })] } })).to, ['h2p@x.com', 'h2s@x.com']); // confirmed: goes now
    await call('PUT', '/api/institute', { changes: { students: { remove: ['h2'] }, materials: { remove: ['hwa'] } } }, adminA);
  });

  it('02i4 the result of a test and the attendance of a month go to the parent by email', async () => {
    const kid = (id: string, parentEmail: string) => ({ id, rollNo: id, name: 'Kid ' + id, email: '', phone: '9811122233', parentName: 'Parent ' + id, parentEmail, parentPhone: '9811100000', grade: 'Class 12', courseId: 'c1', batchId: 'br', targetExam: 'JEE', dateOfAdmission: '2026-11-01', status: 'active', photoUrl: '/avatar.svg', address: '', totalFees: 1000, discount: 0, feePaid: 0 });
    const exam = (id: string, extra: any = {}) => ({ id, code: id, title: 'Test ' + id, batchId: 'br', batchName: 'Batch R', subject: 'Physics', date: '2026-10-05', maxMarks: 100, passMarks: 35, status: 'published', syllabusTopics: [], results: { r1: { marksObtained: 80 }, r2: { marksObtained: 0, absent: true }, r3: { marksObtained: 10 } }, ...extra });
    const att = (month: string, status: string[]) => ({ id: `att-${month}`, date: `${month}-10`, batchId: 'br', records: { r1: status[0], r2: status[1] }, markedBy: 'x', updatedAt: `${month}-10T10:00:00` });
    await call('PUT', '/api/institute', { changes: { students: { upsert: [kid('r1', 'r1p@x.com'), kid('r2', 'r2p@x.com'), kid('r3', '')] }, exams: { upsert: [exam('rx1'), exam('rx2', { teacherId: 'another' }), exam('rx3', { results: {} })] }, attendance: { upsert: [att('2026-10', ['present', 'late']), att('2026-09', ['present', 'absent'])] } } }, adminA);
    const tinaId = (await call('GET', '/api/sync', null, adminA))[1].users.find((u: any) => u.email === 'tina@x.com').id;
    await call('PUT', `/api/users/${tinaId}/batches`, { batchIds: ['br'] }, adminA);
    const tina = (await call('POST', '/api/auth/login', { email: 'tina@x.com', password: 'Teach#12345', portal: 'member' }))[1].token;
    const result = async (examId: string, token: string) => {
      const mail = captureMail();
      try {
        const [status, data] = await call('POST', '/api/exams/result-email', { examId }, token);
        return { status, data, mails: mail.sent };
      } finally {
        mail.stop();
      }
    };
    // the teacher of the test sends the result: only the parents (not the student, not a teacher), each with the own child
    let r = await result('rx1', tina);
    assert.equal(r.status, 200);
    assert.deepEqual(r.mails.map((x) => x[0]).sort(), ['r1p@x.com', 'r2p@x.com']);
    assert.equal(r.data.noEmail, 1); // Kid r3: no parent email
    const first = r.mails.find((x) => x[0] === 'r1p@x.com')!;
    assert.ok(first[1].includes('80/100') && first[2].includes('Pass') && first[2].includes('Kid r1'));
    assert.ok(r.mails.find((x) => x[0] === 'r2p@x.com')![2].includes('Absent'));
    // the principal can send it too; a teacher that does not take the test, and a test without marks, cannot
    assert.equal((await result('rx1', adminA)).status, 200);
    assert.equal((await result('rx2', tina)).status, 403);
    assert.equal((await result('rx3', adminA)).status, 400);
    assert.equal((await result('nope', adminA)).status, 404);
    // the attendance of a month: the principal sends it, each parent once; a teacher cannot
    const month = async (m: string, token: string) => {
      const mail = captureMail();
      try {
        const [status, data] = await call('POST', '/api/attendance/monthly-email', { month: m }, token);
        return { status, data, mails: mail.sent };
      } finally {
        mail.stop();
      }
    };
    assert.equal((await month('2026-10', tina)).status, 403);
    assert.equal((await month('bad', adminA)).status, 400);
    let a = await month('2026-10', adminA);
    assert.deepEqual([a.status, a.data.sent, a.data.noEmail], [200, 2, 0]); // (Kid r3 has no marks of attendance in the month)
    assert.deepEqual(a.mails.map((x) => x[0]).sort(), ['r1p@x.com', 'r2p@x.com']);
    assert.ok(a.mails.find((x) => x[0] === 'r1p@x.com')![1].includes('100%'), 'present + late = 100%');
    assert.ok(a.mails.find((x) => x[0] === 'r2p@x.com')![2].includes('October 2026'));
    a = await month('2026-10', adminA);
    assert.deepEqual([a.data.sent, a.data.already], [0, 2]); // the second time nobody gets it again
    // at the start of a new month the server does it by itself for the last month, once
    const { monthlyAttendanceIfDue } = await import('../src/scheduler.ts');
    const capture = captureMail();
    try {
      await monthlyAttendanceIfDue(api.root, orgA, new Date(2026, 9, 15)); // October: the last month is September
      const sentNow = capture.sent.map((x) => x[0]).sort();
      assert.deepEqual(sentNow, ['r1p@x.com', 'r2p@x.com']);
      assert.ok(capture.sent.find((x) => x[0] === 'r2p@x.com')![2].includes('September 2026: 0%'), 'September: the student was absent = 0%');
      await monthlyAttendanceIfDue(api.root, orgA, new Date(2026, 9, 20));
      assert.equal(capture.sent.length, 2); // the second check in the same month sends nothing
    } finally {
      capture.stop();
    }
    await call('PUT', '/api/institute', { changes: { students: { remove: ['r1', 'r2', 'r3'] }, exams: { remove: ['rx1', 'rx2', 'rx3'] }, attendance: { remove: ['att-2026-10', 'att-2026-09'] } } }, adminA);
    await call('PUT', `/api/users/${tinaId}/batches`, { batchIds: [] }, adminA);
  });

  it('02j the parent is emailed when the child is marked absent, once for each day', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const kid = { id: 'ab1', rollNo: 'ab1', name: 'Absent Kid', email: '', phone: '9811122233', parentName: 'Absent Parent', parentEmail: 'abparent@x.com', parentPhone: '9811100000', grade: 'Class 12', courseId: 'c1', batchId: 'bq', targetExam: 'JEE', dateOfAdmission: '2026-11-01', status: 'active', photoUrl: '/avatar.svg', address: '', totalFees: 1000, discount: 0, feePaid: 0 };
    await call('PUT', '/api/institute', { changes: { students: { upsert: [kid] } } }, adminA);
    const roll = (status: string) => ({ changes: { attendance: { upsert: [{ id: 'att-bq-today', date: today, batchId: 'bq', records: { ab1: status }, markedBy: 'x', updatedAt: today + 'T10:00:00' }] } } });
    let mail = captureMail();
    try {
      await call('PUT', '/api/institute', roll('present'), adminA);
      await call('PUT', '/api/institute', roll('absent'), adminA);
    } finally {
      mail.stop();
    }
    assert.deepEqual(mail.sent.map((m) => m[0]), ['abparent@x.com']);
    assert.ok(mail.sent[0][2].includes('Absent Kid') && mail.sent[0][2].includes(today) && mail.sent[0][2].includes('/parent'));
    mail = captureMail();
    try {
      await call('PUT', '/api/institute', roll('present'), adminA);
      await call('PUT', '/api/institute', roll('absent'), adminA); // absent again the same day: not mailed again
    } finally {
      mail.stop();
    }
    assert.equal(mail.sent.length, 0);
    // late: the parent (only the parent) is told too, once for each day
    mail = captureMail();
    try {
      await call('PUT', '/api/institute', roll('late'), adminA);
      await call('PUT', '/api/institute', roll('present'), adminA);
      await call('PUT', '/api/institute', roll('late'), adminA);
    } finally {
      mail.stop();
    }
    assert.deepEqual(mail.sent.map((m) => m[0]), ['abparent@x.com']);
    assert.ok(mail.sent[0][1].includes('late') && mail.sent[0][2].includes('came late'));
    await call('PUT', '/api/institute', { changes: { students: { remove: ['ab1'] }, attendance: { remove: ['att-bq-today'] } } }, adminA);
  });

  it('02g a coaching added by the super admin tells its principal', async () => {
    const mail = captureMail();
    let status: number, data: any;
    try {
      [status, data] = await call('POST', '/api/super/orgs', { coachingName: 'Eta', city: 'Kota', adminName: 'Eta Admin', email: 'eta@x.com', phone: '+91 98000 11111', password: PASSWORD }, sup);
    } finally {
      mail.stop();
    }
    assert.deepEqual([status, data.notified], [200, 'sent']);
    assert.deepEqual(mail.sent.map((m) => m[0]), ['eta@x.com']);
    assert.ok(mail.sent[0][1].includes('added'));
    assert.ok(mail.sent[0][2].includes('http'));
    await call('POST', `/api/super/orgs/${data.org.id}/reject`, {}, sup);
  });

  it('03 an added coaching waits for the approval', async () => {
    // "Add coaching" only sends a request: nobody can sign in before the Approve
    const [status, data] = await call('POST', '/api/super/orgs', coaching('Beta', 'b@x.com'), sup);
    assert.deepEqual([status, data.org.status], [200, 'pending']);
    orgB = data.org.id;
    const [s2, err] = await login('b@x.com');
    assert.equal(s2, 403);
    assert.ok(err.error.includes('approval'));
    assert.equal((await call('POST', '/api/super/orgs', coaching('Beta2', 'b@x.com'), sup))[0], 409);
    // a principal cannot approve anything, only the Super Admin can
    assert.equal((await call('POST', `/api/super/orgs/${orgB}/approve`, {}, adminA))[0], 403);
    assert.equal((await call('POST', `/api/super/orgs/${orgB}/approve`, {}, sup))[0], 200);
    const [s3, d3] = await login('b@x.com');
    assert.equal(s3, 200);
    adminB = d3.token;
    // a request that is turned down is gone
    const [, waiting] = await call('POST', '/api/super/orgs', coaching('Waiting Co', 'w@x.com'), sup);
    assert.equal((await call('POST', `/api/super/orgs/${waiting.org.id}/reject`, {}, sup))[0], 200);
    assert.equal((await login('w@x.com'))[0], 401);
  });

  it('03b subscription of a coaching', async () => {
    // monthly fee, payments and the paid-until date (money between the platform and a coaching)
    const org = orgB;
    const [status, data] = await call('PUT', `/api/super/orgs/${org}`, { name: 'Beta', city: 'Bijainagar', monthlyFee: 1500 }, sup);
    assert.deepEqual([status, data.org.monthlyFee, data.org.subscription], [200, 1500, 'due']);
    assert.equal((await call('PUT', `/api/super/orgs/${org}`, { name: 'Beta', monthlyFee: -5 }, sup))[0], 400);
    assert.equal((await call('POST', `/api/super/orgs/${org}/payments`, { amount: 0 }, sup))[0], 400);
    const [s2, d2] = await call('POST', `/api/super/orgs/${org}/payments`, { amount: 3000, months: 2 }, sup);
    assert.deepEqual([s2, d2.org.subscription], [200, 'paid']);
    const first = d2.org.paidUntil;
    // paying again before the date adds on top of what is paid
    const d3 = (await call('POST', `/api/super/orgs/${org}/payments`, { amount: 1500, months: 1 }, sup))[1];
    assert.ok(d3.org.paidUntil > first);
    assert.equal(d3.org.payments.length, 2);
    const listing = (await call('GET', '/api/super/orgs', null, sup))[1];
    assert.equal(listing.income.total, 4500);
    assert.equal(listing.income.thisMonth, 4500);
    // only the Super Admin deals with this money
    assert.equal((await call('POST', `/api/super/orgs/${org}/payments`, { amount: 10 }, adminB))[0], 403);
  });

  it('04 no coaching sees the data of another', async () => {
    const seed = Object.fromEntries(Object.entries(SEED).filter(([k]) => k !== 'profile'));
    assert.equal((await call('PUT', '/api/institute', { changes: seed }, adminA))[0], 200);
    const mine = (await call('GET', '/api/sync', null, adminA))[1];
    assert.equal(mine.institute.students.length, 3);
    const other = (await call('GET', '/api/sync', null, adminB))[1];
    assert.deepEqual(other.institute.students ?? [], []);
    assert.deepEqual(new Set(other.users.map((u: any) => u.email)), new Set(['b@x.com'])); // only its own accounts
    // the same record ids in two coachings do not clash
    assert.equal((await call('PUT', '/api/institute', { changes: { students: { upsert: [{ ...STUDENTS[0], name: 'Zed' }] } } }, adminB))[0], 200);
    const names = Object.fromEntries((await call('GET', '/api/sync', null, adminA))[1].institute.students.map((x: any) => [x.id, x.name]));
    assert.equal(names.s1, 'Alice');
    // an account of another coaching cannot be reached by its id
    const usersA = (await call('GET', '/api/sync', null, adminA))[1].users;
    const uidA = usersA.find((u: any) => u.email === 'a@x.com').id;
    assert.equal((await call('POST', `/api/users/${uidA}/reset-password`, { newPassword: 'Hacked12345' }, adminB))[0], 404);
    assert.equal((await call('DELETE', `/api/users/${uidA}`, null, adminB))[0], 404);
    assert.equal((await login('a@x.com'))[0], 200);
    // backups and activity logs are separate too
    assert.equal((await call('POST', '/api/backups', { label: 'x' }, adminA))[0], 200);
    assert.deepEqual((await call('GET', '/api/backups', null, adminB))[1].backups, []);
    assert.ok(!(await call('GET', '/api/audit', null, adminB))[1].entries.some((e: any) => e.detail.includes('Alice')));
  });

  it('05 students sign up to the chosen coaching', async () => {
    const reg = { rollNo: '01', phone: '+91 98000 00001', email: 'alice@x.com', password: PASSWORD };
    assert.equal((await call('POST', '/api/auth/register-student', reg))[0], 400); // two coachings: choose one
    const coachings = (await call('GET', '/api/public/coachings'))[1].coachings;
    assert.deepEqual(new Set(coachings.map((c: any) => c.name)), new Set(['Alpha', 'Beta']));
    // the website list: the name, the principal's name and the contact number (and nothing private)
    for (const c of coachings) assert.ok(typeof c.principalName === 'string' && typeof c.phone === 'string' && typeof c.email === 'string');
    const rulesOfA = (await call('GET', `/api/public/rules/${orgA}`))[1]; // anybody can read the rules of a coaching
    assert.equal(rulesOfA.coaching, 'Alpha');
    assert.ok(rulesOfA.rules.sections.length > 0);
    assert.equal((await call('GET', '/api/public/rules/nope'))[0], 404);
    // roll 01 with that phone is Alice of Alpha; Beta has another student with roll 01 and a different phone
    assert.equal((await call('POST', '/api/auth/register-student', { ...reg, orgId: orgB, phone: '+91 90000 99999' }))[0], 400);
    const [status, data] = await call('POST', '/api/auth/register-student', { ...reg, orgId: orgA });
    assert.equal(status, 200);
    assert.equal(data.user.orgId, orgA);
    const me = (await call('GET', '/api/sync', null, data.token))[1];
    assert.equal(me.institute.students[0].name, 'Alice');
  });

  it('05b a coaching card lets in only its own principal', async () => {
    // signing in from the card of Alpha: Alpha's principal enters, Beta's principal does not
    assert.equal((await loginTo('a@x.com', orgA))[0], 200);
    const [status, data] = await loginTo('b@x.com', orgA);
    assert.deepEqual([status, data.error], [401, 'Incorrect email or password.']);
    assert.equal((await loginTo('a@x.com', orgB))[0], 401);
    assert.equal((await loginTo('super@x.com', orgA))[0], 401); // the super admin needs the principal's login too
    assert.equal((await loginTo('a@x.com', 'no-such-coaching'))[0], 401);
  });

  it('05c the logo of a coaching shows on its card for the super admin (also a big one), and nothing else of the profile', async () => {
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const BIG = 'data:image/png;base64,' + Buffer.alloc(900_000, 7).toString('base64'); // a 900 KB logo is no problem
    const alpha = async () => (await orgs()).find((o) => o.name === 'Alpha');
    const setLogo = (logo?: string) => call('PUT', '/api/institute', { changes: { profile: { name: 'Alpha', ...(logo ? { logo } : {}), upiId: 'secret@upi', address: 'private road' } } }, adminA);
    assert.equal((await alpha()).logoUrl, ''); // no logo yet: the card shows the first letter
    assert.equal((await setLogo(PNG))[0], 200);
    const seen = await alpha();
    assert.match(seen.logoUrl, /^\/api\/logo\/.+\/[0-9a-f]{16}$/);
    assert.ok(!JSON.stringify(seen).includes('secret@upi') && !JSON.stringify(seen).includes('private road') && !JSON.stringify(seen).includes('base64')); // not the profile, not the picture itself
    // the address gives the picture (without signing in: it is the public face of the coaching)
    const picture = await api.raw(seen.logoUrl);
    assert.equal(picture.status, 200);
    assert.equal(picture.headers.get('content-type'), 'image/png');
    assert.match(picture.headers.get('cache-control') ?? '', /immutable/);
    assert.equal((await api.raw(seen.logoUrl.replace(/[0-9a-f]{16}$/, '0000000000000000'))).status, 404); // a wrong token
    // a big logo works too
    assert.equal((await setLogo(BIG))[0], 200);
    const big = await alpha();
    assert.notEqual(big.logoUrl, seen.logoUrl); // a new picture, a new address
    assert.equal((await api.raw(big.logoUrl)).status, 200);
    assert.equal((await api.raw(seen.logoUrl)).status, 404); // the old address does not work any more
    // a profile that was saved BEFORE the token existed (no token next to it): the list makes it once, and keeps it
    assert.equal((await setLogo(PNG))[0], 200);
    const alphaId = (await alpha()).id;
    const store = api.root.forOrg(alphaId);
    const before = await store.meta.findOne({ _id: 'profile' });
    assert.equal(String(before.logoToken).length, 16);
    await store.meta.replaceOne({ _id: 'profile' }, { _id: 'profile', value: before.value }); // as an old profile: no token
    assert.match((await alpha()).logoUrl, /^\/api\/logo\//);
    assert.equal((await store.meta.findOne({ _id: 'profile' })).logoToken, before.logoToken);
    // any size: a 5 MB logo (an old one, never made smaller) is shown too; the card scales it down
    assert.equal((await setLogo('data:image/jpeg;base64,' + Buffer.alloc(5_000_000, 3).toString('base64')))[0], 200);
    const huge = await alpha();
    assert.ok(huge.logoUrl);
    const hugeFile = await api.raw(huge.logoUrl);
    assert.equal(hugeFile.status, 200);
    assert.equal(hugeFile.headers.get('content-type'), 'image/jpeg');
    // an SVG logo is shown, with a header that forbids scripts
    assert.equal((await setLogo('data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>').toString('base64')))[0], 200);
    const svg = await api.raw((await alpha()).logoUrl);
    assert.equal(svg.headers.get('content-type'), 'image/svg+xml');
    assert.match(svg.headers.get('content-security-policy') ?? '', /sandbox/);
    // not a picture (a script, a page): nothing is shown
    for (const bad of ['javascript:alert(1)', 'data:text/html;base64,PGI+aGk8L2I+', 'data:application/pdf;base64,AAAA', 'not a picture at all']) {
      await setLogo(bad);
      assert.equal((await alpha()).logoUrl, '', bad.slice(0, 30));
    }
    // the principal takes the logo away: the card goes back to the letter
    await setLogo(PNG);
    await setLogo();
    assert.equal((await alpha()).logoUrl, '');
  });

  it('05d the card of a coaching counts the students, the teachers and the principal login', async () => {
    const o = (await orgs()).find((x) => x.id === orgA);
    const sync = (await call('GET', '/api/sync', null, adminA))[1];
    assert.equal(o.principals, 1);
    assert.equal(o.teachers, sync.users.filter((u: any) => u.role === 'teacher' && (u.status || 'active') === 'active').length);
    assert.ok(o.teachers >= 1, 'Tina is a teacher');
    assert.equal(o.students, sync.institute.students.length);
    assert.ok(o.accounts > o.principals, 'accounts = all the logins');
  });

  it('05e a coaching is active on the card only while its principal is signed in', async () => {
    await call('POST', '/api/public/register-coaching', coaching('Quiet', 'quiet@x.com'));
    const id = await orgId('Quiet');
    assert.equal((await call('POST', `/api/super/orgs/${id}/approve`, null, sup))[0], 200);
    let o = (await orgs()).find((x) => x.id === id);
    assert.deepEqual([o.status, o.principalOnline], ['active', false]); // approved, but the principal never came in
    const [, signedIn] = await call('POST', '/api/auth/login', { email: 'quiet@x.com', password: PASSWORD, portal: 'admin' });
    assert.equal((await orgs()).find((x) => x.id === id).principalOnline, true);
    // the principal signs out: the coaching is inactive again
    assert.equal((await call('POST', '/api/auth/logout', {}, signedIn.token))[0], 200);
    assert.equal((await orgs()).find((x) => x.id === id).principalOnline, false);
    // the principal of the first coaching is signed in (the tests use its token)
    assert.equal((await orgs()).find((x) => x.id === orgA).principalOnline, true);
    await call('DELETE', `/api/super/orgs/${id}`, { confirmName: 'Quiet', password: PASSWORD }, sup); // (the next tests count the coachings)
  });

  it('06 switching a coaching off and on', async () => {
    assert.equal((await call('POST', `/api/super/orgs/${orgB}/suspend`, null, sup))[0], 200);
    assert.equal((await call('GET', '/api/sync', null, adminB))[0], 401); // signed out
    const [status, data] = await login('b@x.com');
    assert.equal(status, 403);
    assert.ok(data.error.includes('switched off'));
    assert.equal((await call('GET', '/api/public/coachings'))[1].coachings.length, 1);
    assert.equal((await call('POST', `/api/super/orgs/${orgB}/activate`, null, sup))[0], 200);
    assert.equal((await login('b@x.com'))[0], 200);
    assert.ok([400, 404].includes((await call('POST', '/api/super/orgs/default/suspend', null, sup))[0]));
  });

  it('07 reset, reject and delete', async () => {
    // a principal can never delete, switch off, approve or edit any coaching, not even its own
    for (const org of [orgA, orgB]) {
      assert.equal((await call('DELETE', `/api/super/orgs/${org}`, { confirmName: 'Alpha' }, adminA))[0], 403);
      assert.equal((await call('POST', `/api/super/orgs/${org}/suspend`, {}, adminA))[0], 403);
      assert.equal((await call('POST', `/api/super/orgs/${org}/approve`, {}, adminA))[0], 403);
      assert.equal((await call('PUT', `/api/super/orgs/${org}`, { name: 'Hacked' }, adminA))[0], 403);
    }
    const names = new Set((await orgs()).map((o) => o.name));
    assert.ok(names.has('Alpha') && names.has('Beta'));
    assert.equal((await call('POST', `/api/super/orgs/${orgB}/reset-admin-password`, { newPassword: 'weak' }, sup))[0], 400);
    assert.equal((await call('POST', `/api/super/orgs/${orgB}/reset-admin-password`, { newPassword: 'Fresh12345' }, sup))[0], 200);
    assert.equal((await login('b@x.com'))[0], 401);
    const [status, data] = await login('b@x.com', 'Fresh12345');
    assert.equal(status, 200);
    // the Super Admin knows this password, so the principal has to choose an own one
    assert.ok(data.user.mustChangePassword);
    const token = data.token;
    assert.equal((await call('POST', '/api/auth/change-password', { currentPassword: 'Fresh12345', newPassword: 'Own12345pw' }, token))[0], 200);
    assert.ok(!(await call('GET', '/api/auth/me', null, token))[1].user.mustChangePassword);
    assert.equal((await login('b@x.com', 'Own12345pw'))[0], 200);
    assert.equal((await call('POST', `/api/super/orgs/${orgB}/reset-admin-password`, { newPassword: 'Fresh12345' }, sup))[0], 200);

    await call('POST', '/api/public/register-coaching', coaching('Gamma', 'g@x.com'));
    const gamma = (await orgs()).find((o) => o.name === 'Gamma');
    assert.equal((await call('POST', `/api/super/orgs/${orgB}/reject`, null, sup))[0], 400); // active, not pending
    assert.equal((await call('POST', `/api/super/orgs/${gamma.id}/reject`, null, sup))[0], 200);
    assert.equal((await login('g@x.com'))[0], 401); // the request and its account are gone

    assert.equal((await call('DELETE', `/api/super/orgs/${orgB}`, { confirmName: 'wrong' }, sup))[0], 400);
    // the name is right but the password is missing or wrong: nothing is deleted
    assert.equal((await call('DELETE', `/api/super/orgs/${orgB}`, { confirmName: 'Beta' }, sup))[0], 403);
    assert.equal((await call('DELETE', `/api/super/orgs/${orgB}`, { confirmName: 'Beta', password: 'Wrong#12345' }, sup))[0], 403);
    assert.equal((await call('DELETE', `/api/super/orgs/${orgB}`, { confirmName: 'Beta', password: PASSWORD }, sup))[0], 200);
    assert.equal((await login('b@x.com', 'Fresh12345'))[0], 401);
    assert.ok([400, 404].includes((await call('DELETE', '/api/super/orgs/default', { confirmName: 'x' }, sup))[0]));
  });

  it('08 the first coaching keeps the old data', async () => {
    // accounts without a coaching (made before this feature) belong to the first one
    const db2 = newDb();
    try {
      await db2.collection('users').insertOne({ _id: 'u1' as any, id: 'u1', name: 'Old', email: 'old@x.com', role: 'admin', status: 'active', createdAt: '' });
      const store = new Store(db2);
      await store.migrateToCoachings();
      assert.equal((await store.userById('u1')).orgId, 'default');
      assert.equal((await store.orgGet('default')).status, 'active');
    } finally {
      await dropDb(db2);
    }
  });
});
