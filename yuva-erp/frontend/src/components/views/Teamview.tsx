import { NameInput } from '../ui/NameInput';
import { Select, DateInput } from '../ui/Pickers';
import { PasswordInput } from '../ui/PasswordInput';
import { toLocalISODate, isMobile } from '../utils/helpers';
import { DialCodePicker } from '../ui/DialCodePicker';
import { RulesText } from './RulesView';
import { TeacherDetailsModal } from '../modals/TeacherDetailsModal';
import { MySalaryAccount } from '../ui/MySalaryAccount';
import { PayoutFields, emptyPayout, payoutError } from '../ui/Payout';
import { smallImage } from '../utils/smallImage';
import { countryForPostalCode } from '../utils/countries';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { request, updateOwnDetails, refreshNow, ApiError } from '../utils/api';
import { ChangeEmailForm } from '../auth/ChangeEmailForm';
import { useAuth, roleLabel, accountLabel } from '../../Context/AuthContext';
import type { AuthUser, UserRole } from '../../Context/AuthContext';
import { useInstitute } from '../../Context/InstituteContext';
import { Users, UserPlus, KeyRound, Trash2, X, Check, AlertCircle, CheckCircle2, Eye, EyeOff, Lock, Copy, RefreshCw, Clock, Layers, History, Plus, User, GraduationCap, FileText, ChevronDown } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { Dialog } from '../ui/Dialog';

// ---------- Helpers ----------

type Cell = boolean | string;

const PERMISSIONS: { label: string; admin: Cell; teacher: Cell; student: Cell }[] = [
  { label: 'Institute dashboard & analytics', admin: true, teacher: false, student: false },
  { label: 'Admissions & all student records', admin: true, teacher: false, student: false },
  { label: 'Daily attendance', admin: true, teacher: 'Own batches', student: false },
  { label: 'Exams & marks entry', admin: true, teacher: 'Own batches', student: false },
  { label: 'Fee collection & receipts', admin: true, teacher: false, student: 'View own' },
  { label: 'Batches & timetable management', admin: true, teacher: false, student: false },
  { label: 'Parent broadcasts', admin: true, teacher: false, student: false },
  { label: 'Teacher dashboard', admin: false, teacher: true, student: false },
  { label: 'Student portal (own data)', admin: false, teacher: false, student: true },
  { label: 'Institute settings, backup & restore', admin: true, teacher: false, student: false },
  { label: 'Team & Access (accounts, approvals)', admin: true, teacher: false, student: false }
];

// Random password that always has letters and a digit
const generatePassword = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const all = `${letters}23456789`;
  const pick = (chars: string) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return chars[arr[0] % chars.length];
  };
  let pw = pick(letters);
  for (let i = 0; i < 8; i++) pw += pick(all);
  pw += pick('23456789');
  return pw;
};

const formatDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const inputClass =
  'w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-shadow';

const ROLE_BADGE: Record<UserRole, string> = {
  super: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  admin: 'bg-blue-50 text-blue-700 border-blue-200',
  teacher: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  student: 'bg-amber-50 text-amber-700 border-amber-200'
};

const RoleBadge: React.FC<{ role: UserRole; parent?: boolean }> = ({ role, parent }) => (
  <span className={`text-[10px] font-semibold border px-1.5 py-0.5 rounded ${ROLE_BADGE[role]}`}>
    {parent ? 'Parent' : roleLabel(role)}
  </span>
);

