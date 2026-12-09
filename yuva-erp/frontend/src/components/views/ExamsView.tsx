import React, { useEffect, useRef, useState } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import type { Exam, Student } from '../../types';
import { examResult, fillTemplate, formatDate, rankOf, toLocalISODate } from '../utils/helpers';
import { emailTestNotice, emailTestResult } from '../utils/api';
import { CreateExamModal } from '../modals/CreateExamModal';
import { ExamMarksModal } from '../modals/ExamMarksModal';
import { PrintableReportCardModal } from '../modals/PrintableReportCardModal';
import { EditExamModal } from '../modals/EditExamModal';
import { PrintableAdmitCardModal } from '../modals/PrintableAdmitCardModal';
import { useAuth } from '../../Context/AuthContext';
import { DonutChart } from '../ui/HomeBlocks';
import { canManageInstitute } from '../../Context/Access';
import { Plus, FileText, Printer, Send, Pencil, Trash2, Ticket,
  Award
} from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { StatStrip } from '../ui/StatStrip';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';

export const ExamsView: React.FC = () => {
  const { exams, students, sendNotification, templates, deleteExam, profile, notifyTest, mayTellAbout, confirmExam } = useInstitute();
  const { user } = useAuth();
  const office = canManageInstitute(user?.role);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [deletingExam, setDeletingExam] = useState<Exam | null>(null);
  const [admitExam, setAdmitExam] = useState<Exam | null>(null);

  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  // a test that was just made is at the top of the list (the newest first): it is chosen at once, so the panel on the right shows it
  const pickNewest = useRef(false);
  useEffect(() => {
    if (pickNewest.current && exams[0]) {
      setSelectedExamId(exams[0].id);
      pickNewest.current = false;
    }
  }, [exams]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [examQuery, setExamQuery] = useState('');
  const q = examQuery.trim().toLowerCase();
  const shownExams = exams.filter(e => !q || `${e.title} ${e.code} ${e.subject ?? ''} ${e.batchName}`.toLowerCase().includes(q));
  const [gradingExam, setGradingExam] = useState<Exam | null>(null);
  const [reportCardStudent, setReportCardStudent] = useState<Student | null>(null);
  const [broadcastSentExamId, setBroadcastSentExamId] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<{ examId: string; text: string; problem?: boolean } | null>(null);
  const [sendingResult, setSendingResult] = useState(false);
  const [scheduledNotice, setScheduledNotice] = useState('');

  const currentExam = exams.find(e => e.id === selectedExamId) || exams[0];
  // Archived students are shown only if they already have a result in this exam
  const examBatchStudents = currentExam
    ? students.filter(s => s.batchId === currentExam.batchId && (s.status !== 'inactive' || currentExam.results[s.id]))
    : [];

  // Calculate stats for currentExam
  const results = currentExam ? currentExam.results : {};
  // Absent students are not part of the statistics
  const scores = Object.values(results)
    .filter(r => !r.absent)
    .map(r => r.marksObtained);
  const gradedCount = scores.length;
  const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
  const avgScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const passedCount = scores.filter(s => s >= (currentExam?.passMarks || 0)).length;
  const passRate = gradedCount > 0 ? Math.round((passedCount / gradedCount) * 100) : 0;

  // Ranked list: graded students first (equal marks share a rank), then absent / not graded yet
  const rankedStudents = examBatchStudents
    .map(student => {
      const res = results[student.id];
      const isGraded = !!res && !res.absent;
      const score = isGraded ? res.marksObtained : 0;
      return {
        student,
        score,
        percentage: currentExam && isGraded ? Math.round((score / currentExam.maxMarks) * 100) : 0,
        remarks: res?.remarks || '',
        isGraded,
        isAbsent: !!res?.absent,
        rank: isGraded ? rankOf(score, scores) : null
      };
    })
    .sort((a, b) => (a.isGraded === b.isGraded ? b.score - a.score : a.isGraded ? -1 : 1));

  // all the tests together (a mark of an absent student is not counted)
  const SUBJECT_COLORS = ['#1e40af', '#2563eb', '#60a5fa', '#93c5fd', '#475569', '#94a3b8'];
  const { overall, subjectStats, topStudents } = (() => {
    let n = 0;
    let sum = 0;
    let passed = 0;
    let top = 0;
    const subj = new Map<string, { sum: number; n: number }>();
    const stu = new Map<string, { sum: number; n: number }>();
    for (const e of exams) {
      if (!e.maxMarks) continue;
      for (const [sid, r] of Object.entries(e.results)) {
        if (r.absent) continue;
        const pct = (r.marksObtained / e.maxMarks) * 100;
        n++;
        sum += pct;
        if (r.marksObtained >= (e.passMarks || 0)) passed++;
        top = Math.max(top, pct);
        const sj = (e.subject || 'General').trim() || 'General';
        const a = subj.get(sj) ?? { sum: 0, n: 0 };
        subj.set(sj, { sum: a.sum + pct, n: a.n + 1 });
        const b = stu.get(sid) ?? { sum: 0, n: 0 };
        stu.set(sid, { sum: b.sum + pct, n: b.n + 1 });
      }
    }
    return {
      overall: { n, avg: n ? Math.round(sum / n) : 0, pass: n ? Math.round((passed / n) * 100) : 0, top: Math.round(top) },
      subjectStats: Array.from(subj.entries()).map(([subject, v]) => ({ subject, avg: Math.round(v.sum / v.n) })).sort((a, b) => b.avg - a.avg).slice(0, 6),
      topStudents: Array.from(stu.entries())
        .map(([id, v]) => ({ id, name: students.find(x => x.id === id)?.name ?? '', avg: Math.round(v.sum / v.n) }))
        .filter(x => x.name)
        .sort((a, b) => b.avg - a.avg)
        .slice(0, 5)
    };
  })();

  const handleBroadcastResults = async (exam: Exam) => {
    if (sendingResult) return;
    const template = templates.find(t => t.type === 'exam_result') || templates[0];
    setSendingResult(true);
    let queued = 0;
    if (template) {
      rankedStudents.forEach(item => {
        if (!item.isGraded || item.rank === null) return; // absent / not graded: nothing to report
        const st = item.student;

        sendNotification({
          type: 'exam_result',
          subject: exam.subject, // (the server takes a teacher's message only with the subject of the teacher)
          channel: 'whatsapp',
          recipientName: st.parentName,
          recipientPhone: st.parentPhone,
          studentName: st.name,
          studentId: st.id,
          content: fillTemplate(template.templateBody, {
            parent_name: st.parentName,
            student_name: st.name,
            exam_name: exam.title,
            exam_date: exam.date,
            marks_obtained: item.score,
            max_marks: exam.maxMarks,
            batch_rank: item.rank,
            remarks: item.remarks || 'Good attempt'
          }),
          status: 'pending'
        });
        queued++;
      });
    }

    // and the parents get the result by email too (each parent the marks of the own child), when the parent has an email
    let sent = 0;
    let emailPart = '';
    let problem = false;
    if (office || user?.role === 'teacher') {
      try {
        const r = await emailTestResult(exam.id);
        sent = r.sent;
        emailPart = r.sent > 0 ? `The result was emailed to ${r.sent} parent${r.sent === 1 ? '' : 's'}${r.noEmail ? ` (${r.noEmail} without an email)` : ''}.` : 'No email was sent: no parent has an email.';
      } catch (err) {
        problem = true;
        emailPart = `No email was sent: ${err instanceof Error ? err.message : 'the result email could not be sent.'}`;
      }
    }

    const queuedPart = queued > 0 ? `${queued} WhatsApp message${queued === 1 ? ' waits' : 's wait'} in Parent Broadcasts: press "Send now" there.` : '';
    setSendingResult(false);
    // "Dispatched" only when something really left or waits to be sent
    if (queued > 0 || sent > 0) {
      setBroadcastSentExamId(exam.id);
      setTimeout(() => setBroadcastSentExamId(null), 4000);
    }
    setTestNotice({ examId: exam.id, text: [queuedPart, emailPart].filter(Boolean).join(' ') || 'Nothing was sent.', problem: problem || (queued === 0 && sent === 0) });
    setTimeout(() => setTestNotice(null), 8000);
  };

  // "Tell parents": the parents of the batch get the date of the test, what it covers and the marks, by WhatsApp (queued in
  // Parent Broadcasts, "Send now" on each) and by email (at once, when the parent has an email)
  const handleTestNotice = async (exam: Exam) => {
    // The same notice as when the test was scheduled: ALL the parents of the batch (the parent login, and WhatsApp in Parent Broadcasts)
    const queued = notifyTest(exam, 'again');
    let emailPart = '';
    if (office || user?.role === 'teacher') {
      try {
        const r = await emailTestNotice(exam.id);
        emailPart = r.sent > 0 ? ` ${r.sent} email${r.sent === 1 ? ' was' : 's were'} also sent (students, parents and teachers of the batch).` : '';
      } catch {
        /* the messages are sent all the same */
      }
    }
    setTestNotice({
      examId: exam.id,
      text: queued > 0 ? `The ${queued} student${queued === 1 ? '' : 's'} and the parent${queued === 1 ? '' : 's'} were told: it is in their bell and on their Notice Board. The message to the parents also waits in Parent Broadcasts for WhatsApp.${emailPart}` : 'There is no student in this batch yet.'
    });
    setTimeout(() => setTestNotice(null), 6000);
  };

  return (
    <div className="space-y-6">
      {scheduledNotice && (
        <div role="status" className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {scheduledNotice}
        </div>
      )}

      <PageHeader title="Exams & Results" subtitle="Tests, marks, ranks and report cards.">
        <button
          onClick={() => setIsCreateModalOpen(true)}
          className="ui-btn ui-btn-primary"
        >
          <Plus className="w-4 h-4" />
          Schedule New Exam
        </button>
      </PageHeader>

      {/* All the tests together: numbers, subjects and the best students */}
      {exams.length > 0 && (
        <>
          <StatStrip
            items={[
              { label: 'Total exams', value: exams.length, note: `${exams.filter(e => e.status === 'published').length} published` },
              { label: 'Average score', value: overall.n ? `${overall.avg}%` : '—', note: `${overall.n} marks recorded` },
              { label: 'Pass rate', value: overall.n ? `${overall.pass}%` : '—', note: 'Of the students who wrote' },
              { label: 'Topper score', value: overall.n ? `${overall.top}%` : '—', note: topStudents[0]?.name ?? 'No marks yet' }
            ]}
          />

          {overall.n > 0 && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h2 className="text-sm font-bold text-slate-900">Subject performance</h2>
                <div className="mt-4 flex items-center gap-6 flex-wrap justify-center sm:justify-start">
                  <DonutChart segments={subjectStats.map((x, i) => ({ value: x.avg, color: SUBJECT_COLORS[i % SUBJECT_COLORS.length] }))} center={`${overall.avg}%`} sub="average" size={140} />
                  <div className="space-y-2 text-xs text-slate-600 min-w-[140px] flex-1">
                    {subjectStats.map((x, i) => (
                      <div key={x.subject} className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: SUBJECT_COLORS[i % SUBJECT_COLORS.length] }} />
                        <span className="truncate">{x.subject}</span>
                        <b className="ml-auto text-slate-900">{x.avg}%</b>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h2 className="text-sm font-bold text-slate-900">Top students</h2>
                <ul className="mt-3 divide-y divide-slate-100">
                  {topStudents.map((t, i) => (
                    <li key={t.id} className="py-2.5 flex items-center gap-3">
                      <span className={`w-6 text-center text-xs font-bold ${i === 0 ? 'text-amber-700' : 'text-slate-400'}`}>{i + 1}</span>
                      <div className="w-8 h-8 shrink-0 rounded-full bg-blue-100 text-blue-700 text-[11px] font-bold flex items-center justify-center">
                        {t.name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}
                      </div>
                      <span className="text-xs font-semibold text-slate-900 truncate">{t.name}</span>
                      <div className="ml-auto flex items-center gap-2">
                        <div className="h-1.5 w-20 rounded-full bg-slate-200 overflow-hidden"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${t.avg}%` }} /></div>
                        <span className="text-xs font-mono font-bold text-slate-800 w-9 text-right">{t.avg}%</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </>
      )}

      {/* Main Grid: Left Column Exam List + Right Column Exam Gradebook/Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Exams Selector (one card as tall as the right column: no blank space under the list) */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-3">
          <div className="flex justify-between items-center text-xs font-semibold text-slate-500 uppercase tracking-wider px-1">
            <span>Tests & Mock Exams ({exams.length})</span>
          </div>
          {exams.length > 3 && (
            <input aria-label="Search tests..."
              value={examQuery}
              onChange={e => setExamQuery(e.target.value)}
              placeholder="Search tests..."
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-full"
            />
          )}

          <div className="space-y-2">
            {shownExams.map(exam => {
              const isSelected = exam.id === currentExam?.id;
              const isPublished = exam.status === 'published';

              return (
                <div
                  key={exam.id}
                  onClick={() => setSelectedExamId(exam.id)}
                  className={`p-4 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50/60 border-blue-400 ring-1 ring-blue-500/20'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex justify-between items-start mb-1.5">
                    <span className="font-mono text-[11px] font-bold text-blue-700">
                      {exam.code}
                    </span>
                    <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                      isPublished ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {exam.status}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{exam.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{exam.batchName}</p>

                  <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
                    <span>Date: {exam.date}</span>
                    <span className="font-medium text-slate-700">Max: {exam.maxMarks} Marks</span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-auto pt-3 text-[11px] text-slate-400 text-center">Press a test to see its marks, ranks and report cards.</p>
        </div>

        {/* Right 2 Columns: Selected Exam Detail & Student Leaderboard */}
        {currentExam && (
          <div className="lg:col-span-2 space-y-6">
            {/* Exam Detail Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                      {currentExam.code}
                    </span>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-500">Subject: {currentExam.subject}</span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 mt-1">{currentExam.title}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Batch: {currentExam.batchName} · Held on: {currentExam.date}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setAdmitExam(currentExam)}
                    className="ui-btn ui-btn-secondary"
                  >
                    <Ticket className="w-3.5 h-3.5" />
                    Admit Cards
                  </button>
                  {office && (
                    <>
                      <button
                        onClick={() => setEditingExam(currentExam)}
                        title="Edit test details"
                        className="p-1.5 text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeletingExam(currentExam)}
                        title="Delete test"
                        className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => setGradingExam(currentExam)}
                    className="ui-btn ui-btn-secondary"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Enter / Edit Scores
                  </button>

                  {currentExam.confirmed === false && office && (
                    <span className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg" title="The teacher has to confirm the date first">
                      Waiting for {currentExam.teacherName || 'the teacher'} to confirm the date
                    </span>
                  )}
                  {currentExam.confirmed === false && currentExam.status !== 'published' && user?.role === 'teacher' && (!currentExam.teacherId || currentExam.teacherId === user.id) && mayTellAbout(currentExam.subject) && (
                    <button
                      onClick={() => {
                        confirmExam(currentExam.id);
                        setTestNotice({ examId: currentExam.id, text: 'Confirmed. The principal can tell the parents and the students now.' });
                        setTimeout(() => setTestNotice(null), 6000);
                      }}
                      title="Yes, I take this test on this date"
                      className="ui-btn ui-btn-primary !whitespace-normal py-1.5"
                    >
                      Confirm: I take this test on {formatDate(currentExam.date)}
                    </button>
                  )}
                  {(office || (user?.role === 'teacher' && mayTellAbout(currentExam.subject))) && currentExam.confirmed !== false && currentExam.status !== 'published' && currentExam.date >= toLocalISODate() && (
                    <button
                      onClick={() => void handleTestNotice(currentExam)}
                      title="Tell the parents of this batch the date of the test"
                      className="ui-btn ui-btn-secondary"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Tell parents about this test
                    </button>
                  )}

                  {currentExam.status === 'published' && mayTellAbout(currentExam.subject) && (
                    <button
                      onClick={() => void handleBroadcastResults(currentExam)}
                      disabled={sendingResult || Object.keys(currentExam.results).length === 0}
                      title={Object.keys(currentExam.results).length === 0 ? 'Enter the marks first' : 'Send the result to the parents'}
                      className={`ui-btn ${broadcastSentExamId === currentExam.id ? 'bg-emerald-600 text-white' : 'ui-btn-secondary text-ui-success'}`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingResult ? 'Sending...' : broadcastSentExamId === currentExam.id ? 'Dispatched to Parents!' : 'Dispatch to Parents (and email)'}
                    </button>
                  )}
                  {currentExam.status === 'published' && mayTellAbout(currentExam.subject) && Object.keys(currentExam.results).length === 0 && (
                    <p className="basis-full text-[11px] text-slate-500">Enter the marks first, then the result can be sent to the parents.</p>
                  )}
                </div>
              </div>

              {testNotice && testNotice.examId === currentExam.id && (
                <div role="status" className={`mt-3 p-2.5 text-xs border rounded-lg ${testNotice.problem ? 'text-amber-800 bg-amber-50 border-amber-200' : 'text-emerald-800 bg-emerald-50 border-emerald-200'}`}>{testNotice.text}</div>
              )}

              {/* Exam KPI Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-center">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[10px] uppercase font-semibold text-slate-500 block">Graded Turnout</span>
                  <p className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                    {gradedCount} / {examBatchStudents.length}
                  </p>
                </div>
                <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200">
                  <span className="text-[10px] uppercase font-semibold text-emerald-700 block">Top Score</span>
                  <p className="text-xl font-bold font-mono text-emerald-800 mt-0.5">
                    {maxScore} <span className="text-xs font-normal text-slate-400">/ {currentExam.maxMarks}</span>
                  </p>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[10px] uppercase font-semibold text-slate-500 block">Batch Average</span>
                  <p className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                    {avgScore}
                  </p>
                </div>
                <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
                  <span className="text-[10px] uppercase font-semibold text-blue-700 block">Pass Rate</span>
                  <p className="text-xl font-bold font-mono text-blue-900 mt-0.5">
                    {passRate}%
                  </p>
                </div>
              </div>

              {/* Topics Tested */}
              <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
                <span className="font-semibold text-slate-700 mr-2">Syllabus Evaluated:</span>
                <span className="text-slate-600">{currentExam.syllabusTopics.join(' · ')}</span>
              </div>
            </div>

            {/* Student Leaderboard & Report Cards */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/50">
                <h3 className="text-sm font-semibold text-slate-900">
                  Batch Rank Leaderboard & Scorecards
                </h3>
                <span className="text-xs text-slate-500">
                  {rankedStudents.length} candidates enrolled
                </span>
              </div>

              {rankedStudents.length === 0 ? (
                <EmptyState icon={Award} title="No students in this batch yet." />
              ) : (
                /* where the six columns have no room (a phone, a narrow window) a student is a small block: nothing to scroll sideways */
                <div className="@container">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left @max-2xl:block">
                    <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase @max-2xl:hidden">
                      <tr>
                        <th className="p-3.5 w-16 text-center">Rank</th>
                        <th className="p-3.5">Student / Roll No</th>
                        <th className="p-3.5 text-center">Score / Max</th>
                        <th className="p-3.5 text-center">Percentage</th>
                        <th className="p-3.5">Mentor Remarks</th>
                        <th className="p-3.5 text-right">Report Card</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 @max-2xl:block">
                      {rankedStudents.map(item => {
                        const rankNum = item.rank;
                        const isTop3 = rankNum !== null && rankNum <= 3 && item.score > 0;

                        return (
                          <tr key={item.student.id} className="hover:bg-slate-50/60 transition-colors @max-2xl:grid @max-2xl:grid-cols-[2rem_minmax(0,1fr)_auto] @max-2xl:items-center @max-2xl:gap-x-3 @max-2xl:gap-y-1 @max-2xl:p-3">
                            <td className="p-3.5 text-center @max-2xl:p-0">
                              {isTop3 ? (
                                <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                                  rankNum === 1 ? 'bg-amber-100 text-amber-800' :
                                  rankNum === 2 ? 'bg-slate-200 text-slate-800' :
                                  'bg-amber-50 text-amber-900'
                                }`}>
                                  #{rankNum}
                                </span>
                              ) : rankNum !== null ? (
                                <span className="font-mono text-slate-400">#{rankNum}</span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>

                            <td className="p-3.5 @max-2xl:p-0">
                              <span className="font-semibold text-slate-900 block">{item.student.name}</span>
                              <span className="font-mono text-[11px] text-slate-500">{item.student.rollNo}</span>
                            </td>

                            <td className="p-3.5 text-center font-mono font-bold text-slate-900 @max-2xl:p-0 @max-2xl:text-left @max-2xl:col-start-2 @max-2xl:row-start-2">
                              {item.isGraded ? (
                                <>
                                  {item.score} <span className="text-slate-400 font-normal">/ {currentExam.maxMarks}</span>
                                </>
                              ) : (
                                <span className="font-sans font-medium text-slate-400">
                                  {item.isAbsent ? 'Absent' : 'Not graded'}
                                </span>
                              )}
                            </td>

                            <td className="p-3.5 text-center font-mono font-semibold text-blue-700 @max-2xl:p-0 @max-2xl:text-right @max-2xl:col-start-3 @max-2xl:row-start-2">
                              {item.isGraded ? (() => {
                                const res = examResult(item.score, currentExam.maxMarks, currentExam.passMarks);
                                return (
                                  <>
                                    {item.percentage}%{res.grade ? <span className="ml-1.5 text-slate-700">({res.grade})</span> : null}
                                    <span className={`block font-sans text-[11px] font-medium ${res.pass ? 'text-emerald-600' : 'text-rose-600'}`}>{res.pass ? 'Pass' : 'Fail'}</span>
                                  </>
                                );
                              })() : '—'}
                            </td>

                            <td className="p-3.5 text-slate-600 max-w-xs truncate @max-2xl:p-0 @max-2xl:max-w-none @max-2xl:whitespace-normal @max-2xl:col-start-2 @max-2xl:col-span-2 @max-2xl:row-start-3">
                              {item.remarks || <span className="text-slate-300 italic">No notes</span>}
                            </td>

                            <td className="p-3.5 text-right @max-2xl:p-0 @max-2xl:col-start-3 @max-2xl:row-start-1">
                              <button
                                disabled={!item.isGraded}
                                onClick={() => setReportCardStudent(item.student)}
                                className="ui-btn ui-btn-secondary ui-btn-sm"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Official Card
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {isCreateModalOpen && (
        <CreateExamModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSuccess={(told, mayTell, waitingFor) => {
            pickNewest.current = true;
            setScheduledNotice(waitingFor ? `Test scheduled. Waiting for ${waitingFor} to confirm the date. After that, press "Tell parents about this test" to tell the parents and the students.` : !mayTell ? 'Test scheduled. The parents were not told: only the teacher of this subject (or the principal) tells the parents about a test.' : told > 0 ? `Test scheduled. The ${told} student${told === 1 ? '' : 's'} and the parent${told === 1 ? '' : 's'} were told: it is in their bell and on their Notice Board. The message to the parents also waits in Parent Broadcasts for WhatsApp.` : 'Test scheduled. There is no student in this batch yet, so nobody was told.');
            setTimeout(() => setScheduledNotice(''), 7000);
          }}
        />
      )}

      {gradingExam && (
        <ExamMarksModal key={gradingExam.id} exam={gradingExam} onClose={() => setGradingExam(null)} />
      )}

      {editingExam && <EditExamModal exam={editingExam} onClose={() => setEditingExam(null)} />}
      {admitExam && <PrintableAdmitCardModal exam={admitExam} onClose={() => setAdmitExam(null)} />}

      {deletingExam && (
        <Dialog label="Delete this test?" onEscape={() => setDeletingExam(null)} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl p-6 text-slate-900">
            <h2 className="text-lg font-semibold">Delete this test?</h2>
            <p className="text-sm text-slate-600 mt-2">
              <strong>{deletingExam.title}</strong> and all {Object.keys(deletingExam.results).length} marks entered for it will be deleted.
            </p>
            <div className="pt-5 flex justify-end gap-2">
              <button onClick={() => setDeletingExam(null)} className="ui-btn ui-btn-secondary">
                Cancel
              </button>
              <button
                onClick={() => {
                  deleteExam(deletingExam.id);
                  setSelectedExamId('');
                  setDeletingExam(null);
                }}
                className="ui-btn ui-btn-danger"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            </div>
          </div>
        </Dialog>
      )}

      <PrintableReportCardModal
        exam={currentExam}
        student={reportCardStudent}
        onClose={() => setReportCardStudent(null)}
      />
    </div>
  );
};
