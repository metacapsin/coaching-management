import React, { useMemo, useState } from 'react';
import { GraduationCap, Search, UserPlus, Phone, Mail, CalendarDays, IdCard, ShieldCheck } from 'lucide-react';
import { useInstitute } from '../../Context/InstituteContext';
import { useAuth } from '../../Context/AuthContext';
import type { AuthUser } from '../../Context/AuthContext';
import type { Salary } from '../../types';
import { SalariesPanel } from './SalariesPanel';
import { StaffAttendancePanel } from './StaffAttendancePanel';
import { TeacherDetailsModal } from '../modals/TeacherDetailsModal';
import { PageHeader } from '../ui/PageHeader';
import { EmptyState } from '../ui/EmptyState';
import { StudentAvatar } from '../ui/StudentAvatar';
import { ExportMenu } from '../ui/ExportMenu';
import type { ExportData } from '../ui/ExportMenu';
import { Pager } from '../ui/Pager';
import { usePaged } from '../utils/usePaged';
import { WhatsAppIcon } from '../ui/WhatsAppIcon';
import { formatDate, formatINR, openWhatsApp, plural, toLocalISODate } from '../utils/helpers';

const Avatar: React.FC<{ name: string; src?: string; className: string }> = StudentAvatar;

// One row of the directory: a teacher with a login, or a person who is only on the salary list (no login yet)
interface Teacher {
  key: string;
  name: string;
  account?: AuthUser;
  salary?: Salary;
}

