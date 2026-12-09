import React, { useState } from 'react';
import { isUpiId } from '../utils/helpers';

// Where the salary of a teacher is sent: a UPI id, a bank account, or both (all of it is optional)
export interface Payout {
  upiId: string;
  holder: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
  updatedAt?: string;
}

export const emptyPayout = (): Payout => ({ upiId: '', holder: '', accountNumber: '', ifsc: '', bankName: '' });

// the same rules as the server, so the mistake is told before sending
export const payoutError = (p: Payout): string => {
  if (p.upiId.trim() && !isUpiId(p.upiId)) return 'Write the UPI ID like name@bank.';
  if (!(p.holder.trim() || p.accountNumber.trim() || p.ifsc.trim() || p.bankName.trim())) return '';
  if (!p.holder.trim()) return 'Write the name of the account holder.';
  if (!/^\d{9,18}$/.test(p.accountNumber.replace(/[\s-]/g, ''))) return 'The bank account number must have 9 to 18 digits.';
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(p.ifsc.trim())) return 'The IFSC code has 11 characters, like SBIN0001234.';
  return '';
};

const inputCls = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';

const FIELDS: { key: keyof Payout; label: string; placeholder: string; wide?: boolean; max: number }[] = [
  { key: 'upiId', label: 'UPI ID', placeholder: 'name@bank', wide: true, max: 80 },
  { key: 'holder', label: 'Account holder name', placeholder: 'As written in the bank', max: 120 },
  { key: 'accountNumber', label: 'Bank account number', placeholder: '9 to 18 digits', max: 22 },
  { key: 'ifsc', label: 'IFSC code', placeholder: 'SBIN0001234', max: 11 },
  { key: 'bankName', label: 'Bank name', placeholder: 'State Bank of India', max: 120 }
];

export const PayoutFields: React.FC<{ id: string; value: Payout; onChange: (next: Payout) => void }> = ({ id, value, onChange }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
    {FIELDS.map(f => (
      <div key={f.key} className={f.wide ? 'sm:col-span-2' : ''}>
        <label htmlFor={`${id}-${f.key}`} className="block text-xs font-medium text-slate-700 mb-1">{f.label}</label>
        <input
          id={`${id}-${f.key}`}
          value={value[f.key] ?? ''}
          maxLength={f.max}
          placeholder={f.placeholder}
          autoComplete="off"
          inputMode={f.key === 'accountNumber' ? 'numeric' : undefined}
          onChange={e => onChange({ ...value, [f.key]: f.key === 'ifsc' ? e.target.value.toUpperCase() : e.target.value })}
          className={inputCls}
        />
      </div>
    ))}
  </div>
);

// The fields with a Save button (the principal in the teacher details and while paying). Not a <form>: it also stands inside forms.
export const PayoutEditor: React.FC<{ id: string; start: Payout | null; save: (p: Payout) => Promise<void>; onCancel: () => void }> = ({ id, start, save, onCancel }) => {
  const [value, setValue] = useState<Payout>({ ...emptyPayout(), ...(start ?? {}) });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const wrong = payoutError(value);
    if (wrong) return setError(wrong);
    setBusy(true);
    setError('');
    try {
      await save(value);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <PayoutFields id={id} value={value} onChange={setValue} />
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="ui-btn ui-btn-secondary ui-btn-sm">Cancel</button>
        <button type="button" onClick={submit} disabled={busy} className="ui-btn ui-btn-primary ui-btn-sm">{busy ? 'Saving...' : 'Save account'}</button>
      </div>
    </div>
  );
};
