import React, { useEffect, useState } from 'react';
import { request } from '../utils/api';
import { PasswordInput } from './PasswordInput';
import { PayoutFields, emptyPayout, payoutError } from './Payout';
import type { Payout } from './Payout';

// A teacher's own UPI id / bank account, in My Account: the principal sends the salary there
export const MySalaryAccount: React.FC<{ onDone: (type: 'success' | 'error', text: string) => void }> = ({ onDone }) => {
  const [value, setValue] = useState<Payout>(emptyPayout);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false); // nothing is saved over before the saved details were read

  useEffect(() => {
    let alive = true;
    request<{ payout: Payout | null }>('GET', '/auth/payout')
      .then(r => {
        if (!alive) return;
        setValue({ ...emptyPayout(), ...(r.payout ?? {}) });
        setReady(true);
      })
      .catch(err => alive && setError(err instanceof Error ? err.message : 'Your account details could not be loaded.'));
    return () => {
      alive = false;
    };
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const wrong = payoutError(value) || (password ? '' : 'Enter your password to save.');
    if (wrong) return setError(wrong);
    setBusy(true);
    setError('');
    try {
      const r = await request<{ payout: Payout | null }>('PUT', '/auth/payout', { ...value, currentPassword: password });
      setValue({ ...emptyPayout(), ...(r.payout ?? {}) });
      setPassword('');
      onDone('success', r.payout ? 'Your salary account was saved.' : 'Your salary account was removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your account details.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">My salary account (UPI / bank)</h3>
        <p className="text-[11px] text-slate-500 mt-1">The principal sends your salary here. Write the UPI ID, or the bank account, or both. Only you and the principal can see it.</p>
      </div>
      <PayoutFields id="my-payout" value={value} onChange={setValue} />
      <div className="max-w-sm">
        <label htmlFor="my-payout-password" className="block text-xs font-medium text-slate-700 mb-1">Your password (to save)</label>
        <PasswordInput id="my-payout-password" value={password} onChange={e => setPassword(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
      </div>
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={busy || !ready} className="ui-btn ui-btn-primary">{busy ? 'Saving...' : 'Save salary account'}</button>
      </div>
    </form>
  );
};