interface Props {
  onAddTeacher: () => void;
  onOpenTeam: () => void; // batches, password and removing of an account stay in Team & Access
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const Line: React.FC<{ icon: React.ElementType; label: string; children: React.ReactNode }> = ({ icon: Icon, label, children }) => (
  <div className="flex items-center gap-2 text-slate-700">
    <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
    <span className="text-slate-500">{label}</span>
    <span className="ml-auto min-w-0 truncate text-right">{children}</span>
  </div>
);

const Directory: React.FC<Props & { tabs: React.ReactNode }> = ({ tabs, onAddTeacher, onOpenTeam }) => {
  const { batches, students, timetable, salaries, staffAttendance, leaveRequests, profile } = useInstitute();
  const { users } = useAuth();
  const [query, setQuery] = useState('');
  const [pickedKey, setPickedKey] = useState('');
  const [detailsOf, setDetailsOf] = useState<AuthUser | null>(null);
  const month = toLocalISODate().slice(0, 7);
  const money = (n: number) => `${profile.currencySymbol}${formatINR(n)}`;

  const teachers = useMemo<Teacher[]>(() => {
    const accounts = users.filter(u => u.role === 'teacher');
    const withLogin: Teacher[] = accounts.map(a => ({ key: a.id, name: a.name, account: a, salary: salaries.find(s => s.role === 'teacher' && sameName(s.name, a.name)) }));
    const onlySalary: Teacher[] = salaries
      .filter(s => s.role === 'teacher' && !accounts.some(a => sameName(a.name, s.name)))
      .map(s => ({ key: s.id, name: s.name, salary: s }));
    return [...withLogin, ...onlySalary].sort((a, b) => a.name.localeCompare(b.name));
  }, [users, salaries]);

  // what the pages of the coaching know about one teacher
  const factsOf = (t: Teacher) => {
    const ids = t.account?.batchIds ?? [];
    const own = batches.filter(b => ids.includes(b.id));
    const days = { present: 0, half: 0, leave: 0, absent: 0 };
    if (t.salary) {
      for (const day of staffAttendance) {
        const status = day.date.startsWith(month) ? day.records[t.salary.id] : undefined;
        if (status) days[status] += 1;
      }
    }
    return {
      batches: own,
      classTeacherOf: batches.filter(b => !!t.account && b.classTeacherId === t.account.id),
      students: students.filter(s => ids.includes(s.batchId) && s.status !== 'inactive').length,
      classes: timetable.filter(x => sameName(x.facultyName, t.name)),
      leaves: leaveRequests.filter(l => l.role === 'teacher' && !!t.account && l.teacherId === t.account.id),
      subject: t.account?.subject || t.salary?.notes || '',
      days
    };
  };

  const state = (t: Teacher) =>
    !t.account
      ? { label: 'No login', tone: 'bg-slate-200 text-slate-600' }
      : t.account.status === 'pending'
      ? { label: 'Awaiting approval', tone: 'bg-amber-100 text-amber-700' }
      : { label: 'Active', tone: 'bg-emerald-100 text-emerald-700' };

  const q = query.trim().toLowerCase();
  const shown = teachers.filter(t => !q || `${t.name} ${t.account?.email ?? ''} ${t.account?.phone ?? ''} ${factsOf(t).subject}`.toLowerCase().includes(q));
  const paged = usePaged(shown, 20, q);
  const picked = shown.find(t => t.key === pickedKey) ?? paged.items[0] ?? null;

  const exportData = (): ExportData => ({
    headers: ['Name', 'Subject', 'Mobile', 'Email', 'Batches', 'Monthly salary', 'Login'],
    rows: shown.map(t => {
      const f = factsOf(t);
      return [t.name, f.subject, t.account?.phone ?? '', t.account?.email ?? '', f.batches.map(b => b.name).join(', '), t.salary?.monthlySalary ?? '', state(t).label];
    }),
    summary: [{ label: 'Teachers', value: shown.length }]
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Teachers" subtitle="Every teacher with the subject, batches, timetable, salary and leave.">
        <ExportMenu filename="teacher_directory" title="Teacher directory" subtitle="Teachers" coaching={profile.name} build={exportData} disabled={shown.length === 0} />
        <button onClick={onAddTeacher} className="ui-btn ui-btn-primary">
          <UserPlus className="w-4 h-4" />
          New Teacher
        </button>
      </PageHeader>

      {tabs}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-56">
          <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
          <input
            aria-label="Search by teacher name, subject, mobile or email"
            placeholder="Search by teacher name, subject, mobile or email..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <span className="text-xs text-slate-500 whitespace-nowrap">
          Showing <strong>{shown.length}</strong> of {plural(teachers.length, 'teacher')}
        </span>
      </div>

      <div className={`grid gap-5 items-start ${picked ? 'xl:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          {shown.length === 0 ? (
            <EmptyState
              icon={GraduationCap}
              title={teachers.length === 0 ? 'No teachers yet' : 'No teacher matches your search'}
              hint={teachers.length === 0 ? 'Press New Teacher to add the first one.' : 'Check the spelling, or clear the search box.'}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Teacher</th>
                    <th className="px-4 py-3 hidden md:table-cell">Batches</th>
                    <th className="px-4 py-3 hidden lg:table-cell">Contact</th>
                    <th className="px-4 py-3">Salary</th>
                    <th className="px-4 py-3 hidden sm:table-cell">Login</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paged.items.map(t => {
                    const f = factsOf(t);
                    const active = picked?.key === t.key;
                    return (
                      <tr
                        key={t.key}
                        onClick={() => setPickedKey(t.key)}
                        className={`cursor-pointer transition-colors ${active ? 'bg-blue-50 shadow-[inset_3px_0_0_#2563eb]' : 'hover:bg-slate-50/70'}`}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar name={t.name} className="w-9 h-9 rounded-full text-[11px] shrink-0" />
                            <div className="min-w-0">
                              <button type="button" className="font-semibold text-slate-900 text-left">{t.name}</button>
                              <div className="text-[11px] text-slate-500 mt-0.5">{f.subject || 'Subject not written'}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell text-slate-800">{f.batches.map(b => b.name).join(', ') || <span className="text-slate-400">—</span>}</td>
                        <td className="px-4 py-3 hidden lg:table-cell">
                          <div className="font-mono text-slate-800">{t.account?.phone || '—'}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{t.account?.email}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-800">{t.salary ? money(t.salary.monthlySalary) : <span className="text-slate-400">—</span>}</td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${state(t).tone}`}>{state(t).label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pager {...paged} onPage={paged.setPage} />
        </div>

        {picked && (() => {
          const f = factsOf(picked);
          const a = picked.account;
          const s = picked.salary;
          return (
            <aside aria-label="Teacher profile" className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-start justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Teacher profile</p>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${state(picked).tone}`}>{state(picked).label}</span>
              </div>
              <div className="flex items-center gap-3">
                <Avatar name={picked.name} className="w-14 h-14 shrink-0 rounded-full text-base ring-4 ring-blue-50" />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 break-words">{picked.name}</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">{f.subject || 'Subject not written'}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200 text-center">
                {[
                  { label: 'Batches', value: f.batches.length },
                  { label: 'Students', value: f.students },
                  { label: 'Classes a week', value: f.classes.length }
                ].map(x => (
                  <div key={x.label} className="py-2">
                    <p className="text-[10px] text-slate-500">{x.label}</p>
                    <p className="text-sm font-bold text-slate-900">{x.value}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Monthly salary</span>
                  <span>{s ? (s.lastPaidMonth === month ? 'Paid this month' : 'Not paid this month') : ''}</span>
                </div>
                <p className="mt-1 text-lg font-bold font-mono text-slate-900">{s ? money(s.monthlySalary) : 'Not on the salary list'}</p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Attendance this month</p>
                <p className="mt-1 text-xs text-slate-800">
                  Present {f.days.present} · Half day {f.days.half} · Leave {f.days.leave} · Absent {f.days.absent}
                </p>
              </div>

              <dl className="space-y-1.5 text-xs">
                <Line icon={Phone} label="Mobile">{a?.phone || '—'}</Line>
                <Line icon={Mail} label="Email">{a?.email || '—'}</Line>
                <Line icon={CalendarDays} label="Joined">{a ? formatDate(a.createdAt) : '—'}</Line>
                <Line icon={GraduationCap} label="Class teacher of">{f.classTeacherOf.map(b => b.name).join(', ') || '—'}</Line>
                <Line icon={ShieldCheck} label="Rules agreed">{a?.rulesAcceptedAt ? formatDate(a.rulesAcceptedAt) : '—'}</Line>
              </dl>

              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Timetable</p>
                {f.classes.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">No class in the timetable.</p>
                ) : (
                  <ul className="mt-1 space-y-1 text-[11px] text-slate-700">
                    {f.classes.map(c => (
                      <li key={c.id}>{c.dayOfWeek} · {c.startTime} - {c.endTime} · {c.batchName}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Leave applications</p>
                {f.leaves.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">No leave asked.</p>
                ) : (
                  <ul className="mt-1 space-y-1 text-[11px] text-slate-700">
                    {f.leaves.slice(0, 5).map(l => (
                      <li key={l.id}>{formatDate(l.fromDate)} to {formatDate(l.toDate)} · <span className="capitalize">{l.status}</span></li>
                    ))}
                  </ul>
                )}
              </div>

              {a ? (
                <div className="flex flex-wrap gap-2 [&>button]:grow [&>button]:basis-[calc(50%-0.25rem)]">
                  <button onClick={() => setDetailsOf(a)} className="ui-btn ui-btn-primary !basis-full">
                    <IdCard className="w-3.5 h-3.5" /> All details
                  </button>
                  {a.phone && (
                    <button onClick={() => openWhatsApp(a.phone!, `Hello ${a.name}, - ${profile.name}`)} className="ui-btn ui-btn-secondary">
                      <WhatsAppIcon className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                  )}
                  <button onClick={onOpenTeam} className="ui-btn ui-btn-secondary">
                    Batches and password
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">This person is only on the salary list. Press New Teacher (with the same name) to give a login.</p>
              )}
            </aside>
          );
        })()}
      </div>

      {detailsOf && <TeacherDetailsModal teacher={detailsOf} onClose={() => setDetailsOf(null)} />}
    </div>
  );
};

// The principal's page of the teachers: the directory (like the Students page), the salaries and the attendance of the teachers
export const TeachersView: React.FC<Props> = props => {
  const [tab, setTab] = useState<'list' | 'salaries' | 'attendance'>('list');
  const tabs = (
    <div className="ui-tabs self-start print:hidden">
      {([
        { id: 'list', label: 'All teachers' },
        { id: 'salaries', label: 'Salaries' },
        { id: 'attendance', label: 'Teacher attendance' }
      ] as const).map(t => (
        <button key={t.id} onClick={() => setTab(t.id)} aria-pressed={tab === t.id} className="ui-tab">
          {t.label}
        </button>
      ))}
    </div>
  );
  return tab === 'list' ? <Directory {...props} tabs={tabs} /> : tab === 'salaries' ? <SalariesPanel tabs={tabs} /> : <StaffAttendancePanel tabs={tabs} />;
};
