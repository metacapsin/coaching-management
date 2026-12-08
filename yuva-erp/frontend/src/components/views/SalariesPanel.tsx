import { Select } from '../ui/Pickers';
import React, { useState } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import { useAuth } from '../../Context/AuthContext';
import { payPeople } from '../utils/payPeople';
import type { PayPerson } from '../utils/payPeople';
import type { Salary } from '../../types';
import { ModalShell } from '../ui/ModalShell';
import { formatINR, toLocalISODate, MAX_SALARY } from '../utils/helpers';
import { Users, Pencil, Trash2, CheckCircle2, Check, Wallet } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { StatStrip } from '../ui/StatStrip';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';

const ROLE_LABEL: Record<Salary['role'], string> = { teacher: 'Teacher', staff: 'Staff', other: 'Other' };
const inputCls = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';

const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};

// the name is never typed here: it is the name of the teacher's login
const SalaryModal: React.FC<{ person: PayPerson; onClose: () => void }> = ({ person, onClose }) => {
  const { addSalary, updateSalary, profile } = useInstitute();
  const salary = person.salary;
  const [form, setForm] = useState({
    monthlySalary: salary ? String(salary.monthlySalary) : '',
    active: salary?.active ?? true,
    notes: salary?.notes ?? ''
  });
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(form.monthlySalary);
    if (!Number.isFinite(amount) || amount <= 0) return setError('Enter the monthly salary (more than 0).');
    if (amount > MAX_SALARY && amount !== salary?.monthlySalary) return setError('This salary is too big. Please check it.');
    const data = { name: person.name, role: person.role, monthlySalary: Math.round(amount * 100) / 100, active: form.active, notes: form.notes.trim() || undefined };
    if (salary) updateSalary(salary.id, data);
    else addSalary(data);
    onClose();
  };

  return (
    <ModalShell title={`${salary ? 'Edit' : 'Set'} salary of ${person.name}`} icon={Users} iconClass="bg-indigo-600" width="md" onClose={onClose}>
      <form onSubmit={submit} className="p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="salaries-monthly-salary" className="block text-xs font-medium text-slate-700 mb-1">Monthly salary ({profile.currencySymbol})</label>
            <input id="salaries-monthly-salary" autoFocus type="number" min="0" value={form.monthlySalary} onChange={e => setForm({ ...form, monthlySalary: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label htmlFor="salaries-note-subject-joined" className="block text-xs font-medium text-slate-700 mb-1">Note (subject, joined...)</label>
            <input id="salaries-note-subject-joined" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} />
          Still working here (untick when the person has left: no salary is due)
        </label>
        {error && <p className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">
            Cancel
          </button>
          <button type="submit" className="ui-btn ui-btn-primary">
            <Check className="w-4 h-4" />
            Save
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// Who is paid how much every month, and "Pay" for the month (it becomes an expense, so the profit stays right)
export const SalariesPanel: React.FC<{ tabs?: React.ReactNode }> = ({ tabs }) => {
  const { salaries, profile, paySalary, deleteSalary } = useInstitute();
  const { users } = useAuth();
  const cur = profile.currencySymbol;
  const month = toLocalISODate().slice(0, 7);
  const [editing, setEditing] = useState<PayPerson | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Salary | null>(null);
  const [payTarget, setPayTarget] = useState<Salary | null>(null);

  const people = payPeople(users, salaries);
  const active = people.flatMap(p => (p.salary?.active ? [p.salary] : []));
  const payroll = active.reduce((n, s) => n + s.monthlySalary, 0);
  const paid = active.filter(s => s.lastPaidMonth === month).reduce((n, s) => n + s.monthlySalary, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Salaries" subtitle={<>Teachers who have a login. Press <strong>Pay</strong> for the month: it is written as an expense.</>} />

      {tabs}

      <StatStrip
        items={[
          { label: 'Salary every month', value: `${cur}${formatINR(payroll)}`, note: `${active.length} ${active.length === 1 ? 'person' : 'people'}` },
          { label: `Paid for ${monthLabel(month)}`, value: `${cur}${formatINR(paid)}`, tone: 'good' },
          { label: 'Still to pay this month', value: `${cur}${formatINR(Math.max(0, payroll - paid))}`, tone: payroll - paid > 0 ? 'warn' : 'plain' }
        ]}
      />

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {people.length === 0 ? (
          <EmptyState icon={Wallet} title="No teacher with a login yet" hint="Press Add Teacher first, then set the monthly salary here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase">
                <tr>
                  <th className="p-3.5">Name</th>
                  <th className="p-3.5">Who</th>
                  <th className="p-3.5 text-right">Monthly salary</th>
                  <th className="p-3.5">{monthLabel(month)}</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {people.map(p => {
                  const s = p.salary;
                  const left = !!s && !s.active;
                  return (
                    <tr key={p.key} className={`align-middle ${left ? 'opacity-50' : ''}`}>
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        {p.note && <div className="text-[11px] text-slate-500">{p.note}</div>}
                      </td>
                      <td className="p-3.5 text-slate-600">
                        {ROLE_LABEL[p.role]}
                        {left && ' · left'}
                      </td>
                      <td className="p-3.5 text-right font-mono font-semibold">
                        {s ? `${cur}${formatINR(s.monthlySalary)}` : <span className="text-slate-400 font-normal">Not set</span>}
                      </td>
                      <td className="p-3.5">
                        {!s ? (
                          <button onClick={() => setEditing(p)} className="ui-btn ui-btn-secondary ui-btn-sm">
                            Set salary
                          </button>
                        ) : left ? (
                          <span className="text-slate-400">-</span>
                        ) : s.lastPaidMonth === month ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                            <CheckCircle2 className="w-3 h-3" />
                            Paid
                          </span>
                        ) : (
                          <button
                            onClick={() => setPayTarget(s)}
                            className="ui-btn ui-btn-primary ui-btn-sm"
                          >
                            Pay {cur}
                            {formatINR(s.monthlySalary)}
                          </button>
                        )}
                      </td>
                      <td className="p-3.5">
                        {s && (
                          <div className="flex justify-end gap-1.5">
                            <button title="Edit" onClick={() => setEditing(p)} className="p-1.5 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button title="Remove" onClick={() => setDeleteTarget(s)} className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && <SalaryModal person={editing} onClose={() => setEditing(null)} />}

      {deleteTarget && (
        <Dialog label="Remove this salary?" onEscape={() => setDeleteTarget(null)} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl p-6 text-slate-900">
            <h2 className="text-lg font-semibold">Remove this salary?</h2>
            <p className="text-sm text-slate-600 mt-2">
              The monthly salary of <strong>{deleteTarget.name}</strong> is removed. Salaries already paid stay in the expenses.
            </p>
            <div className="pt-5 flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="ui-btn ui-btn-secondary">
                Cancel
              </button>
              <button
                onClick={() => {
                  deleteSalary(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="ui-btn ui-btn-danger"
              >
                Remove
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {payTarget && (
        <Dialog label="Pay this salary?" onEscape={() => setPayTarget(null)} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl p-6 text-slate-900">
            <h2 className="text-lg font-semibold">Pay this salary?</h2>
            <p className="text-sm text-slate-600 mt-2">
              <strong>{cur}{formatINR(payTarget.monthlySalary)}</strong> to <strong>{payTarget.name}</strong> for {monthLabel(month)}. It is written in the expenses as paid today.
            </p>
            <div className="pt-5 flex justify-end gap-2">
              <button onClick={() => setPayTarget(null)} className="ui-btn ui-btn-secondary">
                Cancel
              </button>
              <button
                onClick={() => {
                  paySalary(payTarget.id, month);
                  setPayTarget(null);
                }}
                className="ui-btn ui-btn-primary"
              >
                Yes, pay
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
};
