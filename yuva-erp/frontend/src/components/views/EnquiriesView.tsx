import { PageHeader } from '../ui/PageHeader';
import { KpiCard } from '../ui/HomeBlocks';
import { TrendingUp } from 'lucide-react';
import { Select } from '../ui/Pickers';
import React, { useMemo, useState } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import type { Enquiry, EnquiryStatus } from '../../types';
import { EnquiryModal, STATUS_LABEL, statusOf } from '../modals/EnquiryModal';
import { Pager } from '../ui/Pager';
import { usePaged } from '../utils/usePaged';
import { ExportMenu } from '../ui/ExportMenu';
import type { ExportData } from '../ui/ExportMenu';
import { formatDate, formatDateTime, openWhatsApp, toLocalISODate } from '../utils/helpers';
import {
  PhoneCall,
  Plus,
  Search,
  Download,
  MessageSquare,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  CalendarClock
} from 'lucide-react';

const STATUS_STYLE: Record<EnquiryStatus, string> = {
  new: 'bg-blue-100 text-blue-700',
  contacted: 'bg-indigo-100 text-indigo-700',
  demo: 'bg-violet-100 text-violet-700',
  'follow-up': 'bg-amber-100 text-amber-700',
  enrolled: 'bg-emerald-100 text-emerald-700',
  lost: 'bg-slate-200 text-slate-600'
};

const isOpen = (e: Enquiry) => e.status !== 'enrolled';

