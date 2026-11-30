import React from 'react';
import { useAuth } from '../../Context/AuthContext';
import { useInstitute } from '../../Context/InstituteContext';
import type { Exam, Student } from '../../types';
import { ModalShell } from '../ui/ModalShell';
import { TypedSignature, useSignatoryName } from '../ui/TypedSignature';
import { formatDate } from '../utils/helpers';
import { Printer, Award } from 'lucide-react';

export interface ResultRow {
  exam: Exam;
  result: { marksObtained: number; remarks?: string; rank?: number; totalGraded?: number; average?: number };
  percent: number;
}

// A student prints the own published results (the rank and the average come from the server, never the classmates' marks)
export const PrintableMyResultsModal: React.FC<{ student: Student; batchName: string; rows: ResultRow[]; onClose: () => void }> = ({
  student,
  batchName,
  rows,
  onClose
}) => {
  const { profile } = useInstitute();
  const signatory = useSignatoryName();
  const { user } = useAuth();
  const total = rows.reduce((n, r) => n + r.result.marksObtained, 0);
  const max = rows.reduce((n, r) => n + r.exam.maxMarks, 0);

  return (
    <ModalShell title={user?.isParent ? 'Results' : 'My Results'} subtitle={student.name} icon={Award} iconClass="bg-amber-500" width="lg" onClose={onClose}>
      <div className="px-6 py-3 border-b border-slate-100 flex justify-end print:hidden">
        <button onClick={() => window.print()} className="ui-btn ui-btn-primary">
          <Printer className="w-4 h-4" />
          Print
        </button>
      </div>
      <div id="printable-sheet" className="p-4 sm:p-6 print:p-6 text-slate-900 bg-white">
        <div className="border-b-2 border-slate-900 pb-3 mb-4">
          <h3 className="text-lg font-bold uppercase tracking-tight">{profile.name}</h3>
          <p className="text-[11px] text-slate-500">
            {profile.address} · {profile.phone}
          </p>
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-xs mb-4">
          <div>
            <div className="text-slate-500">Student</div>
            <div className="font-bold text-sm">{student.name}</div>
          </div>
          <div>
            <div className="text-slate-500">Roll no.</div>
            <div className="font-mono font-bold text-sm">{student.rollNo}</div>
          </div>
          <div>
            <div className="text-slate-500">Batch</div>
            <div className="font-semibold">{batchName}</div>
          </div>
          <div>
            <div className="text-slate-500">Printed on</div>
            <div className="font-semibold">{formatDate(new Date().toISOString().slice(0, 10))}</div>
          </div>
        </div>
        {/* on a phone the date and the remark stand under the name of the test; a table that is still too wide scrolls in its own box (on paper it is the full table) */}
        <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full text-xs text-left border border-slate-300">
          <thead className="bg-slate-100 uppercase font-semibold">
            <tr>
              <th className="p-1.5 sm:p-2 border-b border-slate-300">Test</th>
              <th className="p-2 border-b border-slate-300 hidden sm:table-cell print:table-cell">Date</th>
              <th className="p-1.5 sm:p-2 border-b border-slate-300 text-right">Marks</th>
              <th className="p-1.5 sm:p-2 border-b border-slate-300 text-right">%</th>
              <th className="p-1.5 sm:p-2 border-b border-slate-300 text-right">Rank</th>
              <th className="p-2 border-b border-slate-300 hidden sm:table-cell print:table-cell">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ exam, result, percent }) => (
              <tr key={exam.id} className="border-b border-slate-200">
                <td className="p-1.5 sm:p-2 font-semibold">
                  {exam.title}
                  <span className="block font-normal text-slate-500 sm:hidden print:hidden">{formatDate(exam.date)}</span>
                  {result.remarks && <span className="block font-normal text-slate-600 sm:hidden print:hidden">{result.remarks}</span>}
                </td>
                <td className="p-2 hidden sm:table-cell print:table-cell">{formatDate(exam.date)}</td>
                <td className="p-1.5 sm:p-2 text-right font-mono whitespace-nowrap">
                  {result.marksObtained} / {exam.maxMarks}
                </td>
                <td className="p-1.5 sm:p-2 text-right font-mono">{percent}%</td>
                <td className="p-1.5 sm:p-2 text-right font-mono whitespace-nowrap">{result.rank ? `#${result.rank} of ${result.totalGraded}` : '-'}</td>
                <td className="p-2 hidden sm:table-cell print:table-cell">{result.remarks || ''}</td>
              </tr>
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="font-bold bg-slate-50">
                <td className="p-1.5 sm:p-2">Total</td>
                <td className="p-2 hidden sm:table-cell print:table-cell" />
                <td className="p-1.5 sm:p-2 text-right font-mono whitespace-nowrap">
                  {total} / {max}
                </td>
                <td className="p-1.5 sm:p-2 text-right font-mono">{max > 0 ? Math.round((total / max) * 100) : 0}%</td>
                <td />
                <td className="hidden sm:table-cell print:table-cell" />
              </tr>
            </tfoot>
          )}
        </table>
        </div>
        {rows.length === 0 && <p className="text-xs text-slate-500 text-center py-6">No published results yet.</p>}
        <div className="mt-8 flex justify-end text-[11px] text-slate-600">
          <TypedSignature name={signatory} title={profile.signatoryTitle} />
        </div>
      </div>
    </ModalShell>
  );
};
