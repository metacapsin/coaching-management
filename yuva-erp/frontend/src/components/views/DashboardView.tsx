import React, { useState } from 'react';
import { GettingStarted } from '../ui/HomeCards';
import { useInstitute } from '../../Context/InstituteContext';
import { useAuth } from '../../Context/AuthContext';
import { AreaChart, DonutChart, KpiCard } from '../ui/HomeBlocks';
import { Users, CalendarCheck, Award, AlertTriangle, BarChart3, Activity, Wallet, PhoneCall } from 'lucide-react';
import { StudentAvatar } from '../ui/StudentAvatar';

interface DashboardViewProps {
  onNavigate: (tab: string) => void;
  onOpenAdmission: () => void;
  onOpenRecordPayment: () => void;
  onSelectStudent: (studentId: string) => void;
  // Optional: opens the payment modal with this student pre-selected
  onCollectPayment?: (studentId: string) => void;
  // Optional (principal only): opens the Add Account window for a new teacher
  onAddTeacher?: () => void;
}

// ---------- Settings ----------

// A day of the last week is amber or red below this attendance %
const LOW_ATTENDANCE_THRESHOLD = 75;

// ---------- Helpers ----------

// Indian number format: 1117500 -> 11,17,500
const formatINR = (n: number) => n.toLocaleString('en-IN');

