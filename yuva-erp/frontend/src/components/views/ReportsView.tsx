import React, { useMemo, useState } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import { isShownExpense } from '../modals/ExpenseModal';
import { emailMonthlyAttendance } from '../utils/api';
import { useAuth } from '../../Context/AuthContext';
import { ExportMenu } from '../ui/ExportMenu';
import { formatINR, toLocalISODate } from '../utils/helpers';
import { Download, Printer } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { DatePicker } from '../ui/Pickers';

type ReportId = 'fees' | 'profit' | 'exams' | 'admissions' | 'batches' | 'ledger' | 'studentAtt';

const REPORTS: { id: ReportId; label: string }[] = [
  { id: 'fees', label: 'Fee Collection' },
  { id: 'profit', label: 'Profit & Loss' }, // principal only
  { id: 'exams', label: 'Exam Results' },
  { id: 'admissions', label: 'Admissions' },
  { id: 'batches', label: 'Batch comparison' },
  { id: 'ledger', label: 'Fees by student' },
  { id: 'studentAtt', label: 'Attendance by student' }
];

const monthKey = (iso: string) => iso.slice(0, 7);
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};

// `profitCol`: the column with the profit or the loss of the month; a loss is red and says Loss, a profit is green and says Profit
const Table: React.FC<{ head: string[]; rows: (string | number)[][]; right?: number[]; profitCol?: number }> = ({ head, rows, right = [], profitCol }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-xs text-left">
      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase">
        <tr>
          {head.map((h, i) => (
            <th key={h} className={`p-3 whitespace-nowrap ${right.includes(i) ? 'text-right' : ''}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.length === 0 ? (
          <tr>
            <td colSpan={head.length} className="p-8 text-center text-slate-400">
              No data for this report yet.
            </td>
          </tr>
        ) : (
          rows.map((r, i) => (
            <tr key={i} className="hover:bg-slate-50/60">
              {r.map((c, j) => (
                <td
                  key={j}
                  className={`p-3 align-top ${typeof c !== 'string' ? '' : c.includes('\n') ? 'whitespace-pre-line leading-5' : /^\d{4}-\d\d-\d\d$/.test(c) ? 'whitespace-nowrap' : ''} ${right.includes(j) ? 'text-right font-mono' : ''} ${
                    j === profitCol ? (String(c).endsWith('(Loss)') ? 'font-bold text-rose-600' : 'font-bold text-emerald-700') : j === 0 ? 'font-semibold text-slate-900' : 'text-slate-700'
                  }`}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);

export const ReportsView: React.FC = () => {
  const { students, transactions, attendance, exams, batches, profile, expenses } = useInstitute();
  const { user } = useAuth();
  // the attendance percentage of a month goes to the parents by email (the principal; the last month is chosen at first)
  const lastMonth = (() => {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  })();
  // One calendar for the whole tab: its date is the day of the "Date wise" view, and its month is the month that is emailed. At first it is the
  // last class day of the last month.
  const [pickedDate, setPickedDate] = useState('');
  const attDate =
    pickedDate ||
    (attendance.filter(a => a.date.startsWith(lastMonth) && Object.keys(a.records ?? {}).length > 0).map(a => a.date).sort().pop() ??
      toLocalISODate(new Date(new Date().getFullYear(), new Date().getMonth(), 0)));
  const mailMonth = attDate.slice(0, 7);
  const monthEnded = mailMonth <= lastMonth;
  const [mailState, setMailState] = useState<{ type: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [mailBusy, setMailBusy] = useState(false);
  const sendMonthMail = async () => {
    const label = monthLabel(mailMonth);
    // the month that is running is not emailed (it is not complete yet)
    if (!monthEnded) {
      setMailState({ type: 'warn', text: `${label} has not ended yet, so it cannot be emailed now. Choose a date of ${monthLabel(lastMonth)} or an earlier month in the calendar. ${label} is sent after it ends (the server also does it by itself).` });
      return;
    }
    // no attendance in the month: say it, and say which months have attendance (before asking the server)
    if (!attendance.some(a => a.date.startsWith(mailMonth) && Object.keys(a.records ?? {}).length > 0)) {
      const have = [...new Set(attendance.filter(a => Object.keys(a.records ?? {}).length > 0).map(a => a.date.slice(0, 7)))].sort().reverse();
      setMailState({
        type: 'warn',
        text: `No attendance is marked in ${label}, so there is nothing to email.${have.length ? ` Attendance is marked in: ${have.slice(0, 4).map(monthLabel).join(', ')}.` : ''}${have.includes(lastMonth.slice(0, 7)) || !have.includes(new Date().toISOString().slice(0, 7)) ? '' : ' The month that is running can be emailed after it ends (the server also sends it by itself).'}`
      });
      return;
    }
    setMailBusy(true);
    try {
      const r = await emailMonthlyAttendance(mailMonth);
      const parts: string[] = [];
      if (r.sent > 0) parts.push(`The attendance of ${label} was emailed to ${r.sent} parent${r.sent === 1 ? '' : 's'}.`);
      if (r.already) parts.push(r.sent > 0 ? `${r.already} had it already.` : `${r.already} parent${r.already === 1 ? '' : 's'} already got the attendance of ${label}.`);
      if (r.bell) parts.push(`${r.bell} parent${r.bell === 1 ? '' : 's'} also got it in the bell of the parent login.`);
      if (r.noEmail) parts.push(`No email address of the parent: ${r.noEmailNames?.length ? r.noEmailNames.join(', ') : r.noEmail}. Add it in the student's details.`);
      if (r.failed) parts.push(`${r.failed} email${r.failed === 1 ? '' : 's'} could not be sent (check the email settings of the coaching), press the button again to try them once more.`);
      setMailState({ type: r.sent > 0 && !r.failed && !r.noEmail ? 'ok' : r.sent > 0 || r.already || r.bell ? 'warn' : 'error', text: parts.join(' ') || `No email was sent for ${label}.` });
    } catch (err) {
      setMailState({ type: 'error', text: err instanceof Error ? err.message : 'The emails could not be sent.' });
    } finally {
      setMailBusy(false);
    }
  };
  const reports = REPORTS.filter(r => r.id !== 'profit' || user?.role === 'admin');
  const [report, setReport] = useState<ReportId>('fees');
  const cur = profile.currencySymbol;

  const valid = useMemo(() => transactions.filter(t => t.status !== 'cancelled'), [transactions]);

  const fees = useMemo(() => {
    const byMonth = new Map<string, { total: number; count: number }>();
    const byMode = new Map<string, number>();
    for (const t of valid) {
      const k = monthKey(t.date);
      const m = byMonth.get(k) || { total: 0, count: 0 };
      m.total += t.amount;
      m.count += 1;
      byMonth.set(k, m);
      byMode.set(t.paymentMethod, (byMode.get(t.paymentMethod) || 0) + t.amount);
    }
    const months = [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    const total = valid.reduce((s, t) => s + t.amount, 0);
    const cancelled = transactions.filter(t => t.status === 'cancelled');
    return { months, modes: [...byMode.entries()].sort((a, b) => b[1] - a[1]), total, cancelled };
  }, [valid, transactions]);

  // The results as a plain list: one line for every student of every test, with the subject, the marks and the result. A student who did not
  // write the test (absent, or no marks yet) is in the list too.
  const ex = useMemo(
    () =>
      [...exams]
        .filter(e => e.status === 'published' || Object.keys(e.results).length > 0)
        .sort((a, b) => b.date.localeCompare(a.date))
        .flatMap(e =>
          students
            .filter(st => st.batchId === e.batchId && (st.status !== 'inactive' || e.results[st.id]))
            .map(st => {
              const r = e.results[st.id];
              const given = !!r && !r.absent;
              return {
                title: e.title,
                subject: e.subject,
                batch: e.batchName,
                date: e.date,
                student: st.name,
                marks: given ? r.marksObtained : -1,
                label: !r ? 'Not given' : r.absent ? 'Absent' : `${r.marksObtained} / ${e.maxMarks}`,
                result: !r ? '-' : r.absent ? 'Absent' : r.marksObtained >= e.passMarks ? 'Pass' : 'Fail'
              };
            })
            .sort((a, b) => b.marks - a.marks || a.student.localeCompare(b.student))
        ),
    [exams, students]
  );

  // The admissions as a plain list: every student who joined, with the month, the date and the batch (newest first). Teachers are not
  // admissions: they are on the Team & Access page.
  const adm = useMemo(
    () =>
      students
        .map(s => ({
          date: s.dateOfAdmission,
          name: s.name,
          roll: s.rollNo,
          where: batches.find(b => b.id === s.batchId)?.name || '-',
          status: s.status === 'inactive' ? 'Inactive' : 'Active'
        }))
        .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
        .map(a => ({ ...a, month: a.date ? monthLabel(monthKey(a.date)) : '-' })),
    [students, batches]
  );

  // the batches side by side: which one needs attention
  const cmp = useMemo(
    () =>
      batches.map(b => {
        const list = students.filter(x => x.batchId === b.id && x.status !== 'inactive');
        let present = 0;
        let total = 0;
        for (const r of attendance.filter(a => a.batchId === b.id)) {
          for (const st of Object.values(r.records)) {
            total++;
            if (st === 'present' || st === 'late') present++;
          }
        }
        const attPct = total ? Math.round((present / total) * 100) : null;
        const scores: number[] = [];
        for (const e of exams.filter(x => x.batchId === b.id)) {
          for (const r of Object.values(e.results)) if (!r.absent && e.maxMarks > 0) scores.push((r.marksObtained / e.maxMarks) * 100);
        }
        const examPct = scores.length ? Math.round(scores.reduce((a, c) => a + c, 0) / scores.length) : null;
        const net = list.reduce((n, x) => n + Math.max(0, x.totalFees - x.discount), 0);
        const paid = list.reduce((n, x) => n + x.feePaid, 0);
        const weak = (attPct !== null && attPct < 75) || (examPct !== null && examPct < 50);
        return { name: b.name, count: list.length, attPct, examPct, paid, due: Math.max(0, net - paid), weak };
      }),
    [batches, students, attendance, exams]
  );

  // every student: fee, paid, due
  const ledger = useMemo(
    () =>
      [...students]
        .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }))
        .map(x => {
          const net = Math.max(0, x.totalFees - x.discount);
          return { roll: x.rollNo, name: x.name, batch: batches.find(b => b.id === x.batchId)?.name || '-', net, paid: x.feePaid, due: Math.max(0, net - x.feePaid) };
        }),
    [students, batches]
  );

  // every student: days present, late, absent
  const studentAtt = useMemo(
    () =>
      [...students]
        .filter(x => x.status !== 'inactive')
        .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }))
        .map(x => {
          let present = 0;
          let late = 0;
          let absent = 0;
          let excused = 0;
          for (const r of attendance) {
            const st = r.records[x.id];
            if (st === 'present') present++;
            else if (st === 'late') late++;
            else if (st === 'absent') absent++;
            else if (st === 'excused') excused++;
          }
          const days = present + late + absent + excused;
          return { roll: x.rollNo, name: x.name, batch: batches.find(b => b.id === x.batchId)?.name || '-', present, late, absent, excused, pct: days ? Math.round(((present + late) / days) * 100) : '-' };
        }),
    [students, attendance, batches]
  );

  // Attendance by student has two views: the total of all days, and one day (with the percentage of that month till that day).
  const [attView, setAttView] = useState<'total' | 'date'>('total');
  const attByDate = useMemo(() => {
    const kids = [...students]
      .filter(x => x.status !== 'inactive')
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }));
    const info = (x: (typeof kids)[number]) => [x.rollNo, x.name, batches.find(b => b.id === x.batchId)?.name || '-'];
    const pct = (list: string[]) => (list.length ? `${Math.round((list.filter(st => st === 'present' || st === 'late').length / list.length) * 100)}%` : '-');
    const marks = (id: string, keep: (date: string) => boolean) => attendance.filter(a => keep(a.date) && a.records[id]).map(a => a.records[id] as string);
    const word = (st: string) => st.charAt(0).toUpperCase() + st.slice(1);
    const month = monthKey(attDate);
    const day = new Date(`${attDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    return {
      head: ['Roll no', 'Student', 'Batch', `On ${day}`, 'Present', 'Late', 'Absent', 'Excused', `% from 1st to ${day}`],
      rows: kids.map(x => {
        const today = marks(x.id, d => d === attDate);
        const till = marks(x.id, d => monthKey(d) === month && d <= attDate);
        const count = (k: string) => till.filter(st => st === k).length;
        return [...info(x), today.length ? [...new Set(today)].map(word).join(', ') : 'Not marked', count('present'), count('late'), count('absent'), count('excused'), pct(till)];
      }) as (string | number)[][],
      right: [4, 5, 6, 7, 8]
    };
  }, [students, attendance, batches, attDate]);

  // month by month: what came in, what went out
  const pl = useMemo(() => {
    const byMonth = new Map<string, { collected: number; spent: number }>();
    const row = (key: string) => byMonth.get(key) || { collected: 0, spent: 0 };
    for (const t of valid) byMonth.set(monthKey(t.date), { ...row(monthKey(t.date)), collected: row(monthKey(t.date)).collected + t.amount });
    for (const e of expenses.filter(isShownExpense)) byMonth.set(monthKey(e.date), { ...row(monthKey(e.date)), spent: row(monthKey(e.date)).spent + e.amount });
    return [...byMonth.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, v]) => ({ key, ...v, profit: v.collected - v.spent }));
  }, [valid, expenses]);

  const tables = {
    fees: {
      head: ['Month', 'Receipts', `Collected (${cur})`],
      rows: fees.months.map(([k, v]) => [monthLabel(k), v.count, formatINR(v.total)]) as (string | number)[][],
      right: [1, 2]
    },
    exams: {
      head: ['Test', 'Subject', 'Batch', 'Date', 'Student', 'Marks', 'Result'],
      rows: ex.map(e => [e.title, e.subject, e.batch, e.date, e.student, e.label, e.result]) as (string | number)[][],
      right: [5]
    },
    profit: {
      head: ['Month', `Fees collected (${cur})`, `Expenses (${cur})`, `Profit / loss (${cur})`],
      rows: pl.map(r => [monthLabel(r.key), formatINR(r.collected), formatINR(r.spent), `${r.profit < 0 ? '-' : ''}${formatINR(Math.abs(r.profit))} (${r.profit < 0 ? 'Loss' : 'Profit'})`]) as (string | number)[][],
      right: [1, 2, 3]
    },
    batches: {
      head: ['Batch', 'Students', 'Attendance %', 'Test average %', `Fees paid (${cur})`, `Fees due (${cur})`, 'Note'],
      rows: cmp.map(c => [c.name, c.count, c.attPct === null ? '-' : `${c.attPct}%`, c.examPct === null ? '-' : `${c.examPct}%`, formatINR(c.paid), formatINR(c.due), c.weak ? 'Needs attention' : '']) as (string | number)[][],
      right: [1, 2, 3, 4, 5]
    },
    ledger: {
      head: ['Roll no', 'Student', 'Batch', `Fee (${cur})`, `Paid (${cur})`, `Due (${cur})`],
      rows: ledger.map(l => [l.roll, l.name, l.batch, formatINR(l.net), formatINR(l.paid), formatINR(l.due)]) as (string | number)[][],
      right: [3, 4, 5]
    },
    studentAtt: {
      head: ['Roll no', 'Student', 'Batch', 'Present', 'Late', 'Absent', 'Excused', 'Attendance %'],
      rows: studentAtt.map(a => [a.roll, a.name, a.batch, a.present, a.late, a.absent, a.excused, a.pct === '-' ? '-' : `${a.pct}%`]) as (string | number)[][],
      right: [3, 4, 5, 6, 7]
    },
    admissions: {
      head: ['Month', 'Name', 'Roll no', 'Batch', 'Date joined', 'Status'],
      rows: adm.map(a => [a.month, a.name, a.roll, a.where, a.date || '-', a.status]) as (string | number)[][],
      right: []
    }
  };
  const current = report === 'studentAtt' && attView === 'date' ? attByDate : tables[report];


  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Month-wise fees, attendance by batch, exam results and admissions. Export or print any report.">
          <ExportMenu
            filename={`report_${report}`}
            title={`${REPORTS.find(r => r.id === report)?.label ?? 'Report'} report`}
            subtitle={profile.academicYear}
            coaching={profile.name}
            disabled={current.rows.length === 0}
            build={() => ({
              headers: current.head,
              rows: current.rows.map(r => r.map(c => (typeof c === 'string' ? c.replace(/\n/g, '; ') : c))),
              colorize: (_col, value) => (typeof value === 'string' ? (value.endsWith('(Loss)') || value === 'Fail' || value === 'Absent' ? 'red' : value.endsWith('(Profit)') || value === 'Pass' ? 'green' : undefined) : undefined)
            })}
          />
          <button onClick={() => window.print()} className="ui-btn ui-btn-primary">
            <Printer className="w-4 h-4" />
            Print
          </button>
      </PageHeader>

      <div className="ui-tabs print:hidden">
        {reports.map(r => (
          <button
            key={r.id}
            onClick={() => setReport(r.id)}
            aria-pressed={report === r.id}
            className="ui-tab"
          >
            {r.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">
            {REPORTS.find(r => r.id === report)?.label} report
          </h2>
          <p className="text-[11px] text-slate-500">
            {profile.name} · {profile.academicYear} · printed {new Date().toLocaleDateString('en-IN')}
          </p>
        </div>

        {report === 'fees' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-5 border-b border-slate-100">
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Total collected</div>
              <div className="text-xl font-bold text-emerald-700 font-mono">
                {cur}
                {formatINR(fees.total)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">By payment mode</div>
              <div className="text-xs text-slate-700 mt-1 space-y-0.5">
                {fees.modes.length === 0 && <span className="text-slate-400">-</span>}
                {fees.modes.map(([m, v]) => (
                  <div key={m} className="flex justify-between gap-4 max-w-56">
                    <span>{m}</span>
                    <span className="font-mono">
                      {cur}
                      {formatINR(v)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Cancelled receipts</div>
              <div className="text-xl font-bold text-rose-600 font-mono">{fees.cancelled.length}</div>
              <div className="text-[11px] text-slate-400">Not counted in the totals</div>
            </div>
          </div>
        )}

        {report === 'studentAtt' && (
          <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-3 print:hidden">
            <div className="ui-tabs" role="group" aria-label="Attendance view">
              {([['total', 'Total'], ['date', 'Date wise']] as const).map(([id, label]) => (
                <button key={id} type="button" className="ui-tab" aria-pressed={attView === id} onClick={() => setAttView(id)}>
                  {label}
                </button>
              ))}
            </div>
            <DatePicker
              value={attDate}
              max={toLocalISODate(new Date())}
              onChange={v => {
                setPickedDate(v);
                setAttView('date');
                setMailState(null);
              }}
              label="Attendance date"
            />
            {user?.role === 'admin' && (
              <>
                <button onClick={() => void sendMonthMail()} disabled={mailBusy} className="ui-btn ui-btn-primary">
                  {mailBusy ? 'Sending…' : 'Email to parents'}
                </button>
                <span className="text-[11px] text-slate-400">
                  {monthEnded
                    ? `Emails the attendance % of ${monthLabel(mailMonth)}. The server also does it by itself when a new month starts.`
                    : `${monthLabel(mailMonth)} can be emailed after it ends.`}
                </span>
                {mailState && <p role="status" className={`w-full text-xs ${mailState.type === 'ok' ? 'text-emerald-700' : mailState.type === 'warn' ? 'text-amber-700' : 'text-rose-600'}`}>{mailState.text}</p>}
              </>
            )}
          </div>
        )}

        <Table head={current.head} rows={current.rows} right={current.right} profitCol={report === 'profit' ? 3 : undefined} />
      </div>
    </div>
  );
};
