import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GraduationCap, Search, UserPlus, Phone, Mail, CalendarDays, IdCard, ShieldCheck } from 'lucide-react';
import { useInstitute } from '../../Context/InstituteContext';
import { useAuth } from '../../Context/AuthContext';
import type { AuthUser } from '../../Context/AuthContext';
import type { Salary } from '../../types';
import { salaryOf } from '../utils/payPeople';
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
import { formatDate, formatINR, openWhatsApp, plural, timeToMinutes, toLocalISODate } from '../utils/helpers';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const Avatar: React.FC<{ name: string; src?: string; className: string }> = StudentAvatar;

// One row of the directory: a teacher with a login (a name only on the salary list is not a teacher here)
interface Teacher {
  key: string;
  name: string;
  account: AuthUser;
  salary?: Salary;
}

interface Props {
  onAddTeacher: () => void;
  onOpenTeam: () => void; // batches, password and removing of an account stay in Team & Access
}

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
  const card = useRef<HTMLElement>(null);
  // on a phone or tablet the card is under the list: a tap on a teacher brings it into view
  const pick = (key: string) => {
    setPickedKey(key);
    if (window.matchMedia?.('(max-width: 1279px)').matches) requestAnimationFrame(() => card.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
  };
  // beside the list the card reaches the bottom of the window, wherever it starts (banner above, page scrolled or not)
  useLayoutEffect(() => {
    const fit = () => {
      const el = card.current;
      if (!el) return;
      const beside = window.matchMedia?.('(min-width: 1280px)').matches;
      el.style.maxHeight = beside ? `${Math.max(448, window.innerHeight - Math.max(el.getBoundingClientRect().top, 88) - 24)}px` : '';
    };
    fit();
    const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    watcher?.observe(document.body);
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, { passive: true });
    return () => {
      watcher?.disconnect();
      window.removeEventListener('resize', fit);
      window.removeEventListener('scroll', fit);
    };
  });
  const money = (n: number) => `${profile.currencySymbol}${formatINR(n)}`;

  const teachers = useMemo<Teacher[]>(
    () =>
      users
        .filter(u => u.role === 'teacher')
        .map(a => ({ key: a.id, name: a.name, account: a, salary: salaryOf(salaries, a.name) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [users, salaries]
  );

  // what the pages of the coaching know about one teacher
  const factsOf = (t: Teacher) => {
    const ids = t.account.batchIds ?? [];
    const own = batches.filter(b => ids.includes(b.id));
    const days = { present: 0, half: 0, leave: 0, absent: 0 };
    for (const day of staffAttendance) {
      const status = day.date.startsWith(month) ? day.records[t.salary?.id ?? ''] ?? day.records[t.account.id] : undefined;
      if (status) days[status] += 1;
    }
    return {
      batches: own,
      classTeacherOf: batches.filter(b => b.classTeacherId === t.account.id),
      students: students.filter(s => ids.includes(s.batchId) && s.status !== 'inactive').length,
      // every class of the teacher's batches, the same as the teacher's own dashboard shows
      classes: timetable
        .filter(x => ids.includes(x.batchId))
        .sort((a, b) => WEEK.indexOf(a.dayOfWeek) - WEEK.indexOf(b.dayOfWeek) || timeToMinutes(a.startTime) - timeToMinutes(b.startTime)),
      leaves: leaveRequests.filter(l => l.role === 'teacher' && l.teacherId === t.account.id),
      subject: t.account.subject || t.salary?.notes || '',
      days
    };
  };

  const state = (t: Teacher) =>
    t.account.status === 'pending'
      ? { label: 'Awaiting approval', tone: 'bg-amber-100 text-amber-700' }
      : { label: 'Active', tone: 'bg-emerald-100 text-emerald-700' };

  const q = query.trim().toLowerCase();
  const shown = teachers.filter(t => !q || `${t.name} ${t.account.email} ${t.account.phone ?? ''} ${factsOf(t).subject}`.toLowerCase().includes(q));
  const paged = usePaged(shown, 20, q);
  const picked = shown.find(t => t.key === pickedKey) ?? paged.items[0] ?? null;

  const exportData = (): ExportData => ({
    headers: ['Name', 'Subject', 'Mobile', 'Email', 'Batches', 'Monthly salary', 'Login'],
    rows: shown.map(t => {
      const f = factsOf(t);
      return [t.name, f.subject, t.account.phone ?? '', t.account.email, f.batches.map(b => b.name).join(', '), t.salary?.monthlySalary ?? '', state(t).label];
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

      <div className={`grid gap-5 items-start ${picked ? 'xl:grid-cols-[minmax(0,1fr)_360px]' : ''}`}>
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
                        onClick={() => pick(t.key)}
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
                          <div className="font-mono text-slate-800">{t.account.phone || '—'}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{t.account.email}</div>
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
            <aside
              ref={card}
              aria-label="Teacher profile"
              // on every screen the card fits in the window (see above for a computer): the name and the buttons stay, the details scroll
              className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden scroll-mt-[8.5rem] md:scroll-mt-[5.5rem] max-h-[max(22rem,calc(100dvh-9.5rem))] md:max-h-[max(24rem,calc(100dvh-6.5rem))] xl:sticky xl:top-[5.5rem]"
            >
              <div className="shrink-0 p-3 sm:p-4 space-y-2 sm:space-y-3 border-b border-slate-200">
              <div className="flex items-start justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Teacher profile</p>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${state(picked).tone}`}>{state(picked).label}</span>
              </div>
              <div className="flex items-center gap-3">
                <Avatar name={picked.name} className="w-11 h-11 sm:w-14 sm:h-14 shrink-0 rounded-full text-base ring-4 ring-blue-50" />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 break-words">{picked.name}</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">{f.subject || 'Subject not written'}</p>
                </div>
              </div>
              </div>

              <div key={picked.key} tabIndex={0} role="group" aria-label="Teacher details" className="min-h-0 flex-1 overflow-y-auto xl:overscroll-contain p-4 space-y-3">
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
                <p className="mt-1 text-lg font-bold font-mono text-slate-900">{s ? money(s.monthlySalary) : 'Not set'}</p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Attendance this month</p>
                <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
                  {[
                    { label: 'Present', value: f.days.present },
                    { label: 'Half day', value: f.days.half },
                    { label: 'Leave', value: f.days.leave },
                    { label: 'Absent', value: f.days.absent }
                  ].map(d => (
                    <div key={d.label} aria-label={`${d.label} ${d.value}`} className="rounded-lg bg-slate-50 py-1.5">
                      <p className="text-sm font-bold text-slate-900">{d.value}</p>
                      <p className="text-[10px] text-slate-500">{d.label}</p>
                    </div>
                  ))}
                </div>
              </div>

              <dl className="space-y-1.5 text-xs">
                <Line icon={Phone} label="Mobile">{a.phone || '—'}</Line>
                <Line icon={Mail} label="Email">{a.email || '—'}</Line>
                <Line icon={CalendarDays} label="Joined">{formatDate(a.createdAt)}</Line>
                <Line icon={GraduationCap} label="Class teacher of">{f.classTeacherOf.map(b => b.name).join(', ') || '—'}</Line>
                <Line icon={ShieldCheck} label="Rules agreed">{a.rulesAcceptedAt ? formatDate(a.rulesAcceptedAt) : '—'}</Line>
              </dl>

              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Timetable</p>
                {f.classes.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">No class in the timetable.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5 text-[11px] text-slate-700">
                    {f.classes.map(c => (
                      <li key={c.id} className="rounded-lg bg-slate-50 px-3 py-2">
                        {c.dayOfWeek} · {c.startTime} - {c.endTime} · {c.batchName}
                        <span className="block text-slate-500">{[c.subject, c.facultyName].filter(Boolean).join(' · ')}</span>
                      </li>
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

              </div>

              <div className="shrink-0 p-3 border-t border-slate-200 grid grid-cols-2 gap-2 [&>button]:min-w-0 [&>button:last-child:nth-child(2)]:col-span-2">
                <button onClick={() => setDetailsOf(a)} className="ui-btn ui-btn-primary col-span-2">
                  <IdCard className="w-3.5 h-3.5" /> All details
                </button>
                {a.phone && (
                  <button onClick={() => openWhatsApp(a.phone!, `Hello ${a.name}, - ${profile.name}`)} className="ui-btn ui-btn-secondary">
                    <WhatsAppIcon className="w-3.5 h-3.5" /> WhatsApp
                  </button>
                )}
                <button onClick={onOpenTeam} className="ui-btn ui-btn-secondary">
                  Batches &amp; password
                </button>
              </div>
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
