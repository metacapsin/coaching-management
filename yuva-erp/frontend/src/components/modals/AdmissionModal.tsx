import { NameInput } from '../ui/NameInput';
import { DateInput, Select } from '../ui/Pickers';
import React, { useState, useRef } from 'react';
import { useEscape } from '../ui/useEscape';
import { useInstitute, DEFAULT_PHOTO } from '../../Context/InstituteContext';
import type { PaymentMethod, Student } from '../../types';
import { resizeImageToDataUrl } from '../utils/Imageutils';
import { formatDate, normalizePhone, toLocalISODate, isMobile } from '../utils/helpers';
import { nextRollNumber } from '../utils/rollNo';
import { X, UserPlus, Check, ImagePlus, Trash2, ChevronDown } from 'lucide-react';
import { StudentLoginCard, generatePassword } from './StudentLoginCard';
import { PasswordInput } from '../ui/PasswordInput';
import { AdmissionDocuments, noDocuments, pickedDocuments, uploadAdmissionDocuments } from './AdmissionDocuments';
import { flushPending, sendStudentRules } from '../utils/api';
import { Dialog } from '../ui/Dialog';
import { useAuth } from '../../Context/AuthContext';

const sameWords = (name: string) => name.toLowerCase().replace(/\s+/g, ' ').trim();
const lastTen = (phone: string) => (phone || '').replace(/\D/g, '').slice(-10);

// Details that are already known (for example from an enquiry)
export interface AdmissionPrefill {
  name?: string;
  phone?: string;
  email?: string;
  parentName?: string;
  grade?: string;
  courseId?: string;
}

interface AdmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (studentName: string, student: Student) => void;
  prefill?: AdmissionPrefill;
}

// A mobile number has 10 digits: letters and spaces are dropped, a pasted "+91 ..." or "0..." loses its prefix, and nothing more than 10 digits is kept.
const tenDigits = (value: string): string => {
  let d = value.replace(/\D/g, '');
  if (d.length > 10) d = d.startsWith('91') ? d.slice(2) : d.replace(/^0+/, '');
  return d.slice(0, 10);
};

