// The attendance percentage of the month goes by email to the parent of every student (only the parent). The principal can send it for a
// month by a button, and the server sends the one of the last month by itself at the start of a new month. Each student gets it once for
// a month (the second try, by hand or by the clock, skips the ones that already got it).

import { mail, fromPerson } from './http.ts';
import { text } from './validate.ts';
import type { Store } from './store.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const monthName = (month: string): string => `${MONTHS[parseInt(month.slice(5, 7), 10) - 1] ?? month} ${month.slice(0, 4)}`;

/** The month before `now`, as YYYY-MM. */
export function previousMonth(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export interface MonthStat { present: number; late: number; absent: number; excused: number; total: number; pct: number }

/** The marks of every student in a month (YYYY-MM): { studentId: stat }. */
export function monthStats(attendance: any[], month: string): Map<string, MonthStat> {
  const out = new Map<string, MonthStat>();
  for (const rec of attendance) {
    if (!rec || typeof rec.date !== 'string' || !rec.date.startsWith(month) || !rec.records) continue;
    for (const [sid, status] of Object.entries<any>(rec.records)) {
      const s = out.get(sid) ?? { present: 0, late: 0, absent: 0, excused: 0, total: 0, pct: 0 };
      if (status === 'present') s.present++;
      else if (status === 'late') s.late++;
      else if (status === 'absent') s.absent++;
      else s.excused++;
      s.total++;
      s.pct = Math.round(((s.present + s.late) / s.total) * 100);
      out.set(sid, s);
    }
  }
  return out;
}

/** `marked`: the students that have attendance in the month; `failed`: the emails that could not go out (they can be tried again);
 * `noEmailNames`: the students whose parent has no email. */
export interface MonthMailResult { sent: number; noEmail: number; already: number; marked: number; failed: number; noEmailNames: string[]; bell: number }

/** The same news is a line in the bell (and on the Notice Board) of the PARENT login of each student, also when the parent has no email.
 * One line for a student and a month (a second press adds nothing). A courtesy: a failure never breaks the emails. Returns the new lines. */
async function tellParentsInTheBell(store: Store, coaching: string, month: string, students: any[], stats: Map<string, MonthStat>): Promise<number> {
  try {
    const ids = students.map((st) => `log-attmonth-${month}-${st.id}`);
    const known = await store.getMany('notificationLogs', ids);
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const timestamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    const logs = students
      .filter((st, i) => !(ids[i] in known))
      .map((st) => {
        const m = stats.get(st.id)!;
        return {
          id: `log-attmonth-${month}-${st.id}`,
          timestamp,
          type: 'general_announcement',
          channel: 'whatsapp',
          recipientName: st.parentName || 'Parent',
          recipientPhone: st.parentPhone || '',
          studentId: st.id,
          studentName: st.name,
          content: `Dear ${st.parentName || 'Parent'}, ${st.name} was present in ${m.pct}% of the classes marked in ${monthName(month)} (${m.present} present, ${m.late} late, ${m.absent} absent${m.excused ? `, ${m.excused} excused` : ''}; ${m.total} days marked). - ${coaching}`,
          status: 'sent',
        };
      });
    if (logs.length === 0) return 0;
    await store.applyList('notificationLogs', logs, []);
    await store.bump();
    return logs.length;
  } catch {
    return 0; /* a courtesy */
  }
}

/** Sends the attendance of `month` to the parents of the coaching `store` belongs to. `from` is the principal; `loginLink` is the link
 * of the button (empty: no button). Returns how many parents got it, how many had no email, how many already had it. */
export async function sendMonthlyAttendance(store: Store, coaching: string, month: string, from: any, loginLink: string): Promise<MonthMailResult> {
  const stats = monthStats(await store.find('attendance'), month);
  const students = (await store.find('students')).filter((st: any) => st.status !== 'inactive' && stats.has(st.id));
  // the email of the parent: the one on the student, or else the email of the parent's login of that student
  const parentLogins = (await store.usersAll()).filter((u: any) => (u.status || 'active') === 'active' && u.role === 'student' && u.isParent);
  let sent = 0;
  let noEmail = 0;
  let already = 0;
  let failed = 0;
  const noEmailNames: string[] = [];
  for (const st of students) {
    const to = text(st.parentEmail || parentLogins.find((u: any) => u.studentId === st.id)?.email, 150).toLowerCase();
    if (!to.includes('@')) {
      noEmail++;
      noEmailNames.push(st.name);
      continue;
    }
    if (!(await store.claimAbsenceMail(`att-month:${month}:${st.id}`))) {
      already++;
      continue;
    }
    const m = stats.get(st.id)!;
    const [ok] = mail(
      to,
      `Attendance of ${st.name} for ${monthName(month)}: ${m.pct}%`,
      `Attendance in ${monthName(month)}: ${m.pct}%`,
      [`${st.name} was present in ${m.pct}% of the classes marked in ${monthName(month)} at ${coaching}.`, 'This email is only to tell you about the attendance. You do not have to answer it.'],
      {
        details: [
          ['Student', st.name],
          ['Month', monthName(month)],
          ['Days marked', String(m.total)],
          ['Present', String(m.present)],
          ['Late', String(m.late)],
          ['Absent', String(m.absent)],
          ['Excused', String(m.excused)],
          ['Attendance', `${m.pct}%`],
        ],
        ...(loginLink ? { button: ['Sign in as Parent', loginLink] as [string, string] } : {}),
        note: 'Attendance counts the days present and the days late.',
        name: st.parentName,
        from: from ? fromPerson(from, coaching) : undefined,
      },
    );
    if (ok) sent++;
    else {
      failed++;
      await store.unclaimAbsenceMail(`att-month:${month}:${st.id}`); // (nothing went out: it can be tried again)
    }
  }
  const bell = await tellParentsInTheBell(store, coaching, month, students, stats);
  return { sent, noEmail, already, marked: students.length, failed, noEmailNames, bell };
}