export const EnquiriesView: React.FC = () => {
  const { enquiries, courses, profile, updateEnquiry, deleteEnquiry } = useInstitute();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'due' | EnquiryStatus>('all');

  const [editing, setEditing] = useState<{ enquiry: Enquiry | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Enquiry | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const today = toLocalISODate();
  const isDue = (e: Enquiry) => isOpen(e) && !!e.followUpDate && e.followUpDate <= today;

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const qDigits = q.replace(/\D/g, '');
    return enquiries.filter(e => {
      const matchesSearch =
        !q ||
        e.name.toLowerCase().includes(q) ||
        (e.parentName || '').toLowerCase().includes(q) ||
        (qDigits.length >= 3 && e.phone.replace(/\D/g, '').includes(qDigits));
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'open' ? isOpen(e) : statusFilter === 'due' ? isDue(e) : e.status === statusFilter);
      return matchesSearch && matchesStatus;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enquiries, search, statusFilter, today]);

  const paged = usePaged(filtered, 15, `${search}|${statusFilter}`);

  const total = enquiries.length;
  const openCount = enquiries.filter(isOpen).length;
  const dueCount = enquiries.filter(isDue).length;
  const enrolledCount = enquiries.filter(e => e.status === 'enrolled').length;
  const conversion = total > 0 ? Math.round((enrolledCount / total) * 100) : 0;

  const courseName = (id?: string) => courses.find(c => c.id === id)?.name || '';

  const handleWhatsApp = (e: Enquiry) => {
    const course = courseName(e.interestedCourseId);
    openWhatsApp(
      e.phone,
      `Hello ${e.parentName || e.name}, thank you for your interest in ${profile.name}${
        course ? ` (${course})` : ''
      }. Please let us know a convenient time to talk about admission. - ${profile.name}`
    );
  };

  // the list on the screen as a table: for the PDF and for the Excel file
  const exportData = (): ExportData => ({
    headers: ['Name', 'Mobile', 'Parent', 'Class', 'Program', 'Status', 'Follow-up', 'Notes', 'Created'],
    rows: filtered.map(e => [e.name, e.phone, e.parentName || '', e.grade || '', courseName(e.interestedCourseId), STATUS_LABEL[statusOf(e.status)], e.followUpDate || '', e.notes, e.createdAt.slice(0, 10)]),
    summary: [
      { label: 'Enquiries', value: filtered.length },
      { label: 'Enrolled', value: filtered.filter(e => e.status === 'enrolled').length },
      { label: 'New', value: filtered.filter(e => e.status !== 'enrolled').length }
    ],
    colorize: (col, value) => (col === 6 ? (value === STATUS_LABEL.enrolled ? 'green' : undefined) : undefined)
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Enquiries" subtitle="People who asked about admission: follow up on time and admit them.">
          <ExportMenu filename="enquiries" title="Enquiries" subtitle="Admission leads" coaching={profile.name} build={exportData} disabled={filtered.length === 0} />
          <button
            onClick={() => setEditing({ enquiry: null })}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            New Enquiry
          </button>
      </PageHeader>

      {notice && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="All enquiries" icon={PhoneCall} accent="blue" value={<span className="text-2xl font-bold text-slate-900 tabular-nums">{total}</span>} footer={<>{openCount} still open</>} />
        <KpiCard label="Follow-ups due" icon={AlertTriangle} accent={dueCount > 0 ? 'rose' : 'blue'} value={<span className="text-2xl font-bold text-slate-900 tabular-nums">{dueCount}</span>} footer={<>Today or earlier</>} link={{ text: 'See →', onClick: () => setStatusFilter('due') }} />
        <KpiCard label="Admitted" icon={CheckCircle2} accent="blue" value={<span className="text-2xl font-bold text-slate-900 tabular-nums">{enrolledCount}</span>} footer={<>Became students</>} />
        <KpiCard label="Conversion" icon={TrendingUp} accent="blue" value={<span className="text-2xl font-bold text-slate-900 tabular-nums">{conversion}%</span>} footer={<>Enquiries that joined</>} />
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, parent or mobile number..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
        >
          <option value="all">All</option>
          <option value="open">New (not admitted yet)</option>
          <option value="due">Follow-up due ({dueCount})</option>
        </Select>
      </div>

      {/* List */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        {filtered.length === 0 ? (
          <div className="py-14 text-center text-slate-500">
            <PhoneCall className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">{total === 0 ? 'No enquiries yet' : 'No enquiry matches'}</p>
            <p className="text-xs text-slate-400 mt-1">
              {total === 0 ? 'Add the first enquiry when somebody asks about admission.' : 'Try clearing the search or the filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase">
                <tr>
                  <th className="p-3.5">Student / Contact</th>
                  <th className="p-3.5">Interested In</th>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Follow-up</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.items.map(e => {
                  const due = isDue(e);
                  const overdue = due && e.followUpDate! < today;
                  return (
                    <tr key={e.id} className="hover:bg-slate-50/60 transition-colors align-top">
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-900">{e.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{e.phone}</div>
                        {e.parentName && <div className="text-[11px] text-slate-400">Parent: {e.parentName}</div>}
                        {e.notes && <div className="text-[11px] text-slate-500 mt-1 max-w-xs line-clamp-2">{e.notes}</div>}
                      </td>
                      <td className="p-3.5">
                        <div className="text-slate-800">{courseName(e.interestedCourseId) || <span className="text-slate-300">Not decided</span>}</div>
                        {e.grade && <div className="text-[11px] text-slate-400">{e.grade}</div>}
                      </td>
                      <td className="p-3.5">
                        <div className="text-slate-700">{formatDateTime(e.createdAt)}</div>
                      </td>
                      <td className="p-3.5">
                        <span
                          title={statusOf(e.status) === 'enrolled' ? 'The student joined and signed in' : 'New until the student joins and signs in a few times: then it becomes Enrolled by itself'}
                          className={`inline-block px-2.5 py-1 text-[11px] font-semibold rounded-md ${STATUS_STYLE[statusOf(e.status)]}`}
                        >
                          {STATUS_LABEL[statusOf(e.status)]}
                        </span>
                      </td>
                      <td className="p-3.5">
                        {e.followUpDate && isOpen(e) ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded ${
                              overdue ? 'bg-rose-100 text-rose-700' : due ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <CalendarClock className="w-3 h-3" />
                            {overdue ? 'Overdue · ' : due ? 'Today · ' : ''}
                            {formatDate(e.followUpDate)}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            onClick={() => handleWhatsApp(e)}
                            title="Message on WhatsApp"
                            className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(e)}
                            title="Delete"
                            className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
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

      {editing && (
        <EnquiryModal
          enquiry={editing.enquiry}
          onClose={() => setEditing(null)}
          onSaved={name => showNotice('success', `${name}'s enquiry was saved.`)}
        />
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-2xl p-6 text-slate-900">
            <h2 className="text-lg font-semibold">Delete this enquiry?</h2>
            <p className="text-sm text-slate-600 mt-2">
              <strong>{deleteTarget.name}</strong> ({deleteTarget.phone}) will be removed from the list.
            </p>
            <div className="pt-5 flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  deleteEnquiry(deleteTarget.id);
                  showNotice('success', 'Enquiry was deleted.');
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
