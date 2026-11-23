// The API routes, part 1: public pages, sign in, sign up, the institute data and the accounts of one coaching.
// (The Super Admin routes, photos and backups are in routesSuper.ts.)

import crypto from 'node:crypto';
import * as auth from './auth.ts';
import * as mailer from './mailer.ts';
import { seal } from './secretBox.ts';
import { HttpError } from './errors.ts';
import {
  INSTITUTE_BODY,
  addUserOrConflict,
  checkEmail,
  checkPassword,
  chooseOrg,
  coachingName,
  emailTaken,
  fromPerson,
  isDuplicateKey,
  limitRegistrations,
  mail,
  nowIso,
  ok,
  portalOf,
  notifyNewPerson,
  requireSetup,
  route,
  startSession,
  tellPrincipals,
  welcomeMail,
} from './http.ts';
import { nextRollNumber } from './rollno.ts';
import { monthName, sendMonthlyAttendance } from './attendanceMail.ts';
import { cleanTeacherDetails, cleanTeacherPhone } from './teacherDetails.ts';
import { lookupPostal } from './postal.ts';
import { rulesAsLines, rulesFor } from './rules.ts';
import { studentRulesFor } from './studentRules.ts';
import { applyChanges, parsePhotoDataUrl, scopeInstitute } from './scope.ts';
import { DEFAULT_ORG, PLATFORM_ORG } from './store.ts';
import { GREEN, RED } from './emailTemplate.ts';
import { checkName, last10, newId, normRoll, normalizePhone, portalLabel, roleLabel, text, todayLocal } from './validate.ts';

const DEFAULT_PHOTO = '/avatar.svg'; // a local picture (the app has it in public/)

/** Python's int() for a query value: whole numbers only, otherwise null. */
export function intParam(value: string | undefined): number | null {
  return value !== undefined && /^\s*[+-]?\d+\s*$/.test(value) ? parseInt(value, 10) : null;
}

// ---------- public ----------

route('/api/health', ['GET'], 'public', async (c) => ({ ok: true, version: await c.store.version() }));

/** A student, a parent or a teacher asked for a password reset code, or set a new password with it: the PRINCIPAL is told by email
 * (from that person), so he knows and can see if it was not the person. A courtesy: a failed email never breaks the reset. */
async function tellPrincipalAboutReset(c: any, s: any, target: any, stage: 'asked' | 'done'): Promise<void> {
  try {
    if (target.role !== 'student' && target.role !== 'teacher') return; // the principal and the Super Admin have their own way
    const kind = target.role === 'teacher' ? 'Teacher' : target.isParent ? 'Parent' : 'Student';
    const coaching = await coachingName(c, s);
    const asked = stage === 'asked';
    await tellPrincipals(
      c,
      s,
      asked ? `${target.name} (${target.email}) forgot the password` : `${target.name} (${target.email}) set a new password`,
      asked ? `${target.name} asked for a password reset code` : `${target.name} set a new password with the reset code`,
      asked
        ? [`${kind} ${target.name} forgot the password. A 6-digit code was sent to ${target.email}; with it the person can choose a new password. You can also set a new password in Team & Access.`, 'If this was not the person, nothing else is needed: the old password still works until the code is used.']
        : [`${kind} ${target.name} chose a new password with the code that was sent to ${target.email}. The password itself is never sent by email.`, 'If this was not the person, set a new password in Team & Access.'],
      [['Person', target.name], ['Role', kind], ['Email', target.email], ['Coaching', coaching]],
      fromPerson(target, coaching),
    );
  } catch {
    /* a courtesy */
  }
}

/** Marks that somebody forgot the password, so the principal sees it in Team & Access and sets a new one.
 * The answer is always the same, so nobody can find out which emails have an account. */
route('/api/auth/forgot-password', ['POST'], 'public', async (c) => {
  limitRegistrations(c);
  const email = text(c.body().email).toLowerCase();
  const target = email ? await c.root.userByEmail(email) : null;
  if (target && (target.status || 'active') === 'active') {
    const s = c.root.forOrg(target.orgId || DEFAULT_ORG);
    await mailer.loadOrgMail(s);
    mailer.enterOrg(s.org); // the code goes out from the Gmail of the coaching of the person
    const askedBefore: string = target.resetRequestedAt ?? '';
    target.resetRequestedAt = nowIso();
    let code: string | null = null;
    if (target.role !== 'super') {
      // the Super Admin has an own way (on the server computer)
      code = String(crypto.randomInt(1_000_000)).padStart(6, '0');
      target.resetCodeHash = auth.sha256Hex(`${code}:${target.id}`);
      target.resetCodeExpires = new Date(Date.now() + 15 * 60 * 1000).toISOString().slice(0, 19) + '+00:00';
      target.resetCodeTries = 0;
    }
    await s.saveUser(target);
    await s.bump();
    await s.audit(null, 'password-reset-requested', email);
    if (code) {
      // also by email: the person can set a new password at once with this code
      mail(target.email, 'Your AcademiaOS password reset code', 'Your password reset code', ['Use this code to set a new password. It works for 15 minutes.'], {
        code,
        details: [['Account', target.email]], // the account the code was asked for
        button: ['Open the sign in page', c.loginLink(portalOf(target.role, Boolean(target.isParent)))],
        note: 'If you did not ask for it, you can ignore this email.',
        name: target.name,
      });
      // the principal is told too (not again within 10 minutes for the same person: nobody can fill his inbox)
      if (!askedBefore || Date.now() - Date.parse(askedBefore) > 10 * 60 * 1000) await tellPrincipalAboutReset(c, s, target, 'asked');
    }
  }
  return ok();
});

/** Sets a new password with the code that was emailed. The same answer for every wrong input. */
route('/api/auth/reset-with-code', ['POST'], 'public', async (c) => {
  limitRegistrations(c);
  const b = c.body();
  const email = text(b.email).toLowerCase();
  const code = text(b.code, 12);
  const target = email ? await c.root.userByEmail(email) : null;
  const wrong = () => new HttpError(400, 'The code is wrong or has expired. Ask for a new code.');
  if (!target || !target.resetCodeHash || target.role === 'super') throw wrong();
  const expires = new Date(target.resetCodeExpires || '1970-01-01T00:00:00+00:00').getTime();
  const expired = !(expires >= Date.now());
  const s = c.root.forOrg(target.orgId || DEFAULT_ORG);
  await mailer.loadOrgMail(s);
  mailer.enterOrg(s.org);
  const tries = parseInt(target.resetCodeTries || 0, 10);
  const good = auth.safeEqual(auth.sha256Hex(`${code}:${target.id}`), target.resetCodeHash);
  if (expired || tries >= 5 || !good) {
    target.resetCodeTries = tries + 1;
    if (expired || tries + 1 >= 5) {
      // too many tries or too late: this code is dead
      for (const key of ['resetCodeHash', 'resetCodeExpires', 'resetCodeTries']) delete target[key];
    }
    await s.saveUser(target);
    throw wrong();
  }
  checkPassword(b.password);
  auth.setPassword(target, b.password);
  for (const key of ['resetCodeHash', 'resetCodeExpires', 'resetCodeTries', 'resetRequestedAt', 'mustChangePassword']) delete target[key];
  await s.saveUser(target);
  await auth.destroySessionsOf(c.root, target.id);
  c.limiters.login.reset(`${c.ip()}|${email}`);
  await s.bump();
  await s.audit(target, 'password-reset-by-email', email);
  await tellPrincipalAboutReset(c, s, target, 'done');
  return ok();
});

route('/api/auth/status', ['GET'], 'public', async (c) => ({
  // any account in the database (also a super admin or another coaching) means the first-run set-up is over
  hasUsers: (await c.root.users.countDocuments({})) > 0,
  hasSuper: (await c.root.forOrg(PLATFORM_ORG).userCount()) > 0,
}));

/** First start: creates the principal. Only works while there is no account at all. */
route('/api/auth/setup', ['POST'], 'public', async (c) => {
  const s = c.store;
  if ((await c.root.users.countDocuments({})) > 0) {
    throw new HttpError(409, 'Setup is already complete. Please sign in, or register as a student or teacher.');
  }
  const b = c.body();
  const name = text(b.name);
  const email = text(b.email).toLowerCase();
  const password = b.password;
  if (!name) throw new HttpError(400, 'Please enter your full name.');
  checkName(name, 'name');
  checkEmail(email);
  checkPassword(password);

  const user = auth.buildUser({ name, email, password, role: 'admin' }, 'active');
  await addUserOrConflict(c, user);
  await c.root.ensureDefaultOrg();
  await s.bump();
  await s.audit(user, 'setup', 'Principal account created');
  return startSession(c, user);
});

// ---------- the code of the Super Admin sign in (second step) ----------

const LOGIN_CODE_MINUTES = 10;
const LOGIN_CODE_TRIES = 5;
const LOGIN_CODE_RESENDS = 3;
const LOGIN_CODE_WAIT_SEC = 30;

/** The second step is on whenever the server can send an email (SUPER_OTP=off turns it off, SUPER_OTP=on forces it). Without an email service
 * the code could not arrive, so the Super Admin would be locked out. */
function superCodeOn(): boolean {
  const v = (process.env.SUPER_OTP || '').toLowerCase();
  if (v === 'off') return false;
  return v === 'on' || mailer.configured();
}

const maskEmail = (email: string): string => {
  const [name, host] = String(email).split('@');
  return `${name.slice(0, 2)}${'*'.repeat(Math.max(2, name.length - 2))}@${host ?? ''}`;
};

const LOGIN_CODE_FIELDS = ['loginCodeHash', 'loginCodeExpires', 'loginCodeTries', 'loginCodeSentAt', 'loginCodeResends'];

/** Makes a new code for the Super Admin and emails it (a new code kills the old one). */
async function sendLoginCode(c: any, s: any, user: any, resends = 0): Promise<void> {
  const code = String(crypto.randomInt(1_000_000)).padStart(6, '0');
  user.loginCodeHash = auth.sha256Hex(`${code}:login:${user.id}`);
  user.loginCodeExpires = new Date(Date.now() + LOGIN_CODE_MINUTES * 60 * 1000).toISOString();
  user.loginCodeTries = 0;
  user.loginCodeSentAt = new Date().toISOString();
  user.loginCodeResends = resends;
  await s.saveUser(user);
  const [sent] = mail(user.email, 'Your AcademiaOS Super Admin sign in code', 'Your sign in code', [`Use this code to finish signing in as Super Admin. It works for ${LOGIN_CODE_MINUTES} minutes.`], {
    code,
    details: [['Account', user.email]],
    note: 'If you did not just sign in, somebody knows your password: sign in and change it now. Never tell this code to anybody.',
    name: user.name,
  });
  if (!sent) {
    for (const key of LOGIN_CODE_FIELDS) delete user[key];
    await s.saveUser(user);
    throw new HttpError(503, 'The sign in code could not be sent. Check the email settings of the server.');
  }
}

/** The code of the second step. The same answer for every wrong input; 5 tries, then the code is dead. */
route('/api/auth/verify-login-code', ['POST'], 'public', async (c) => {
  const b = c.body();
  const email = text(b.email).toLowerCase();
  const code = text(b.code, 12);
  const ip = c.ip();
  const wait = c.limiters.ip.check(ip);
  if (wait !== null) throw new HttpError(429, `Too many attempts. Please try again in ${Math.max(1, Math.ceil(wait / 60))} minute(s).`);
  const wrong = () => new HttpError(400, 'The code is wrong or has expired. Sign in again to get a new code.');
  const found = email ? await c.root.userByEmail(email) : null;
  if (!found || found.role !== 'super' || !found.loginCodeHash) {
    c.limiters.ip.fail(ip);
    throw wrong();
  }
  const s = c.root.forOrg(PLATFORM_ORG);
  const tries = parseInt(found.loginCodeTries || 0, 10);
  const expired = !(new Date(found.loginCodeExpires || 0).getTime() >= Date.now());
  const good = auth.safeEqual(auth.sha256Hex(`${code}:login:${found.id}`), found.loginCodeHash);
  if (expired || tries >= LOGIN_CODE_TRIES || !good) {
    found.loginCodeTries = tries + 1;
    if (expired || tries + 1 >= LOGIN_CODE_TRIES) for (const key of LOGIN_CODE_FIELDS) delete found[key];
    await s.saveUser(found);
    c.limiters.ip.fail(ip);
    await s.audit(found, 'login-failed', 'wrong sign in code');
    throw wrong();
  }
  for (const key of LOGIN_CODE_FIELDS) delete found[key];
  await s.saveUser(found);
  c.limiters.ip.reset(ip);
  await s.audit(found, 'login');
  // the Super Admin is never remembered: the session is the short one, so closing the tab (and a new day) means a new code
  return startSession(c, found, false);
});

