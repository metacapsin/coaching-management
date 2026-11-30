import React, { useEffect, useRef, useState, useId } from 'react';
import { KeyRound, Copy, Check, Loader2 } from 'lucide-react';
import { useAuth } from '../../Context/AuthContext';
import { flushPending } from '../utils/api';
import type { Student } from '../../types';

// A temporary password that is easy to read out: letters and digits, no look-alike characters
export const generatePassword = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const all = `${letters}23456789`;
  const pick = (chars: string) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return chars[arr[0] % chars.length];
  };
  let pw = pick(letters);
  for (let i = 0; i < 8; i++) pw += pick(all);
  return pw + pick('23456789');
};

const inputCls = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';

// The login of one student: the principal makes it (email + a temporary password). The student signs in on the
// "Teacher / Student" tab (a parent on the own Parent login page) and chooses an own password at the first sign in.
// `auto`: the login is made at once with these values (used right after the admission form)
// `parent`: the login of the student's parent instead (it sees the child's data, read only)
export const StudentLoginCard: React.FC<{ student: Student; auto?: { email: string; password: string; rules?: boolean }; parent?: boolean }> = ({ student, auto, parent = false }) => {
  const who = parent ? 'parent' : 'student';
  const { users, addUser, isAdmin } = useAuth();
  const existing = users.find(u => u.studentId === student.id && !!u.isParent === parent);

  const box = useId(); // (this card is shown twice: for the student and for the parent)
  const [email, setEmail] = useState(auto?.email || (parent ? student.parentEmail : student.email) || '');
  const [password, setPassword] = useState(auto?.password || generatePassword);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const autoStarted = useRef(false);
  useEffect(() => {
    if (auto && isAdmin && !existing && !autoStarted.current) {
      autoStarted.current = true;
      void create();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!isAdmin) return null; // only the principal makes accounts

  async function create() {
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(`Enter the email the ${who} will sign in with.`);
      return;
    }
    setBusy(true);
    // The student record has to be on the server before the account can point to it: send it first and,
    // if the server does not have it yet, wait a little and try again
    const input = () => ({ name: parent ? student.parentName || `Parent of ${student.name}` : student.name, email: email.trim(), password, role: 'student' as const, phone: parent ? student.parentPhone : student.phone, studentId: student.id, isParent: parent || undefined, acceptRules: auto?.rules || undefined });
    let result = await addUser(input());
    for (let i = 0; i < 6 && !result.ok && /student record does not exist/i.test(result.error); i++) {
      await flushPending();
      await new Promise(r => setTimeout(r, 500));
      result = await addUser(input());
    }
    setBusy(false);
    if (!result.ok) setError(result.error);
    else setCreated({ email: email.trim(), password });
  }

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(`Email: ${created.email}\nPassword: ${created.password}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the person can still read it on the screen */
    }
  };

  if (created) {
    return (
      <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
        <p className="font-semibold flex items-center gap-1.5">
          <Check className="w-4 h-4" />
          {parent ? 'Parent login created for' : 'Login created for'} {student.name}
        </p>
        <div className="font-mono bg-white border border-emerald-200 rounded-md p-2.5 leading-relaxed">
          Email: {created.email}
          <br />
          Password: {created.password}
        </div>
        <p>
          Give these to the {who}. They sign in {parent ? <>on the <strong>Parent login</strong> page (the button under the sign in form)</> : <>on the <strong>Teacher / Student</strong> tab</>} and
          choose an own password at the first sign in. <strong>Note the password now, it is not shown again.</strong>
        </p>
        <button onClick={copy} className="px-3 py-1.5 font-semibold bg-white border border-emerald-300 rounded-md hover:bg-emerald-100 flex items-center gap-1.5">
          <Copy className="w-3.5 h-3.5" />
          {copied ? 'Copied' : 'Copy email and password'}
        </button>
      </div>
    );
  }

  if (existing) {
    return (
      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
        <KeyRound className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
        <span>
          This {who} has a login: <strong className="text-slate-800">{existing.email}</strong>. They sign in on the {parent ? 'Parent login page' : 'Teacher / Student tab'}. A new
          password can be set in Team & Access.
        </span>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-3">
      <div className="flex items-start gap-2">
        <KeyRound className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
        <div>
          <p className="text-xs font-semibold text-slate-800">{parent ? "Create a login for the parent" : "Create a login for this student"}</p>
          <p className="text-[11px] text-slate-500">
            {parent
              ? "So the parent can sign in and see the child's attendance, fees, results and notices (read only)."
              : 'So the student can sign in and see own attendance, fees, results and notices.'}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${box}-email`} className="block text-[11px] font-medium text-slate-600 mb-1">{parent ? 'Parent email (the login)' : 'Student email (the login)'}</label>
          <input id={`${box}-email`} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={parent ? 'parent@example.com' : 'student@example.com'} className={inputCls} />
        </div>
        <div>
          <label htmlFor={`${box}-password`} className="block text-[11px] font-medium text-slate-600 mb-1">Temporary password</label>
          <div className="flex gap-2">
            <input id={`${box}-password`} value={password} onChange={e => setPassword(e.target.value)} className={`${inputCls} font-mono`} />
            <button type="button" onClick={() => setPassword(generatePassword())} className="px-2.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50 rounded-lg">
              New
            </button>
          </div>
        </div>
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
      <button
        type="button"
        onClick={() => void create()}
        disabled={busy}
        className="ui-btn ui-btn-primary"
      >
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        Create login
      </button>
    </div>
  );
};
