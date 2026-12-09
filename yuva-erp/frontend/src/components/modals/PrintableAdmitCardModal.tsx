import React, { useState } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import type { Exam } from '../../types';
import { ModalShell } from '../ui/ModalShell';
import { Select } from '../ui/Pickers';
import { formatDate, plural } from '../utils/helpers';
import { TypedSignature, useSignatoryName } from '../ui/TypedSignature';
import { Printer, Ticket } from 'lucide-react';

interface PrintableAdmitCardModalProps {
  exam: Exam;
  onClose: () => void;
}

// The admit card of ONE student at a time: the student is chosen in the list, and only that card is shown and printed
export const PrintableAdmitCardModal: React.FC<PrintableAdmitCardModalProps> = ({ exam, onClose }) => {
  const { profile, students, batches } = useInstitute();
  const signatory = useSignatoryName();
  const batch = batches.find(b => b.id === exam.batchId);
  const list = students.filter(s => s.batchId === exam.batchId && s.status !== 'inactive');
  const [pickedId, setPickedId] = useState('');
  const s = list.find(x => x.id === pickedId) ?? list[0]; // (the first student until another one is chosen)

  return (
    <ModalShell
      title="Admit Card"
      subtitle={`${exam.title} · ${plural(list.length, 'student')}`}
      icon={Ticket}
      iconClass="bg-blue-600"
      width="xl"
      onClose={onClose}
    >
      <div className="px-6 py-3 border-b border-slate-100 flex flex-wrap gap-3 justify-between items-end print:hidden">
        <div className="flex-1 min-w-[14rem] max-w-sm">
          <label htmlFor="admit-student" className="block text-xs font-medium text-slate-700 mb-1">Student</label>
          <Select id="admit-student" value={s?.id ?? ''} onChange={e => setPickedId(e.target.value)} disabled={list.length === 0} className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white">
            {list.map(x => (
              <option key={x.id} value={x.id}>{`${x.name} (Roll ${x.rollNo})`}</option>
            ))}
          </Select>
        </div>
        <button onClick={() => window.print()} disabled={!s} className="ui-btn ui-btn-primary">
          <Printer className="w-4 h-4" />
          Print
        </button>
      </div>

      <div id="printable-sheet" className="p-6 max-h-[70vh] overflow-y-auto print:max-h-none print:overflow-visible print:p-4">
        {!s && <p className="text-sm text-slate-400 text-center py-8">No students in this batch.</p>}
        {s && (
          <div className="border-2 border-slate-800 rounded-lg p-5 bg-white text-slate-900" style={{ breakInside: 'avoid' }}>
            <div className="flex items-start justify-between border-b border-slate-300 pb-3">
              <div>
                <h3 className="text-base font-bold uppercase tracking-tight">{profile.name}</h3>
                <p className="text-[11px] text-slate-500">{profile.address}</p>
              </div>
              <span className="text-xs font-bold uppercase border border-slate-800 px-2 py-1 rounded">Admit Card</span>
            </div>
            <div className="flex gap-4 mt-3">
              <img src={s.photoUrl} alt="" className="w-20 h-24 object-cover border border-slate-300 rounded" />
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs flex-1">
                <div><dt className="text-slate-500">Student</dt><dd className="font-bold">{s.name}</dd></div>
                <div><dt className="text-slate-500">Roll No.</dt><dd className="font-mono font-bold">{s.rollNo}</dd></div>
                <div><dt className="text-slate-500">Exam</dt><dd className="font-semibold">{exam.title}</dd></div>
                <div><dt className="text-slate-500">Subject</dt><dd className="font-semibold">{exam.subject}</dd></div>
                <div><dt className="text-slate-500">Date</dt><dd className="font-semibold">{formatDate(exam.date)}</dd></div>
                <div><dt className="text-slate-500">Max / Pass marks</dt><dd className="font-semibold">{exam.maxMarks} / {exam.passMarks}</dd></div>
                <div><dt className="text-slate-500">Batch</dt><dd className="font-semibold">{exam.batchName}</dd></div>
                <div><dt className="text-slate-500">Room</dt><dd className="font-semibold">{batch?.classroom || '-'}</dd></div>
              </dl>
            </div>
            <ul className="mt-3 text-[10px] text-slate-500 list-disc pl-4 space-y-0.5">
              <li>Bring this card to the examination room.</li>
              <li>Mobile phones and notes are not allowed in the hall.</li>
            </ul>
            <div className="mt-6 flex justify-between text-[11px] text-slate-600">
              <span className="border-t border-slate-500 pt-1 px-4">Signature of student</span>
              <TypedSignature name={signatory} title={profile.signatoryTitle} />
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
