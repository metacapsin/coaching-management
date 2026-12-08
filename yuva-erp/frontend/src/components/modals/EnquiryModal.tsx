import { NameInput, useNameFilter } from '../ui/NameInput';
import { DateInput, Select } from '../ui/Pickers';
import React, { useMemo, useState } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import type { Enquiry, EnquiryStatus } from '../../types';
import { ModalShell } from '../ui/ModalShell';
import { normalizePhone, isMobile } from '../utils/helpers';
import { PhoneCall, Check, ChevronDown } from 'lucide-react';

interface EnquiryModalProps {
  enquiry?: Enquiry | null; // empty = a new enquiry
  onClose: () => void;
  onSaved?: (name: string) => void;
}

export const STATUS_LABEL: Record<EnquiryStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  demo: 'Demo class',
  'follow-up': 'Follow-up',
  enrolled: 'Enrolled',
  lost: 'Not joining'
};

// An enquiry is New until the student joins, then Enrolled (by itself). The principal can mark one "Not joining" (saved as 'lost'):
// it is then no longer open and asks for no follow-up. (An older enquiry with another status counts as New.)
export const statusOf = (status: EnquiryStatus): EnquiryStatus => (status === 'enrolled' || status === 'lost' ? status : 'new');

const GRADES = ['Class 9', 'Class 10', 'Class 11', 'Class 12', 'Dropper / Repeater'];

const inputClass = (hasError: boolean) =>
  `w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
    hasError ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
  }`;