/** A new code (only while a code of a password that was right is waiting; not more than 3 times, and not faster than every 30 seconds). */
route('/api/auth/resend-login-code', ['POST'], 'public', async (c) => {
  const email = text(c.body().email).toLowerCase();
  const found = email ? await c.root.userByEmail(email) : null;
  const waiting = found && found.role === 'super' && found.loginCodeHash && new Date(found.loginCodeExpires || 0).getTime() >= Date.now();
  if (!waiting) throw new HttpError(400, 'Sign in again with your password to get a code.');
  const since = (Date.now() - Date.parse(found.loginCodeSentAt || 0)) / 1000;
  if (since < LOGIN_CODE_WAIT_SEC) throw new HttpError(429, `Please wait ${Math.ceil(LOGIN_CODE_WAIT_SEC - since)} seconds before asking for a new code.`);
  const resends = parseInt(found.loginCodeResends || 0, 10);
  if (resends >= LOGIN_CODE_RESENDS) throw new HttpError(429, 'Too many new codes. Sign in again with your password.');
  await sendLoginCode(c, c.root.forOrg(PLATFORM_ORG), found, resends + 1);
  return { ok: true, email: maskEmail(found.email), minutes: LOGIN_CODE_MINUTES };
});

// An enquiry is New when it is written. When the student joined (the admission has the same phone number as the enquiry) and the student or the parent
// signed in ENROLL_AFTER_LOGINS times, the enquiry becomes Enrolled by itself (nobody has to change it).
export const ENROLL_AFTER_LOGINS = 2;
async function countLoginAndEnroll(s: any, user: any): Promise<void> {
  try {
    user.loginCount = (parseInt(user.loginCount || 0, 10) || 0) + 1;
    await s.saveUser(user);
    if (!user.studentId) return;
    const total = (await s.usersAll()).filter((u: any) => u.studentId === user.studentId).reduce((n: number, u: any) => n + (parseInt(u.loginCount || 0, 10) || 0), 0);
    if (total < ENROLL_AFTER_LOGINS) return;
    const student = await s.getItem('students', user.studentId);
    if (!student) return;
    const phones = new Set([last10(String(student.phone ?? '')), last10(String(student.parentPhone ?? ''))].filter((p) => p.length === 10));
    const waiting = (await s.find('enquiries')).filter((e: any) => e.status !== 'enrolled' && phones.has(last10(String(e.phone ?? ''))));
    if (!waiting.length) return;
    await s.applyList('enquiries', waiting.map(({ followUpDate: _gone, ...rest }: any) => ({ ...rest, status: 'enrolled', convertedStudentId: student.id })), []);
    await s.bump();
  } catch {
    /* a courtesy: the sign in goes on */
  }
}

route('/api/auth/login', ['POST'], 'public', async (c) => {
  let s = c.store;
  const b = c.body();
  const email = text(b.email).toLowerCase();
  const password: string = typeof b.password === 'string' ? b.password : '';
  const portal = b.portal;
  const remember = b.remember !== false;
  const ip = c.ip();
  const invalid = () => new HttpError(401, 'Incorrect email or password.');

  const loginLimiter = c.limiters.login;
  const ipLimiter = c.limiters.ip;
  const keyEmail = `${ip}|${email}`;
  for (const wait of [loginLimiter.check(keyEmail), ipLimiter.check(ip)]) {
    if (wait !== null) {
      const minutes = Math.max(1, Math.ceil(wait / 60));
      throw new HttpError(429, `Too many failed attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
    }
  }

  const fail = () => {
    loginLimiter.fail(keyEmail);
    ipLimiter.fail(ip);
  };

  const found = await s.userByEmail(email);
  if (found) s = s.forOrg(found.role === 'super' ? PLATFORM_ORG : found.orgId || DEFAULT_ORG);
  if (!found || password.length > 200) {
    auth.hashPassword(password.slice(0, 200), '0'.repeat(32)); // same time whether or not the email exists
    fail();
    await s.audit(null, 'login-failed', email);
    throw invalid();
  }
  if (!auth.verifyPassword(found, password)) {
    fail();
    await s.audit(found, 'login-failed', 'wrong password');
    throw invalid();
  }

  if (found.role !== 'super') {
    const org = await c.root.orgGet(found.orgId || DEFAULT_ORG);
    if (!org || org.status === 'pending') {
      throw new HttpError(403, 'Your coaching is waiting for the super admin’s approval. Please try again after it is approved.');
    }
    if (org.status === 'suspended') {
      throw new HttpError(403, 'This coaching has been switched off by the super admin. Please contact the super admin.');
    }
  }

  if ((found.status || 'active') === 'pending') {
    throw new HttpError(403, 'Your account is waiting for the principal’s approval. Please try again after it is approved.');
  }

  // Signing in to one chosen coaching (from its card): only an account of THAT coaching is let in.
  // The answer is the same as for a wrong password, so nothing is revealed about other coachings.
  const wanted = b.orgId;
  if (typeof wanted === 'string' && wanted && (found.orgId !== wanted || found.role !== 'admin')) {
    fail();
    await s.audit(found, 'login-failed', 'wrong coaching');
    throw invalid();
  }

  // four logins: 'super' (super admin), 'admin' (principal of a coaching), 'member' (teacher, student),
  // 'parent' (the parent of a student, an own page /parent)
  const isParent = found.role === 'student' && Boolean(found.isParent);
  let portalOk: boolean;
  if (portal === 'admin') portalOk = found.role === 'admin';
  else if (portal === 'member') portalOk = ['teacher', 'student'].includes(found.role) && !isParent; // the "Teacher / Student" tab
  else if (portal === 'parent') portalOk = isParent; // the "Parent" tab
  else portalOk = found.role === portal;
  if (!portalOk) {
    throw new HttpError(
      403,
      found.role === 'staff'
        ? 'This kind of account (front desk staff) does not exist anymore. Please ask the principal to make you a new account.'
        : isParent
        ? 'This is a Parent account. Please use the Parent login page (the “Parent login” button under the sign in form).'
        : `This is a ${roleLabel(found.role)} account. Please use the “${portalLabel(found.role, isParent)}” tab to sign in.`,
    );
  }

  if (auth.needsUpgrade(found)) {
    auth.setPassword(found, password);
    await s.saveUser(found);
  }
  // The Super Admin signs in in two steps: after the password, a 6 digit code goes to the email of the Super Admin, and only the code opens the session
  if (found.role === 'super' && superCodeOn()) {
    loginLimiter.reset(keyEmail);
    await sendLoginCode(c, s, found);
    return { otpRequired: true, email: maskEmail(found.email), minutes: LOGIN_CODE_MINUTES };
  }
  loginLimiter.reset(keyEmail);
  await s.audit(found, 'login');
  if (found.role === 'student') await countLoginAndEnroll(s, found); // (the enquiry of the student becomes Enrolled after a few sign ins)
  return startSession(c, found, remember);
});

route('/api/auth/register-teacher', ['POST'], 'public', async (c) => {
  const s = await chooseOrg(c);
  mailer.enterOrg(s.org); // the emails of this request go out from the own Gmail of this coaching
  await requireSetup(c);
  limitRegistrations(c);
  const b = c.body();
  const name = text(b.name);
  const email = text(b.email).toLowerCase();
  const subject = text(b.subject);
  if (!name) throw new HttpError(400, 'Please enter your full name.');
  checkName(name, 'name');
  if (last10(b.phone).length < 10) throw new HttpError(400, 'Please enter a valid 10-digit mobile number.');
  checkEmail(email);
  checkPassword(b.password);
  if (await emailTaken(c, email)) throw new HttpError(409, 'An account with this email already exists.');

  const user = auth.buildUser({ name, email, password: b.password, role: 'teacher', phone: text(b.phone, 30), subject, batchIds: [] }, 'pending');
  await addUserOrConflict(c, user);
  await s.bump();
  await s.audit(user, 'register-teacher', 'Waiting for approval');
  await notifyNewPerson(s, 'new_teacher', user.name, `${user.name} asked to join as a teacher${user.subject ? ` (${user.subject})` : ''}. Approve the request in Team & Access.`);
  const coaching = await coachingName(c, s);
  mail(
    user.email,
    `We received your request for ${coaching}`,
    'We received your request',
    [`Thank you! The principal of ${coaching} will check your request to join as a teacher. You will get an email when it is approved.`],
    {
      details: [
        ['Coaching', coaching],
        ['Subject', user.subject],
      ],
      button: ['Visit AcademiaOS', c.siteUrl()],
      name: user.name,
    },
  );
  await tellPrincipals(
    c,
    s,
    `A teacher asks to join ${coaching}`,
    'A teacher asks to join',
    ['Sign in, open Team & Access and press Approve or Reject.'],
    [
      ['Name', user.name],
      ['Email', user.email],
      ['Mobile', user.phone],
      ['Subject', user.subject],
    ],
    fromPerson(user, coaching),
  );
  return ok();
});

/** A student that was admitted by the office creates a login (checked against the admission record). */
/** A parent creates an own account. It is checked against the admission record: the roll number of the child and the mobile
 * number of the parent that was given at admission. One parent account for each child. */
route('/api/auth/register-parent', ['POST'], 'public', async (c) => {
  const s = await chooseOrg(c);
  mailer.enterOrg(s.org); // the emails of this request go out from the own Gmail of this coaching
  await requireSetup(c);
  limitRegistrations(c);
  const b = c.body();
  const rollInput = text(b.rollNo, 50);
  const email = text(b.email).toLowerCase();
  const phone10 = last10(b.phone);
  if (!rollInput) throw new HttpError(400, 'Please enter the roll number of your child.');
  if (phone10.length < 10) throw new HttpError(400, 'Enter the 10-digit mobile number of the parent that was given at admission.');
  checkEmail(email);
  checkPassword(b.password);

  const records = await s.find('students');
  const rollKey = normRoll(rollInput);
  const student = records.find((x) => normRoll(x.rollNo || '') === rollKey);
  const verified = Boolean(student) && last10(student.parentPhone) === phone10;
  if (!student || !verified) {
    const sample = records.length ? records[0].rollNo : '05';
    throw new HttpError(
      400,
      `We could not verify these details. Check the roll number of your child (it looks like ${sample}) and the parent's mobile number given at admission.`,
    );
  }
  if (await s.userByStudent(student.id, true)) {
    throw new HttpError(409, 'A parent account already exists for this child. Please sign in, or ask the principal to reset the password.');
  }
  if (await emailTaken(c, email)) throw new HttpError(409, 'An account with this email already exists.');

  const user = auth.buildUser(
    {
      name: text(student.parentName, 100) || `Parent of ${student.name}`,
      email,
      password: b.password,
      role: 'student',
      isParent: true,
      phone: text(b.phone, 30),
      studentId: student.id,
    },
    'active',
  );
  await addUserOrConflict(c, user);
  await s.bump();
  await s.audit(user, 'register-parent', student.rollNo);
  const coaching = await coachingName(c, s);
  mail(user.email, `Your AcademiaOS account for ${coaching}`, `Welcome to ${coaching}`, [`Your parent account is ready. You can follow the attendance, fees, tests and results of ${student.name} (read only).`], {
    details: [
      ['Coaching', coaching],
      ['Child', student.name],
      ['Sign in with', user.email],
    ],
    button: ['Sign in', c.loginLink('parent')],
    name: user.name,
  });
  return startSession(c, user, true);
});

route('/api/auth/register-student', ['POST'], 'public', async (c) => {
  const s = await chooseOrg(c);
  mailer.enterOrg(s.org); // the emails of this request go out from the own Gmail of this coaching
  await requireSetup(c);
  limitRegistrations(c);
  const b = c.body();
  const rollInput = text(b.rollNo, 50);
  const email = text(b.email).toLowerCase();
  const phone10 = last10(b.phone);

  if (!rollInput) throw new HttpError(400, 'Please enter your roll number.');
  if (phone10.length < 10) throw new HttpError(400, 'Enter the 10-digit mobile number registered at admission.');
  checkEmail(email);
  checkPassword(b.password);

  const records = await s.find('students');
  const rollKey = normRoll(rollInput);
  let student = records.find((x) => normRoll(x.rollNo || '') === rollKey);
  // Only the number was typed (for example "101"): accept it when it points to exactly one student
  if (!student && /^\d+$/.test(rollInput) && rollInput.length <= 6) {
    const typed = parseInt(rollInput, 10);
    const matches = records.filter((x) => {
      const tail = /(\d+)\D*$/.exec(String(x.rollNo || ''));
      return tail && parseInt(tail[1], 10) === typed;
    });
    if (matches.length === 1) student = matches[0];
  }
  const verified = Boolean(student) && (last10(student.phone) === phone10 || last10(student.parentPhone) === phone10);
  if (!student || !verified) {
    const sample = records.length ? records[0].rollNo : '05';
    throw new HttpError(
      400,
      `We could not verify these details. Check your roll number (it looks like ${sample}) and the mobile number registered at admission.`,
    );
  }
  if (await s.userByStudent(student.id)) {
    throw new HttpError(409, 'An account already exists for this student. Please sign in, or ask the principal to reset your password.');
  }
  if (await emailTaken(c, email)) throw new HttpError(409, 'An account with this email already exists.');

  const user = auth.buildUser(
    { name: student.name, email, password: b.password, role: 'student', phone: text(b.phone, 30), studentId: student.id },
    'active',
  );
  await addUserOrConflict(c, user);
  await s.bump();
  await s.audit(user, 'register-student', student.rollNo);
  const coaching = await coachingName(c, s);
  mail(user.email, `Your AcademiaOS account for ${coaching}`, `Welcome to ${coaching}`, ['Your account is ready. You can see your attendance, fees, results, notices and study material.'], {
    details: [
      ['Coaching', coaching],
      ['Sign in with', user.email],
    ],
    button: ['Sign in', c.loginLink('member')],
    name: user.name,
  });
  return startSession(c, user);
});

route('/api/public/registration-options', ['GET'], 'public', async (c) => {
  const s = await chooseOrg(c);
  mailer.enterOrg(s.org); // the emails of this request go out from the own Gmail of this coaching
  const students = await s.find('students');
  const batches = (await s.find('batches'))
    .filter((b) => b.status !== 'completed')
    .map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      courseId: b.courseId,
      courseName: b.courseName,
      startTime: b.startTime,
      endTime: b.endTime,
      maxCapacity: b.maxCapacity,
      status: b.status,
      filled: students.filter((x) => x.batchId === b.id).length,
    }));
  const courses = (await s.find('courses')).map((x) => ({ id: x.id, code: x.code, name: x.name }));
  return { courses, batches, nextRollNo: nextRollNumber(students) };
});

