import React, { useState } from 'react';
import { PasswordInput } from '../ui/PasswordInput';
import { KeyRound, Loader2, AlertCircle } from 'lucide-react';
import { useAuth } from '../../Context/AuthContext';
import { ThemeToggle } from '../ui/ThemeToggle';

const inputCls = 'ui-input';

// Shown instead of the app when somebody else (the Super Admin or the principal) set this account's password.
// The person has to choose an own password before anything else.
export const ForcePasswordChange: React.FC = () => {
  const { user, changeOwnPassword, signOut } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) {
      setError('The new password needs at least 8 characters, with letters and numbers.');
      return;
    }
    if (next !== again) {
      setError('The two new passwords do not match.');
      return;
    }
    setBusy(true);
    const result = await changeOwnPassword(current, next);
    setBusy(false);
    if (!result.ok) setError(result.error);
  };

  return (
    <div className="ui-layer min-h-screen bg-ui-bg text-slate-900 font-sans antialiased flex items-center justify-center px-4 py-14">
      <ThemeToggle className="fixed top-3 right-3 z-30 bg-ui-surface border border-ui-border" />
      <form onSubmit={submit} className="ui-card w-full max-w-md p-6 sm:p-7 space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 shrink-0 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">Choose your own password</h1>
            <p className="text-xs text-slate-500 break-all">{user?.email}</p>
          </div>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Your current password was set by somebody else, so they know it. Choose a new one that only you know. You can use the
          app right after.
        </p>
        <div>
          <label htmlFor="force-current" className="ui-label">Current password</label>
          <PasswordInput id="force-current" placeholder="Current password (the one you just signed in with)" value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" className={inputCls} />
        </div>
        <div>
          <label htmlFor="force-new" className="ui-label">New password</label>
          <PasswordInput id="force-new" placeholder="New password" value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" className={inputCls} />
          <p className="ui-hint">At least 8 characters, with letters and numbers.</p>
        </div>
        <div>
          <label htmlFor="force-again" className="ui-label">New password again</label>
          <PasswordInput id="force-again" placeholder="New password again" value={again} onChange={e => setAgain(e.target.value)} autoComplete="new-password" className={inputCls} />
        </div>
        {error && (
          <p role="alert" className="text-xs text-rose-600 flex items-start gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="ui-btn ui-btn-primary w-full">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          Save my password
        </button>
        <button type="button" onClick={() => void signOut()} className="w-full min-h-8 text-xs text-slate-500 hover:underline">
          Sign out
        </button>
      </form>
    </div>
  );
};