// Short money labels for chart bars: 65000 -> 65K, 145000 -> 1.5L
const formatCompactINR = (n: number) => {
  if (n >= 10000000) return `${(n / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (n >= 100000) return `${(n / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
};

// Local date as YYYY-MM-DD (toISOString() would give the UTC date)
const toLocalISODate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// Date -> "2026-10"
const monthKeyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// First day of the month, shifted by `delta` months
const shiftMonth = (d: Date, delta: number) => new Date(d.getFullYear(), d.getMonth() + delta, 1);

// "2026-10" -> "Oct 26"
const monthLabel = (key: string) =>
  new Date(`${key}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

// 2026-10-13 -> 13 Oct
const formatShortDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

// Round avatar: shows the photo, or initials if the photo is missing/broken
const Avatar: React.FC<{ name: string; photoUrl?: string; size?: string }> = ({ name, photoUrl, size = 'w-8 h-8' }) => (
  <StudentAvatar name={name} src={photoUrl} className={`${size} rounded-full text-[11px] border border-slate-200 shrink-0`} />
);

type FeeRange = '6M' | '12M' | 'ALL';

// ---------- Component ----------

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onOpenAdmission,
  onOpenRecordPayment,
  onSelectStudent,
  onCollectPayment,
  onAddTeacher
}) => {
  const {
    profile,
    students,
    batches,
    transactions: allTransactions,
    exams,
    attendance,
    enquiries
  } = useInstitute();
  // Cancelled receipts are not money received
  const transactions = allTransactions.filter(t => t.status !== 'cancelled');

  const [feeRange, setFeeRange] = useState<FeeRange>('ALL');
  const now = new Date();
  const { user } = useAuth();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const todayStr = toLocalISODate(now);

  // The strip "Today": what needs the principal's eyes right now
  const collectedToday = transactions.filter(t => t.date === todayStr).reduce((n, t) => n + t.amount, 0);
  const followUpsDue = enquiries.filter(e => e.status !== 'enrolled' && e.status !== 'lost' && !!e.followUpDate && e.followUpDate <= todayStr).length;
  const overdueFees = students.filter(
    s => s.status !== 'inactive' && !!s.nextDueDate && s.nextDueDate < todayStr && s.totalFees - s.discount - s.feePaid > 0
  ).length;
  // ----- Students -----
  // Archived students are not counted as enrolled
  const currentStudents = students.filter(s => s.status !== 'inactive');

  const totalEnrolled = currentStudents.length;

  // ----- Fee metrics -----
  const totalCourseFees = students.reduce((acc, s) => acc + Math.max(0, s.totalFees - s.discount), 0);
  const totalCollected = students.reduce((acc, s) => acc + s.feePaid, 0);
  const totalDues = Math.max(0, totalCourseFees - totalCollected);

  // ----- Today's attendance (real data only) -----
  const todayAttendanceRecords = attendance.filter(a => a.date === todayStr);
  let totalMarkedToday = 0;
  let presentToday = 0;
  let lateToday = 0;
  let absentToday = 0;

  const absentIdsToday = new Set<string>();
  todayAttendanceRecords.forEach(rec => {
    const records: Record<string, string> = rec.records || {};
    Object.entries(records).forEach(([sid, status]) => {
      totalMarkedToday++;
      if (status === 'present' || status === 'late') presentToday++;
      if (status === 'late') lateToday++;
      if (status === 'absent') absentIdsToday.add(sid);
    });
  });
  absentToday = absentIdsToday.size; // (students who did not join at least one class today)

  const todayAttendanceRate =
    totalMarkedToday > 0 ? Math.round((presentToday / totalMarkedToday) * 100) : 0;

  // ----- Attendance trend: last 7 days -----
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
    const iso = toLocalISODate(d);
    let total = 0;
    let present = 0;
    attendance
      .filter(a => a.date === iso)
      .forEach(rec => {
        const records: Record<string, string> = rec.records || {};
        Object.values(records).forEach(s => {
          total++;
          if (s === 'present' || s === 'late') present++;
        });
      });
    return {
      iso,
      label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      rate: total > 0 ? Math.round((present / total) * 100) : null,
      isToday: iso === todayStr
    };
  });
  const daysWithData = last7Days.filter(d => d.rate !== null);
  const weekAverage =
    daysWithData.length > 0
      ? Math.round(daysWithData.reduce((acc, d) => acc + (d.rate as number), 0) / daysWithData.length)
      : null;

  // ----- Monthly fee collection chart -----
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  let monthCount = feeRange === '6M' ? 6 : feeRange === '12M' ? 12 : 6;
  if (feeRange === 'ALL') {
    const dates = transactions
      .map(t => t.date)
      .filter(Boolean)
      .sort();
    if (dates.length > 0) {
      const first = new Date(`${dates[0].slice(0, 7)}-01T00:00:00`);
      const span =
        (currentMonthStart.getFullYear() - first.getFullYear()) * 12 +
        (currentMonthStart.getMonth() - first.getMonth()) +
        1;
      monthCount = Math.min(24, Math.max(6, span));
    }
  }

  const feeMonths = Array.from({ length: monthCount }, (_, i) => {
    const key = monthKeyOf(shiftMonth(currentMonthStart, -(monthCount - 1 - i)));
    const total = transactions
      .filter(t => (t.date || '').startsWith(key))
      .reduce((acc, t) => acc + t.amount, 0);
    return { key, label: monthLabel(key), total };
  });

  const rangeTotal = feeMonths.reduce((acc, m) => acc + m.total, 0);
  const rangeAverage = feeMonths.length > 0 ? Math.round(rangeTotal / feeMonths.length) : 0;

  // ----- This month -----
  const thisMonthKey = monthKeyOf(now);
  const monthName = now.toLocaleDateString('en-IN', { month: 'long' });

  const admissionsThisMonth = students.filter(s => (s.dateOfAdmission || '').startsWith(thisMonthKey)).length;
  const collectedThisMonth = transactions.filter(t => (t.date || '').startsWith(thisMonthKey)).reduce((acc, t) => acc + t.amount, 0);

  // ----- Fee defaulters (highest balance first) -----
  const feeDefaulters = students
    .map(s => {
      const net = Math.max(0, s.totalFees - s.discount);
      const balance = Math.max(0, net - s.feePaid);
      return { student: s, balance };
    })
    .filter(item => item.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 4);

  // ----- Recent admissions (newest first) -----
  const recentAdmissions = [...students]
    .sort((a, b) => (b.dateOfAdmission || '').localeCompare(a.dateOfAdmission || ''))
    .slice(0, 5);

  // ----- Exams -----
  const upcomingExams = exams
    .filter(e => e.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);
  // a student's row in the short lists under the charts
  const rowCls = 'w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors';

  return (
    <div className="space-y-6">
      <GettingStarted onNavigate={onNavigate} onOpenAdmission={onOpenAdmission} />

      {/* 1. Welcome: who, which day and session, and the two things done most */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {greeting}
            {user?.name ? `, ${user.name.trim()}` : ''}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · Session {profile.academicYear}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={onOpenRecordPayment} className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors">
            Collect fee
          </button>
          <button onClick={onOpenAdmission} className="ui-btn ui-btn-primary">
            New admission
          </button>
        </div>
      </div>

      {/* 2. The four numbers that matter */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Students"
          icon={Users}
          accent="blue"
          value={<span className="text-3xl font-bold text-slate-900 tracking-tight">{totalEnrolled}</span>}
          footer={<>{admissionsThisMonth} new in {monthName}</>}
          link={{ text: 'View →', onClick: () => onNavigate('students') }}
        />
        <KpiCard
          label="Attendance today"
          icon={CalendarCheck}
          accent="blue"
          value={<span className="text-3xl font-bold text-slate-900 tracking-tight">{totalMarkedToday > 0 ? `${todayAttendanceRate}%` : '—'}</span>}
          footer={<>{totalMarkedToday > 0 ? `${absentToday} not joined` : 'Not marked yet'}</>}
          link={{ text: 'History →', onClick: () => onNavigate('attendance') }}
        />
        <KpiCard
          label="Fees this month"
          icon={Wallet}
          accent="blue"
          value={<span className="text-3xl font-bold text-slate-900 tracking-tight">{profile.currencySymbol}{formatINR(collectedThisMonth)}</span>}
          footer={<>Today: {profile.currencySymbol}{formatINR(collectedToday)}</>}
          link={{ text: 'Ledger →', onClick: () => onNavigate('fees') }}
        />
        <KpiCard
          label="Pending fees"
          icon={AlertTriangle}
          accent={overdueFees > 0 ? 'rose' : 'blue'}
          value={<span className="text-3xl font-bold text-slate-900 tracking-tight">{profile.currencySymbol}{formatINR(totalDues)}</span>}
          footer={<>{overdueFees} {overdueFees === 1 ? 'account' : 'accounts'} overdue</>}
          link={{ text: 'Open →', onClick: () => onNavigate('fees') }}
        />
      </div>

      {/* 3. Two charts: fees and attendance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Fee Collection Chart */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap justify-between items-center gap-2 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-semibold text-slate-900">Monthly Fee Collection</h3>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {(['6M', '12M', 'ALL'] as FeeRange[]).map(range => (
                <button
                  key={range}
                  onClick={() => setFeeRange(range)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    feeRange === range
                      ? 'bg-white text-slate-900 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {range === 'ALL' ? 'All' : range}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500 mb-4">
              <span>
                Total:{' '}
                <strong className="font-mono text-slate-900">
                  {profile.currencySymbol}{formatINR(rangeTotal)}
                </strong>
              </span>
              <span>
                Monthly average:{' '}
                <strong className="font-mono text-slate-900">
                  {profile.currencySymbol}{formatINR(rangeAverage)}
                </strong>
              </span>
            </div>

            {rangeTotal === 0 ? (
              <div className="h-40 flex items-center justify-center text-xs text-slate-400">
                No fee payments recorded in this period.
              </div>
            ) : (
              <AreaChart
                id="fees"
                data={feeMonths.map(m => ({ label: m.label, value: m.total }))}
                format={n => `${profile.currencySymbol}${formatCompactINR(n)}`}
              />
            )}
          </div>
        </div>

        {/* Attendance overview: today as a ring, the last 7 days as small bars */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/50">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900">Attendance overview</h3>
            </div>
            <button onClick={() => onNavigate('attendance')} className="text-xs font-medium text-blue-600 hover:text-blue-800 transition-colors">
              Open →
            </button>
          </div>

          <div className="p-5">
            <DonutChart
              segments={[
                { value: presentToday - lateToday, color: '#22c55e' },
                { value: lateToday, color: '#f59e0b' },
                { value: totalMarkedToday - presentToday, color: '#f43f5e' }
              ]}
              center={totalMarkedToday > 0 ? `${todayAttendanceRate}%` : '—'}
              sub={totalMarkedToday > 0 ? 'joined today' : 'not marked yet'}
            />
            <div className="mt-5 space-y-2.5 text-xs text-slate-600">
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />Joined<b className="ml-auto text-slate-900">{presentToday - lateToday}</b></div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />Not joined<b className="ml-auto text-slate-900">{totalMarkedToday - presentToday}</b></div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />Late join<b className="ml-auto text-slate-900">{lateToday}</b></div>
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100">
              <div className="text-[11px] text-slate-500 mb-2">
                {weekAverage !== null ? (
                  <>
                    Last 7 days: average <strong className="font-mono text-slate-900">{weekAverage}%</strong>
                    <span className="text-slate-400"> · {daysWithData.length} of 7 days marked</span>
                  </>
                ) : (
                  'No attendance marked in the last 7 days.'
                )}
              </div>
              {weekAverage !== null && (
                <div className="flex items-end gap-1.5 h-12">
                  {last7Days.map(day => (
                    <div key={day.iso} className="flex-1 flex flex-col justify-end h-full" title={day.rate === null ? `${day.iso}: not marked` : `${day.iso}: ${day.rate}% joined`}>
                      <div
                        className={`w-full rounded-t ${day.rate === null ? 'bg-slate-200' : day.rate >= 85 ? 'bg-emerald-500' : day.rate >= LOW_ATTENDANCE_THRESHOLD ? 'bg-amber-400' : 'bg-rose-500'}`}
                        style={{ height: day.rate !== null ? `${Math.max(8, day.rate)}%` : '6%' }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. What is new and what comes next */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <h3 className="px-4 py-3 text-sm font-semibold text-slate-900 border-b border-slate-100">Recent admissions</h3>
          {recentAdmissions.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-400">No student yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentAdmissions.slice(0, 4).map(st => (
                <button key={st.id} onClick={() => onSelectStudent(st.id)} className={rowCls}>
                  <Avatar name={st.name} photoUrl={st.photoUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-900 truncate">{st.name}</span>
                    <span className="block text-xs text-slate-500 truncate">{batches.find(b => b.id === st.batchId)?.name || '-'}</span>
                  </span>
                  <span className="text-xs text-slate-400 shrink-0">{formatShortDate(st.dateOfAdmission)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <h3 className="px-4 py-3 text-sm font-semibold text-slate-900 border-b border-slate-100">Pending fees</h3>
          {feeDefaulters.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-400">Nobody owes a fee.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {feeDefaulters.map(({ student, balance }) => (
                <div key={student.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-900 truncate">{student.name}</span>
                    <span className="block text-xs text-rose-600">{profile.currencySymbol}{formatINR(balance)}</span>
                  </span>
                  <button
                    onClick={() => (onCollectPayment ? onCollectPayment(student.id) : onOpenRecordPayment())}
                    className="px-2.5 py-1 text-xs font-semibold text-blue-700 border border-slate-200 hover:bg-slate-50 rounded-md shrink-0"
                  >
                    Collect
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <h3 className="px-4 py-3 text-sm font-semibold text-slate-900 border-b border-slate-100">Coming up</h3>
          <div className="divide-y divide-slate-100">
            {upcomingExams.map(exam => (
              <button key={exam.id} onClick={() => onNavigate('exams')} className={rowCls}>
                <Award className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900 truncate">{exam.title}</span>
                  <span className="block text-xs text-slate-500 truncate">{exam.batchName}</span>
                </span>
                <span className="text-xs text-slate-400 shrink-0">{formatShortDate(exam.date)}</span>
              </button>
            ))}
            {upcomingExams.length === 0 && <p className="px-4 py-3 text-xs text-slate-400">No test is coming.</p>}
            <button onClick={() => onNavigate('enquiries')} className={rowCls}>
              <PhoneCall className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="flex-1 text-sm text-slate-700">Follow-up calls due</span>
              <span className="text-sm font-semibold text-slate-900">{followUpsDue}</span>
            </button>
          </div>
        </section>
      </div>

    </div>
  );
};
