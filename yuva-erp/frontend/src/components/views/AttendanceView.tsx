import { DateInput, Select } from '../ui/Pickers';
import React, { useState, useEffect } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import { useAuth } from '../../Context/AuthContext';
import type { AttendanceStatus } from '../../types';
import { AttendanceAbsentAlertModal } from '../modals/AttendanceAbsentAlertModal';
import { ExportMenu } from '../ui/ExportMenu';
import { formatDate, toLocalISODate } from '../utils/helpers';
import { Send, Save, Check, Users } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';
import { StatStrip } from '../ui/StatStrip';
import { StudentAvatar } from '../ui/StudentAvatar';

// the photo of a student; with no photo (or a broken link) the initials are shown on an orange circle
const Avatar: React.FC<{ name: string; src?: string }> = ({ name, src }) => <StudentAvatar name={name} src={src} className="w-8 h-8 rounded-full text-[11px] shrink-0" />;

// the four answers of the roll call: the word on the button and its colours when it is chosen and when it is not
const MARKS: { status: AttendanceStatus; label: string; on: string; off: string }[] = [
  { status: 'present', label: 'Joined', on: 'bg-emerald-600 text-white ring-2 ring-emerald-600/30', off: 'hover:bg-emerald-500/10 hover:text-emerald-600' },
  { status: 'absent', label: 'Not joined', on: 'bg-rose-600 text-white ring-2 ring-rose-600/30', off: 'hover:bg-rose-500/10 hover:text-rose-600' },
  { status: 'late', label: 'Late join', on: 'bg-amber-700 text-white ring-2 ring-amber-700/30', off: 'hover:bg-amber-500/10 hover:text-amber-600' },
  { status: 'excused', label: 'Excused', on: 'bg-ui-text text-ui-surface ring-2 ring-ui-text/30', off: 'hover:bg-slate-200' }
];

