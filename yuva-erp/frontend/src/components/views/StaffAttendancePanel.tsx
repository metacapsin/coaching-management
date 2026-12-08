import { DateInput } from '../ui/Pickers';
import React, { useEffect, useState } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import { useAuth } from '../../Context/AuthContext';
import { payPeople } from '../utils/payPeople';
import type { PayPerson } from '../utils/payPeople';
import type { StaffStatus } from '../../types';
import { ExportMenu } from '../ui/ExportMenu';
import type { ExportData } from '../ui/ExportMenu';
import { toLocalISODate } from '../utils/helpers';
import { CalendarCheck, Check, Download, Save } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { EmptyState } from '../ui/EmptyState';

const STATUSES: { id: StaffStatus; label: string; on: string }[] = [
  { id: 'present', label: 'Present', on: 'bg-emerald-600 text-white ring-2 ring-emerald-600/30' },
  { id: 'half', label: 'Half day', on: 'bg-amber-500 text-white ring-2 ring-amber-500/30' },
  { id: 'leave', label: 'Leave', on: 'bg-sky-600 text-white ring-2 ring-sky-600/30' },
  { id: 'absent', label: 'Absent', on: 'bg-rose-600 text-white ring-2 ring-rose-600/30' }
];

const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};

// a day marked before the salary was set is written under the id of the login
const statusOf = (records: Record<string, StaffStatus> | undefined, p: PayPerson) => records?.[p.key] ?? (p.account ? records?.[p.account.id] : undefined);

// The daily attendance of the teachers, and a count for the month
export const StaffAttendancePanel: React.FC<{ tabs?: React.ReactNode }> = ({ tabs }) => {
  const { salaries, staffAttendance, saveStaffAttendance } = useInstitute();
  const { users } = useAuth();
  const people = payPeople(users, salaries).filter(p => p.salary?.active !== false);
  const [date, setDate] = useState(toLocalISODate());
  const [local, setLocal] = useState<Record<string, StaffStatus>>({});
  const [saved, setSaved] = useState(false);
  const month = date.slice(0, 7);

  // what was saved for this day, or "present" for everybody
  useEffect(() => {
    const row = staffAttendance.find(a => a.date === date);
    const next: Record<string, StaffStatus> = {};
    for (const p of people) next[p.key] = statusOf(row?.records, p) ?? 'present';
    setLocal(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, staffAttendance, salaries, users]);

  const save = () => {
    saveStaffAttendance(date, local);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  // counts of the month for every person
  const monthRows = staffAttendance.filter(a => a.date.startsWith(month));
  const count = (p: PayPerson, status: StaffStatus) => monthRows.filter(r => statusOf(r.records, p) === status).length;

  // the month as a table: for the PDF and for the Excel file
  const monthData = (): ExportData => ({
    headers: ['Name', 'Present', 'Half day', 'Leave', 'Absent'],
    rows: people.map(p => [p.name, count(p, 'present'), count(p, 'half'), count(p, 'leave'), count(p, 'absent')]),
    colorize: (col, value) => (col === 4 && Number(value) > 0 ? 'red' : undefined)
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Teacher attendance" subtitle={<>Who came, who took a leave and who was absent. Only teachers who have a login are listed.</>}>
          {/* one row, the bottoms in one line: the button is as tall as the date box (not in the middle of "label + box") */}
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="staffattendance-date" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Date</label>
              <DateInput id="staffattendance-date" value={date} onChange={e => setDate(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white" />
            </div>
            <button
              onClick={save}
              disabled={people.length === 0}
              className={`ui-btn ${saved ? 'bg-emerald-600 text-white' : 'ui-btn-primary'}`}
            >
              {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {saved ? 'Saved' : 'Save attendance'}
            </button>
          </div>
      </PageHeader>

      {tabs}

      {people.length === 0 ? (
        <div className="ui-card">
          <EmptyState icon={CalendarCheck} title="No teacher with a login yet" hint="Press Add Teacher first, then mark the attendance here." />
        </div>
      ) : (
        <>
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {people.map(p => (
                <li key={p.key} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{p.name}</div>
                    {p.note && <div className="text-[11px] text-slate-500">{p.note}</div>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STATUSES.map(s => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setLocal(prev => ({ ...prev, [p.key]: s.id }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${local[p.key] === s.id ? s.on : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <h3 className="text-sm font-semibold text-slate-900">{monthLabel(month)}: days of each person</h3>
              <ExportMenu filename={`staff_attendance_${month}`} addDate={false} title="Teacher attendance" subtitle={monthLabel(month)} build={monthData} disabled={people.length === 0} compact />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase">
                  <tr>
                    <th className="p-3.5">Name</th>
                    <th className="p-3.5 text-center">Present</th>
                    <th className="p-3.5 text-center">Half day</th>
                    <th className="p-3.5 text-center">Leave</th>
                    <th className="p-3.5 text-center">Absent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {people.map(p => (
                    <tr key={p.key}>
                      <td className="p-3.5 font-medium text-slate-900">{p.name}</td>
                      <td className="p-3.5 text-center font-mono text-emerald-700">{count(p, 'present')}</td>
                      <td className="p-3.5 text-center font-mono text-amber-700">{count(p, 'half')}</td>
                      <td className="p-3.5 text-center font-mono text-sky-700">{count(p, 'leave')}</td>
                      <td className="p-3.5 text-center font-mono text-rose-700">{count(p, 'absent')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