/** A new student registers on the portal: the student record gets an automatic roll number. */
route('/api/auth/register-new-student', ['POST'], 'public', async (c) => {
  const s = await chooseOrg(c);
  mailer.enterOrg(s.org); // the emails of this request go out from the own Gmail of this coaching
  await requireSetup(c);
  limitRegistrations(c);
  const b = c.body();
  const name = text(b.name);
  const email = text(b.email).toLowerCase();
  const phone10 = last10(b.phone);

  if (!name) throw new HttpError(400, 'Please enter your full name.');
  checkName(name, 'name');
  if (phone10.length < 10) throw new HttpError(400, 'Please enter a valid 10-digit student mobile number.');
  if (!text(b.parentName)) throw new HttpError(400, 'Please enter the parent or guardian name.');
  checkName(text(b.parentName), 'parent name');
  if (last10(b.parentPhone).length < 10) throw new HttpError(400, 'Please enter a valid 10-digit parent mobile number.');
  checkEmail(email);
  checkPassword(b.password);

  const course = typeof b.courseId === 'string' ? await s.getItem('courses', b.courseId) : null;
  const batch = typeof b.batchId === 'string' ? await s.getItem('batches', b.batchId) : null;
  if (!course || !batch || batch.courseId !== b.courseId || batch.status === 'completed') {
    throw new HttpError(400, 'Please choose a program and one of its batches.');
  }

  const records = await s.find('students');
  if (records.filter((x) => x.batchId === batch.id).length >= (batch.maxCapacity || 0)) {
    throw new HttpError(409, 'This batch is full. Please choose another batch.');
  }
  const already = records.some(
    (x) => String(x.name ?? '').trim().toLowerCase() === name.toLowerCase() && (last10(x.phone) === phone10 || last10(x.parentPhone) === phone10),
  );
  if (already) {
    throw new HttpError(409, 'A student with this name and mobile number is already registered. Use the “Already Admitted” option to create your login.');
  }
  if (await emailTaken(c, email)) throw new HttpError(409, 'An account with this email already exists.');

  const student = {
    id: newId('s'),
    rollNo: nextRollNumber(records), // automatic, the student cannot choose it
    name,
    email,
    phone: normalizePhone(b.phone),
    parentName: text(b.parentName),
    parentPhone: normalizePhone(b.parentPhone),
    grade: text(b.grade, 40) || 'Class 12',
    courseId: course.id,
    batchId: batch.id,
    targetExam: course.name,
    dateOfAdmission: todayLocal(),
    status: 'trial', // waits for the principal to confirm the admission and set the fee
    photoUrl: DEFAULT_PHOTO,
    address: '',
    totalFees: 0,
    discount: 0,
    feePaid: 0,
    notes: 'Self-registered through the student portal. Fee structure pending confirmation.',
  };
  const user = auth.buildUser({ name, email, password: b.password, role: 'student', phone: text(b.phone, 30), studentId: student.id }, 'active');

  await addUserOrConflict(c, user);
  await s.applyList('students', [student], []);
  await s.incField('batches', batch.id, 'enrolledCount', 1);
  await s.bump();
  await s.audit(user, 'register-student', `New registration ${student.rollNo}`);
  await notifyNewPerson(s, 'new_student', student.name, `${student.name} (Roll No: ${student.rollNo}) registered for ${batch.name}. Confirm the admission and set the fee.`, { id: batch.id, name: batch.name, grade: student.grade, studentId: student.id });
  return startSession(c, user);
});

// ---------- any signed-in account ----------

route('/api/auth/logout', ['POST'], 'any', async (c) => {
  await auth.destroySession(c.store, c.token);
  return ok();
});

route('/api/auth/me', ['GET'], 'any', (c) => ({ user: auth.publicUser(c.user) }));

/** A student, a parent or a teacher changed the password, the email or the mobile number of the own login: the PRINCIPAL is told by
 * email (never the password itself). A courtesy: a failed email never breaks the change. */
async function tellPrincipalAboutAccount(c: any, what: string, rows: [string, any][], lines: string[] = []): Promise<void> {
  try {
    const u = c.user;
    if (u.role !== 'student' && u.role !== 'teacher') return; // the principal changes the own login without telling anybody
    const kind = u.role === 'teacher' ? 'Teacher' : u.isParent ? 'Parent' : 'Student';
    const coaching = await coachingName(c, c.store);
    await tellPrincipals(
      c,
      c.store,
      `${u.name} (${u.email}) changed ${what}`,
      `${u.name} changed ${what}`,
      [`${kind} ${u.name} changed ${what} of the own login.`, ...lines],
      [['Person', u.name], ['Role', kind], ['Email', u.email], ...rows, ['Coaching', coaching]],
      fromPerson(u, coaching),
    );
  } catch {
    /* a courtesy */
  }
}

route('/api/auth/change-password', ['POST'], 'any', async (c) => {
  const s = c.store;
  const b = c.body();
  const current: string = typeof b.currentPassword === 'string' ? b.currentPassword : '';
  const next = b.newPassword;
  if (!auth.verifyPassword(c.user, current)) throw new HttpError(400, 'Current password is incorrect.');
  checkPassword(next);
  if (next === current) throw new HttpError(400, 'New password must be different from the current one.');

  auth.setPassword(c.user, next);
  delete c.user.mustChangePassword; // a password reset by somebody else has to be replaced by an own one
  await s.saveUser(c.user);
  await auth.destroySessionsOf(s, c.user.id, c.token); // other devices must sign in again
  await s.audit(c.user, 'change-password');
  await tellPrincipalAboutAccount(c, 'the password', [], ['The password itself is never sent by email.', 'If this was not the person, you can set a new password in Team & Access.']);
  return ok();
});

// ---------- fee notice ----------

const UPI_ID = /^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]{1,}$/;

/** The office emails the parent of a student that the fee is not fully paid. When the coaching wrote its UPI id (Institute
 * Profile) the email has a "Pay now" button: it opens the pay page of the site, which opens the UPI app with the amount filled. */
route('/api/fees/notice-email', ['POST'], 'user', async (c) => {
  if (c.user.role !== 'admin') throw new HttpError(403, 'Only the principal can send a fee notice.');
  const s = c.store;
  const student = (await s.find('students')).find((x: any) => x.id === c.body().studentId);
  if (!student) throw new HttpError(404, 'Student not found.');
  const parentEmail = text(student.parentEmail, 150).toLowerCase();
  if (!parentEmail) return { notified: 'none' };
  const due = Math.max(0, (Number(student.totalFees) || 0) - (Number(student.discount) || 0) - (Number(student.feePaid) || 0));
  if (due <= 0) throw new HttpError(400, 'This student has no pending fee.');

  const profile = (await s.profile()) || {};
  const coaching = await coachingName(c, s);
  const upi = text(profile.upiId, 80);
  const symbol = text(profile.currencySymbol, 5) || '₹';
  const amount = `${symbol}${due.toLocaleString('en-IN')}`;
  const payLink = UPI_ID.test(upi)
    ? `${c.siteUrl()}/pay?${new URLSearchParams({ pa: upi, pn: coaching, am: String(due), sn: String(student.name || '') }).toString()}`
    : '';

  const [sent] = mail(
    parentEmail,
    `Fee notice for ${student.name}`,
    'The fee is not fully paid',
    [`The fee of ${student.name} at ${coaching} is not fully paid. Please pay the pending amount at the earliest.`],
    {
      details: [
        ['Student', student.name],
        ['Pending amount', amount],
        ['Coaching', coaching],
      ],
      from: fromPerson(c.user, coaching),
      button: payLink ? [`Pay ${amount} now`, payLink] : ['Visit AcademiaOS', c.siteUrl()],
      note: payLink
        ? 'The button opens your UPI app (GPay, PhonePe, Paytm...) with the amount already filled. After you pay, the office gives you a receipt.'
        : 'Please pay at the coaching office.',
      name: student.parentName,
    },
  );
  await s.audit(c.user, 'fee-notice-email', `${student.name}: ${amount}`);
  return { notified: sent ? 'sent' : 'no-email' };
});

/** "Send to Parent" of the Parent Broadcasts page: the message of each student (the tags are already filled by the page) goes by email to the
 * PARENT of that student. Only the principal. A student with no parent email is counted in noEmail (the message is in the parent login all the same). */
route('/api/broadcast/email', ['POST'], 'user', async (c) => {
  if (c.user.role !== 'admin') throw new HttpError(403, 'Only the principal can send a message to the parents.');
  const s = c.store;
  const b = c.body(1024 * 1024);
  const items: any[] = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) throw new HttpError(400, 'There is no message to send.');
  if (items.length > 1000) throw new HttpError(400, 'Too many messages in one send (the most is 1000).');
  const title = text(b.title, 100) || 'A message';
  const coaching = await coachingName(c, s);
  const kids = new Map<string, any>((await s.find('students')).filter((x: any) => x.status !== 'inactive').map((x: any) => [x.id, x]));
  const parentLogins = (await s.usersAll()).filter((u: any) => (u.status || 'active') === 'active' && u.role === 'student' && u.isParent);
  let sent = 0;
  let noEmail = 0;
  for (const it of items) {
    const st = kids.get(String(it?.studentId ?? ''));
    const message = text(it?.message, 3000);
    if (!st || !message) continue;
    const to = text(st.parentEmail || parentLogins.find((u: any) => u.studentId === st.id)?.email, 150).toLowerCase();
    if (!to.includes('@')) {
      noEmail++;
      continue;
    }
    const [ok] = mail(
      to,
      `${title} - ${coaching}`,
      title,
      message.split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean),
      {
        details: [
          ['Student', st.name],
          ['Coaching', coaching],
        ],
        from: fromPerson(c.user, coaching),
        button: ['Sign in as Parent', c.loginLink('parent')],
        note: 'In the parent login you see the messages, the notices, the attendance, the tests and the fees of your child.',
        name: st.parentName,
      },
    );
    if (ok) sent++;
  }
  await s.audit(c.user, 'broadcast-email', `${title}: ${sent} email(s)`);
  return { sent, noEmail };
});

