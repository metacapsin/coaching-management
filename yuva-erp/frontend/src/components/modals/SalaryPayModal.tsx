import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Loader2, Smartphone, Wallet } from 'lucide-react';
import { useInstitute } from '../../Context/InstituteContext';
import { request } from '../utils/api';
import { formatDate, formatINR, isUpiId } from '../utils/helpers';
import type { PayPerson } from '../utils/payPeople';
import type { PaymentMethod } from '../../types';
import { ModalShell } from '../ui/ModalShell';
import { PayoutEditor } from '../ui/Payout';
import type { Payout } from '../ui/Payout';

const METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'UPI', label: 'UPI / QR' },
  { id: 'Bank Transfer', label: 'Bank account' },
  { id: 'Cash', label: 'Cash' }
];

const CopyLine: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(value).then(() => setCopied(true)).catch(() => undefined);
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
      <div className="min-w-0">
        <p className="text-[11px] text-slate-500">{label}</p>
        <p className="text-sm font-semibold text-slate-900 break-all">{value}</p>
      </div>
      <button type="button" onClick={copy} aria-label={`Copy ${label}`} className="ui-btn ui-btn-secondary ui-btn-sm shrink-0">
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
};

// Paying a salary: first WHERE to send it (QR / UPI id / bank account of the teacher). The money goes from the principal's
// own UPI or bank app; "I have paid" only writes it down as an expense.
export const SalaryPayModal: React.FC<{ person: PayPerson; month: string; monthName: string; onClose: () => void }> = ({ person, month, monthName, onClose }) => {
  const { profile, paySalary } = useInstitute();
  const salary = person.salary!;
  const teacherId = person.account?.id;
  const amount = `${profile.currencySymbol}${formatINR(salary.monthlySalary)}`;
  const [payout, setPayout] = useState<Payout | null>(null);
  const [loading, setLoading] = useState(!!teacherId);
  const [loadError, setLoadError] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [editing, setEditing] = useState(false);
  const [reference, setReference] = useState('');
  const [qr, setQr] = useState('');

  useEffect(() => {
    if (!teacherId) return;
    let alive = true;
    request<{ payout: Payout | null }>('GET', `/users/${teacherId}/payout`)
      .then(r => {
        if (!alive) return;
        setPayout(r.payout);
        if (!r.payout?.upiId && r.payout?.accountNumber) setMethod('Bank Transfer');
      })
      .catch(err => alive && setLoadError(err instanceof Error ? err.message : 'The account details could not be loaded.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [teacherId]);

  const upiId = (payout?.upiId ?? '').trim();
  const upiLink = isUpiId(upiId)
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payout?.holder || person.name)}&am=${salary.monthlySalary}&cu=INR&tn=${encodeURIComponent(`Salary ${monthName}`)}`
    : '';

  // the QR code is made here in the browser (nothing is sent anywhere)
  useEffect(() => {
    setQr('');
    if (!upiLink) return;
    let alive = true;
    QRCode.toString(upiLink, { type: 'svg', margin: 1, width: 200, errorCorrectionLevel: 'M' })
      .then(svg => alive && setQr(svg))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [upiLink]);

  const save = async (next: Payout) => {
    const r = await request<{ payout: Payout | null }>('PUT', `/users/${teacherId}/payout`, next);
    setPayout(r.payout);
    setEditing(false);
  };

  const confirm = () => {
    paySalary(salary.id, month, method, reference.trim());
    onClose();
  };

  const missing = (what: string) => (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-900">
      <p>
        <strong>{person.name}</strong> has no {what} saved yet.
        {teacherId && ' Add it here, or the teacher can add it in My Account.'}
      </p>
      {teacherId && (
        <button type="button" onClick={() => setEditing(true)} className="ui-btn ui-btn-secondary ui-btn-sm mt-2">
          Add UPI / bank account
        </button>
      )}
    </div>
  );

  return (
    <ModalShell title="Pay this salary?" icon={Wallet} iconClass="bg-indigo-600" width="md" onClose={onClose}>
      <div className="p-5 sm:p-6 space-y-4">
        <div className="text-center">
          <p className="text-3xl font-bold text-slate-900">{amount}</p>
          <p className="text-sm text-slate-600 mt-1">
            to <strong>{person.name}</strong> for {monthName}
          </p>
        </div>

        <div className="ui-tabs justify-center">
          {METHODS.map(m => (
            <button key={m.id} type="button" onClick={() => setMethod(m.id)} aria-pressed={method === m.id} className="ui-tab">
              {m.label}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading the account details...
          </p>
        ) : loadError ? (
          <p role="alert" className="text-sm text-rose-600">{loadError}</p>
        ) : editing ? (
          <PayoutEditor id="pay-payout" start={payout} save={save} onCancel={() => setEditing(false)} />
        ) : method === 'UPI' ? (
          upiLink ? (
            <div className="space-y-3">
              <div className="text-center">
                {qr && <div role="img" aria-label="UPI QR code" className="inline-block rounded-lg border border-slate-200 bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />}
                <p className="text-xs text-slate-500 mt-1">Scan with GPay, PhonePe, Paytm... The amount is already filled.</p>
              </div>
              <CopyLine label="UPI ID" value={upiId} />
              <a href={upiLink} className="ui-btn ui-btn-secondary w-full sm:hidden">
                <Smartphone className="w-4 h-4" /> Open UPI app
              </a>
            </div>
          ) : (
            missing('UPI ID')
          )
        ) : method === 'Bank Transfer' ? (
          payout?.accountNumber ? (
            <div className="space-y-2">
              <CopyLine label="Account holder" value={payout.holder} />
              <CopyLine label="Account number" value={payout.accountNumber} />
              <CopyLine label="IFSC code" value={payout.ifsc} />
              {payout.bankName && <p className="text-xs text-slate-500">Bank: {payout.bankName}</p>}
              <p className="text-xs text-slate-500">Send from your bank app (NEFT / IMPS).</p>
            </div>
          ) : (
            missing('bank account')
          )
        ) : (
          <p className="text-sm text-slate-600 text-center">Give {amount} in cash.</p>
        )}

        {!editing && payout?.updatedAt && method !== 'Cash' && (
          <p className="text-[11px] text-slate-500 text-center">
            Account details last changed on {formatDate(payout.updatedAt)}.{' '}
            <button type="button" onClick={() => setEditing(true)} className="font-semibold text-blue-600 hover:underline">Change</button>
          </p>
        )}

        {method !== 'Cash' && (
          <div>
            <label htmlFor="pay-reference" className="block text-xs font-medium text-slate-700 mb-1">Transaction / UTR number (optional)</label>
            <input id="pay-reference" value={reference} maxLength={60} onChange={e => setReference(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}

        <p className="text-xs text-slate-500">This app does not send money. Pay first, then press the button: it is written in the expenses as paid today.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">Cancel</button>
          <button type="button" onClick={confirm} disabled={loading || editing} className="ui-btn ui-btn-primary">
            <Check className="w-4 h-4" /> I have paid {amount}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