// The frame of the "Add Teacher" window: a dark side panel (who is being added, the steps with a tick when done) and the form in cards on the right
const TeacherShell: React.FC<{
  name: string;
  date: string;
  steps: { id: string; label: string; done: boolean }[];
  onClose: () => void;
  children: React.ReactNode;
}> = ({ name, date, steps, onClose, children }) => {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const doneCount = steps.filter(x => x.done).length;
  return (
    <Dialog label="Add Teacher" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-sm">
      <div className="relative w-full max-w-5xl bg-slate-50 border border-slate-200 rounded-xl shadow-2xl flex flex-col md:flex-row max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-hidden text-slate-900">
        <aside className="md:w-64 shrink-0 p-5 md:p-6 side-tint text-slate-900 flex md:flex-col gap-4 items-center md:items-stretch">
          <div className="flex md:flex-col items-center md:items-start gap-3 min-w-0">
            <div className="w-12 h-12 md:w-16 md:h-16 rounded-xl bg-blue-500/15 text-blue-600 ring-1 ring-blue-500/30 flex items-center justify-center text-lg md:text-2xl font-bold shrink-0">
              {initials || <UserPlus className="w-6 h-6" />}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.18em] text-blue-600">New teacher</p>
              <p className="text-base font-bold leading-tight truncate">{name.trim() || 'Add Teacher'}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Registered {date}</p>
            </div>
          </div>
          <ol className="hidden md:block space-y-3 mt-2">
            {steps.map((st, i) => (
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
                {i < steps.length - 1 && (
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
              <span>{doneCount} / {steps.length}</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
            </div>
            <p className="text-[11px] text-slate-500 mt-3 leading-snug">The logins of a student and of a parent are made from the student (Dossier).</p>
          </div>
        </aside>
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          <div className="px-6 py-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-transparent shrink-0">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Add Teacher</h2>
              <p className="text-xs text-slate-500 mt-0.5">Create a login for a teacher with the details of the registration.</p>
            </div>
            <button onClick={onClose} aria-label="Close" className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="p-5 sm:p-6 overflow-y-auto overscroll-contain scroll-smooth">{children}</div>
        </div>
      </div>
    </Dialog>
  );
};

const SectionHead: React.FC<{ icon: React.ElementType; title: string; hint?: string; extra?: React.ReactNode }> = ({ icon: Icon, title, hint, extra }) => (
  <div className="flex items-center gap-3 pb-1">
    <span className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-600 flex items-center justify-center shrink-0">
      <Icon className="w-4.5 h-4.5" />
    </span>
    <div className="min-w-0">
      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">{title}{extra}</h3>
      {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
  </div>
);

const sectionClass = 'neon-card rounded-xl border border-slate-200 bg-white p-5 space-y-4 scroll-mt-2';

const Modal: React.FC<{ title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; wide?: boolean; aside?: React.ReactNode }> = ({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
  aside
}) => (
  <Dialog label={title} onEscape={onClose} className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
    <div className={`relative w-full ${wide ? 'max-w-2xl' : 'max-w-md'} bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-hidden text-slate-900`}>
      <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between bg-slate-50 shrink-0">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {aside && <div className="ml-auto mr-3 shrink-0">{aside}</div>}
        <button
          aria-label="Close"
          onClick={onClose}
          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      {/* the form scrolls inside the window: the heading stays on top, and the window is never taller than the screen */}
      <div className="p-6 overflow-y-auto overscroll-contain">{children}</div>
    </div>
  </Dialog>
);

// Checkbox list of batches (used for teacher assignment)
const BatchPicker: React.FC<{
  batches: { id: string; name: string; classroom: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
}> = ({ batches, selected, onChange }) => (
  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto">
    {batches.length === 0 && <div className="p-3 text-xs text-slate-400">No batches created yet.</div>}
    {batches.map(b => (
      <label key={b.id} className="flex items-center gap-2.5 p-2.5 cursor-pointer hover:bg-slate-50 text-xs">
        <input
          type="checkbox"
          checked={selected.includes(b.id)}
          onChange={e => onChange(e.target.checked ? [...selected, b.id] : selected.filter(id => id !== b.id))}
          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
        />
        <span className="font-medium text-slate-800">{b.name}</span>
        <span className="text-slate-400">· {b.classroom}</span>
      </label>
    ))}
  </div>
);

type Credentials = { name: string; email: string; password: string; heading: string };

// ---------- Component ----------

// A student, a parent and a teacher change only the mobile number here (and the email and the password below): the name and the subject
// are set by the principal. The principal gets an email when one of them changes. The principal can also change the own name.
const MyDetails: React.FC<{ onDone: (type: 'success' | 'error', text: string) => void }> = ({ onDone }) => {
  const { user } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const canName = user.role === 'admin' || user.role === 'super'; // only the principal changes the own name

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await updateOwnDetails({
        ...(canName ? { name: name.trim() } : {}),
        phone: phone.trim()
      });
      await refreshNow(true);
      onDone('success', 'Your details were saved.');
    } catch (err) {
      onDone('error', err instanceof ApiError ? err.message : 'Could not save your details.');
    } finally {
      setBusy(false);
    }
  };

  const cls = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-slate-500';
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <form onSubmit={save}>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">My details</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {canName && (
          <div>
            <label htmlFor="team-name" className="block text-xs font-medium text-slate-700 mb-1">Name</label>
            <NameInput id="team-name" value={name} onChange={e => setName(e.target.value)} className={cls} />
          </div>
        )}
        <div>
          <label htmlFor="team-mobile-number" className="block text-xs font-medium text-slate-700 mb-1">Mobile number</label>
          <input id="team-mobile-number" value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" className={cls} />
        </div>
      </div>
      {!canName && (
        <p className="text-[11px] text-slate-500 mt-3">
          You can change your mobile number, your email and your password. Your name{user.role === 'teacher' ? ' and subject are' : ' is'} set by the principal. The principal gets an email when you change one of them.
        </p>
      )}
      <div className="pt-4 flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className="ui-btn ui-btn-primary"
        >
          {busy ? 'Saving...' : 'Save my details'}
        </button>
      </div>
      </form>
      {/* (outside the form above: a form cannot hold another form) */}
      <details className="mt-4 border-t border-slate-100 pt-3">
        <summary className="text-xs font-semibold text-slate-600 cursor-pointer">Change the email I sign in with</summary>
        <div className="mt-3 max-w-sm">
          <ChangeEmailForm onDone={msg => onDone('success', msg)} />
        </div>
      </details>
    </div>
  );
};

// addTeacherSignal: each time it grows, the Add Teacher window opens for a new teacher (from the Dashboard / top bar). handledSignal keeps the last press that was answered.
export const TeamView: React.FC<{ addTeacherSignal?: number; handledSignal?: React.MutableRefObject<number>; onAddClosed?: () => void }> = ({ addTeacherSignal = 0, handledSignal, onAddClosed }) => {
  const {
    user,
    users,
    isAdmin,
    addUser,
    approveUser,
    rejectUser,
    setUserBatches,
    removeUser,
    resetUserPassword,
    changeOwnPassword
  } = useAuth();
  const { students, batches } = useInstitute();

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add account
  const [showAdd, setShowAdd] = useState(false);
  // the window was opened by an Add Teacher button of another page (Dashboard, top bar): closing it without adding goes back to that page
  const openedFromOutside = useRef(false);
  const closeAdd = () => {
    setShowAdd(false);
    if (openedFromOutside.current) {
      openedFromOutside.current = false;
      onAddClosed?.();
    }
  };
  const [aRole, setARole] = useState<UserRole | 'parent'>('teacher');
  const [aName, setAName] = useState('');
  const [aEmail, setAEmail] = useState('');
  const [aPhone, setAPhone] = useState('');
  const [aSubject, setASubject] = useState('');
  const [aStudentId, setAStudentId] = useState('');
  const [aBatchIds, setABatchIds] = useState<string[]>([]);
  const [aPassword, setAPassword] = useState('');
  // the registration form of a teacher: personal data, qualification, agreement
  const emptyDetails = () => ({
    country: 'India', idImage: '', firstName: '', middleName: '', lastName: '', guardianName: '', alternatePhone: '', addressLine: '', district: '', state: '', pin: '', dateOfBirth: '',
    workHistory: '',
    payType: 'monthly', payAmount: '', payNotes: ''
  });
  const [aDetails, setADetails] = useState(emptyDetails);
  const [aPayout, setAPayout] = useState(emptyPayout); // where the salary of the new teacher is sent
  const [aDegrees, setADegrees] = useState<string[]>(['']); // the highest degree, and the other degrees (the + button adds one)
  const [detailsOf, setDetailsOf] = useState<AuthUser | null>(null); // the registration details of a teacher
  const [idError, setIdError] = useState(''); // the photo of the ID could not be used
  const [showRules, setShowRules] = useState(false); // the rules and regulations are read in a window
  const [aAgree, setAAgree] = useState(false); // the teacher agrees to the rules and regulations of the coaching
  const setD = (key: keyof ReturnType<typeof emptyDetails>, value: string) => setADetails(prev => ({ ...prev, [key]: value }));
  // the postal code can show the country: a PIN code of India (6 digits) chooses India and its +91, a code of Canada, the UK, Japan or a ZIP+4 of the USA its own country
  const postalSeq = useRef(0);
  const placeFilled = useRef(false); // the district and the state were filled by the code (not written by the person)
  const postalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [postalNote, setPostalNote] = useState('');
  const setPostal = (code: string) => {
    const country = countryForPostalCode(code, aDetails.country) ?? aDetails.country;
    // a place that came from the old code goes away with it (what the person wrote himself stays)
    const clearPlace = placeFilled.current;
    if (clearPlace) placeFilled.current = false;
    setADetails(prev => ({ ...prev, pin: code, country, ...(clearPlace ? { district: '', state: '' } : {}) }));
    // and the district (city) and the state follow the code: they are filled when the code is complete (the person can still change them)
    const seq = ++postalSeq.current;
    if (postalTimer.current) clearTimeout(postalTimer.current);
    setPostalNote('');
    const complete = country === 'India' ? /^\d{6}$/.test(code) : code.replace(/[\s-]/g, '').length >= 4;
    if (!complete) return;
    postalTimer.current = setTimeout(() => {
      request<{ district: string; state: string; city?: string }>('GET', `/postal/${encodeURIComponent(country)}/${encodeURIComponent(code)}`)
        .then(place => {
          if (seq !== postalSeq.current) return; // a newer code was written meanwhile
          // the town and the district: "Bijainagar, Ajmer"
          const where = place.city && place.city.toLowerCase() !== place.district.toLowerCase() ? `${place.city}, ${place.district}` : place.district;
          placeFilled.current = true;
          setADetails(prev => ({ ...prev, district: where || prev.district, state: place.state || prev.state }));
          setPostalNote(`City, district and state were filled from this ${country === 'India' ? 'PIN' : 'postal'} code. You can change them.`);
        })
        .catch(() => {
          if (seq === postalSeq.current) setPostalNote('The place of this code was not found. Please write the district and the state.'); // (or the server is old: it must be restarted)
        });
    }, 450);
  };
  const [aShowPw, setAShowPw] = useState(true);
  const [aError, setAError] = useState('');
  const [aBusy, setABusy] = useState(false);

  // Approve teacher / edit batches
  const [approveTarget, setApproveTarget] = useState<AuthUser | null>(null);
  const [batchTarget, setBatchTarget] = useState<AuthUser | null>(null);
  const [batchSel, setBatchSel] = useState<string[]>([]);

  // Reset password / remove
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<AuthUser | null>(null);

  // Credentials shown once after add / reset
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [copied, setCopied] = useState(false);

  // Change own password
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confPw, setConfPw] = useState('');
  const [ownMsg, setOwnMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [ownBusy, setOwnBusy] = useState(false);

  // Activity log kept by the server (principal only)
  type Activity = { at: string; name: string | null; action: string; detail: string };
  const [activity, setActivity] = useState<Activity[]>([]);
  const [activityError, setActivityError] = useState('');

  const loadActivity = useCallback(async () => {
    try {
      const res = await request<{ entries: Activity[] }>('GET', '/audit?limit=100');
      setActivity(res.entries);
      setActivityError('');
    } catch (err) {
      setActivityError(err instanceof Error ? err.message : 'Could not load the activity log.');
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void loadActivity();
  }, [isAdmin, loadActivity]);

  const pending = users.filter(u => u.status === 'pending');
  const [memberQuery, setMemberQuery] = useState('');
  const mq = memberQuery.trim().toLowerCase();
  // the own account first, then the newest account first (the server sends them oldest first)
  const allMembers = [...users.filter(u => u.status !== 'pending')].reverse().sort((a, b) => Number(b.id === user?.id) - Number(a.id === user?.id));
  const members = allMembers.filter(u => !mq || `${u.name} ${u.email} ${u.phone ?? ''}`.toLowerCase().includes(mq));
  const studentsWithoutAccount = students.filter(s => !users.some(u => u.studentId === s.id && !u.isParent));
  const studentsWithoutParent = students.filter(s => !users.some(u => u.studentId === s.id && u.isParent));
  const batchName = (id: string) => batches.find(b => b.id === id)?.name || 'Batch';

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  // ----- Add account -----
  const openAdd = () => {
    openedFromOutside.current = false;
    setARole('teacher');
    setAName('');
    setAEmail('');
    setAPhone('');
    setASubject('');
    setAStudentId('');
    setABatchIds([]);
    setAPayout(emptyPayout());
    setADetails(emptyDetails());
    setADegrees(['']);
    setAAgree(false);
    setAPassword(generatePassword());
    setAShowPw(true);
    setAError('');
    setShowAdd(true);
  };

  useEffect(() => {
    // the form opens only for a NEW press of an Add Teacher button; opening the page from the menu never opens it (an old press is already answered)
    if (addTeacherSignal > (handledSignal?.current ?? 0) && isAdmin) {
      if (handledSignal) handledSignal.current = addTeacherSignal;
      openAdd();
      openedFromOutside.current = true;
      setARole('teacher');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addTeacherSignal]);

  const handlePickStudent = (id: string) => {
    setAStudentId(id);
    const s = students.find(item => item.id === id);
    if (!s) return;
    if (aRole === 'parent') {
      // a parent login: the name and number of the parent, the child's data is what it shows
      setAName(s.parentName || `Parent of ${s.name}`);
      setAEmail(s.parentEmail || '');
      setAPhone(s.parentPhone || '');
    } else {
      setAName(s.name);
      setAEmail(s.email || '');
      setAPhone(s.phone || '');
    }
  };

  const fullName = [aDetails.firstName, aDetails.middleName, aDetails.lastName].map(x => x.trim()).filter(Boolean).join(' ');
  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aBusy) return;
    setAError('');
    if (!aDetails.firstName.trim() || !aDetails.lastName.trim()) {
      setAError('Please write the first name and the last name of the teacher.');
      return;
    }
    if (aPhone && (aPhone.replace(/\D/g, '').length !== 10 || !isMobile(aPhone))) {
      setAError('The primary contact number must have exactly 10 digits.');
      return;
    }
    if (aDetails.alternatePhone && (aDetails.alternatePhone.length !== 10 || !isMobile(aDetails.alternatePhone))) {
      setAError('The alternate contact number must have exactly 10 digits.');
      return;
    }
    if (!aAgree) {
      setAError('The teacher must agree to the terms and conditions of the coaching (tick the box at the bottom).');
      return;
    }
    const wrongAccount = aRole === 'teacher' ? payoutError(aPayout) : '';
    if (wrongAccount) {
      setAError(wrongAccount);
      return;
    }
    setABusy(true);
    try {
      const result = await addUser({
        name: fullName,
        email: aEmail,
        password: aPassword,
        role: aRole === 'parent' ? 'student' : aRole,
        phone: aPhone.replace(/\D/g, ''),
        subject: aSubject,
        batchIds: aBatchIds,
        studentId: aRole === 'student' || aRole === 'parent' ? aStudentId : undefined,
        isParent: aRole === 'parent' ? true : undefined,
        details: aRole === 'teacher' ? {
          firstName: aDetails.firstName.trim(),
          middleName: aDetails.middleName.trim(),
          lastName: aDetails.lastName.trim(),
          country: aDetails.country,
          guardianName: aDetails.guardianName,
          alternatePhone: aDetails.alternatePhone,
          address: { line: aDetails.addressLine, district: aDetails.district, state: aDetails.state, pin: aDetails.pin },
          dateOfBirth: aDetails.dateOfBirth,
          idImage: aDetails.idImage,
          qualifications: aDegrees.map(d => d.trim()).filter(Boolean),
          termsAccepted: aAgree,
          workHistory: aDetails.workHistory,
          payType: aDetails.payType,
          payAmount: aDetails.payAmount,
          payNotes: aDetails.payNotes,
        } : undefined,
        payout: aRole === 'teacher' ? { ...aPayout } : undefined
      });
      if (!result.ok) {
        setAError(result.error);
        return;
      }
      setShowAdd(false);
      openedFromOutside.current = false;
      setCopied(false);
      setCredentials({
        name: fullName,
        email: aEmail.trim().toLowerCase(),
        password: aPassword,
        heading: 'Account created'
      });
    } finally {
      setABusy(false);
    }
  };

  // ----- Pending teacher requests -----
  const openApprove = (target: AuthUser) => {
    setApproveTarget(target);
    setBatchSel(target.batchIds || []);
  };

  const handleApprove = async () => {
    if (!approveTarget) return;
    const result = await approveUser(approveTarget.id, batchSel);
    if (result.ok) showNotice('success', `${approveTarget.name} approved. They can sign in now.`);
    else showNotice('error', result.error);
    setApproveTarget(null);
  };

  const handleReject = async (target: AuthUser) => {
    const result = await rejectUser(target.id);
    if (result.ok) showNotice('success', `Request from ${target.name} was rejected.`);
    else showNotice('error', result.error);
  };

  // ----- Edit teacher batches -----
  const openBatches = (target: AuthUser) => {
    setBatchTarget(target);
    setBatchSel(target.batchIds || []);
  };

  const handleSaveBatches = async () => {
    if (!batchTarget) return;
    const result = await setUserBatches(batchTarget.id, batchSel);
    if (result.ok) showNotice('success', `Batches updated for ${batchTarget.name}.`);
    else showNotice('error', result.error);
    setBatchTarget(null);
  };

  // ----- Reset password / remove / role -----
  const openReset = (target: AuthUser) => {
    setResetTarget(target);
    setResetPassword(generatePassword());
    setResetError('');
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetBusy) return;
    setResetError('');
    setResetBusy(true);
    try {
      const result = await resetUserPassword(resetTarget.id, resetPassword);
      if (!result.ok) {
        setResetError(result.error);
        return;
      }
      setCopied(false);
      setCredentials({
        name: resetTarget.name,
        email: resetTarget.email,
        password: resetPassword,
        heading: 'Password reset'
      });
      setResetTarget(null);
    } finally {
      setResetBusy(false);
    }
  };

  const handleRemove = async () => {
    if (!removeTarget) return;
    const result = await removeUser(removeTarget.id);
    if (result.ok) showNotice('success', `${removeTarget.name} has been removed.`);
    else showNotice('error', result.error);
    setRemoveTarget(null);
  };

  const handleCopyCredentials = async () => {
    if (!credentials) return;
    const text = `BatchSetu login\nEmail: ${credentials.email}\nPassword: ${credentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  // ----- Own password -----
  const handleChangeOwn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ownBusy) return;
    setOwnMsg(null);

    if (!curPw || !newPw) {
      setOwnMsg({ type: 'error', text: 'Please fill in all password fields.' });
      return;
    }
    if (newPw !== confPw) {
      setOwnMsg({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }

    setOwnBusy(true);
    try {
      const result = await changeOwnPassword(curPw, newPw);
      if (result.ok) {
        setOwnMsg({ type: 'success', text: 'Your password has been updated.' });
        setCurPw('');
        setNewPw('');
        setConfPw('');
      } else {
        setOwnMsg({ type: 'error', text: result.error });
      }
    } finally {
      setOwnBusy(false);
    }
  };

  const renderCell = (value: Cell) =>
    typeof value === 'string' ? (
      <span className="text-[10px] font-medium text-blue-700">{value}</span>
    ) : value ? (
      <Check className="w-4 h-4 text-emerald-600 mx-auto" />
    ) : (
      <X className="w-4 h-4 text-slate-300 mx-auto" />
    );

  return (
    <div className="space-y-6">
      <PageHeader title={isAdmin ? 'Team & Access' : 'My Account'} subtitle={isAdmin ? 'Create accounts, approve teacher requests, assign batches and control who can sign in.' : 'Your role and permissions, and your password.'}>
        {isAdmin && (
          <button
            onClick={openAdd}
            className="ui-btn ui-btn-primary"
          >
            <UserPlus className="w-4 h-4" />
            Add Teacher
          </button>
        )}
      </PageHeader>

      {notice && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* a student changes only the password here: the mobile number and the email of a student are the principal's */}
      {!(user?.role === 'student' && !user?.isParent) && <MyDetails onDone={(type, text) => setNotice({ type, text })} />}

      {user?.role === 'teacher' && <MySalaryAccount onDone={(type, text) => setNotice({ type, text })} />}

      {/* Password requests (admin only): the requests of the teachers and the students who forgot a password. The principal's own request is not listed: the principal is signed in and changes the password in the box below. */}
      {isAdmin && members.some(u => u.resetRequestedAt && u.id !== user?.id) && (
        <div className="bg-white rounded-xl border border-blue-200 overflow-hidden">
          <div className="p-4 border-b border-blue-200 bg-blue-50 text-sm font-semibold text-blue-900">
            Forgot-password requests ({members.filter(u => u.resetRequestedAt && u.id !== user?.id).length})
          </div>
          <ul className="divide-y divide-slate-100">
            {members
              .filter(u => u.resetRequestedAt && u.id !== user?.id)
              .map(u => (
                <li key={u.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{u.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {u.email} · {accountLabel(u)} · asked on {new Date(u.resetRequestedAt!).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <button
                    onClick={() => openReset(u)}
                    className="ui-btn ui-btn-primary shrink-0"
                  >
                    Set new password
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* Pending requests (admin only) */}
      {isAdmin && pending.length > 0 && (
        <div className="bg-white rounded-xl border border-amber-200 overflow-hidden">
          <div className="p-4 border-b border-amber-200 flex items-center gap-2 bg-amber-50">
            <Clock className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-amber-900">Pending Requests ({pending.length})</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {pending.map(req => (
              <div key={req.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 font-bold flex items-center justify-center shrink-0">
                    {req.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 flex items-center gap-2">
                      <span className="truncate">{req.name}</span>
                      <RoleBadge role={req.role} />
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {req.email} · {req.phone || 'no phone'}
                      {req.subject ? ` · ${req.subject}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-400">Requested on {formatDate(req.createdAt)}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => openApprove(req)}
                    className="ui-btn ui-btn-primary"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    onClick={() => handleReject(req)}
                    className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Accounts (admin only) */}
      {isAdmin && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap justify-between items-center gap-2 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">All Accounts ({allMembers.length})</h3>
            </div>
            <input aria-label="Search name or email..."
              value={memberQuery}
              onChange={e => setMemberQuery(e.target.value)}
              placeholder="Search name or email..."
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-44 sm:w-56"
            />
            <span className="text-xs text-slate-500">
              {members.filter(u => u.role === 'admin').length} Principal ·{' '}
              {members.filter(u => u.role === 'teacher').length} Teachers ·{' '}
              {members.filter(u => u.role === 'student' && !u.isParent).length} Students ·{' '}
              {members.filter(u => u.isParent).length} Parents
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase">
                <tr>
                  <th className="p-3.5">Member</th>
                  <th className="p-3.5">Role</th>
                  <th className="p-3.5">Details</th>
                  <th className="p-3.5">Added On</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map(member => {
                  const isMe = member.id === user?.id;
                  const linkedStudent = students.find(s => s.id === member.studentId);
                  return (
                    <tr key={member.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="p-3.5">
                        <div className="flex items-center gap-3">
                          <span className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center shrink-0">
                            {member.name.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <span className="truncate">{member.name}</span>
                              {isMe && (
                                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{member.email}</div>
                          </div>
                        </div>
                      </td>

                      <td className="p-3.5">
                        <RoleBadge role={member.role} parent={member.isParent} />
                      </td>

                      <td className="p-3.5 text-slate-600">
                        {member.role === 'teacher' && (
                          <div>
                            <div className="text-slate-700">{member.subject || 'Teacher'}</div>
                            <div className="text-[11px] text-slate-400">
                              {(member.batchIds || []).length === 0
                                ? 'No batches assigned'
                                : (member.batchIds || []).map(batchName).join(', ')}
                            </div>
                          </div>
                        )}
                        {member.role === 'student' && (
                          <div>
                            <div className="font-mono text-slate-700">{linkedStudent?.rollNo || 'Record missing'}</div>
                            <div className="text-[11px] text-slate-400">{linkedStudent?.grade || ''}</div>
                          </div>
                        )}
                        {member.role === 'admin' && <span className="text-slate-300">—</span>}
                      </td>

                      <td className="p-3.5 text-slate-500">{formatDate(member.createdAt)}</td>

                      <td className="p-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {member.role === 'teacher' && (
                            <button
                              onClick={() => setDetailsOf(member)}
                              className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
                            >
                              Details
                            </button>
                          )}
                          {member.role === 'teacher' && (
                            <button
                              onClick={() => openBatches(member)}
                              className="px-2.5 py-1 text-[11px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md transition-colors flex items-center gap-1"
                            >
                              <Layers className="w-3 h-3" />
                              Batches
                            </button>
                          )}
                          <button
                            onClick={() => openReset(member)}
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors flex items-center gap-1"
                          >
                            <KeyRound className="w-3 h-3" />
                            Reset Password
                          </button>
                          {!isMe && (
                            <button
                              onClick={() => setRemoveTarget(member)}
                              className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-md transition-colors"
                              title="Remove account"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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

      {/* Activity log (principal only) */}
      {isAdmin && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/50">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">Recent Activity</h3>
            </div>
            <button
              onClick={() => void loadActivity()}
              className="text-xs font-medium text-blue-600 hover:text-blue-800 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
          {activityError ? (
            <div className="p-4 text-xs text-rose-700">{activityError}</div>
          ) : activity.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No activity yet.</div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {activity.map((entry, i) => (
                <div key={`${entry.at}-${i}`} className="px-4 py-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs">
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {new Date(entry.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="font-semibold text-slate-800">{entry.name || 'Unknown'}</span>
                  <span className="text-[10px] font-semibold uppercase text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                    {entry.action.replace(/-/g, ' ')}
                  </span>
                  {entry.detail && <span className="text-slate-500 truncate">{entry.detail}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Change own password */}
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-2 flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-600" />
            Change My Password
          </h3>

          <div className="mt-3 mb-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-blue-600 text-white text-sm font-bold flex items-center justify-center">
              {(user?.name || 'U').slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">{user?.name}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {user?.email} · {accountLabel(user)}
              </div>
            </div>
          </div>

          <form onSubmit={handleChangeOwn} className="space-y-3">
            {ownMsg && (
              <div
                className={`p-2.5 rounded-lg text-xs flex items-center gap-2 border ${
                  ownMsg.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {ownMsg.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{ownMsg.text}</span>
              </div>
            )}

            {[
              { label: 'Current Password', value: curPw, set: setCurPw, auto: 'current-password' },
              { label: 'New Password', value: newPw, set: setNewPw, auto: 'new-password' },
              { label: 'Confirm New Password', value: confPw, set: setConfPw, auto: 'new-password' }
            ].map((f, i) => (
              <div key={f.label}>
                <label htmlFor={`own-password-${i}`} className="block text-xs font-medium text-slate-700 mb-1">{f.label}</label>
                {/* each box has its own eye button inside it: show or hide what is typed */}
                <PasswordInput
                  id={`own-password-${i}`}
                  autoComplete={f.auto}
                  value={f.value}
                  onChange={e => f.set(e.target.value)}
                  className={inputClass}
                />
              </div>
            ))}

            <div className="flex items-center justify-end pt-1">
              <button
                type="submit"
                disabled={ownBusy}
                className="ui-btn ui-btn-primary"
              >
                <Check className="w-4 h-4" />
                {ownBusy ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>

        {/* Role permissions: only the principal sees it (a teacher or a student was added by the principal) */}
        {isAdmin && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/50">
              <h3 className="text-sm font-semibold text-slate-900">What each role can do</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-600 font-semibold uppercase">
                  <tr>
                    <th className="p-3">Feature</th>
                    <th className="p-3 text-center">Principal</th>
                    <th className="p-3 text-center">Teacher</th>
                    <th className="p-3 text-center">Student</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {PERMISSIONS.map(p => (
                    <tr key={p.label}>
                      <td className="p-3 text-slate-700">{p.label}</td>
                      <td className="p-3 text-center">{renderCell(p.admin)}</td>
                      <td className="p-3 text-center">{renderCell(p.teacher)}</td>
                      <td className="p-3 text-center">{renderCell(p.student)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add account modal */}
      {showAdd && (
        <TeacherShell
          name={[aDetails.firstName, aDetails.middleName, aDetails.lastName].filter(Boolean).join(' ')}
          date={formatDate(toLocalISODate())}
          steps={(() => {
            const personal = !!(aDetails.firstName && aDetails.lastName && aPhone.length === 10 && aEmail);
            const work = !!((aDegrees[0] ?? '').trim() && aSubject.trim());
            return [
              { id: 'tsec-personal', label: 'Personal & contact', done: personal },
              { id: 'tsec-work', label: 'Qualifications & batches', done: work },
              { id: 'tsec-terms', label: 'Agreement & terms', done: aAgree },
              // the password is made by the form itself: the tick comes after the three steps the principal fills
              { id: 'tsec-login', label: 'Login', done: personal && work && aAgree && !!aPassword }
            ];
          })()}
          onClose={closeAdd}
        >
          <form onSubmit={handleAdd} className="space-y-5">
            {aError && (
              <div className="p-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{aError}</span>
              </div>
            )}

            <section id="tsec-personal" className={sectionClass}>
            <SectionHead icon={User} title="Personal & contact" hint="Name, phone, email and the address of the teacher" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="team-first-name" className="block text-xs font-medium text-slate-700 mb-1">First Name</label>
                <NameInput id="team-first-name" type="text" value={aDetails.firstName} onChange={e => setD('firstName', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="team-middle-name-optional" className="block text-xs font-medium text-slate-700 mb-1">Middle Name <span className="text-slate-400 font-normal">(optional)</span></label>
                <NameInput id="team-middle-name-optional" type="text" value={aDetails.middleName} onChange={e => setD('middleName', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="team-last-name" className="block text-xs font-medium text-slate-700 mb-1">Last Name</label>
                <NameInput id="team-last-name" type="text" value={aDetails.lastName} onChange={e => setD('lastName', e.target.value)} className={inputClass} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="team-guardian-family-name-optional" className="block text-xs font-medium text-slate-700 mb-1">Guardian / Family Name <span className="text-slate-400 font-normal">(optional)</span></label>
                <NameInput id="team-guardian-family-name-optional" type="text" value={aDetails.guardianName} onChange={e => setD('guardianName', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="team-date-of-birth" className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                <DateInput id="team-date-of-birth" value={aDetails.dateOfBirth} onChange={e => setD('dateOfBirth', e.target.value)} max={toLocalISODate()} className={`${inputClass} bg-white`} />
              </div>
              <div>
                <label htmlFor="team-primary-contact-number" className="block text-xs font-medium text-slate-700 mb-1">Primary Contact Number</label>
                <div className="flex">
                  <DialCodePicker country={aDetails.country} onChange={c => setD('country', c)} />
                  <input id="team-primary-contact-number" type="tel" inputMode="numeric" maxLength={10} value={aPhone} onChange={e => setAPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10 digits" className={`${inputClass} rounded-l-none font-mono`} />
                </div>
              </div>
              <div>
                <label htmlFor="team-alternate-contact-number" className="block text-xs font-medium text-slate-700 mb-1">Alternate Contact Number</label>
                <div className="flex">
                  <DialCodePicker country={aDetails.country} onChange={c => setD('country', c)} />
                  <input id="team-alternate-contact-number" type="tel" inputMode="numeric" maxLength={10} value={aDetails.alternatePhone} onChange={e => setD('alternatePhone', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10 digits" className={`${inputClass} rounded-l-none font-mono`} />
                </div>
              </div>
              <div>
                <label htmlFor="team-email-address" className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                <input id="team-email-address" type="email" value={aEmail} onChange={e => setAEmail(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{aDetails.country === 'India' ? 'Government ID (Aadhaar card photo)' : 'Government ID (passport or national ID photo)'}</label>
                {(() => {
                  const numberDone = true; // (only the photo is uploaded: there is no number to write)
                  return (
                  <div>
                    {aDetails.idImage ? (
                      <div className="flex items-center gap-3">
                        <img src={aDetails.idImage} alt="Photo of the ID" className="h-16 w-auto rounded-md border border-slate-300 bg-white" />
                        <button type="button" onClick={() => { setD('idImage', ''); setIdError(''); }} className="text-xs text-rose-600 hover:underline">
                          Remove the photo
                        </button>
                      </div>
                    ) : (
                      <label
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors ${
                          numberDone ? 'text-blue-700 border-blue-300 hover:bg-blue-50 cursor-pointer' : 'text-slate-400 border-slate-300 bg-slate-50 cursor-not-allowed'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Upload the photo of the ID
                        <input
                          type="file"
                          accept="image/*"
                          disabled={!numberDone}
                          className="sr-only"
                          onChange={async e => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            setIdError('');
                            try {
                              setD('idImage', await smallImage(file));
                            } catch (err) {
                              setIdError(err instanceof Error ? err.message : 'The picture could not be used.');
                            }
                          }}
                        />
                      </label>
                    )}
                    {idError && <p className="text-[11px] text-rose-600 mt-1">{idError}</p>}
                  </div>
                  );
                })()}
              </div>
            </div>
            <div>
              <label htmlFor="team-residential-address" className="block text-xs font-medium text-slate-700 mb-1">Residential Address</label>
              <input id="team-residential-address" type="text" value={aDetails.addressLine} onChange={e => setD('addressLine', e.target.value)} placeholder="House, street, area" className={inputClass} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="team-district-city" className="block text-xs font-medium text-slate-700 mb-1">District / City</label>
                <NameInput id="team-district-city" value={aDetails.district} onChange={e => { placeFilled.current = false; setD('district', e.target.value); }} className={inputClass} />
              </div>
              <div>
                <label htmlFor="team-state-region" className="block text-xs font-medium text-slate-700 mb-1">State / Region</label>
                <NameInput id="team-state-region" value={aDetails.state} onChange={e => { placeFilled.current = false; setD('state', e.target.value); }} className={inputClass} />
              </div>
              <div>
                <label htmlFor="team-pin" className="block text-xs font-medium text-slate-700 mb-1">{aDetails.country === 'India' ? 'PIN Code' : 'Postal / ZIP Code'}</label>
                {aDetails.country === 'India' ? (
                  <input id="team-pin" type="text" inputMode="numeric" maxLength={6} value={aDetails.pin} onChange={e => setPostal(e.target.value.replace(/\D/g, ''))} placeholder="6 digits" className={`${inputClass} font-mono`} />
                ) : (
                  <input id="team-pin" type="text" maxLength={10} value={aDetails.pin} onChange={e => setPostal(e.target.value.replace(/[^A-Za-z0-9 -]/g, ''))} placeholder="3 to 10 characters" className={`${inputClass} font-mono`} />
                )}
                {postalNote && <p className={`text-[11px] mt-1 ${postalNote.startsWith('The place') ? 'text-amber-600' : 'text-emerald-600'}`}>{postalNote}</p>}
              </div>
            </div>
            </section>
            <section id="tsec-work" className={sectionClass}>
            <div className="flex items-center gap-2">
              <SectionHead icon={GraduationCap} title="Qualifications & teaching" hint="Degrees, subject, work history and the batches" extra={null} />
              <button
                type="button"
                onClick={() => setADegrees(prev => (prev.length < 8 ? [...prev, ''] : prev))}
                disabled={aDegrees.length >= 8}
                title="Add another degree"
                aria-label="Add another degree"
                className="ml-auto w-7 h-7 shrink-0 flex items-center justify-center text-blue-600 border border-blue-400 hover:bg-blue-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-full transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="team-highest-degree-qualification" className="block text-xs font-medium text-slate-700 mb-1">Highest Degree / Qualification</label>
                  <input id="team-highest-degree-qualification" type="text" value={aDegrees[0] ?? ''} onChange={e => setADegrees(prev => prev.map((d, i) => (i === 0 ? e.target.value : d)))} placeholder="e.g. B.Sc, M.Sc, B.Ed, M.Tech" className={inputClass} />
                </div>
                <div>
                  <label htmlFor="team-subject-course-joining-for" className="block text-xs font-medium text-slate-700 mb-1">Subject / Course Joining For</label>
                  <input id="team-subject-course-joining-for" type="text" value={aSubject} onChange={e => setASubject(e.target.value)} placeholder="e.g. Mathematics, Physics" className={inputClass} />
                </div>
                {aDegrees.slice(1).map((degree, k) => (
                  <div key={k} className="sm:col-span-2">
                    <label htmlFor={`team-degree-${k}`} className="block text-xs font-medium text-slate-700 mb-1">Other Degree / Qualification {k + 2}</label>
                    <div className="flex gap-2">
                      <input id={`team-degree-${k}`} type="text" value={degree} onChange={e => setADegrees(prev => prev.map((d, i) => (i === k + 1 ? e.target.value : d)))} placeholder="e.g. B.Ed, Diploma, Ph.D" className={inputClass} />
                      <button
                        type="button"
                        onClick={() => setADegrees(prev => prev.filter((_, i) => i !== k + 1))}
                        title="Remove this degree"
                        aria-label="Remove this degree"
                        className="shrink-0 w-10 flex items-center justify-center text-rose-600 border border-rose-300 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
            <div>
                  <label htmlFor="team-previous-work-history" className="block text-xs font-medium text-slate-700 mb-1">Previous Work History</label>
                  <textarea id="team-previous-work-history" rows={3} value={aDetails.workHistory} onChange={e => setD('workHistory', e.target.value)} placeholder="Where the teacher worked before, and for how long" className={inputClass} />
            </div>
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1">Assign Batches</span>
              <BatchPicker batches={batches} selected={aBatchIds} onChange={setABatchIds} />
            </div>
            </section>
            <section id="tsec-terms" className={sectionClass}>
            <SectionHead icon={FileText} title="Agreement & management terms" hint="Pay, notes and the rules the teacher agrees to" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="team-remuneration-honorarium" className="block text-xs font-medium text-slate-700 mb-1">Remuneration / Honorarium</label>
                  <Select id="team-remuneration-honorarium" value={aDetails.payType} onChange={e => setD('payType', e.target.value)} className={`${inputClass} bg-white`}>
                    <option value="monthly">Monthly salary</option>
                    <option value="per_lecture">Per lecture</option>
                    <option value="per_hour">Per hour</option>
                    <option value="honorarium">Honorarium</option>
                  </Select>
                </div>
                <div>
                  <label htmlFor="team-amount" className="block text-xs font-medium text-slate-700 mb-1">Amount</label>
                  <input id="team-amount" type="number" min={0} step="any" value={aDetails.payAmount} onChange={e => setD('payAmount', e.target.value)} placeholder="Agreed amount" className={inputClass} />
                </div>
            </div>
            <div>
                  <label htmlFor="team-other-terms-amp-notes" className="block text-xs font-medium text-slate-700 mb-1">Other Terms &amp; Notes</label>
                  <textarea id="team-other-terms-amp-notes" rows={3} value={aDetails.payNotes} onChange={e => setD('payNotes', e.target.value)} placeholder="Write anything else that was agreed with the teacher: the payment date and how the payment is made, working hours, leave rules, notice period..." className={inputClass} />
            </div>
            <div className="rounded-lg border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-semibold text-slate-900">Salary account (UPI / bank)</p>
              <p className="text-[11px] text-slate-500">Where the salary is sent. Optional: the teacher can also add it later in My Account.</p>
              <PayoutFields id="team-payout" value={aPayout} onChange={setAPayout} />
            </div>
            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
              <input type="checkbox" checked={aAgree} onChange={e => setAAgree(e.target.checked)} className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4 shrink-0" />
              <span className="text-xs text-slate-700">
                <button type="button" onClick={e => { e.preventDefault(); setShowRules(true); }} className="font-bold text-blue-600 hover:underline">
                  Terms &amp; Conditions
                </button>
                . The teacher has read and agrees to follow the rules and regulations of this coaching. When you add the teacher, all the rules are sent to the teacher by email, and the teacher agrees to them again at the first sign in.
              </span>
            </label>
            </section>
            <section id="tsec-login" className={sectionClass}>
            <SectionHead icon={KeyRound} title="Login" hint="A temporary password; the teacher chooses an own one at the first sign in" />
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="team-temporary-password" className="block text-xs font-medium text-slate-700">Temporary Password</label>
                <button
                  type="button"
                  onClick={() => setAPassword(generatePassword())}
                  className="text-[11px] text-blue-600 hover:underline flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Generate
                </button>
              </div>
              <div className="relative">
                <input
                  id="team-temporary-password"
                  type={aShowPw ? 'text' : 'password'}
                  value={aPassword}
                  onChange={e => setAPassword(e.target.value)}
                  className={`${inputClass} pr-10 font-mono`}
                />
                <button
                  type="button"
                  onClick={() => setAShowPw(prev => !prev)}
                  aria-label={aShowPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-2.5 p-0.5 text-slate-400 hover:text-slate-700 rounded"
                >
                  {aShowPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            </section>

            <div className="sticky -bottom-5 sm:-bottom-6 -mx-5 sm:-mx-6 -mb-5 sm:-mb-6 px-5 sm:px-6 py-3 bg-white/90 backdrop-blur border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeAdd}
                className="ui-btn ui-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={aBusy}
                className="ui-btn ui-btn-primary"
              >
                <UserPlus className="w-4 h-4" />
                {aBusy ? 'Creating...' : 'Add Teacher'}
              </button>
            </div>
          </form>
        </TeacherShell>
      )}

      {detailsOf && <TeacherDetailsModal teacher={detailsOf} onClose={() => setDetailsOf(null)} />}

      {showRules && (
        <Dialog label="Rules and regulations" onEscape={() => setShowRules(false)} className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[calc(100dvh-2rem)] flex flex-col bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden text-slate-900">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <h2 className="text-lg font-semibold">Rules and regulations</h2>
              <button onClick={() => setShowRules(false)} className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto overscroll-contain">
              <RulesText />
            </div>
            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
              <button onClick={() => setShowRules(false)} className="ui-btn ui-btn-primary">
                Close
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Approve teacher request */}
      {approveTarget && (
        <Modal
          title="Approve Teacher"
          subtitle={`Choose the batches ${approveTarget.name} will handle.`}
          onClose={() => setApproveTarget(null)}
        >
          <BatchPicker batches={batches} selected={batchSel} onChange={setBatchSel} />
          <p className="text-[11px] text-slate-400 mt-2">You can change the batches later from the accounts table.</p>
          <div className="pt-5 flex justify-end gap-2">
            <button
              onClick={() => setApproveTarget(null)}
              className="ui-btn ui-btn-secondary"
            >
              Cancel
            </button>
            <button
              onClick={handleApprove}
              className="ui-btn ui-btn-primary"
            >
              <Check className="w-4 h-4" />
              Approve
            </button>
          </div>
        </Modal>
      )}

      {/* Edit teacher batches */}
      {batchTarget && (
        <Modal
          title="Assign Batches"
          subtitle={`Batches for ${batchTarget.name}`}
          onClose={() => setBatchTarget(null)}
        >
          <BatchPicker batches={batches} selected={batchSel} onChange={setBatchSel} />
          <div className="pt-5 flex justify-end gap-2">
            <button
              onClick={() => setBatchTarget(null)}
              className="ui-btn ui-btn-secondary"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveBatches}
              className="ui-btn ui-btn-primary"
            >
              Save
            </button>
          </div>
        </Modal>
      )}

      {/* Reset password */}
      {resetTarget && (
        <Modal
          title="Reset Password"
          subtitle={`Set a new password for ${resetTarget.name}`}
          onClose={() => setResetTarget(null)}
        >
          <form onSubmit={handleReset} className="space-y-4">
            {resetError && (
              <div className="p-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{resetError}</span>
              </div>
            )}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="team-reset-password" className="block text-xs font-medium text-slate-700">New Password</label>
                <button
                  type="button"
                  onClick={() => setResetPassword(generatePassword())}
                  className="text-[11px] text-blue-600 hover:underline flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Generate
                </button>
              </div>
              <input
                id="team-reset-password"
                type="text"
                value={resetPassword}
                onChange={e => setResetPassword(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="ui-btn ui-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetBusy}
                className="ui-btn ui-btn-primary"
              >
                <KeyRound className="w-4 h-4" />
                {resetBusy ? 'Saving...' : 'Reset Password'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Remove confirmation */}
      {removeTarget && (
        <Modal
          title="Remove Account"
          subtitle="This account will no longer be able to sign in."
          onClose={() => setRemoveTarget(null)}
        >
          <p className="text-sm text-slate-700">
            Remove <strong>{removeTarget.name}</strong> ({removeTarget.email})?
          </p>
          <div className="pt-5 flex justify-end gap-2">
            <button
              onClick={() => setRemoveTarget(null)}
              className="ui-btn ui-btn-secondary"
            >
              Cancel
            </button>
            <button
              onClick={handleRemove}
              className="ui-btn ui-btn-danger"
            >
              <Trash2 className="w-4 h-4" />
              Remove
            </button>
          </div>
        </Modal>
      )}

      {/* Credentials shown once */}
      {credentials && (
        <Modal
          title={credentials.heading}
          subtitle="Share these login details securely. The password is shown only now."
          onClose={() => setCredentials(null)}
        >
          <div className="space-y-3 text-sm">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 text-xs">Name</span>
                <span className="font-medium text-slate-900">{credentials.name}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 text-xs">Email</span>
                <span className="font-mono text-xs text-slate-900">{credentials.email}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 text-xs">Password</span>
                <span className="font-mono text-xs font-semibold text-slate-900">{credentials.password}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={handleCopyCredentials}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied' : 'Copy details'}
              </button>
              <button
                onClick={() => setCredentials(null)}
                className="ui-btn ui-btn-primary"
              >
                Done
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};