interface Receiver { email: string; name: string; portal: string; }

/** Who gets the email of a batch (or of the whole coaching): the students (the email of the admission and of the login), the parents
 * (the parent email of the admission and of a parent login) and the teachers. One address once; `except` (the sender) is left out. */
async function receiversOf(s: any, scope: { batchId?: string; students?: boolean; parents?: boolean; teachers?: boolean }, except: string): Promise<{ list: Receiver[]; noEmail: number }> {
  const users = (await s.usersAll()).filter((u: any) => (u.status || 'active') === 'active');
  const kids = (await s.find('students')).filter((x: any) => x.status !== 'inactive' && (!scope.batchId || x.batchId === scope.batchId));
  const seen = new Set<string>([except.toLowerCase()]);
  const list: Receiver[] = [];
  const add = (email: any, name: any, portal: string): boolean => {
    const to = text(email, 150).toLowerCase();
    if (!to.includes('@')) return false;
    if (!seen.has(to)) {
      seen.add(to);
      list.push({ email: to, name: text(name, 120), portal });
    }
    return true;
  };
  let noEmail = 0;
  for (const st of kids) {
    let reached = false;
    if (scope.students !== false) {
      const login = users.find((u: any) => u.role === 'student' && !u.isParent && u.studentId === st.id);
      const a = add(login?.email, login?.name || st.name, 'member');
      const b = add(st.email, st.name, 'member');
      reached = reached || a || b;
    }
    if (scope.parents !== false) {
      const parentLogin = users.find((u: any) => u.role === 'student' && u.isParent && u.studentId === st.id);
      const a = add(st.parentEmail, st.parentName, 'parent');
      const b = add(parentLogin?.email, parentLogin?.name || st.parentName, 'parent');
      reached = reached || a || b;
    }
    if (!reached) noEmail++; // nobody of this student (neither the student nor the parent) has an email
  }
  if (scope.teachers !== false) {
    for (const u of users) {
      if (u.role === 'teacher' && (!scope.batchId || (u.batchIds || []).includes(scope.batchId))) add(u.email, u.name, 'member');
    }
  }
  return { list, noEmail };
}

/** A test is coming: the students of the batch, their parents and the teachers of the batch get the date, the subject, the marks and what
 * it covers. The principal can send it for any batch; a teacher only for a test of the own subject in the own batches. */
route('/api/exams/notice-email', ['POST'], 'user', async (c) => {
  const s = c.store;
  const exam = (await s.find('exams')).find((x: any) => x.id === c.body().examId);
  if (!exam) throw new HttpError(404, 'Test not found.');
  if (c.user.role === 'teacher') {
    const own = (c.user.batchIds || []).includes(exam.batchId);
    const sameSubject = String(c.user.subject || '').trim().toLowerCase() === String(exam.subject || '').trim().toLowerCase();
    if (!own || !sameSubject) throw new HttpError(403, 'You can send a test notice only for a test of your own subject in your own batches.');
  } else if (c.user.role !== 'admin') {
    throw new HttpError(403, 'Only the principal or the teacher can send a test notice.');
  }
  const coaching = await coachingName(c, s);
  const { list, noEmail } = await receiversOf(s, { batchId: exam.batchId }, c.user.email || '');
  const topics = Array.isArray(exam.syllabusTopics) ? exam.syllabusTopics.filter(Boolean).join(', ') : '';
  let sent = 0;
  for (const r of list) {
    const [ok] = mail(
      r.email,
      `Test notice: ${exam.title} (${exam.subject}) on ${exam.date}`,
      'Test notice',
      [`There is a test at ${coaching} for ${exam.batchName || 'the batch'}. Please make sure the preparation is done.`, 'This email is only to tell you about the test. You do not have to answer it.'],
      {
        details: [
          ['Batch', exam.batchName || ''],
          ['Test', exam.title],
          ['Subject', exam.subject],
          ['Date', exam.date],
          ['Maximum marks', String(exam.maxMarks ?? '')],
          ['It covers', topics],
        ],
        from: fromPerson(c.user, coaching),
        button: [r.portal === 'parent' ? 'Sign in as Parent' : 'Open AcademiaOS', c.loginLink(r.portal)],
        note: r.portal === 'parent' ? 'In the parent login you see the tests, the results, the attendance and the fees of your child.' : 'You see the tests and the results in your login.',
        name: r.name,
      },
    );
    if (ok) sent++;
  }
  await s.audit(c.user, 'test-notice-email', `${exam.title}: ${sent} email(s)`);
  return { sent, noEmail };
});

/** The result of a test goes by email to the PARENT of every student who has a result (marks, pass or fail; absent is told too). The principal
 * can send it for any test; a teacher only for the test that he takes (his own subject in his own batch, and when the principal chose the
 * teacher of the test, only that teacher). It can be sent again. */
route('/api/exams/result-email', ['POST'], 'user', async (c) => {
  const s = c.store;
  const exam = (await s.find('exams')).find((x: any) => x.id === c.body().examId);
  if (!exam) throw new HttpError(404, 'Test not found.');
  if (c.user.role === 'teacher') {
    const own = (c.user.batchIds || []).includes(exam.batchId);
    const sameSubject = String(c.user.subject || '').trim().toLowerCase() === String(exam.subject || '').trim().toLowerCase();
    const takes = !exam.teacherId || exam.teacherId === c.user.id;
    if (!own || !sameSubject || !takes) throw new HttpError(403, 'You can send the result only of the test that you take.');
  } else if (c.user.role !== 'admin') {
    throw new HttpError(403, 'Only the principal or the teacher of the test can send the result.');
  }
  const results = exam.results && typeof exam.results === 'object' ? exam.results : {};
  if (!Object.keys(results).length) throw new HttpError(400, 'There are no marks for this test yet.');
  const coaching = await coachingName(c, s);
  const students = (await s.find('students')).filter((x: any) => results[x.id]);
  let sent = 0;
  let noEmail = 0;
  for (const st of students) {
    const to = text(st.parentEmail, 150).toLowerCase();
    if (!to.includes('@')) {
      noEmail++;
      continue;
    }
    const r = results[st.id];
    const absent = Boolean(r.absent);
    const pass = !absent && Number(r.marksObtained) >= Number(exam.passMarks);
    const outcome = absent ? 'Absent' : pass ? 'Pass' : 'Fail';
    const [ok] = mail(
      to,
      `Result of ${st.name}: ${exam.title} (${exam.subject}) - ${absent ? 'absent' : `${r.marksObtained}/${exam.maxMarks}`}`,
      'Test result',
      [absent ? `${st.name} was absent in the test at ${coaching}.` : `${st.name} got ${r.marksObtained} marks out of ${exam.maxMarks} in the test at ${coaching}.`, 'This email is only to tell you about the result. You do not have to answer it.'],
      {
        details: [
          ['Student', st.name],
          ['Test', exam.title],
          ['Subject', exam.subject],
          ['Date', exam.date],
          ['Marks', absent ? 'Absent' : `${r.marksObtained} / ${exam.maxMarks}`],
          ['Result', outcome],
          ['Remarks', text(r.remarks, 300)],
        ],
        accent: absent ? undefined : pass ? GREEN : RED,
        button: ['Sign in as Parent', c.loginLink('parent')],
        note: 'In the parent login you see all the tests and the results of your child.',
        name: st.parentName,
        from: fromPerson(c.user, coaching),
      },
    );
    if (ok) sent++;
  }
  await s.audit(c.user, 'test-result-email', `${exam.title}: ${sent} email(s)`);
  return { sent, noEmail };
});

/** The attendance of a month (YYYY-MM) goes by email to the parents (the principal presses it; the server also does it by itself for the last
 * month when a new month starts). */