export const AdmissionModal: React.FC<AdmissionModalProps> = ({ isOpen, onClose, onSuccess, prefill }) => {
  useEscape(onClose);
  const { batches, courses, students, addStudent, addCourse, addBatch, profile } = useInstitute();
  const { users } = useAuth();

  const startCourse = courses.find(c => c.id === prefill?.courseId) || courses[0];

  const [created, setCreated] = useState<Student | null>(null);
  // The student's login is made together with the admission (the principal can switch it off)
  const [makeLogin, setMakeLogin] = useState(true);
  const [loginPassword, setLoginPassword] = useState(generatePassword);
  const [loginAuto, setLoginAuto] = useState<{ email: string; password: string; rules?: boolean } | null>(null);
  // The parent's login is made together with the admission too (the principal types its password; it can be switched off)
  const [makeParentLogin, setMakeParentLogin] = useState(true);
  const [parentPassword, setParentPassword] = useState(generatePassword);
  const [parentAuto, setParentAuto] = useState<{ email: string; password: string; rules?: boolean } | null>(null);
  // The documents of a student who has passed the 10th class
  const [docs, setDocs] = useState(noDocuments);
  const [docsResult, setDocsResult] = useState<'saving' | { saved: number; failed: string[] } | null>(null);
  // The rules and regulations of the coaching go to the student and the parent by email; both read and agree to them at the first sign in
  const [sendRules, setSendRules] = useState(true);
  const [rulesResult, setRulesResult] = useState<'sending' | { sent: string[] } | 'failed' | null>(null);
  // A program or a batch can be written in right here when the institute has none yet
  const [newProgram, setNewProgram] = useState<{ name: string; fee: string } | null>(null);
  const [newBatch, setNewBatch] = useState<{ name: string } | null>(null);
  const [quickError, setQuickError] = useState('');

  const [formData, setFormData] = useState({
    firstName: (prefill?.name ?? '').trim().split(/\s+/).slice(0, 1).join(''),
    middleName: '',
    lastName: (prefill?.name ?? '').trim().split(/\s+/).slice(1).join(' '),
    email: prefill?.email ?? '',
    phone: tenDigits(prefill?.phone ?? ''),
    parentName: prefill?.parentName ?? '',
    parentPhone: tenDigits(prefill?.phone ?? ''),
    parentEmail: '',
    grade: prefill?.grade ?? 'Class 12',
    courseId: startCourse?.id || '',
    batchId: batches.find(b => b.courseId === startCourse?.id)?.id || '',
    targetExam: startCourse?.name || '',
    dateOfAdmission: toLocalISODate(),
    status: 'active' as const,
    photoUrl: '',
    address: '',
    dateOfBirth: '',
    totalFees: startCourse?.standardFee || 0,
    discount: 0,
    nextDueDate: '',
    notes: '',
    // Initial payment
    collectInitialPayment: false,
    initialAmount: 0,
    initialMethod: 'UPI' as PaymentMethod,
    initialRef: ''
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Photo upload state (hooks must stay above the early return below)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState('');

  if (!isOpen) return null;

  // The admission is saved: offer the student's login before closing
  if (created) {
    return (
      <Dialog label="Student admitted" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
        <div className="relative w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl my-8 overflow-hidden text-slate-900">
          <div className="px-6 py-5 border-b border-slate-200 bg-emerald-50 flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center">
              <Check className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold">{created.name} was admitted</h2>
              <p className="text-xs text-slate-500">Roll no. {created.rollNo}</p>
            </div>
          </div>
          <div className="p-6 space-y-4">
            <StudentLoginCard student={created} auto={loginAuto ?? undefined} />
            <StudentLoginCard student={created} auto={parentAuto ?? undefined} parent />
            {rulesResult === 'sending' && <p className="text-xs text-slate-500">Sending the rules and regulations...</p>}
            {rulesResult === 'failed' && <p className="text-xs text-rose-600">The rules could not be emailed. Send them again from the Details window of the student.</p>}
            {rulesResult && typeof rulesResult === 'object' && (
              <p className="text-xs text-emerald-700">
                {rulesResult.sent.length ? `The rules and regulations were emailed to ${rulesResult.sent.join(' and ')}.` : 'No email was sent: the student and the parent have no real email address.'}
              </p>
            )}
            {docsResult === 'saving' && <p className="text-xs text-slate-500">Saving the documents...</p>}
            {docsResult && docsResult !== 'saving' && (
              <p className={`text-xs ${docsResult.failed.length ? 'text-rose-600' : 'text-emerald-700'}`}>
                {docsResult.saved > 0 && `${docsResult.saved} document${docsResult.saved === 1 ? '' : 's'} saved. `}
                {docsResult.failed.length > 0 && `Could not save: ${docsResult.failed.join(', ')}. Add them again from the Details window of the student.`}
              </p>
            )}
            <div className="flex justify-end">
              <button onClick={onClose} className="ui-btn ui-btn-primary">
                Done
              </button>
            </div>
          </div>
        </div>
      </Dialog>
    );
  }

  const nextRoll = nextRollNumber(students);
  const courseBatches = batches.filter(b => b.courseId === formData.courseId);

  const handleCourseChange = (courseId: string) => {
    const course = courses.find(c => c.id === courseId);
    const relatedBatch = batches.find(b => b.courseId === courseId);
    setFormData(prev => ({
      ...prev,
      courseId,
      batchId: relatedBatch ? relatedBatch.id : '',
      totalFees: course ? course.standardFee : prev.totalFees,
      targetExam: course ? course.name : prev.targetExam
    }));
  };

  const saveNewProgram = () => {
    const name = (newProgram?.name || '').trim();
    const fee = Number(newProgram?.fee || 0);
    if (!name) return setQuickError('Write the name of the program.');
    if (!Number.isFinite(fee) || fee < 0) return setQuickError('The fee cannot be negative.');
    const course = addCourse({
      code: name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || `PRG${Date.now().toString().slice(-3)}`,
      name,
      category: 'Engineering',
      duration: '1 Year',
      standardFee: fee,
      description: ''
    });
    // the batch of the new program is written right here (the name is suggested), so exactly the batch the person saves is made
    setFormData(prev => ({ ...prev, courseId: course.id, batchId: '', totalFees: course.standardFee, targetExam: course.name }));
    setNewProgram(null);
    setNewBatch({ name: `${name} - Batch 1` });
    setQuickError('');
  };

  const saveNewBatch = () => {
    const name = (newBatch?.name || '').trim();
    if (!formData.courseId) return setQuickError('Choose or add a program first.');
    if (!name) return setQuickError('Write the name of the batch.');
    const batch = addBatch({
      code: `BAT-${Date.now().toString().slice(-4)}`,
      name,
      courseId: formData.courseId,
      courseName: courses.find(c => c.id === formData.courseId)?.name || formData.targetExam || 'Program',
      subjects: [],
      facultyName: '',
      classroom: '',
      scheduleDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      startTime: '04:30 PM',
      endTime: '07:45 PM',
      status: 'ongoing'
    });
    setFormData(prev => ({ ...prev, batchId: batch.id }));
    setNewBatch(null);
    setQuickError('');
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoError('Please select an image file (JPG, PNG, WebP)');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Image must be under 5 MB');
      return;
    }

    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setFormData(prev => ({ ...prev, photoUrl: dataUrl }));
      setPhotoError('');
    } catch {
      setPhotoError('Could not process this image. Try another file.');
    }

    // allow selecting the same file again later
    e.target.value = '';
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!formData.firstName.trim()) errs.firstName = 'First name is required';
    if (!formData.lastName.trim()) errs.lastName = 'Last name is required';
    if (!formData.phone.trim()) errs.phone = 'Student phone is required';
    if (!formData.parentName.trim()) errs.parentName = 'Parent name is required';
    if (!formData.parentPhone.trim()) errs.parentPhone = 'Parent phone is required';
    if (!formData.batchId) errs.batchId = 'Batch assignment is required';
    if (formData.totalFees <= 0) errs.totalFees = 'Total fee must be positive';
    if (formData.phone.length !== 10 || !isMobile(formData.phone)) errs.phone = 'Enter a valid 10-digit mobile number';
    if (formData.parentPhone.length !== 10 || !isMobile(formData.parentPhone)) errs.parentPhone = 'Enter a valid 10-digit mobile number';
    if (makeLogin) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) errs.email = 'Enter the email the student will sign in with';
      else if (students.some(st => st.email.toLowerCase() === formData.email.trim().toLowerCase())) errs.email = 'Another student already uses this email';
      if (loginPassword.length < 8) errs.loginPassword = 'The password needs at least 8 characters';
    }
    if (makeParentLogin) {
      const pe = formData.parentEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pe)) errs.parentEmail = 'Enter the email the parent will sign in with';
      else if (pe === formData.email.trim().toLowerCase()) errs.parentEmail = 'The parent needs an email of its own (not the student email)';
      if (parentPassword.length < 8) errs.parentPassword = 'The password needs at least 8 characters';
    }
    if (formData.discount < 0 || formData.discount > formData.totalFees) {
      errs.discount = 'Concession must be between 0 and the total fee';
    }
    const net = Math.max(0, formData.totalFees - (formData.discount || 0));
    if (formData.collectInitialPayment) {
      if (!(formData.initialAmount > 0)) errs.initialAmount = 'Enter the deposit amount';
      else if (formData.initialAmount > net) errs.initialAmount = 'Deposit cannot be more than the net fee';
    }
    // the student's email is the student's own: not a teacher's or the principal's, and no sign in that exists when one is made now
    const studentEmail = formData.email.trim().toLowerCase();
    const owner = studentEmail ? (users ?? []).find(u => u.email.toLowerCase() === studentEmail && (makeLogin || u.role !== 'student')) : undefined;
    if (!errs.email && owner) errs.email = `This email is already the sign in email of ${owner.name}. Write an email of the student's own.`;
    // the same person is not admitted twice: the same name with the same mobile number (the student's or the parent's)
    const typedName = sameWords([formData.firstName, formData.middleName, formData.lastName].join(' '));
    const mobiles = [formData.phone, formData.parentPhone].map(lastTen).filter(n => n.length === 10);
    const twin = students.find(st => sameWords(st.name) === typedName && [st.phone, st.parentPhone].map(lastTen).some(n => mobiles.includes(n)));
    if (!errs.firstName && twin) {
      errs.firstName = `${twin.name} (Roll no. ${twin.rollNo}) is already admitted with this mobile number.${twin.status === 'inactive' ? ' The record is archived: press Restore on it.' : ''}`;
    }
    const chosenBatch = batches.find(b => b.id === formData.batchId);
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const initialPayment = formData.collectInitialPayment && formData.initialAmount > 0
      ? {
          amount: Number(formData.initialAmount),
          method: formData.initialMethod,
          ref: formData.initialRef || undefined
        }
      : undefined;

    const fullName = [formData.firstName, formData.middleName, formData.lastName].map(p => p.trim()).filter(Boolean).join(' ');
    const newStudent = addStudent({
      name: fullName,
      firstName: formData.firstName.trim(),
      middleName: formData.middleName.trim() || undefined,
      lastName: formData.lastName.trim(),
      email: formData.email.trim() || `${fullName.toLowerCase().replace(/\s+/g, '.')}@example.com`,
      phone: normalizePhone(formData.phone),
      parentName: formData.parentName.trim(),
      parentPhone: normalizePhone(formData.parentPhone),
      parentEmail: formData.parentEmail.trim() || undefined,
      grade: formData.grade,
      courseId: formData.courseId,
      batchId: formData.batchId,
      targetExam: formData.targetExam,
      dateOfAdmission: formData.dateOfAdmission,
      status: formData.status,
      photoUrl: formData.photoUrl || DEFAULT_PHOTO,
      address: formData.address.trim(),
      dateOfBirth: formData.dateOfBirth || undefined,
      totalFees: Number(formData.totalFees),
      discount: Number(formData.discount) || 0,
      nextDueDate: formData.nextDueDate || undefined,
      notes: formData.notes
    }, initialPayment);

    if (onSuccess) onSuccess(newStudent.name, newStudent);
    setLoginAuto(makeLogin ? { email: formData.email.trim(), password: loginPassword, rules: sendRules } : null);
    setParentAuto(makeParentLogin ? { email: formData.parentEmail.trim(), password: parentPassword, rules: sendRules } : null);
    if (sendRules) {
      setRulesResult('sending');
      void (async () => {
        // the record of the student has to be on the server first: try a few times
        for (let i = 0; i < 6; i++) {
          try {
            const r = await sendStudentRules(newStudent.id);
            setRulesResult({ sent: r.sent });
            return;
          } catch (err) {
            if (!/not found/i.test(err instanceof Error ? err.message : '')) break;
            await flushPending();
            await new Promise(r => setTimeout(r, 500));
          }
        }
        setRulesResult('failed');
      })();
    }
    const picked = pickedDocuments(docs, formData.grade);
    if (picked.length) {
      setDocsResult('saving');
      void uploadAdmissionDocuments(newStudent.id, picked).then(setDocsResult);
    }
    setCreated(newStudent); // the last screen makes the login (or offers it) and shows the password
  };

  const netPayable = Math.max(0, formData.totalFees - (formData.discount || 0));

  // the side panel: the name that is typed and the steps with a tick when they are filled
  const sideName = [formData.firstName, formData.middleName, formData.lastName].filter(Boolean).join(' ');
  const sideInitials = sideName.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const studentDone = !!(formData.firstName.trim() && formData.phone.length === 10);
  const parentDone = !!(formData.parentName.trim() && formData.parentPhone.length === 10);
  // the batch and the fee are filled in by the form itself: they get their tick only after the two steps the principal writes
  const peopleDone = studentDone && parentDone;
  const sideSteps = [
    { id: 'ssec-1', label: 'Student details', done: studentDone },
    { id: 'ssec-2', label: 'Parent / guardian', done: parentDone },
    { id: 'ssec-3', label: 'Program & batch', done: peopleDone && !!formData.batchId },
    { id: 'ssec-4', label: 'Fees & receipt', done: peopleDone && formData.totalFees > 0 }
  ];

  return (
    <Dialog label="New Student Admission" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-slate-50 border border-slate-200 rounded-2xl shadow-2xl my-4 max-md:my-0 max-md:max-h-[calc(100dvh-1.5rem)] overflow-hidden text-slate-900 flex flex-col md:flex-row">
        <aside className="md:w-64 shrink-0 p-5 md:p-6 side-tint text-slate-900 flex md:flex-col gap-4 items-center md:items-stretch">
          <div className="flex md:flex-col items-center md:items-start gap-3 min-w-0">
            <div className="w-12 h-12 md:w-16 md:h-16 rounded-2xl bg-blue-500/15 text-blue-600 ring-1 ring-blue-500/30 flex items-center justify-center text-lg md:text-2xl font-bold shrink-0">
              {sideInitials || <UserPlus className="w-6 h-6" />}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.18em] text-blue-600">New admission</p>
              <p className="text-base font-bold leading-tight truncate">{sideName || 'New Student'}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{formatDate(toLocalISODate())}</p>
            </div>
          </div>
          <ol className="hidden md:block space-y-3 mt-2">
            {sideSteps.map((st, i) => (
              <li key={st.id} className="relative">
                <a
                  href={`#${st.id}`}
                  onClick={e => {
                    e.preventDefault();
                    document.getElementById(st.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-blue-500/10 transition-colors"
                >
                  <span className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${st.done ? 'bg-blue-500 text-white' : 'border border-blue-500/50 text-blue-600'}`}>
                    {st.done ? <Check className="w-3.5 h-3.5" /> : i + 1}
                  </span>
                  <span className={`text-xs font-medium ${st.done ? 'text-slate-900' : 'text-slate-500'}`}>{st.label}</span>
                </a>
                {i < sideSteps.length - 1 && (
                  <span aria-hidden="true" className="pointer-events-none absolute left-[14px] top-[32px] h-[26px] w-3 flex flex-col items-center">
                    <span className={`flex-1 w-0.5 rounded-full ${st.done ? 'bg-blue-500' : 'bg-blue-500/30'}`} />
                    <ChevronDown className={`w-3.5 h-3.5 -mt-1 ${st.done ? 'text-blue-500' : 'text-blue-500/40'}`} strokeWidth={3} />
                  </span>
                )}
              </li>
            ))}
          </ol>
          <div className="hidden md:block mt-auto">
            <div className="flex justify-between text-[11px] text-slate-500 mb-1.5">
              <span>Form filled</span>
              <span>{sideSteps.filter(x => x.done).length} / {sideSteps.length}</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: `${(sideSteps.filter(x => x.done).length / sideSteps.length) * 100}%` }} />
            </div>
            <p className="text-[11px] text-slate-500 mt-3 leading-snug">Enroll the candidate, choose the batch, set the fee and the first receipt.</p>
          </div>
        </aside>
        <div className="flex-1 min-w-0 flex flex-col max-md:min-h-0">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-transparent">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">New Student Admission</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enroll the candidate into a program, assign the batch, set the fee and the first receipt.
            </p>
          </div>
          <button aria-label="Close"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 max-h-[calc(100dvh-9rem)] max-md:max-h-none max-md:flex-1 max-md:min-h-0 overflow-y-auto overscroll-contain scroll-smooth">
          {(courses.length === 0 || batches.length === 0) && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <p className="font-semibold">A student needs a program and a batch.</p>
              <p className="mt-1">
                None is written yet. In section 3 below choose <strong>＋ Add a new program</strong> and then <strong>＋ Add a new batch</strong>:
                you can write them in right here.
              </p>
            </div>
          )}
          {/* Section 1: Student Information */}
          <div id="ssec-1" className="neon-card rounded-2xl border border-slate-200 bg-white p-5 scroll-mt-2">
            <h3 className="text-sm font-bold text-slate-900 mb-4">
              1. Student Demographics
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Student Photo Upload */}
              <div className="md:col-span-2 flex items-center gap-4">
                {formData.photoUrl ? (
                  <img
                    src={formData.photoUrl}
                    alt="Student preview"
                    className="w-20 h-20 rounded-full object-cover border border-slate-300"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-slate-400">
                    <ImagePlus className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="ui-btn ui-btn-secondary"
                    >
                      {formData.photoUrl ? 'Change Photo' : 'Upload Student Photo'}
                    </button>
                    {formData.photoUrl && (
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, photoUrl: '' })}
                        className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    JPG / PNG / WebP, max 5 MB. Auto-resized for fast loading.
                  </p>
                  {photoError && <p className="text-xs text-rose-600 mt-1">{photoError}</p>}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Roll Number</label>
                <div className="px-3 py-2 text-sm font-mono font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-800 flex items-center justify-between">
                  <span>{nextRoll}</span>
                  <span className="text-[10px] font-sans font-normal text-slate-400">Automatic</span>
                </div>
              </div>

              {/* the name in three parts */}
              <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
                {([
                  ['firstName', 'First Name', 'e.g. Aryan', true],
                  ['middleName', 'Middle Name', 'optional', false],
                  ['lastName', 'Last Name', 'e.g. Gupta', true]
                ] as const).map(([key, label, placeholder, required]) => (
                  <div key={key}>
                    <label htmlFor={`admission-${key}`} className="block text-xs font-medium text-slate-700 mb-1">
                      {label} {required && <span className="text-rose-500">*</span>}
                    </label>
                    <NameInput
                      id={`admission-${key}`}
                      type="text"
                      placeholder={placeholder}
                      value={formData[key]}
                      onChange={e => setFormData({ ...formData, [key]: e.target.value })}
                      className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        errors[key] ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                      }`}
                    />
                    {errors[key] && <p className="text-xs text-rose-600 mt-1">{errors[key]}</p>}
                  </div>
                ))}
              </div>

              <div>
                <label htmlFor="admission-student-mobile-whatsapp" className="block text-xs font-medium text-slate-700 mb-1">
                  Student Mobile / WhatsApp <span className="text-rose-500">*</span>
                </label>
                <input id="admission-student-mobile-whatsapp"
                  type="text"
                  placeholder="10-digit mobile number" inputMode="numeric"
                  value={formData.phone}
                  onChange={e => setFormData({ ...formData, phone: tenDigits(e.target.value) })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.phone ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                />
                {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone}</p>}
              </div>

              <div>
                <label htmlFor="admission-student-email" className="block text-xs font-medium text-slate-700 mb-1">Student Email {makeLogin && <span className="text-rose-500">*</span>}</label>
                <input id="admission-student-email"
                  type="email"
                  placeholder="student@example.com"
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${errors.email ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'}`}
                />
                {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email}</p>}
              </div>

              <div className="md:col-span-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={makeLogin} onChange={e => setMakeLogin(e.target.checked)} className="rounded border-slate-300 text-blue-600 w-4 h-4" />
                  <span className="text-xs font-medium text-slate-800">Create the student's login now (email above + this temporary password)</span>
                </label>
                {makeLogin && (
                  <div className="mt-2 max-w-sm">
                    <div className="flex gap-2">
                      <PasswordInput aria-label="Temporary password of the student" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} autoComplete="new-password" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white" />
                      <button type="button" onClick={() => setLoginPassword(generatePassword())} className="px-2.5 text-[11px] font-medium text-blue-600 hover:bg-blue-100 rounded-lg">New</button>
                    </div>
                    {errors.loginPassword && <p className="text-xs text-rose-600 mt-1">{errors.loginPassword}</p>}
                    <p className="text-[11px] text-slate-500 mt-1">The student chooses an own password at the first sign in. The password is shown once after the admission.</p>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="admission-current-academic-class" className="block text-xs font-medium text-slate-700 mb-1">Current Academic Class</label>
                <Select id="admission-current-academic-class"
                  value={formData.grade}
                  onChange={e => setFormData({ ...formData, grade: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="Class 9">Class 9 (Foundation)</option>
                  <option value="Class 10">Class 10 (Secondary Board)</option>
                  <option value="Class 11">Class 11 (Senior Secondary)</option>
                  <option value="Class 12">Class 12 (Board & Target Competitions)</option>
                  <option value="Dropper / Repeater">Dropper / Gap Year Special</option>
                </Select>
              </div>

              <div>
                <label htmlFor="admission-date-of-birth-optional" className="block text-xs font-medium text-slate-700 mb-1">Date of birth (optional)</label>
                <DateInput id="admission-date-of-birth-optional" clearable
                  value={formData.dateOfBirth}
                  onChange={e => setFormData({ ...formData, dateOfBirth: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* the Aadhaar card of every student; a student who has passed the 10th class brings the other documents too */}
              <AdmissionDocuments value={docs} onChange={setDocs} grade={formData.grade} />
            </div>
          </div>

          {/* Section 2: Parent / Guardian Details (For Automated Notifications) */}
          <div id="ssec-2" className="neon-card rounded-2xl border border-slate-200 bg-white p-5 scroll-mt-2">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900">
                2. Guardian Details (Recipient for Attendance & Fee Alerts)
              </h3>
              <span className="text-xs text-blue-600">SMS & WhatsApp Primary</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="admission-parent-guardian-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Parent / Guardian Name <span className="text-rose-500">*</span>
                </label>
                <NameInput id="admission-parent-guardian-name"
                  type="text"
                  placeholder="e.g. Ramesh Gupta"
                  value={formData.parentName}
                  onChange={e => setFormData({ ...formData, parentName: e.target.value })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.parentName ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                />
                {errors.parentName && <p className="text-xs text-rose-600 mt-1">{errors.parentName}</p>}
              </div>

              <div>
                <label htmlFor="admission-parent-whatsapp-phone" className="block text-xs font-medium text-slate-700 mb-1">
                  Parent WhatsApp / Phone <span className="text-rose-500">*</span>
                </label>
                <input id="admission-parent-whatsapp-phone"
                  type="text"
                  placeholder="10-digit mobile number" inputMode="numeric"
                  value={formData.parentPhone}
                  onChange={e => setFormData({ ...formData, parentPhone: tenDigits(e.target.value) })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.parentPhone ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                />
                {errors.parentPhone && <p className="text-xs text-rose-600 mt-1">{errors.parentPhone}</p>}
              </div>

              <div>
                <label htmlFor="admission-parent-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Parent Email {makeParentLogin && <span className="text-rose-500">*</span>}
                </label>
                <input id="admission-parent-email"
                  type="email"
                  placeholder="parent@example.com"
                  value={formData.parentEmail}
                  onChange={e => setFormData({ ...formData, parentEmail: e.target.value })}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.parentEmail ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                />
                {errors.parentEmail && <p className="text-xs text-rose-600 mt-1">{errors.parentEmail}</p>}
              </div>

              {/* the password sits beside the parent's email */}
              {makeParentLogin ? (
                <div>
                  <label htmlFor="admission-parent-password" className="block text-xs font-medium text-slate-700 mb-1">
                    Parent Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex gap-2">
                    <PasswordInput id="admission-parent-password"
                      value={parentPassword}
                      onChange={e => setParentPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      className={`w-full px-3 py-2 text-sm font-mono border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        errors.parentPassword ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                      }`}
                    />
                    <button type="button" onClick={() => setParentPassword(generatePassword())} className="px-2.5 text-[11px] font-medium text-blue-600 hover:bg-blue-100 rounded-lg">New</button>
                  </div>
                  {errors.parentPassword && <p className="text-xs text-rose-600 mt-1">{errors.parentPassword}</p>}
                </div>
              ) : (
                <div />
              )}

              <div className="md:col-span-2 -mt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={makeParentLogin} onChange={e => setMakeParentLogin(e.target.checked)} className="rounded border-slate-300 text-blue-600 w-4 h-4" />
                  <span className="text-xs font-medium text-slate-800">Create the parent's login now (parent email + this password)</span>
                </label>
                {makeParentLogin && (
                  <p className="text-[11px] text-slate-500 mt-1 ml-6">The parent chooses an own password at the first sign in. The password is shown once after the admission.</p>
                )}
              </div>

              <div className="md:col-span-2">
                <label htmlFor="admission-residential-address" className="block text-xs font-medium text-slate-700 mb-1">Residential Address</label>
                <input id="admission-residential-address"
                  type="text"
                  placeholder="Apartment, Street, City, Pincode"
                  value={formData.address}
                  onChange={e => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Course & Batch Allocation */}
          <div id="ssec-3" className="neon-card rounded-2xl border border-slate-200 bg-white p-5 scroll-mt-2">
            <h3 className="text-sm font-bold text-slate-900 mb-4">
              3. Course & Batch
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="admission-selected-program" className="block text-xs font-medium text-slate-700 mb-1">Selected Program</label>
                <Select id="admission-selected-program"
                  value={newProgram ? '__new' : formData.courseId}
                  onChange={e => {
                    setQuickError('');
                    if (e.target.value === '__new') {
                      setNewProgram({ name: '', fee: '' });
                    } else {
                      setNewProgram(null);
                      handleCourseChange(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  {!formData.courseId && !newProgram && <option value="">Choose a program</option>}
                  {courses.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                  <option value="__new">＋ Add a new program...</option>
                </Select>
              </div>

              <div>
                <label htmlFor="admission-batch-assignment" className="block text-xs font-medium text-slate-700 mb-1">
                  Batch Assignment <span className="text-rose-500">*</span>
                </label>
                <Select id="admission-batch-assignment"
                  value={newBatch ? '__new' : formData.batchId}
                  onChange={e => {
                    setQuickError('');
                    if (e.target.value === '__new') {
                      setNewBatch({ name: '' });
                    } else {
                      setNewBatch(null);
                      setFormData({ ...formData, batchId: e.target.value });
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  {!formData.batchId && !newBatch && <option value="">{courseBatches.length === 0 ? 'No batch yet: add one below' : 'Choose a batch'}</option>}
                  {courseBatches.map(b => {
                    return (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    );
                  })}
                  <option value="__new">＋ Add a new batch...</option>
                </Select>
              </div>

              {newProgram && (
                <div className="md:col-span-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="sm:col-span-1">
                    <label htmlFor="admission-new-program-name" className="block text-xs font-medium text-slate-700 mb-1">New program name</label>
                    <NameInput id="admission-new-program-name" kind="title"
                      autoFocus
                      value={newProgram.name}
                      onChange={e => setNewProgram({ ...newProgram, name: e.target.value })}
                      placeholder="e.g. JEE 2 Year"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="admission-standard-fee" className="block text-xs font-medium text-slate-700 mb-1">Standard fee</label>
                    <input id="admission-standard-fee"
                      type="number"
                      min="0"
                      value={newProgram.fee}
                      onChange={e => setNewProgram({ ...newProgram, fee: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={saveNewProgram} className="ui-btn ui-btn-primary">
                      Save program
                    </button>
                    <button type="button" onClick={() => { setNewProgram(null); setQuickError(''); }} className="ui-btn ui-btn-secondary">
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {newBatch && (
                <div className="md:col-span-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label htmlFor="admission-new-batch-name" className="block text-xs font-medium text-slate-700 mb-1">New batch name</label>
                    <NameInput id="admission-new-batch-name" kind="title"
                      autoFocus
                      value={newBatch.name}
                      onChange={e => setNewBatch({ ...newBatch, name: e.target.value })}
                      placeholder="e.g. Morning Batch A"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={saveNewBatch} className="ui-btn ui-btn-primary">
                      Save batch
                    </button>
                    <button type="button" onClick={() => { setNewBatch(null); setQuickError(''); }} className="ui-btn ui-btn-secondary">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {quickError && <p className="md:col-span-2 text-xs text-rose-600">{quickError}</p>}
            </div>
          </div>

          {/* Section 4: Fees, Scholarship Discount & Payment Deposit */}
          <div id="ssec-4" className="neon-card rounded-2xl border border-slate-200 bg-white p-5 scroll-mt-2">
            <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center justify-between">
              <span>4. Fee Structure & Admission Receipt</span>
              <span className="text-slate-500 font-normal">Currency: {profile.currencySymbol}</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div>
                <label htmlFor="admission-standard-tuition-fee" className="block text-xs font-medium text-slate-700 mb-1">Standard Tuition Fee</label>
                <div className="relative">
                  <input id="admission-standard-tuition-fee"
                    type="number"
                    value={formData.totalFees}
                    onChange={e => setFormData({ ...formData, totalFees: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admission-scholarship-concession" className="block text-xs font-medium text-slate-700 mb-1">Scholarship / Concession</label>
                <div className="relative">
                  <input id="admission-scholarship-concession"
                    type="number"
                    value={formData.discount}
                    onChange={e => setFormData({ ...formData, discount: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Net Payable Balance</label>
                <div className="px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900">
                  {profile.currencySymbol}{netPayable.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="mb-4 max-w-xs">
              <label htmlFor="admission-next-installment-due-date" className="block text-xs font-medium text-slate-700 mb-1">Next installment due date</label>
              <DateInput id="admission-next-installment-due-date" clearable
                value={formData.nextDueDate}
                onChange={e => setFormData({ ...formData, nextDueDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[11px] text-slate-400 mt-1">Optional. Used to show overdue fees and in reminders.</p>
            </div>

            {/* Initial Payment Toggle */}
            <div className="pt-3 border-t border-slate-200">
              <label className="flex items-center gap-2 cursor-pointer mb-3">
                <input
                  type="checkbox"
                  checked={formData.collectInitialPayment}
                  onChange={e => setFormData({ ...formData, collectInitialPayment: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                />
                <span className="text-xs font-medium text-slate-800">
                  Collect Initial Admission Deposit now & generate instant receipt
                </span>
              </label>

              {formData.collectInitialPayment && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white p-3 rounded-lg border border-slate-200">
                  <div>
                    <label htmlFor="admission-deposit-amount" className="block text-xs font-medium text-slate-600 mb-1">Deposit Amount</label>
                    <input id="admission-deposit-amount"
                      type="number"
                      value={formData.initialAmount}
                      onChange={e => setFormData({ ...formData, initialAmount: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="admission-payment-mode" className="block text-xs font-medium text-slate-600 mb-1">Payment Mode</label>
                    <Select id="admission-payment-mode"
                      value={formData.initialMethod}
                      onChange={e => setFormData({ ...formData, initialMethod: e.target.value as PaymentMethod })}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    >
                      <option value="UPI">UPI / GPay / PhonePe</option>
                      <option value="Cash">Cash (Front Desk)</option>
                      <option value="Bank Transfer">Bank Transfer / NEFT</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Card">Debit / Credit Card</option>
                    </Select>
                  </div>

                  <div>
                    <label htmlFor="admission-transaction-ref-cheque-no" className="block text-xs font-medium text-slate-600 mb-1">Transaction Ref / Cheque No</label>
                    <input id="admission-transaction-ref-cheque-no"
                      type="text"
                      placeholder="e.g. UPI/2026/88421"
                      value={formData.initialRef}
                      onChange={e => setFormData({ ...formData, initialRef: e.target.value })}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 5: Internal Academic Notes */}
          <div id="ssec-5" className="neon-card rounded-2xl border border-slate-200 bg-white p-5 scroll-mt-2">
            <label htmlFor="admission-internal-counselor-academic-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Internal Counselor / Academic Notes
            </label>
            <textarea id="admission-internal-counselor-academic-notes"
              rows={2}
              placeholder="e.g. Target IIT Bombay, scored 98% in 10th Maths, needs morning doubt clearance session."
              value={formData.notes}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {Object.keys(errors).length > 0 && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              <p className="font-semibold">The admission was not saved. Please fix:</p>
              <ul className="list-disc pl-5 mt-1 space-y-0.5">
                {Object.values(errors).map(message => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* The rules and regulations of the coaching go to the student and the parent by email */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={sendRules} onChange={e => setSendRules(e.target.checked)} className="mt-0.5 rounded border-slate-300 text-blue-600 w-4 h-4 shrink-0" />
              <span>
                <span className="text-xs font-medium text-slate-800">Email the rules and regulations of this coaching to the student and the parent</span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Both get the rules by email. At the first sign in the student and the parent read them on a page and agree before the app opens. (These are the rules for students and parents, not the rules of the teachers.)
                </span>
              </span>
            </label>
          </div>

          {/* Footer Actions */}
          <div className="sticky -bottom-5 sm:-bottom-6 -mx-5 sm:-mx-6 -mb-5 sm:-mb-6 px-5 sm:px-6 py-3 bg-white/90 backdrop-blur border-t border-slate-200 flex items-center justify-end gap-3">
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
              Complete Admission
            </button>
          </div>
        </form>
        </div>
      </div>
    </Dialog>
  );
};