// Add or edit an enquiry (somebody who asked about admission)
export const EnquiryModal: React.FC<EnquiryModalProps> = ({ enquiry, onClose, onSaved }) => {
  const { courses, students, enquiries, addEnquiry, updateEnquiry } = useInstitute();
  const [suggestOpen, setSuggestOpen] = useState(false);
  const studentName = useNameFilter('person');

  const [form, setForm] = useState({
    name: enquiry?.name ?? '',
    phone: enquiry?.phone ?? '',
    email: enquiry?.email ?? '',
    parentName: enquiry?.parentName ?? '',
    grade: enquiry?.grade ?? 'Class 12',
    interestedCourseId: enquiry?.interestedCourseId ?? '',
    status: statusOf(enquiry?.status ?? 'new'),
    followUpDate: enquiry?.followUpDate ?? '',
    notes: enquiry?.notes ?? ''
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // While a NEW enquiry is written, the names that are already in the institute are suggested under the box (a student who is already admitted,
  // or somebody who already asked): so the same person is not written twice, and a brother or sister can be filled in with one click
  const suggestions = useMemo(() => {
    const q = form.name.trim().toLowerCase();
    if (enquiry) return [];
    const kids = students
      .filter(st => !q || st.name.toLowerCase().includes(q))
      .map(st => ({ key: 's' + st.id, kind: 'Student' as const, name: st.name, detail: `${st.rollNo} · ${st.grade || ''}`, phone: st.phone, email: st.email, parentName: st.parentName, grade: st.grade, courseId: st.courseId || '' }));
    const asked = enquiries
      .filter(e => !q || e.name.toLowerCase().includes(q))
      .map(e => ({ key: 'e' + e.id, kind: 'Enquiry' as const, name: e.name, detail: e.phone, phone: e.phone, email: e.email || '', parentName: e.parentName || '', grade: e.grade || '', courseId: e.interestedCourseId || '' }));
    return [...kids, ...asked].slice(0, 40);
  }, [form.name, students, enquiries, enquiry]);

  const pick = (x: (typeof suggestions)[number]) => {
    setForm(prev => ({ ...prev, name: x.name, phone: x.phone || prev.phone, email: x.email || prev.email, parentName: x.parentName || prev.parentName, grade: x.grade || prev.grade, interestedCourseId: courses.some(c => c.id === x.courseId) ? x.courseId : prev.interestedCourseId }));
    setSuggestOpen(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Name is required';
    if (form.phone.replace(/\D/g, '').length < 10 || (form.phone !== enquiry?.phone && !isMobile(form.phone))) errs.phone = 'Enter a valid 10-digit mobile number';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Enter a valid email address';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    const data = {
      name: form.name.trim(),
      phone: normalizePhone(form.phone),
      email: form.email.trim() || undefined,
      parentName: form.parentName.trim() || undefined,
      grade: form.grade,
      interestedCourseId: form.interestedCourseId || undefined,
      ...(enquiry?.source ? { source: enquiry.source } : {}), // (an old enquiry keeps what was written before)
      status: form.status,
      followUpDate: form.status === 'lost' ? undefined : form.followUpDate || undefined,
      notes: form.notes.trim()
    };
    if (enquiry) updateEnquiry(enquiry.id, data);
    else addEnquiry(data);
    onSaved?.(data.name);
    onClose();
  };

  return (
    <ModalShell
      title={enquiry ? 'Edit Enquiry' : 'New Enquiry'}
      subtitle="Keep track of everybody who asks about admission"
      icon={PhoneCall}
      iconClass="bg-amber-500"
      width="lg"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="enquiry-student-name" className="block text-xs font-medium text-slate-700 mb-1">
              Student name <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input id="enquiry-student-name"
                type="text"
                value={form.name}
                onChange={e => {
                  setForm({ ...form, name: studentName.filter(e.target.value) });
                  setSuggestOpen(true);
                }}
                onFocus={() => setSuggestOpen(true)}
                onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
                autoComplete="off"
                placeholder="e.g. Riya Malhotra"
                className={`${inputClass(!!errors.name)} ${!enquiry && (students.length || enquiries.length) ? 'pr-9' : ''}`}
              />
              {!enquiry && (students.length > 0 || enquiries.length > 0) && <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />}
              {suggestOpen && suggestions.length > 0 && (
                <ul className="absolute z-20 left-0 right-0 top-full mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg" role="listbox">
                  {suggestions.map(x => (
                    <li key={x.key}>
                      <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => pick(x)} className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-3">
                        <span>
                          <span className="block text-sm font-medium text-slate-900">{x.name}</span>
                          <span className="block text-[11px] text-slate-500">{x.detail}</span>
                        </span>
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${x.kind === 'Student' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                          {x.kind === 'Student' ? 'Already a student' : 'Already asked'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {studentName.warning}
            {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
          </div>
          <div>
            <label htmlFor="enquiry-mobile-number" className="block text-xs font-medium text-slate-700 mb-1">
              Mobile number <span className="text-rose-500">*</span>
            </label>
            <input id="enquiry-mobile-number"
              type="text"
              value={form.phone}
              onChange={e => setForm({ ...form, phone: e.target.value })}
              placeholder="10-digit mobile number"
              className={inputClass(!!errors.phone)}
            />
            {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone}</p>}
          </div>
          <div>
            <label htmlFor="enquiry-parent-guardian-name" className="block text-xs font-medium text-slate-700 mb-1">Parent / guardian name</label>
            <NameInput id="enquiry-parent-guardian-name"
              type="text"
              value={form.parentName}
              onChange={e => setForm({ ...form, parentName: e.target.value })}
              className={inputClass(false)}
            />
          </div>
          <div>
            <label htmlFor="enquiry-email" className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input id="enquiry-email"
              type="email"
              value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })}
              className={inputClass(!!errors.email)}
            />
            {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="enquiry-class" className="block text-xs font-medium text-slate-700 mb-1">Class</label>
            <Select id="enquiry-class"
              value={form.grade}
              onChange={e => setForm({ ...form, grade: e.target.value })}
              className={`${inputClass(false)} bg-white`}
            >
              {GRADES.map(g => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="enquiry-interested-program" className="block text-xs font-medium text-slate-700 mb-1">Interested program</label>
            <Select id="enquiry-interested-program"
              value={form.interestedCourseId}
              onChange={e => setForm({ ...form, interestedCourseId: e.target.value })}
              className={`${inputClass(false)} bg-white`}
            >
              <option value="">Not decided</option>
              {courses.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="enquiry-next-follow-up-date" className="block text-xs font-medium text-slate-700 mb-1">Next follow-up date</label>
            <DateInput id="enquiry-next-follow-up-date" clearable
              value={form.followUpDate}
              onChange={e => setForm({ ...form, followUpDate: e.target.value })}
              className={inputClass(false)}
            />
          </div>
          {enquiry && statusOf(enquiry.status) !== 'enrolled' && (
            <div>
              <label htmlFor="enquiry-status" className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <Select id="enquiry-status"
                value={form.status}
                onChange={e => setForm({ ...form, status: e.target.value as EnquiryStatus })}
                className={`${inputClass(false)} bg-white`}
              >
                <option value="new">{STATUS_LABEL.new}</option>
                <option value="lost">{STATUS_LABEL.lost}</option>
              </Select>
            </div>
          )}
        </div>

        <div>
          <label htmlFor="enquiry-notes" className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
          <textarea id="enquiry-notes"
            rows={3}
            value={form.notes}
            onChange={e => setForm({ ...form, notes: e.target.value })}
            placeholder="What did they ask? What was promised?"
            className={inputClass(false)}
          />
        </div>

        <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn ui-btn-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="ui-btn ui-btn-primary"
          >
            <Check className="w-4 h-4" />
            {enquiry ? 'Save Changes' : 'Add Enquiry'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