route('/api/attendance/monthly-email', ['POST'], 'admin', async (c) => {
  const s = c.store;
  const month = String(c.body().month ?? '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400, 'Choose a month.');
  const coaching = await coachingName(c, s);
  const r = await sendMonthlyAttendance(s, coaching, month, c.user, c.loginLink('parent'));
  await s.audit(c.user, 'attendance-month-email', `${monthName(month)}: ${r.sent} email(s)`);
  return r;
});

/** Homework was given: the students of the batch, their parents and the teachers of the batch get a notice with the title, the subject, the
 * last day and what to do. Only to read. The principal can send it for any batch; a teacher only for the own subject in the own batches. */
route('/api/homework/notice-email', ['POST'], 'user', async (c) => {
  const s = c.store;
  const work = (await s.find('materials')).find((x: any) => x.id === c.body().materialId && x.type === 'homework');
  if (!work) throw new HttpError(404, 'Homework not found.');
  if (c.user.role === 'teacher') {
    const own = (c.user.batchIds || []).includes(work.batchId);
    const sameSubject = String(c.user.subject || '').trim().toLowerCase() === String(work.subject || '').trim().toLowerCase();
    if (!own || !sameSubject) throw new HttpError(403, 'You can send a homework notice only for the homework of your own subject in your own batches.');
  } else if (c.user.role !== 'admin') {
    throw new HttpError(403, 'Only the principal or the teacher can send a homework notice.');
  }
  const { sent, noEmail } = await mailHomework(c, s, work);
  await s.audit(c.user, 'homework-notice-email', `${work.title}: ${sent} email(s)`);
  return { sent, noEmail };
});

/** The email about a homework to the students, parents and teachers of its batch (the person who gives it does not get it). */
async function mailHomework(c: any, s: any, work: any): Promise<{ sent: number; noEmail: number }> {
  const coaching = await coachingName(c, s);
  const { list, noEmail } = await receiversOf(s, { batchId: work.batchId }, c.user.email || '');
  let sent = 0;
  for (const r of list) {
    const [ok] = mail(
      r.email,
      `Homework notice: ${work.title} (${work.subject})${work.dueDate ? `, submit by ${niceDay(work.dueDate)}` : ''}`,
      'Homework notice',
      [`Homework was given at ${coaching} for ${work.batchName || 'the batch'}.`, text(work.description, 1500), 'This email is only to tell you about the homework. You do not have to answer it.'].filter(Boolean),
      {
        details: [
          ['Homework', work.title],
          ['Subject', work.subject],
          ['Batch', work.batchName || ''],
          ['Submit by', work.dueDate ? niceDay(work.dueDate) : ''],
          ['Given by', work.teacherName || ''],
        ],
        from: fromPerson(c.user, coaching),
        button: [r.portal === 'parent' ? 'Sign in as Parent' : 'Open AcademiaOS', c.loginLink(r.portal)],
        note: r.portal === 'parent' ? 'In the parent login you see the homework of your child and if it is done.' : 'You see the homework in your login.',
        name: r.name,
      },
    );
    if (ok) sent++;
  }
  return { sent, noEmail };
}

/** A NEW notice of the Notice Board (a holiday, "the coaching is closed"...) also goes by email: to everybody of its audience (all = teachers,
 * students and parents; teachers; a batch = its students, parents and teachers). The author does not get his own notice. A mail that
 * fails never breaks the saving of the notice. */
async function mailNotices(c: any, s: any, known: string[], upsert: any[]): Promise<void> {
  const fresh = upsert.filter((a) => a && typeof a.id === 'string' && !known.includes(a.id));
  if (!fresh.length) return;
  const coaching = await coachingName(c, s);
  for (const a of fresh) {
    if (a.audience === 'batch' && !a.batchId) continue;
    const scope = a.audience === 'teachers' ? { students: false, parents: false } : a.audience === 'batch' ? { batchId: a.batchId } : {};
    const { list } = await receiversOf(s, scope, c.user.email || '');
    const title = text(a.title, 200);
    for (const r of list) {
      mail(r.email, `Notice: ${title}`, title, [text(a.body, 2000)], {
        details: [['Coaching', coaching], ['For', a.audience === 'batch' ? a.batchName || 'a batch' : a.audience === 'teachers' ? 'The teachers' : 'Everybody']],
        from: fromPerson(c.user, coaching),
        button: [r.portal === 'parent' ? 'Sign in as Parent' : 'Open AcademiaOS', c.loginLink(r.portal)],
        note: 'You find this notice on the Notice Board too.',
        name: r.name,
      });
    }
  }
}

/** The browser asks for changes since the version it already has. */
route('/api/sync', ['GET'], 'user', async (c) => {
  const s = c.store;
  const version = await s.version();
  const since = intParam(c.query('since'));
  if (since !== null && since === version) return { changed: false, version };

  const out: any = { changed: true, version, user: auth.publicUser(c.user), institute: await scopeInstitute(c.user, s) };
  const org = await c.root.orgGet(s.org);
  if (org) out.org = { id: org.id, name: org.name, city: org.city ?? '' };
  if (c.user.role === 'admin') out.users = (await s.usersAll()).map(auth.publicUser);
  return out;
});

/** The browser sends what changed: { students: { upsert: [...], remove: [ids] }, profile: {...} } */
/** A child was marked absent: the parent (with an email) is told at once. Once for each student and day, so saving the roll
 * call again or changing it back and forth does not mail again. Roll calls of old days are not mailed. */
async function mailAbsences(c: any, s: any, saved: any[], before: Map<string, any>): Promise<void> {
  const today = new Date(todayLocal() + 'T00:00:00').getTime();
  const students = new Map<string, any>((await s.find('students')).map((x: any) => [x.id, x]));
  const coaching = await coachingName(c, s);
  // the email comes in the name of the principal (whoever marked the roll call); only the parent gets it
  const principal = (await s.usersAll()).find((u: any) => u.role === 'admin' && (u.status || 'active') === 'active') || c.user;
  for (const rec of saved) {
    if (!rec || typeof rec.date !== 'string' || !rec.records || typeof rec.records !== 'object') continue;
    const age = (today - new Date(rec.date + 'T00:00:00').getTime()) / 86400000;
    if (!(age >= 0 && age <= 2)) continue;
    const old = before.get(rec.id)?.records || {};
    for (const [sid, status] of Object.entries<any>(rec.records)) {
      if ((status !== 'absent' && status !== 'late') || old[sid] === status) continue;
      const late = status === 'late';
      const st = students.get(sid);
      const to = text(st?.parentEmail, 150).toLowerCase();
      if (!st || !to || st.status === 'inactive') continue;
      if (!(await s.claimAbsenceMail(late ? `${rec.date}:${sid}:late` : `${rec.date}:${sid}`))) continue;
      const classOf = text(rec.subject, 60) ? `${text(rec.subject, 60)}${text(rec.teacherName, 80) ? ` (${text(rec.teacherName, 80)})` : ''}` : '';
      mail(to, `${st.name} was ${late ? 'late' : 'absent'} on ${rec.date}`, late ? 'Your child came late' : 'Your child was absent', [`${st.name} was marked ${late ? 'late' : 'absent'}${classOf ? ` in the ${text(rec.subject, 60)} class` : ''} at ${coaching}. If this is a mistake, please tell the office.`], {
        details: [
          ['Student', st.name],
          ['Date', rec.date],
          ['Batch', (st.batchName as string) || ''],
          ...(classOf ? ([['Class', classOf]] as [string, string][]) : []),
        ],
        button: ['Sign in as Parent', c.loginLink('parent')],
        note: 'In the parent login you see the attendance of your child day by day.',
        name: st.parentName,
        from: fromPerson(principal, coaching),
      });
    }
  }
}

/** Saves changes of the institute data ({ students: { upsert: [...], remove: [ids] }, profile: {...} }) with the rules of the role of the person.
 * The mails that belong to a roll call or to a notice go too. Used by the bulk route above and by the route of every module (routesModules.ts). */
export async function saveInstituteChanges(c: any, changes: any): Promise<{ version: number; adjusted: number }> {
  const s = c.store;
  const saved: any[] = Array.isArray(changes?.attendance?.upsert) ? changes.attendance.upsert : [];
  const ids = saved.map((a) => a?.id).filter((i) => typeof i === 'string');
  const before = new Map<string, any>(ids.length ? (await s.find('attendance', { _id: { $in: ids } })).map((x: any) => [x.id, x]) : []);
  const notices: any[] = Array.isArray(changes?.announcements?.upsert) ? changes.announcements.upsert : [];
  const noticeIds = notices.map((a) => a?.id).filter((i) => typeof i === 'string');
  const knownNotices: string[] = noticeIds.length ? (await s.find('announcements', { _id: { $in: noticeIds } })).map((x: any) => x.id) : [];
  const works: any[] = Array.isArray(changes?.materials?.upsert) ? changes.materials.upsert.filter((m: any) => m?.type === 'homework') : [];
  const workIds = works.map((m) => m?.id).filter((i) => typeof i === 'string');
  const workBefore = new Map<string, any>(workIds.length ? (await s.find('materials', { _id: { $in: workIds } })).map((x: any) => [x.id, x]) : []);
  const [summary, adjusted] = await applyChanges(c.user, s, changes);
  if (summary.length) {
    await s.bump();
    await s.audit(c.user, 'data', summary.join(', '));
  }
  if (saved.length) {
    try {
      await mailAbsences(c, s, saved, before); // a mail that fails never breaks the saving of the roll call
    } catch {
      /* the roll call is saved all the same */
    }
  }
  if (works.length) {
    // a homework that is new and confirmed (or that was just confirmed by its teacher) goes by email to the batch, once
    const saved2 = new Map<string, any>((await s.find('materials', { _id: { $in: workIds } })).map((x: any) => [x.id, x]));
    for (const id of workIds) {
      const now = saved2.get(id);
      const was = workBefore.get(id);
      if (!now || now.confirmed === false || (was && was.confirmed !== false)) continue;
      try {
        await mailHomework(c, s, now);
      } catch {
        /* the homework is saved all the same */
      }
    }
  }
  if (notices.length) {
    try {
      await mailNotices(c, s, knownNotices, notices);
    } catch {
      /* the notice is saved all the same */
    }
  }
  // adjusted: how many things the server changed itself (renumbered, photo moved): the browser must fetch them
  return { version: await s.version(), adjusted };
}

/** All the changes of one save in one call (the app uses it to send what was changed). Each module also has its own routes: routesModules.ts. */
route('/api/institute', ['PUT'], 'user', async (c) => {
  const b = c.body(INSTITUTE_BODY);
  return saveInstituteChanges(c, b.changes);
});

// ---------- accounts (principal only) ----------

const batchIdsOf = (value: any): string[] => (Array.isArray(value) ? value.filter((i) => typeof i === 'string') : []);

route('/api/users', ['POST'], 'admin', async (c) => {
  const s = c.store;
  const b = c.body(1024 * 1024); // (the photo of the identity card of a teacher is in it)
  const email = text(b.email).toLowerCase();
  const role = b.role;
  // one coaching has one principal: nobody can add another one
  if (!['teacher', 'student'].includes(role)) throw new HttpError(400, 'Choose a valid role. A coaching has only one principal.');
  if (!text(b.name)) throw new HttpError(400, 'Please enter the full name.');
  checkName(text(b.name), 'name');
  checkEmail(email);
  checkPassword(b.password);
  if (await emailTaken(c, email)) throw new HttpError(409, 'An account with this email already exists.');
  // the registration details of a teacher (personal data, qualification, the agreement): checked before anything is saved
  const details = role === 'teacher' && b.details ? cleanTeacherDetails(b.details) : null;
  if (details) {
    if (!String(b.phone ?? '').replace(/\D/g, '')) throw new HttpError(400, 'Please enter the primary contact number of the teacher.');
    // one teacher is not added twice: the same contact number
    cleanTeacherPhone(b.phone, details.countryCode); // (the number has exactly 10 digits)
    const phone10 = String(b.phone).replace(/\D/g, '').slice(-10);
    for (const other of await s.usersAll()) {
      if (other.role !== 'teacher') continue;
      if (last10(String(other.phone ?? '')) === phone10) throw new HttpError(409, 'A teacher with this contact number is already added.');
    }
  }

  const isParent = role === 'student' && b.isParent === true;
  if (role === 'student') {
    const studentId = b.studentId;
    if (!studentId || typeof studentId !== 'string') throw new HttpError(400, 'Please choose the student record for this account.');
    if (await s.userByStudent(studentId, isParent)) {
      throw new HttpError(409, isParent ? 'This student already has a parent login.' : 'This student already has an account.');
    }
    if (!(await s.getItem('students', studentId))) throw new HttpError(400, 'That student record does not exist.');
  }

  const user = auth.buildUser(
    {
      name: text(b.name),
      email,
      password: b.password,
      role,
      phone: details ? cleanTeacherPhone(b.phone, details.countryCode) : text(b.phone, 30),
      subject: text(b.subject),
      batchIds: batchIdsOf(b.batchIds),
      studentId: role === 'student' ? b.studentId : null,
      isParent,
    },
    'active',
  );
  user.mustChangePassword = true; // the principal chose this password, so the person has to choose an own one
  if (details) {
    user.details = details; // (never in the public list of the accounts: only the principal can read it, below)
    user.mustAcceptRules = true; // the teacher reads and agrees to the rules and regulations at the first sign in
  }
  if (role === 'student' && b.acceptRules === true) user.mustAcceptRules = true; // (the admission form: the student or the parent reads and agrees to the rules at the first sign in)
  await addUserOrConflict(c, user);
  await s.bump();
  await s.audit(c.user, 'user-add', `${user.email} (${roleLabel(role)})`);
  // A new TEACHER is told to the bell. A student is not: the admission form already put "new student" in the bell, and it makes the
  // login right after (this route), so a second line would show every new student twice.
  if (!isParent && role === 'teacher') {
    await notifyNewPerson(s, 'new_teacher', user.name, `${user.name} was added as a teacher.`);
  }
  await welcomeMail(c, s, user, b.password);
  if (details) await mailRulesToTeacher(c, s, user);
  return { user: auth.publicUser(user) };
});

/** The rules and regulations for the teachers of this coaching (the page of the principal and of the teachers, and the first sign in of a new teacher). */
/** The rules and regulations go to the new teacher by email (the whole text). The teacher agrees to them at the first sign in. */
async function mailRulesToTeacher(c: any, s: any, user: any): Promise<void> {
  try {
    const coaching = await coachingName(c, s);
    const rules = rulesFor(coaching);
    mail(user.email, `Rules and regulations of ${coaching}: please read and agree`, rules.title, rulesAsLines(rules), {
      details: [['Coaching', coaching], ['Teacher', user.name]],
      button: ['Sign in and agree', c.loginLink('member')],
      note: 'At your first sign in a page with these rules asks for your agreement. You can read the rules again at any time in the page Rules & Regulations.',
      name: user.name,
      from: c.user ? fromPerson(c.user, coaching) : undefined,
    });
  } catch {
    /* a courtesy: the account is made all the same */
  }
}

route('/api/rules', ['GET'], 'user', async (c) => {
  const coaching = await coachingName(c, c.store);
  // a student and a parent read the rules for students and parents; a teacher the rules for the teachers; the principal reads both (?for=student)
  const forStudents = c.user.role === 'student' || (c.user.role === 'admin' && c.query('for') === 'student');
  return {
    coaching,
    audience: forStudents ? 'student' : 'teacher',
    rules: forStudents ? studentRulesFor(coaching) : rulesFor(coaching),
    mustAccept: Boolean(c.user.mustAcceptRules),
    acceptedAt: c.user.rulesAcceptedAt ?? null,
  };
});

/** The person who agreed (teacher, student or parent) gets an email too: the proof that he or she accepted the rules and regulations. */
function confirmAgreementToPerson(c: any, coaching: string, kind: 'teacher' | 'student' | 'parent', studentName?: string): void {
  try {
    const user = c.user;
    mail(user.email, `You agreed to the rules and regulations of ${coaching}`, 'Thank you: you agreed to the rules', [
      `You read the rules and regulations of ${coaching} and agreed to follow them. Please keep this email as a proof.`,
      'You can read the rules again at any time in the page Rules & Regulations.',
    ], {
      details: [
        ['Coaching', coaching],
        [kind === 'teacher' ? 'Teacher' : kind === 'parent' ? 'Parent' : 'Student', user.name],
        ...(kind === 'parent' && studentName ? ([['Student', studentName]] as [string, string][]) : []),
        ['Agreed on', niceDay(String(user.rulesAcceptedAt).slice(0, 10))],
      ],
      name: user.name,
    });
  } catch {
    /* a courtesy: the agreement is kept all the same */
  }
}

/** The teacher agrees to the rules and regulations (the first sign in): the date is kept and the principal is told by email. */
route('/api/rules/accept', ['POST'], 'user', async (c) => {
  if (c.user.role !== 'teacher' && c.user.role !== 'student') throw new HttpError(403, 'Only a teacher, a student or a parent agrees to the rules.');
  if (c.body().agree !== true) throw new HttpError(400, 'Please tick the box to agree to the rules and regulations.');
  if (!c.user.rulesAcceptedAt) {
    c.user.rulesAcceptedAt = nowIso();
    if (c.user.details) c.user.details.rulesAcceptedByTeacher = c.user.rulesAcceptedAt;
  }
  delete c.user.mustAcceptRules;
  await c.store.saveUser(c.user);
  await c.store.bump();
  await c.store.audit(c.user, 'rules-accepted', c.user.email);
  const coaching = await coachingName(c, c.store);
  if (c.user.role === 'student') {
    // a student or a parent agreed: the principal is told by email (like for a teacher)
    const isParent = Boolean(c.user.isParent);
    const kid = c.user.studentId ? await c.store.getItem('students', c.user.studentId) : null;
    const who = isParent ? `${c.user.name} (parent of ${kid?.name ?? 'the student'})` : c.user.name;
    await tellPrincipals(
      c,
      c.store,
      `${who} agreed to the rules and regulations`,
      `${isParent ? 'A parent' : 'A student'} agreed to the rules`,
      [`${who} read the rules and regulations of ${coaching} for students and parents and agreed to follow them.`],
      [
        [isParent ? 'Parent' : 'Student', c.user.name],
        ...(isParent && kid ? ([['Student', kid.name]] as [string, string][]) : []),
        ['Email', c.user.email],
        ['Agreed on', niceDay(String(c.user.rulesAcceptedAt).slice(0, 10))],
      ],
      fromPerson(c.user, coaching),
    );
    confirmAgreementToPerson(c, coaching, isParent ? 'parent' : 'student', kid?.name);
    return { user: auth.publicUser(c.user) };
  }
  confirmAgreementToPerson(c, coaching, 'teacher');
  await tellPrincipals(c, c.store, `${c.user.name} agreed to the rules and regulations`, `${c.user.name} agreed to the rules`, [`${c.user.name} read the rules and regulations of ${coaching} and agreed to follow them.`], [['Teacher', c.user.name], ['Email', c.user.email], ['Agreed on', niceDay(String(c.user.rulesAcceptedAt).slice(0, 10))]], fromPerson(c.user, coaching));
  return { user: auth.publicUser(c.user) };
});

/** The district and the state of a PIN code or a ZIP code (the form of a new teacher fills them in). Only the principal asks. */
route('/api/postal/<country>/<code>', ['GET'], 'admin', async (c) => {
  const place = await lookupPostal(String(c.req.params.country), String(c.req.params.code));
  if (!place) throw new HttpError(404, 'This postal code was not found.');
  return place;
});

/** The registration details of a teacher: only the principal reads them (they hold the photo of the identity card). */
route('/api/users/<user_id>/details', ['GET'], 'admin', async (c) => {
  const target = await c.store.userById(c.req.params.user_id as string);
  if (!target || target.role !== 'teacher') throw new HttpError(404, 'Teacher not found.');
  await c.store.audit(c.user, 'teacher-details-read', target.email);
  return { name: target.name, email: target.email, phone: target.phone ?? '', subject: target.subject ?? '', createdAt: target.createdAt ?? '', rulesAcceptedAt: target.rulesAcceptedAt ?? null, details: target.details ?? null };
});

/** The rules and regulations for students and parents go by email to the student and to the parent of one student (the admission form has a box for it). */
route('/api/students/<student_id>/send-rules', ['POST'], 'admin', async (c) => {
  const s = c.store;
  const student = await s.getItem('students', c.req.params.student_id as string);
  if (!student) throw new HttpError(404, 'Student not found.');
  const coaching = await coachingName(c, s);
  const rules = studentRulesFor(coaching);
  const sent: string[] = [];
  const targets: [string, string, string][] = [
    [text(student.email, 150).toLowerCase(), student.name, 'Student'],
    [text(student.parentEmail, 150).toLowerCase(), student.parentName || `Parent of ${student.name}`, 'Parent'],
  ];
  for (const [to, name, who] of targets) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.endsWith('@example.com') || sent.includes(to)) continue; // (an invented address is not mailed)
    mail(to, `Rules and regulations of ${coaching}: please read`, rules.title, rulesAsLines(rules), {
      details: [['Coaching', coaching], ['Student', student.name], [who, name]],
      button: ['Sign in and read', c.loginLink('member')],
      note: 'At the first sign in a page with these rules asks for your agreement. You can read the rules again at any time in the page Rules & Regulations.',
      name,
      from: fromPerson(c.user, coaching),
    });
    sent.push(to);
  }
  await s.audit(c.user, 'student-rules-mailed', `${student.name} (${sent.length})`);
  return { sent };
});