export const AttendanceView: React.FC = () => {
  const { 
    batches, 
    students, 
    attendance, 
    markAttendance, 
    getAttendanceForBatchAndDate 
  } = useInstitute();
  const { profile } = useInstitute();
  const { user } = useAuth();

  // The TEACHER marks the attendance of the own SUBJECT (an online or an offline class: who joined, who did not, who was late).
  // The subject is the one of the teacher; a teacher with no subject on record takes the subjects of the own batches.
  const mySubjects = (() => {
    const own = String(user?.subject ?? '').split(/[,&/]/).map(x => x.trim()).filter(Boolean);
    if (own.length) return own;
    const fromBatches = Array.from(new Set(batches.flatMap(b => b.subjects ?? []).map(x => x.trim()).filter(Boolean)));
    return fromBatches.length ? fromBatches : [''];
  })();
  const [subject, setSubject] = useState(mySubjects[0]);
  const subjectLabel = subject || 'your class';

  // '__all' shows every student in one list (the default); a batch can be chosen to see only its students
  const ALL = '__all';
  const [selectedBatchId, setSelectedBatchId] = useState(ALL);
  const showAll = selectedBatchId === ALL;
  const [selectedDate, setSelectedDate] = useState(toLocalISODate());
  const [isAbsentModalOpen, setIsAbsentModalOpen] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(false);

  // Archived students are not on the roll call
  const batchStudents = students.filter(s => (showAll || s.batchId === selectedBatchId) && s.status !== 'inactive');
  const currentBatch = batches.find(b => b.id === selectedBatchId);

  // Local attendance state for current date & batch
  const [localRecords, setLocalRecords] = useState<Record<string, AttendanceStatus>>({});

  // When date or batch changes, sync with stored attendance
  useEffect(() => {
    const initial: Record<string, AttendanceStatus> = {};
    
    batchStudents.forEach(st => {
      const existing = getAttendanceForBatchAndDate(selectedDate, st.batchId, subject);
      if (existing && existing.records[st.id]) {
        initial[st.id] = existing.records[st.id];
      } else {
        // default to present if not marked
        initial[st.id] = 'present';
      }
    });

    setLocalRecords(initial);
  }, [selectedDate, selectedBatchId, subject, students, attendance]);

  const setStatus = (studentId: string, status: AttendanceStatus) => {
    setLocalRecords(prev => ({
      ...prev,
      [studentId]: status
    }));
  };

  const handleSave = () => {
    // The roll call is stored per batch: the list of all students is split by batch
    const byBatch: Record<string, Record<string, AttendanceStatus>> = {};
    batchStudents.forEach(st => {
      (byBatch[st.batchId] ||= {})[st.id] = localRecords[st.id] || 'present';
    });
    Object.entries(byBatch).forEach(([batchId, records]) => markAttendance(selectedDate, batchId, records, subject));
    setSaveFeedback(true);
    setTimeout(() => setSaveFeedback(false), 3000);
  };

  // Metrics
  const presentCount = Object.values(localRecords).filter(s => s === 'present' || s === 'late').length;
  const absentCount = Object.values(localRecords).filter(s => s === 'absent').length;
  const lateCount = Object.values(localRecords).filter(s => s === 'late').length;
  const totalCount = batchStudents.length;
  const attendanceRate = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

  // Absent and late students. The parents are told by the CLASS TEACHER of the batch.
  const mayTell = (s: { batchId: string }) => batches.find(b => b.id === s.batchId)?.classTeacherId === user?.id;
  const absentStudents = batchStudents.filter(s => localRecords[s.id] === 'absent' && mayTell(s));
  const lateStudents = batchStudents.filter(s => localRecords[s.id] === 'late' && mayTell(s));
  const toTell = absentStudents.length + lateStudents.length;
  const cannotTell = (absentCount > 0 || lateCount > 0) && toTell === 0;

  return (
    <div className="space-y-6">
      {cannotTell && (
        <div role="status" className="p-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
          Only the class teacher of the batch tells the parents about absent and late students. You mark the attendance of your class here; the principal sees it in the history.
        </div>
      )}

      <PageHeader title="Mark Attendance" subtitle="Who joined your class, who did not and who was late. Each subject has its own attendance.">
          {/* absent and late students: told to the parents by the class teacher of the batch */}
          {toTell > 0 && (
            <button
              onClick={() => setIsAbsentModalOpen(true)}
              className="ui-btn ui-btn-secondary text-ui-danger"
            >
              <Send className="w-4 h-4" />
              Tell Parents: Absent / Late ({toTell})
            </button>
          )}

          <ExportMenu
            filename={`attendance_${selectedDate}_${subject || 'class'}${showAll ? '' : `_${currentBatch?.name ?? 'batch'}`}`}
            addDate={false}
            title={`Attendance${subject ? `: ${subject}` : ''}`}
            subtitle={`${showAll ? 'All students' : currentBatch?.name ?? 'Batch'} - ${formatDate(selectedDate)}`}
            coaching={profile.name}
            disabled={batchStudents.length === 0}
            build={() => {
              const marks = batchStudents.map(st => localRecords[st.id] || 'present');
              const count = (k: string) => marks.filter(m => m === k).length;
              return {
                headers: ['Date', 'Subject', 'Roll no', 'Student', 'Batch', 'Status', 'Parent', 'Parent phone'],
                rows: batchStudents.map(st => [selectedDate, subject, st.rollNo, st.name, batches.find(b => b.id === st.batchId)?.name || '', localRecords[st.id] || 'present', st.parentName, st.parentPhone]),
                summary: [
                  { label: 'Students', value: batchStudents.length },
                  { label: 'Present', value: count('present') },
                  { label: 'Absent', value: count('absent') },
                  { label: 'Late', value: count('late') },
                  { label: 'Excused', value: count('excused') }
                ],
                colorize: (col, value) => (col === 5 ? (value === 'present' ? 'green' : value === 'absent' ? 'red' : 'amber') : undefined)
              };
            }}
          />

          <button
            onClick={handleSave}
            className={`ui-btn ${saveFeedback ? 'bg-emerald-600 text-white' : 'ui-btn-primary'}`}
          >
            {saveFeedback ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saveFeedback ? 'Saved Successfully' : 'Save Attendance'}
          </button>
      </PageHeader>

      {/* Control Bar: Date Selector & Batch Selector */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 w-full md:max-w-2xl">
          {/* Batch Selector */}
          <div className="min-w-0">
            <label htmlFor="attendance-batch" className="ui-label">
              Batch
            </label>
            <Select id="attendance-batch"
              value={selectedBatchId}
              onChange={e => setSelectedBatchId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white font-medium min-w-0 w-full"
            >
              <option value={ALL}>All students ({students.filter(s => s.status !== 'inactive').length})</option>
              {batches.map(b => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.classroom ? ` (${b.classroom})` : ''}
                </option>
              ))}
            </Select>
          </div>

          {/* Subject: the teacher marks the attendance of the own subject */}
          <div className="min-w-0">
            <label htmlFor="attendance-subject" className="ui-label">
              Subject
            </label>
            {mySubjects.length > 1 ? (
              <Select id="attendance-subject"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white font-medium min-w-0 w-full"
              >
                {mySubjects.map(sj => (
                  <option key={sj} value={sj}>
                    {sj || 'General'}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="min-h-10 flex items-center px-3 text-[13px] border border-slate-200 bg-slate-50 rounded-lg font-medium text-slate-700"><span className="truncate">{subject || 'General'}</span></div>
            )}
          </div>

          {/* Date Picker */}
          <div className="min-w-0">
            <label htmlFor="attendance-date" className="ui-label">
              Date
            </label>
            <DateInput id="attendance-date"
              value={selectedDate}
              max={toLocalISODate()}
              onChange={e => setSelectedDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            />
          </div>
        </div>
      </div>

      <StatStrip
        items={[
          { label: 'Turnout', value: `${attendanceRate}%`, note: `${presentCount} of ${totalCount} students` },
          { label: 'Joined', value: presentCount - lateCount, note: 'Joined on time', tone: 'good' },
          { label: 'Not joined', value: absentCount, note: 'Did not join', tone: 'bad' },
          { label: 'Late join', value: lateCount, note: 'Joined after the start', tone: 'warn' }
        ]}
      />

      {/* Attendance Roster Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap gap-2 justify-between items-center">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {showAll ? `Roll Call ${subject ? `(${subject})` : ''}: all students` : `Batch Roll Call${subject ? ` (${subject})` : ''}: ${currentBatch?.name}`}
            </h3>
            <p className="text-xs text-slate-500">
              {showAll
                ? `${batches.length} batch${batches.length === 1 ? '' : 'es'} · the batch of every student is shown`
                : `${currentBatch?.classroom ? `Room: ${currentBatch.classroom} · ` : ''}Timings: ${currentBatch?.startTime} - ${currentBatch?.endTime}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLocalRecords(Object.fromEntries(batchStudents.map(st => [st.id, 'present' as AttendanceStatus])))}
            className="ui-btn ui-btn-secondary ui-btn-sm text-ui-success"
          >
            <Check className="w-3.5 h-3.5" />
            Mark all joined
          </button>
        </div>

        {batchStudents.length === 0 ? (
          <EmptyState icon={Users} title={showAll ? 'No student is enrolled yet.' : 'No students currently enrolled in this batch.'} />
        ) : (
          /* where the table has no room (a phone, a narrow window) every student is a small block with the four buttons under the name: nothing to scroll sideways */
          <div className="@container">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left @max-2xl:block">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase @max-2xl:hidden">
                  <tr>
                    <th className="p-3.5 w-12 text-center">#</th>
                    <th className="p-3.5">Student Information</th>
                    {showAll && <th className="p-3.5">Batch</th>}
                    <th className="p-3.5">Guardian Contact</th>
                    <th className="p-3.5 text-center">Attendance of {subjectLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 @max-2xl:block">
                  {batchStudents.map((student, idx) => {
                    const currentStatus = localRecords[student.id] || 'present';

                    return (
                      <tr key={student.id} className="hover:bg-slate-50/50 transition-colors @max-2xl:flex @max-2xl:flex-col @max-2xl:gap-2 @max-2xl:p-3">
                        <td className="p-3.5 text-center font-mono text-slate-400 @max-2xl:hidden">
                          {idx + 1}
                        </td>

                        <td className="p-3.5 @max-2xl:p-0">
                          <div className="flex items-center gap-3">
                            <Avatar name={student.name} src={student.photoUrl} />
                            <div>
                              <span className="font-semibold text-slate-900 block">{student.name}</span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {student.rollNo} · {student.grade}
                              </span>
                              {showAll && <span className="hidden @max-2xl:inline text-[11px] text-slate-500"> · {batches.find(b => b.id === student.batchId)?.name || '-'}</span>}
                            </div>
                          </div>
                        </td>

                        {showAll && <td className="p-3.5 text-slate-600 @max-2xl:hidden">{batches.find(b => b.id === student.batchId)?.name || '-'}</td>}

                        <td className="p-3.5 @max-2xl:p-0 @max-2xl:flex @max-2xl:flex-wrap @max-2xl:gap-x-2">
                          <span className="text-slate-800 font-medium block">{student.parentName}</span>
                          <span className="font-mono text-[11px] text-slate-500">{student.parentPhone}</span>
                        </td>

                        <td className="p-3.5 @max-2xl:p-0">
                          <div role="group" aria-label={`Attendance of ${student.name}`} className="flex items-center justify-center gap-1 p-1 rounded-xl bg-slate-100 w-fit mx-auto @max-2xl:grid @max-2xl:grid-cols-4 @max-2xl:w-full">
                            {MARKS.map(m => (
                              <button
                                key={m.status}
                                type="button"
                                aria-pressed={currentStatus === m.status}
                                onClick={() => setStatus(student.id, m.status)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all @max-2xl:min-h-10 @max-2xl:px-1 ${currentStatus === m.status ? m.on : `text-slate-600 ${m.off}`}`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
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

      {/* Absent Alert Dispatch Modal */}
      {isAbsentModalOpen && (
        <AttendanceAbsentAlertModal
          isOpen={isAbsentModalOpen}
          onClose={() => setIsAbsentModalOpen(false)}
          date={selectedDate}
          batchId={showAll ? '' : selectedBatchId}
          absentStudents={absentStudents}
          lateStudents={lateStudents}
        />
      )}
    </div>
  );
};
