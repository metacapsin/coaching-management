import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, Award, CalendarCheck, CreditCard, Eye, Heart, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { PasswordInput } from '../ui/PasswordInput';
import { ThemeToggle } from '../ui/ThemeToggle';
import { useAuth } from '../../Context/AuthContext';
import type { Portal } from '../../Context/AuthContext';
import type { LucideIcon } from 'lucide-react';
import { ForgotPassword } from './AuthPage';
import { ParentSignup } from './ParentSignup';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// the icon of each point on the left side
const POINT_ICONS: LucideIcon[] = [CalendarCheck, CreditCard, Award, Eye];
const cls = 'ui-input pl-9';

type Look = {
  portal: Portal;
  name: string; // "Parent"
  icon: LucideIcon;
  brandSub: string;
  headline: string;
  subtitle: string;
  points: string[];
  signup: boolean; // a parent can create an account
  other: string; // text of the link back to the main sign in
};

const LOOKS: Record<'parent', Look> = {
  parent: {
    portal: 'parent',
    name: 'Parent',
    icon: Heart,
    brandSub: 'Parent Portal',
    headline: 'Follow the study of your child.',
    subtitle: 'Sign in to see the attendance, fees, tests and results of your child.',
    points: ['Attendance of your child, day by day', 'Fees paid and pending, with receipts and Pay now', 'Tests that are coming, and the results', 'You can only look: nothing can be changed'],
    signup: false,
    other: 'Teacher, student or coaching login'
  }
};

// The own page of the parents (/parent): a parent only signs in (the principal adds the parents, so there is no Create an account).
export const ParentLoginPage: React.FC = () => <SeparateLoginPage kind="parent" />;

const SeparateLoginPage: React.FC<{ kind: 'parent' }> = ({ kind }) => {
  const look = LOOKS[kind];
  const Icon = look.icon;
  const { signIn } = useAuth();
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (!EMAIL_REGEX.test(email.trim())) return setError('Enter a valid email address.');
    if (!password) return setError('Enter your password.');
    setBusy(true);
    const result = await signIn({ email: email.trim(), password, remember, portal: look.portal });
    setBusy(false);
    if (!result.ok) setError(result.error);
    else window.history.replaceState(null, '', '/'); // signed in: the app opens
  };

  return (
    <div className="ui-layer min-h-screen grid lg:grid-cols-2 bg-ui-bg text-ui-text font-sans antialiased">
      {/* what a parent finds here (a wide screen only) */}
      <div className="hidden lg:flex flex-col justify-between gap-8 bg-ui-surface border-r border-ui-border p-10 xl:p-12">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight leading-tight">AcademiaOS</div>
            <div className="text-xs text-ui-muted">{look.brandSub}</div>
          </div>
        </div>
        <div className="max-w-md">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">{look.headline}</h2>
          <ul className="mt-6 space-y-4">
            {look.points.map((p, i) => {
              const PointIcon = POINT_ICONS[i] ?? ShieldCheck;
              return (
                <li key={p} className="flex items-center gap-3 text-sm text-ui-text-2">
                  <span className="w-9 h-9 shrink-0 rounded-lg bg-ui-fill text-ui-brand-text flex items-center justify-center">
                    <PointIcon className="w-[18px] h-[18px]" />
                  </span>
                  <span>{p}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="text-xs text-ui-muted">© {new Date().getFullYear()} AcademiaOS</div>
      </div>

      <ThemeToggle className="fixed top-3 right-3 z-30 bg-ui-surface border border-ui-border" />

      <div className="flex items-center justify-center px-4 py-14 sm:px-10 lg:py-8">
        <div className="ui-card w-full max-w-md min-w-0 p-6 sm:p-8">
          {/* (on a wide screen the name stands on the left side) */}
          <div className="flex items-center gap-2.5 mb-6 lg:hidden">
            <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight leading-tight">AcademiaOS</div>
              <div className="text-xs text-ui-muted">{look.brandSub}</div>
            </div>
          </div>

          <h1 className="ui-title">{signup ? 'Create a parent account' : `${look.name} login`}</h1>
          <p className="ui-subtitle mt-1">
            {signup ? 'Choose the coaching of your child first.' : look.subtitle}
          </p>

          {signup ? (
            <ParentSignup onClose={() => setSignup(false)} />
          ) : (
            <>
              <form onSubmit={submit} noValidate className="mt-5 space-y-4">
                <div>
                  <label htmlFor="parent-email" className="ui-label">Email Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-3 text-ui-muted pointer-events-none" />
                    <input id="parent-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} className={cls} />
                  </div>
                </div>
                <div>
                  <label htmlFor="parent-password" className="ui-label">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-3 text-ui-muted pointer-events-none z-10" />
                    <PasswordInput id="parent-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" className={cls} />
                  </div>
                </div>
                <label className="flex items-center gap-2 min-h-6 cursor-pointer">
                  <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="rounded border-ui-border-strong w-4 h-4" />
                  <span className="text-xs text-ui-text-2">Keep me signed in on this device</span>
                </label>
                {error && (
                  <div role="alert" className="p-3 bg-ui-danger-soft rounded-lg text-xs text-ui-danger flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                <button type="submit" disabled={busy} className="ui-btn ui-btn-primary w-full">
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Please wait...
                    </>
                  ) : (
                    `Sign In as ${look.name}`
                  )}
                </button>
              </form>

              {look.signup && (
                <div className="mt-5 text-sm text-ui-text-2 text-center">
                  New parent?{' '}
                  <button type="button" onClick={() => setSignup(true)} className="font-semibold text-ui-brand-text hover:underline">
                    Create an account
                  </button>
                </div>
              )}
              <ForgotPassword initialEmail={email} />
            </>
          )}

          <div className="mt-6 pt-5 border-t border-ui-border">
            <p className="text-xs text-ui-muted text-center mb-2">Not a parent?</p>
            <a href="/" className="ui-btn ui-btn-secondary w-full !whitespace-normal py-2 text-center">
              <ArrowLeft className="w-4 h-4 shrink-0" />
              {look.other}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