/** The receipt of a fee that a parent paid goes to the parent by email as a PDF. The principal's browser makes the PDF (the receipt of the page) and sends it
 * here; the server checks that the receipt and the parent exist and that the file is a small PDF. */
route('/api/transactions/<tx_id>/email-receipt', ['POST'], 'admin', async (c) => {
  const s = c.store;
  const tx = await s.getItem('transactions', c.req.params.tx_id as string);
  if (!tx) throw new HttpError(404, 'Receipt not found.');
  if (tx.status === 'cancelled') throw new HttpError(400, 'This receipt is cancelled.');
  const b = c.body(2 * 1024 * 1024);
  const raw = typeof b.pdf === 'string' ? b.pdf.replace(/^data:application\/pdf;base64,/, '') : '';
  if (!raw || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw new HttpError(400, 'The receipt PDF is missing.');
  const pdf = Buffer.from(raw, 'base64');
  if (pdf.length < 100 || pdf.length > 1_000_000 || pdf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(400, 'The receipt must be a small PDF file.');
  const student = await s.getItem('students', tx.studentId);
  const to = text(student?.parentEmail, 150).toLowerCase();
  if (!student || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { sent: false, reason: 'no-email' };
  const coaching = await coachingName(c, s);
  const money = `Rs. ${Number(tx.amount || 0).toLocaleString('en-IN')}`;
  const [queued] = mail(
    to,
    `Fee receipt ${tx.receiptNo} from ${coaching}`,
    'Your fee receipt',
    [`We received ${money} for ${student.name}. The receipt is attached to this email as a PDF. Please keep it.`],
    {
      details: [
        ['Receipt no', tx.receiptNo],
        ['Student', student.name],
        ['Amount received', money],
        ['Paid by', tx.paymentMethod],
        ['Date', tx.date],
        ...(typeof tx.balanceAfter === 'number' ? ([['Balance due', `Rs. ${Number(tx.balanceAfter).toLocaleString('en-IN')}`]] as [string, string][]) : []),
      ],
      button: ['Sign in as Parent', c.loginLink('parent')],
      note: 'In the parent login you also see all the receipts and the fees of your child.',
      name: student.parentName,
      from: fromPerson(c.user, coaching),
    },
    [{ filename: `Receipt-${String(tx.receiptNo).replace(/[^A-Za-z0-9_-]/g, '')}.pdf`, content: pdf, contentType: 'application/pdf' }],
  );
  await s.audit(c.user, 'receipt-emailed', `${tx.receiptNo} -> ${student.name}`);
  return { sent: queued, reason: queued ? '' : 'mail-not-set-up' };
});

// ---------- documents of a student (Aadhaar card, TC, character certificate...): only the principal adds and reads them ----------

const DOCUMENT_KINDS: Record<string, string> = {
  aadhaar: 'Aadhaar card',
  tc: 'Transfer certificate (TC)',
  character: 'Character certificate',
  migration: 'Migration certificate',
  marksheet: '10th marksheet',
  other: 'Other document',
};

route('/api/students/<student_id>/documents', ['GET'], 'admin', async (c) => {
  const id = c.req.params.student_id as string;
  if (!(await c.store.getItem('students', id))) throw new HttpError(404, 'Student not found.');
  return { documents: await c.store.listDocuments(id) };
});

route('/api/students/<student_id>/documents', ['POST'], 'admin', async (c) => {
  const id = c.req.params.student_id as string;
  if (!(await c.store.getItem('students', id))) throw new HttpError(404, 'Student not found.');
  const b = c.body(3 * 1024 * 1024);
  const kind = String(b.kind ?? '');
  if (!DOCUMENT_KINDS[kind]) throw new HttpError(400, 'Choose which document it is.');
  if (typeof b.image !== 'string') throw new HttpError(400, 'Add the picture of the document.');
  const { contentType, data } = parsePhotoDataUrl(b.image); // (only a small JPG, PNG or WebP picture)
  // "other" can be added many times; each of the others is one document (a new one replaces the old one)
  const name = kind === 'other' ? `other-${newId('d')}` : kind;
  const label = kind === 'other' ? text(b.label, 60) || DOCUMENT_KINDS.other : DOCUMENT_KINDS[kind];
  await c.store.savePhoto(`doc-${id}-${name}`, contentType, data, { kind, label });
  await c.store.audit(c.user, 'student-document', `${label}`);
  return { documents: await c.store.listDocuments(id) };
});

route('/api/users/<user_id>/approve', ['POST'], 'admin', async (c) => {
  const s = c.store;
  const target = await s.userById(c.req.params.user_id);
  if (!target) throw new HttpError(404, 'Request not found.');
  const b = c.body();
  target.status = 'active';
  if (target.role === 'teacher') target.batchIds = Array.isArray(b.batchIds) ? batchIdsOf(b.batchIds) : target.batchIds || [];
  await s.saveUser(target);
  await s.bump();
  await s.audit(c.user, 'user-approve', target.email);
  const coaching = await coachingName(c, s);
  mail(target.email, `Your account for ${coaching} is approved`, 'Your account is approved', ['You can sign in now with your email and the password you chose.'], {
    details: [
      ['Coaching', coaching],
      ['Sign in with', target.email],
    ],
    button: ['Sign in', c.loginLink(portalOf(target.role, Boolean(target.isParent)))],
    accent: GREEN,
    name: target.name,
    from: fromPerson(c.user, coaching),
  });
  return ok();
});

route('/api/users/<user_id>/reject', ['POST'], 'admin', async (c) => {
  const s = c.store;
  const userId = c.req.params.user_id as string;
  const target = await s.userById(userId);
  if (!target) throw new HttpError(404, 'Request not found.');
  if ((target.status || 'active') !== 'pending') throw new HttpError(400, 'Only pending requests can be rejected.');
  await s.removeUser(userId);
  await s.bump();
  await s.audit(c.user, 'user-reject', target.email);
  const coaching = await coachingName(c, s);
  mail(
    target.email,
    `Your request for ${coaching} was not approved`,
    'Your request was not approved',
    ['Sorry, the principal could not approve your request. You can ask the principal of the coaching for help.'],
    { details: [['Coaching', coaching]], button: ['Visit AcademiaOS', c.siteUrl()], accent: RED, name: target.name, from: fromPerson(c.user, coaching) },
  );
  return ok();
});

route('/api/users/<user_id>/batches', ['PUT'], 'admin', async (c) => {
  const s = c.store;
  const target = await s.userById(c.req.params.user_id);
  if (!target || target.role !== 'teacher') throw new HttpError(404, 'Teacher account not found.');
  const b = c.body();
  if (!Array.isArray(b.batchIds)) throw new HttpError(400, 'batchIds must be a list.');
  target.batchIds = batchIdsOf(b.batchIds);
  await s.saveUser(target);
  await s.bump();
  await s.audit(c.user, 'user-batches', target.email);
  return ok();
});

route('/api/users/<user_id>/reset-password', ['POST'], 'admin', async (c) => {
  const s = c.store;
  const next = c.body().newPassword;
  checkPassword(next);
  const target = await s.userById(c.req.params.user_id);
  if (!target) throw new HttpError(404, 'User not found.');
  auth.setPassword(target, next);
  delete target.resetRequestedAt;
  if (target.id !== c.user.id) target.mustChangePassword = true; // the person has to choose an own password at the next sign in
  await s.saveUser(target);
  if (target.id === c.user.id) await auth.destroySessionsOf(s, target.id, c.token);
  else await auth.destroySessionsOf(s, target.id);
  await s.audit(c.user, 'user-reset-password', target.email);
  return ok();
});

route('/api/users/<user_id>', ['DELETE'], 'admin', async (c) => {
  const s = c.store;
  const userId = c.req.params.user_id as string;
  const target = await s.userById(userId);
  if (!target) throw new HttpError(404, 'User not found.');
  if (target.id === c.user.id) throw new HttpError(400, 'You cannot remove your own account.');
  if (target.role === 'admin' && (await s.adminCount()) <= 1) throw new HttpError(400, 'At least one administrator is required.');
  await s.removeUser(userId);
  await auth.destroySessionsOf(s, userId);
  await s.bump();
  await s.audit(c.user, 'user-remove', target.email);
  return ok();
});

route('/api/audit', ['GET'], 'admin', async (c) => {
  const limit = Math.min(1000, Math.max(1, intParam(c.query('limit')) || 200));
  return { entries: await c.store.auditRecent(limit) };
});

/** A student marks a homework of the own batch as done (or takes the mark back). Only the student can do it. */
route('/api/homework/<material_id>', ['PUT'], 'user', async (c) => {
  if (c.user.role !== 'student' || c.user.isParent) throw new HttpError(403, 'Only a student marks homework as done.');
  const s = c.store;
  const materialId = c.req.params.material_id as string;
  const me = c.user.studentId ? await s.getItem('students', c.user.studentId) : null;
  const material = await s.getItem('materials', materialId);
  if (!me || !material || material.batchId !== me.batchId || material.type !== 'homework') throw new HttpError(404, 'Homework not found.');
  const subId = `${materialId}:${me.id}`;
  if (c.body().done === false) await s.applyList('submissions', [], [subId]);
  else await s.applyList('submissions', [{ id: subId, materialId, studentId: me.id, doneAt: nowIso() }], []);
  await s.bump();
  return ok();
});

// ---------- leave of a student and of a teacher ----------
// A student asks the principal for leave (dates + the full reason). The principal calls the parent to check the reason and then
// approves or rejects it. Only an APPROVED leave is a leave. Nobody writes this list through the normal data sync.

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MIN_REASON = 15;
const LEAVE_KINDS = {
  student: ['Sick', 'Family function', 'Travel', 'Exam / other class', 'Other'],
  teacher: ['Sick', 'Casual', 'Family function', 'Travel', 'Other'],
};
const MAX_LEAVE_DAYS = 30;
const dayNumber = (iso: string): number => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const niceDay = (iso: string): string => `${parseInt(iso.slice(8, 10), 10)} ${MONTHS[parseInt(iso.slice(5, 7), 10) - 1]} ${iso.slice(0, 4)}`;
const leaveDays = (l: any): string => (l.fromDate === l.toDate ? `on ${niceDay(l.fromDate)}` : `from ${niceDay(l.fromDate)} to ${niceDay(l.toDate)}`);

/** The same news that the principal gets goes to the PARENT of the student as a text (in the bell and on the Notice Board of the
 * parent login): the child asked for leave / the principal answered. A courtesy: a failure never breaks the leave itself. */
async function tellParentAboutLeave(c: any, leave: any, kind: 'asked' | 'approved' | 'rejected'): Promise<void> {
  try {
    const s = c.store;
    const coaching = await coachingName(c, s);
    const hello = `Dear ${leave.parentName || 'Parent'}, `;
    const who = `your ward ${leave.studentName}${leave.rollNo ? ` (Roll No: ${leave.rollNo})` : ''}`;
    const content =
      kind === 'asked'
        ? `${hello}${who} has sent a notice to the principal: ${leave.studentName} wants to take leave ${leaveDays(leave)} (${leave.kind ? `${leave.kind}; ` : ''}reason given: "${leave.reason}"). The principal may call you to confirm it. If this is not true, please tell him. - ${coaching}`
        : kind === 'approved'
        ? `${hello}the principal has approved the leave of ${who} ${leaveDays(leave)}, after confirming the reason. - ${coaching}`
        : `${hello}the principal did not give the leave to ${who} ${leaveDays(leave)}.${leave.decisionNote ? ` Reason: ${leave.decisionNote}.` : ''} Please send ${leave.studentName} to the class. - ${coaching}`;
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const timestamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    await s.applyList(
      'notificationLogs',
      [
        {
          id: `log-leave-${leave.id}-${kind}`,
          timestamp,
          type: 'leave',
          channel: 'whatsapp',
          recipientName: leave.parentName || 'Parent',
          recipientPhone: leave.parentPhone || '',
          studentId: leave.studentId,
          studentName: leave.studentName,
          content,
          status: 'sent',
        },
      ],
      [],
    );
    await s.bump();
  } catch {
    /* a courtesy */
  }
}

/** The same news also goes by EMAIL (a courtesy: a failed email never breaks the leave). Who gets what:
 *   a student asks    the principal (to answer it), the parent, and the teachers of the batch of the student (so they know why the student
 *                     is not in the class)
 *   a teacher asks    the principal only
 *   the answer        the person who asked (the student / the teacher), the parent of the student and, when the leave is approved, the
 *                     teachers of the batch */
async function emailAboutLeave(c: any, leave: any, stage: 'asked' | 'approved' | 'rejected'): Promise<void> {
  try {
    const s = c.store;
    const coaching = await coachingName(c, s);
    const users = (await s.usersAll()).filter((u: any) => (u.status || 'active') === 'active');
    const isTeacherLeave = leave.role === 'teacher';
    const days = leaveDays(leave);
    const who: string = leave.studentName;
    const sent = new Set<string>(); // one email per address
    const send = (to: string | undefined, subject: string, heading: string, lines: string[], look: any) => {
      const address = String(to ?? '').trim().toLowerCase();
      if (!address.includes('@') || sent.has(address)) return;
      sent.add(address);
      mail(to as string, subject, heading, lines, { ...look, from: stage === 'asked' ? (asker ? fromPerson(asker, coaching) : undefined) : fromPerson(c.user, coaching) });
    };
    const detailRows: [string, any][] = isTeacherLeave
      ? [['Teacher', who], ['Subject', leave.subject], ['Leave', `${days.replace(/^(on|from) /, '')}`], ['Type', leave.kind], ['Medical certificate', leave.proofUrl ? 'Photo attached (open it in the app)' : leave.hasProof ? 'Has one and can show it' : ''], ['Coaching', coaching]]
      : [['Student', who], ['Batch', leave.batchName], ['Roll No', leave.rollNo], ['Leave', `${days.replace(/^(on|from) /, '')}`], ['Type', leave.kind], ['Parent', [leave.parentName, leave.parentPhone].filter(Boolean).join(' · ')], ['Medical certificate', leave.proofUrl ? 'Photo attached (open it in the app)' : leave.hasProof ? 'Has one and can show it' : ''], ['Coaching', coaching]];
    const reasonLine = `Reason: ${leave.reason}`;

    const admins = users.filter((u: any) => u.role === 'admin');
    // the parent: the email on the admission form and the email of the parent login
    const student = !isTeacherLeave && leave.studentId ? await s.getItem('students', leave.studentId) : null;
    const parentLogin = !isTeacherLeave ? users.find((u: any) => u.role === 'student' && u.isParent && u.studentId === leave.studentId) : null;
    const parents = [{ email: student?.parentEmail, name: leave.parentName }, { email: parentLogin?.email, name: parentLogin?.name || leave.parentName }];
    // the teachers of the batch of the student
    const teachers = isTeacherLeave ? [] : users.filter((u: any) => u.role === 'teacher' && (u.batchIds || []).includes(leave.batchId));
    // the person who asked
    const asker = isTeacherLeave ? users.find((u: any) => u.id === leave.teacherId) : users.find((u: any) => u.role === 'student' && !u.isParent && u.studentId === leave.studentId);
    const askerEmail: string = (asker?.email || student?.email || '').trim(); // the email written for this person (it shows in the subject)

    if (stage === 'asked') {
      for (const a of admins) {
        send(a.email, `Leave request: ${who}${askerEmail ? ` (${askerEmail})` : ''} wants leave ${days}`, `${isTeacherLeave ? 'Teacher ' : ''}${who} has asked for leave ${days}`, [reasonLine, isTeacherLeave ? 'Please approve the leave or write why it is not given.' : 'Please call the parent to check the reason, then approve the leave or write why it is not given. You find the request on the Notice Board.'], { details: detailRows, button: ['Open the Notice Board', c.loginLink('admin')], name: a.name });
      }
      if (!isTeacherLeave) {
        for (const pr of parents) {
          send(pr.email, `${who} has asked for leave ${days}`, `${who} has sent a notice to the principal and wants to take leave ${days}`, [reasonLine, 'The principal may call you to confirm the reason. If this is not true, please tell him.'], { details: detailRows, button: ['Open AcademiaOS', c.loginLink('parent')], name: pr.name });
        }
        for (const t of teachers) {
          send(t.email, `${who} (${leave.batchName}) has asked for leave ${days}`, `${who} of ${leave.batchName || 'your batch'} may not be in the class ${days}`, [`${who} has asked the principal for leave. ${reasonLine}`, 'The principal has not answered yet. You get another email when he does.'], { details: detailRows, button: ['Open AcademiaOS', c.loginLink('member')], name: t.name });
        }
      }
      return;
    }

    const approved = stage === 'approved';
    const answer = approved ? 'approved' : 'not given';
    const note = leave.decisionNote ? `Note of the principal: ${leave.decisionNote}` : '';
    const look = (name: string, portal: string) => ({ details: detailRows, accent: approved ? GREEN : RED, button: ['Open AcademiaOS', c.loginLink(portal)] as [string, string], name });
    // the person who asked
    send(asker?.email, `Your leave ${days} is ${answer}`, approved ? `Your leave ${days} is approved` : `Your leave ${days} is not given`, [note || (approved ? 'You can take the leave.' : 'Please come as usual.')].filter(Boolean), look(asker?.name || who, isTeacherLeave ? 'member' : 'member'));
    if (!isTeacherLeave) {
      for (const pr of parents) {
        send(pr.email, `Leave of ${who} ${days} is ${answer}`, approved ? `The principal approved the leave of ${who} ${days}` : `The principal did not give the leave of ${who} ${days}`, [reasonLine, note].filter(Boolean), look(pr.name, 'parent'));
      }
      if (approved) {
        for (const t of teachers) {
          send(t.email, `${who} (${leave.batchName}) is on leave ${days}`, `${who} of ${leave.batchName || 'your batch'} will not be in the class ${days}`, [`The principal approved the leave. ${reasonLine}`], look(t.name, 'member'));
        }
      }
    }
  } catch {
    /* a courtesy */
  }
}

route('/api/leaves', ['POST'], 'user', async (c) => {
  // a student or a teacher asks (a parent only reads); the form is the same, the teacher has no parent and no batch
  const isStudent = c.user.role === 'student' && !c.user.isParent;
  const isTeacher = c.user.role === 'teacher';
  if (!isStudent && !isTeacher) throw new HttpError(403, 'Only a student or a teacher asks for leave.');
  const s = c.store;
  const me = isStudent && c.user.studentId ? await s.getItem('students', c.user.studentId) : null;
  if (isStudent && !me) throw new HttpError(404, 'Student not found.');
  const b = c.body(3 * 1024 * 1024); // (it can carry the photo of a medical certificate)
  const fromDate = text(b.fromDate, 10);
  const toDate = text(b.toDate, 10) || fromDate;
  const reason = text(b.reason, 600);
  const kinds = isStudent ? LEAVE_KINDS.student : LEAVE_KINDS.teacher;
  const kind = kinds.includes(text(b.kind, 30)) ? text(b.kind, 30) : '';
  const signature = text(b.signature, 80);
  if (!ISO_DAY.test(fromDate) || !ISO_DAY.test(toDate) || Number.isNaN(Date.parse(fromDate)) || Number.isNaN(Date.parse(toDate))) throw new HttpError(400, 'Choose the dates of the leave.');
  if (fromDate < todayLocal()) throw new HttpError(400, 'Ask for leave before the day, not for a day that is already over.');
  if (toDate < fromDate) throw new HttpError(400, 'The last day cannot be before the first day.');
  if (dayNumber(toDate) - dayNumber(fromDate) + 1 > MAX_LEAVE_DAYS) throw new HttpError(400, `One request can be for ${MAX_LEAVE_DAYS} days at most.`);
  if (reason.length < MIN_REASON) throw new HttpError(400, `Write the full reason for the leave (at least ${MIN_REASON} letters): why do you need it?`);
  if (b.declaration !== true) throw new HttpError(400, 'Tick that the details are correct.');
  // a medical certificate (a photo) can be attached to a SICK leave only
  const proofUrl: string = typeof b.proof === 'string' ? b.proof : '';
  if (proofUrl && kind !== 'Sick') throw new HttpError(400, 'A medical certificate can be attached to a sick leave only.');
  const proof = proofUrl ? parsePhotoDataUrl(proofUrl) : null; // (a wrong or too big image is refused here, before anything is written)
  if (signature.length < 3) throw new HttpError(400, 'Type your full name as the signature.');
  const mine = await s.find('leaveRequests', { ...(isStudent ? { studentId: me.id } : { teacherId: c.user.id }), status: { $in: ['pending', 'approved'] } });
  if (mine.some((l) => l.fromDate <= toDate && fromDate <= l.toDate)) throw new HttpError(409, 'You already have a leave request for these days.');
  const id = newId('leave');
  // the certificate is kept apart (like a student photo); the request only has its address, which only the principal and the student get
  // (the person says that a certificate exists: the tick; the photo of it is optional and helps the principal to be sure)
  let certificate: { hasProof: boolean; proofUrl?: string } = { hasProof: b.hasProof === true && kind === 'Sick' };
  if (proof) {
    const token = await s.savePhoto(`proof-${id}`, proof.contentType, proof.data);
    certificate = { hasProof: true, proofUrl: s.photoUrl(`proof-${id}`, token) };
  }
  const common = { id, fromDate, toDate, reason, kind, ...certificate, signature, status: 'pending', createdAt: nowIso() };
  let record: any;
  if (isStudent) {
    const batch = me.batchId ? await s.getItem('batches', me.batchId) : null;
    record = {
      ...common,
      role: 'student',
      studentId: me.id,
      studentName: me.name,
      rollNo: me.rollNo ?? '',
      batchId: me.batchId ?? '',
      batchName: batch?.name ?? '',
      parentName: me.parentName ?? '',
      parentPhone: me.parentPhone ?? '',
    };
  } else {
    // studentName holds the NAME of the person for both roles (the old field); a teacher has no roll number, batch or parent here
    record = { ...common, role: 'teacher', teacherId: c.user.id, studentName: c.user.name, subject: c.user.subject ?? '' };
  }
  await s.applyList('leaveRequests', [record], []);
  await s.bump();
  await s.audit(c.user, 'leave-ask', `${record.studentName} ${fromDate}..${toDate}`);
  if (isStudent) await tellParentAboutLeave(c, record, 'asked'); // the parent of a student gets the same news; nobody else
  await emailAboutLeave(c, record, 'asked');
  return { ok: true, id };
});

/** The principal decides (approved / rejected); the person who asked can take back a request that is still waiting (cancelled). */
route('/api/leaves/<leave_id>', ['PUT'], 'user', async (c) => {
  const s = c.store;
  const leave = await s.getItem('leaveRequests', c.req.params.leave_id as string);
  if (!leave) throw new HttpError(404, 'Leave request not found.');
  if (leave.status !== 'pending') throw new HttpError(409, 'This request was already answered.');
  const b = c.body();
  const decision = text(b.decision, 20);
  const isTeacherLeave = leave.role === 'teacher';

  const isStudent = c.user.role === 'student' && !c.user.isParent;
  if (isStudent || c.user.role === 'teacher') {
    const own = isStudent ? leave.studentId === c.user.studentId : leave.teacherId === c.user.id;
    if (!own) throw new HttpError(404, 'Leave request not found.');
    if (decision !== 'cancelled') throw new HttpError(403, 'Only the principal approves or rejects leave.');
    await s.applyList('leaveRequests', [{ ...leave, status: 'cancelled', decidedAt: nowIso() }], []);
    await s.bump();
    return ok();
  }

  if (c.user.role !== 'admin') throw new HttpError(403, 'Only the principal approves or rejects leave.');
  if (decision !== 'approved' && decision !== 'rejected') throw new HttpError(400, 'Approve or reject the leave.');
  const note = text(b.note, 400);
  // a student's reason is checked with the parent by a call; a teacher has no parent to call
  if (decision === 'approved' && !isTeacherLeave && b.parentConfirmed !== true) throw new HttpError(400, 'Call the parent and confirm the reason first, then tick that you did.');
  if (decision === 'rejected' && note.length < 5) throw new HttpError(400, 'Write why the leave is not given.');
  await s.applyList(
    'leaveRequests',
    [{ ...leave, status: decision, decisionNote: note, decidedAt: nowIso(), decidedBy: c.user.name, ...(decision === 'approved' && !isTeacherLeave ? { parentConfirmedBy: c.user.name } : {}) }],
    [],
  );
  await s.bump();
  await s.audit(c.user, `leave-${decision}`, `${leave.studentName} ${leave.fromDate}..${leave.toDate}`);
  if (!isTeacherLeave) await tellParentAboutLeave(c, { ...leave, decisionNote: note }, decision);
  await emailAboutLeave(c, { ...leave, decisionNote: note }, decision);
  return ok();
});

// ---------- the own Gmail of the coaching (principal only) ----------
// The emails of a coaching go out FROM an email account. Without an own one that is the account of the platform (SMTP_USER). The principal can
// connect the own Gmail (an "app password", not the normal password): then every email of this coaching comes from that address.

const GMAIL = { host: 'smtp.gmail.com', port: 587 };

route('/api/mail-settings', ['GET'], 'admin', async (c) => {
  const v = await c.store.getMailSettings();
  return { email: v?.email ?? '', connected: Boolean(v), fromName: v?.fromName ?? '' };
});

route('/api/mail-settings', ['PUT'], 'admin', async (c) => {
  const b = c.body();
  const email = text(b.email, 150).toLowerCase();
  const password = String(typeof b.appPassword === 'string' ? b.appPassword : '').replace(/\s+/g, ''); // Gmail shows it in groups of four
  checkEmail(email);
  if (password.length < 8) throw new HttpError(400, 'Write the app password of this Gmail (16 letters; it is not the normal password).');
  const host = text(b.host, 100) || GMAIL.host;
  const port = Number(b.port) || GMAIL.port;
  try {
    await mailer.verifyAccount({ email, password, host, port });
  } catch (err) {
    throw new HttpError(400, `This email account did not accept the sign in (${String((err as Error).message || err).slice(0, 120)}). Check the email and the app password.`);
  }
  const fromName = await coachingName(c, c.store);
  await c.store.setMailSettings({ email, host, port, fromName, passwordSealed: seal(password) });
  mailer.forgetOrgMail(c.store.org);
  await mailer.loadOrgMail(c.store);
  mailer.enterOrg(c.store.org);
  await c.store.audit(c.user, 'mail-settings', `own email connected: ${email}`);
  return { email, connected: true, fromName };
});

route('/api/mail-settings', ['DELETE'], 'admin', async (c) => {
  await c.store.clearMailSettings();
  mailer.forgetOrgMail(c.store.org);
  await c.store.audit(c.user, 'mail-settings', 'own email removed');
  return ok();
});

/** Sends a test email to the principal himself, from the account that is set now. */
route('/api/mail-settings/test', ['POST'], 'admin', async (c) => {
  const coaching = await coachingName(c, c.store);
  const v = await c.store.getMailSettings();
  const [sent] = mail(c.user.email, `Test email from ${coaching}`, 'Your emails are working', [`This is a test email. The emails of ${coaching} go out from ${v ? v.email : 'the AcademiaOS account'}.`], {
    details: [['Sent from', v ? v.email : 'the AcademiaOS account'], ['Coaching', coaching]],
    button: ['Open AcademiaOS', c.siteUrl()],
  });
  return { sent, to: c.user.email };
});

/** Everybody can change the email they sign in with. The current password has to be typed (somebody who finds a
 * signed-in screen cannot take the account over). One email, one account, over all coachings. */
route('/api/auth/change-email', ['POST'], 'any', async (c) => {
  // a student changes only the password: the email of a student login is changed by the principal (a parent login keeps its own)
  if (c.user.role === 'student' && !c.user.isParent) throw new HttpError(403, 'Only the principal can change the email of a student login. You can change your password.');
  const b = c.body();
  const current: string = typeof b.currentPassword === 'string' ? b.currentPassword : '';
  const next = text(b.newEmail).toLowerCase();
  if (!auth.verifyPassword(c.user, current)) throw new HttpError(400, 'Current password is incorrect.');
  checkEmail(next);
  if (next === c.user.email) throw new HttpError(400, 'This is already your email.');
  if (await emailTaken(c, next)) throw new HttpError(409, 'An account with this email already exists.');
  const old = c.user.email;
  c.user.email = next;
  try {
    await c.store.saveUser(c.user);
  } catch (err) {
    if (isDuplicateKey(err)) throw new HttpError(409, 'An account with this email already exists.');
    throw err;
  }
  await c.store.audit(c.user, 'change-email', `${old} -> ${next}`);
  await tellPrincipalAboutAccount(c, 'the email', [['Old email', old], ['New email', next]]);
  return { user: auth.publicUser(c.user) };
});

/** The mobile number of the own login. A student, a parent and a teacher change ONLY this (and the password and the email, on their
 * own routes): the name and the subject belong to the admission record / the principal. The principal tells the name of the own login. */
route('/api/auth/profile', ['PUT'], 'user', async (c) => {
  const s = c.store;
  const b = c.body();
  const user = c.user;
  // a student changes only the password: the mobile number of a student is changed by the principal (a parent and a teacher keep their own)
  if (user.role === 'student' && !user.isParent) throw new HttpError(403, 'Only the principal can change your details. You can change your password.');
  const office = user.role === 'admin' || user.role === 'super';
  if (!office && ('name' in b || 'subject' in b)) throw new HttpError(403, 'Your name and subject are changed by the principal. You can change your mobile number, your email and your password.');
  if (office && 'name' in b) {
    const name = text(b.name);
    if (!name) throw new HttpError(400, 'Please enter your name.');
    checkName(name, 'name');
    user.name = name;
  }
  const oldPhone: string = user.phone ?? '';
  if ('phone' in b) {
    const phone = text(b.phone, 30);
    if (phone && last10(phone).length < 10) throw new HttpError(400, 'Please enter a valid 10-digit mobile number.');
    if (phone) user.phone = phone;
    else delete user.phone;
  }
  await s.saveUser(user);
  await s.bump();
  await s.audit(c.user, 'profile', 'Own details changed');
  if (last10(oldPhone) !== last10(user.phone ?? '') || (oldPhone === '') !== ((user.phone ?? '') === '')) {
    await tellPrincipalAboutAccount(c, 'the mobile number', [['Old mobile number', oldPhone || '(none)'], ['New mobile number', user.phone || '(none)']]);
  }
  return { user: auth.publicUser(user) };
});
