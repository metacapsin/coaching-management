import { Select } from '../ui/Pickers';
import React, { useEffect, useRef, useState } from 'react';
import { PasswordInput } from '../ui/PasswordInput';
import { StatStrip } from '../ui/StatStrip';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  KeyRound,
  LogOut,
  PlayCircle,
  MapPin,
  Mail,
  Phone,
  Trash2,
  Search,
  History,
  X,
  AlertTriangle,
  Download,
  UserRound
} from 'lucide-react';
import { WhatsAppIcon } from '../ui/WhatsAppIcon';
import { ThemeToggle } from '../ui/ThemeToggle';
import { ChangeEmailForm } from '../auth/ChangeEmailForm';
import { ModalShell } from '../ui/ModalShell';
import { DownloadMenu } from '../ui/ExportMenu';
import { downloadTablePdf } from '../utils/simplePdf';
import { downloadXlsx } from '../utils/xlsx';
import { formatDate, formatDateTime, plural, toLocalISODate, toWhatsAppNumber } from '../utils/helpers';
import { ApiError } from '../utils/api';
import type { AuthUser } from '../utils/api';
import { useAuth } from '../../Context/AuthContext';
import { superApi, useOrgs } from './superApi';
import { ReviewsPanel } from './ReviewsPanel';
import type { ActivityEntry, OrgStatus, OrgSummary } from './superApi';
import { PageHeader } from '../ui/PageHeader';
import { Field } from '../ui/Field';
import { EmptyState } from '../ui/EmptyState';

const inputCls = 'ui-input';

const errText = (err: unknown) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');

// the colour of a state says what it means: green = open, amber = waits for an answer, grey = switched off (red = Inactive, below)
const STATUS_STYLE: Record<OrgStatus, string> = {
  pending: 'ui-badge ui-badge-warning',
  active: 'ui-badge ui-badge-success',
  suspended: 'ui-badge'
};
const STATUS_LABEL: Record<OrgStatus, string> = { pending: 'Waiting for approval', active: 'Active', suspended: 'Switched off' };
// A coaching is active only while its principal is signed in; with the principal signed out (or never come in) it shows a red Inactive
const isLive = (o: OrgSummary) => o.status === 'active' && o.principalOnline !== false;
const isIdle = (o: OrgSummary) => o.status === 'active' && o.principalOnline === false;

const Shell: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="app-shell min-h-screen bg-ui-bg text-ui-text font-sans antialiased">
    <header className="sticky top-0 z-30 bg-ui-sidebar border-b border-ui-border">
      <div className="max-w-[90rem] mx-auto px-4 md:px-5 lg:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 shrink-0 rounded-lg bg-ui-brand-solid text-white flex items-center justify-center">
            <Crown className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight truncate">
              <span className="hidden sm:inline">BatchSetu </span>Super Admin
            </div>
            <div className="text-[11px] text-ui-muted truncate">All coachings of your area</div>
          </div>
        </div>
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <ThemeToggle />
          {right}
        </div>
      </div>
    </header>
    <main className="max-w-[90rem] mx-auto px-4 md:px-5 lg:px-6 py-4 md:py-5 lg:py-6 space-y-5">{children}</main>
  </div>
);

// ---------- pop-ups ----------

const DeleteModal: React.FC<{ org: OrgSummary; onClose: () => void; onDone: (msg: string) => void }> = ({ org, onClose, onDone }) => {
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async () => {
    try {
      await superApi.remove(org.id, typed, password);
      onDone(`${org.name} and all its data were deleted.`);
      onClose();
    } catch (err) {
      setError(errText(err));
    }
  };
  return (
    <ModalShell title="Delete this coaching?" icon={Trash2} iconClass="bg-rose-600" width="sm" onClose={onClose}>
      <div className="p-4 sm:p-6 space-y-4">
        <p className="text-sm text-ui-text-2">
          <strong className="text-ui-text">{org.name}</strong> will be deleted with its {org.students} students, fees, exams and all {org.accounts} accounts. This cannot be undone.
        </p>
        <Field label="Type the name of the coaching to confirm">
          <input value={typed} onChange={e => setTyped(e.target.value)} className={inputCls} />
        </Field>
        <div>
          <label htmlFor="delete-password" className="ui-label">
            Your own password (the one you sign in with)
          </label>
          <PasswordInput id="delete-password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className={inputCls} />
        </div>
        <p className="ui-hint">Every Super Admin gets an email when a coaching is deleted.</p>
        {error && (
          <p role="alert" className="ui-error">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">
            Cancel
          </button>
          <button type="button" disabled={typed !== org.name || !password} onClick={submit} className="ui-btn ui-btn-danger">
            Delete everything
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

// For a principal who cannot get the code by email: the Super Admin sets a temporary password, tells it to the principal,
// and the principal has to choose an own one at the next sign in
const PrincipalPasswordModal: React.FC<{ org: OrgSummary; onClose: () => void; onDone: (msg: string) => void }> = ({ org, onClose, onDone }) => {
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setError('At least 8 characters, with letters and numbers.');
    if (next !== again) return setError('The two passwords are not the same.');
    setBusy(true);
    try {
      await superApi.resetAdminPassword(org.id, next);
      onDone(`The password of ${org.admin?.name || 'the principal'} is changed. Tell it to the principal: a new one is chosen at the next sign in.`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'It did not work. Please try again.');
      setBusy(false);
    }
  };
  return (
    <ModalShell title="Principal password" icon={KeyRound} width="sm" onClose={onClose}>
      <form onSubmit={submit} className="p-6 space-y-4">
        <p className="text-sm text-ui-text-2">
          <strong>{org.admin?.name}</strong> of {org.name}
          {org.admin?.email ? ` (${org.admin.email})` : ''}. The principal is signed out everywhere and chooses an own password at the next sign in.
        </p>
        <Field label="Temporary password">
          <PasswordInput id="principal-password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Write it again">
          <PasswordInput id="principal-password-again" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} className={inputCls} />
        </Field>
        {error && <p role="alert" className="text-xs text-ui-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">Cancel</button>
          <button type="submit" disabled={busy} className="ui-btn ui-btn-primary">Set password</button>
        </div>
      </form>
    </ModalShell>
  );
};

const MyPasswordModal: React.FC<{ onClose: () => void; onDone: (msg: string) => void }> = ({ onClose, onDone }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await superApi.changePassword(current, next);
      onDone('Your password was changed.');
      onClose();
    } catch (err) {
      setError(errText(err));
    }
  };
  return (
    <ModalShell title="My account" icon={KeyRound} width="sm" onClose={onClose}>
      <div className="px-4 sm:px-6 pt-5">
        <h3 className="ui-section mb-2">Login email</h3>
        <ChangeEmailForm onDone={msg => { onDone(msg); onClose(); }} />
      </div>
      <form onSubmit={submit} className="px-4 sm:px-6 py-5 space-y-3 border-t border-ui-border mt-5">
        <h3 className="ui-section">Password</h3>
        <div>
          <label htmlFor="own-password" className="ui-label">
            Password now
          </label>
          <PasswordInput id="own-password" placeholder="Current password" value={current} onChange={e => setCurrent(e.target.value)} className={inputCls} autoComplete="current-password" />
        </div>
        <div>
          <label htmlFor="new-password" className="ui-label">
            Password you want
          </label>
          <PasswordInput id="new-password" placeholder="New password" value={next} onChange={e => setNext(e.target.value)} className={inputCls} autoComplete="new-password" />
        </div>
        {error && (
          <p role="alert" className="ui-error">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">
            Cancel
          </button>
          <button type="submit" className="ui-btn ui-btn-primary">
            Change
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/** The logo of a coaching; its first letter when there is no logo, or when the picture cannot be loaded. */
const CoachingLogo: React.FC<{ org: OrgSummary }> = ({ org }) => {
  const [failed, setFailed] = useState(false);
  if (org.logoUrl && !failed) {
    return <img src={org.logoUrl} alt={`Logo of ${org.name}`} onError={() => setFailed(true)} className="w-11 h-11 rounded-lg object-contain bg-white border border-ui-border shrink-0" />;
  }
  return (
    <span className="w-11 h-11 rounded-lg bg-ui-brand-solid text-white flex items-center justify-center text-lg font-bold shrink-0">
      {org.name.trim().charAt(0).toUpperCase() || <Building2 className="w-5 h-5" />}
    </span>
  );
};

const ACTION_TEXT: Record<string, string> = {
  'demo-requested': 'Demo requested on the website',
  'super-admin-add': 'Super Admin added',
  'super-admin-password': 'Super Admin password set',
  'super-admin-remove': 'Super Admin removed',
  'super-password-reset': 'Super Admin password reset',
  'super-setup': 'Super Admin created',
  'coaching-requested': 'Coaching asked to join',
  'coaching-add': 'Coaching added',
  'coaching-approve': 'Coaching approved',
  'coaching-reject': 'Request rejected',
  'coaching-suspend': 'Coaching switched off',
  'coaching-activate': 'Coaching switched on',
  'coaching-edit': 'Coaching edited',
  'coaching-delete': 'Coaching deleted',
  'coaching-admin-password': 'Principal password set',
  login: 'Signed in',
  'login-failed': 'Failed sign in',
  'change-password': 'Password changed',
  'change-email': 'Sign in email changed',
  profile: 'Own details changed',
  'coaching-payment': 'Payment recorded',
  'password-reset-requested': 'New password asked',
  'password-reset-by-email': 'Password reset by email'
};

// What happened on the platform (newest first). `stamp` changes after every action: an open list is then read again
const ActivityPanel: React.FC<{ stamp: string }> = ({ stamp }) => {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      setEntries(await superApi.audit());
      setError('');
    } catch (err) {
      setError(errText(err));
    }
  };

  useEffect(() => {
    if (open) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp]);

  return (
    <section className="ui-card overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void load();
        }}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 ui-section hover:bg-ui-surface-2"
      >
        <span className="flex items-center gap-2">
          <History className="w-4 h-4 text-ui-brand" />
          Recent activity
        </span>
        <span className="text-xs font-medium text-ui-muted">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="border-t border-ui-border">
          {error && <p className="p-4 text-xs text-ui-danger">{error}</p>}
          {!entries && !error && <p className="p-4 text-xs text-ui-muted">Loading...</p>}
          {entries && entries.length === 0 && <p className="p-4 text-xs text-ui-muted">Nothing yet.</p>}
          {entries && entries.length > 0 && (
            <ul tabIndex={0} aria-label="Recent activity" className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {entries.map((e, i) => (
                <li key={i} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-1 sm:gap-3 text-xs">
                  <div className="min-w-0 break-words">
                    <span className="font-semibold text-ui-text">{ACTION_TEXT[e.action] || e.action}</span>
                    {e.detail && <span className="text-ui-text-2"> · {e.detail}</span>}
                    {e.name && <div className="text-[11px] text-ui-muted">by {e.name}</div>}
                  </div>
                  <span className="text-[11px] text-ui-muted shrink-0">{formatDateTime(e.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

// ---------- the dashboard ----------

const Dashboard: React.FC<{ user: AuthUser; onSignOut: () => void }> = ({ user, onSignOut }) => {
  const { orgs, error, loaded, reload } = useOrgs(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string; wa?: string } | null>(null);
  const [modal, setModal] = useState<
    | { kind: 'delete'; org: OrgSummary }
    | { kind: 'principal'; org: OrgSummary }
    | { kind: 'mine' }
    | null
  >(null);
  const [filter, setFilter] = useState<'all' | 'inactive' | OrgStatus>('all');
  const [query, setQuery] = useState('');

  // one message at a time, each for its own full time (the timer of an older message must not take the newer one away)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flash = (type: 'ok' | 'error', text: string, wa?: string) => {
    setDone(n => n + 1);
    setNotice({ type, text, wa });
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), wa ? 30000 : 6000);
  };
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const [done, setDone] = useState(0); // how many actions were answered
  // one decision at a time: a second press while the server is still answering does nothing
  const deciding = useRef(false);
  const [busy, setBusy] = useState(false);

  // Approve or reject a request: the principal is told by email (when the server can send it); if not, the same words
  // are offered here to send on WhatsApp
  const waUrl = (phone: string, message: string) => `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(message)}`;

  const decide = async (kind: 'approve' | 'reject', o: OrgSummary) => {
    if (deciding.current) return;
    let reason = '';
    if (kind === 'reject') {
      const answer = window.prompt(`Reject the request of ${o.name}?
You may write the reason (the principal gets it). Press Cancel to keep the request.`, '');
      if (answer === null) return;
      reason = answer.trim();
    }
    deciding.current = true;
    setBusy(true);
    try {
      const res = kind === 'approve' ? await superApi.approve(o.id) : await superApi.reject(o.id, reason);
      const what = kind === 'approve' ? `${o.name} was approved. Its principal can sign in now.` : `The request of ${o.name} was rejected.`;
      const tell =
        res.notified === 'sent'
          ? ` An email was sent to the principal.`
          : res.notified === 'no-email'
          ? ` Email is not set up on the server, so send the message on WhatsApp.`
          : '';
      flash('ok', what + tell, res.notified === 'no-email' && res.phone && res.message ? waUrl(res.phone, res.message) : undefined);
      reload();
    } catch (err) {
      flash('error', errText(err));
    } finally {
      deciding.current = false;
      setBusy(false);
    }
  };

  const act = async (job: () => Promise<unknown>, okText: string) => {
    try {
      await job();
      flash('ok', okText);
      reload();
    } catch (err) {
      flash('error', errText(err));
    }
  };

  // the list of the coachings for the PDF and the CSV file
  const LIST_HEAD = ['Coaching', 'City', 'Status', 'Principal', 'Principal email', 'Principal phone', 'Students', 'Teachers', 'Since'];
  const LIST_WIDTHS = [2.4, 1.3, 1.4, 1.8, 2.8, 1.6, 0.9, 0.9, 1.1];
  // the states, in the words of the screen
  const stateWord = (o: OrgSummary) => (isIdle(o) ? 'Inactive' : o.status === 'pending' ? 'Waiting' : STATUS_LABEL[o.status]);
  const STATUS_HEX: Record<string, string> = { Active: '#15803d', Inactive: '#b91c1c', Waiting: '#b45309', 'Switched off': '#b91c1c' };
  const STATUS_NAME: Record<string, 'green' | 'red' | 'amber'> = { Active: 'green', Inactive: 'red', Waiting: 'amber', 'Switched off': 'red' };
  // the boxes on top of the PDF
  const listSummary = () => [
    { label: 'Coachings', value: orgs.length },
    { label: 'Active', value: orgs.filter(isLive).length },
    { label: 'Inactive', value: orgs.filter(isIdle).length },
    { label: 'Students', value: orgs.reduce((n, o) => n + o.students, 0) },
    { label: 'Teachers', value: orgs.reduce((n, o) => n + (o.teachers ?? 0), 0) }
  ];
  const listRows = () =>
    orgs.map(o => [
      o.name,
      o.city,
      stateWord(o),
      o.admin?.name ?? '',
      o.admin?.email ?? '',
      o.admin?.phone ?? '',
      o.students,
      o.teachers ?? 0,
      o.createdAt.slice(0, 10)
    ]);

  const pending = orgs.filter(o => o.status === 'pending');
  const q = query.trim().toLowerCase();
  const shown = orgs.filter(
    o =>
      (filter === 'all' || (filter === 'active' ? isLive(o) : filter === 'inactive' ? isIdle(o) : o.status === filter)) &&
      (!q || [o.name, o.city, o.admin?.name, o.admin?.email].some(v => (v || '').toLowerCase().includes(q)))
  );

  const pendingRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const seenPending = useRef<number | null>(null);

  // A request arrived while this page is open: say so, and show the number in the browser tab
  useEffect(() => {
    if (!loaded) return;
    if (seenPending.current !== null && pending.length > seenPending.current) {
      const newest = pending[pending.length - 1];
      flash('ok', `New request: ${newest.name} is waiting for your approval.`);
    }
    seenPending.current = pending.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, pending.length]);

  useEffect(() => {
    const base = 'BatchSetu - Coaching Institute Management SaaS';
    document.title = pending.length ? `(${pending.length}) Approval waiting · ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [pending.length]);

  return (
    <Shell
      right={
        <>
          <button type="button" onClick={() => setModal({ kind: 'mine' })} title="My account" className="ui-btn ui-btn-ghost px-2.5 max-w-56">
            <UserRound className="w-4 h-4 shrink-0" />
            <span className="sr-only sm:not-sr-only sm:truncate">{user.name}</span>
          </button>
          <button type="button" onClick={onSignOut} title="Sign out" className="p-2.5 text-ui-text-2 hover:text-ui-danger hover:bg-ui-danger-soft rounded-lg">
            <LogOut className="w-5 h-5" />
          </button>
        </>
      }
    >
      <PageHeader title="Coachings" subtitle="Each coaching has its own principal and its own data. You see who runs it and how big it is, never the data inside.">
          <DownloadMenu
            label="Download list"
            disabled={orgs.length === 0}
            onPdf={() =>
              downloadTablePdf(`coachings-${toLocalISODate()}.pdf`, {
                title: 'Coachings',
                subtitle: `List of the coachings - ${formatDate(toLocalISODate())}`,
                headers: LIST_HEAD,
                rows: listRows(),
                weights: LIST_WIDTHS,
                wrap: true,
                summary: listSummary(),
                brand: { name: 'BatchSetu', tagline: 'Super Admin report' },
                footer: 'BatchSetu - Coaching institute management - this list is kept by the Super Admin',
                colorize: (col, value) => (col === 2 ? STATUS_HEX[String(value)] : undefined)
              })
            }
            onExcel={() =>
              downloadXlsx(`coachings-${toLocalISODate()}.xlsx`, 'Coachings', LIST_HEAD, listRows(), [30, 14, 12, 18, 32, 16, 10, 10, 12], {
                brand: 'BatchSetu',
                title: 'Coachings',
                subtitle: `List of the coachings - ${formatDate(toLocalISODate())} - kept by the Super Admin`,
                colorize: (col, value) => (col === 2 ? STATUS_NAME[String(value)] : undefined)
              })
            }
          />
      </PageHeader>

      {notice && (
        <div
          role="status"
          className={`p-3 rounded-lg text-xs flex flex-wrap items-center gap-2 border border-ui-border ${notice.type === 'ok' ? 'bg-ui-success-soft text-ui-success' : 'bg-ui-danger-soft text-ui-danger'}`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span className="flex-1 min-w-0">{notice.text}</span>
          {notice.wa && (
            <a href={notice.wa} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-primary ui-btn-sm">
              <WhatsAppIcon className="w-3.5 h-3.5" />
              Send on WhatsApp
            </a>
          )}
        </div>
      )}
      {error && !loaded && (
        <p role="alert" className="ui-error">
          {error}
        </p>
      )}

      <div className={pending.length > 0 ? 'rounded-xl ring-2 ring-amber-300' : ''}>
        <StatStrip
          items={[
            {
              label: 'Coachings',
              value: orgs.filter(o => o.status !== 'pending').length,
              note: `${orgs.filter(isLive).length} active now · see all`,
              onClick: () => {
                setFilter('all');
                listRef.current?.scrollIntoView?.({ behavior: 'smooth' });
              }
            },
            {
              label: 'Waiting for approval',
              value: pending.length,
              note: pending.length ? 'Answer the requests' : 'Nothing to answer',
              tone: pending.length ? 'warn' : 'plain',
              onClick: () => {
                setFilter('pending');
                pendingRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
              }
            },
            {
              label: 'Active',
              value: orgs.filter(isLive).length,
              note: 'Principal signed in · see them',
              onClick: () => {
                setFilter('active');
                listRef.current?.scrollIntoView?.({ behavior: 'smooth' });
              }
            },
            { label: 'Students in all', value: orgs.reduce((n, o) => n + (o.students || 0), 0), note: plural(orgs.reduce((n, o) => n + (o.teachers || 0), 0), 'teacher') }
          ]}
        />
      </div>

      <div ref={pendingRef}>
        {pending.length === 0 ? (
          <section className="ui-card px-4 py-3 flex items-start gap-3 text-xs text-ui-text-2">
            <Clock aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-ui-muted" />
            <p>
              <b className="block text-[13px] text-ui-text">No coaching is waiting for approval</b>
              A coaching owner sends a request from the login page (Coaching Admin tab, "Register your coaching"). It appears here with Approve and Reject.
              This page is your record of all the coachings: you can look at them here, you cannot enter one.
            </p>
          </section>
        ) : (
          <section className="ui-card overflow-hidden">
            <h2 className="ui-card-head ui-section bg-ui-warning-soft flex items-center gap-2">
              <Clock className="w-4 h-4 text-ui-warning" />
              Requests waiting for your approval ({pending.length})
            </h2>
            <ul className="divide-y divide-slate-100">
              {pending.map(o => (
                <li key={o.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0 break-words">
                    <div className="text-sm font-semibold text-ui-text">
                      {o.name} <span className="font-normal text-ui-text-2">· {o.city || 'city not given'}</span>
                    </div>
                    <div className="text-xs text-ui-text-2">
                      Principal: {o.admin?.name} · {o.admin?.email} · {o.admin?.phone} · asked on {formatDate(o.createdAt)}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button type="button" disabled={busy} onClick={() => decide('approve', o)} className="ui-btn ui-btn-primary">
                      <Check className="w-4 h-4" />
                      Approve
                    </button>
                    <button type="button" disabled={busy} onClick={() => decide('reject', o)} className="ui-btn ui-btn-secondary text-ui-danger">
                      <X className="w-4 h-4" />
                      Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <section className="space-y-3">
        <div ref={listRef} className="flex flex-wrap items-center justify-between gap-3 scroll-mt-20">
          <h2 className="ui-section">All coachings ({shown.length})</h2>
          <div className="flex flex-wrap items-center justify-end gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-48 max-w-sm">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-ui-muted pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                aria-label="Search the coachings"
                placeholder="Search by coaching, city or principal..."
                className="ui-input pl-9"
              />
            </div>
            <Select
              value={filter}
              onChange={e => setFilter(e.target.value as 'all' | 'inactive' | OrgStatus)}
              aria-label="Show coachings by state"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive (principal signed out)</option>
              <option value="pending">Waiting for approval</option>
              <option value="suspended">Switched off</option>
            </Select>
          </div>
        </div>

        {!loaded ? (
          <p className="p-8 text-center text-xs text-ui-muted">Loading...</p>
        ) : shown.length === 0 ? (
          <div className="ui-card">
            {orgs.length === 0 ? (
              <EmptyState icon={Building2} title="No coaching yet" hint="A coaching appears here when its owner registers on the login page." />
            ) : (
              <EmptyState icon={Search} title="No coaching matches" hint="Change the search or choose another state." />
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {shown.map(o => {
              const principal = o.admin?.name || '-';
              const needsAction = o.status === 'pending' || o.status === 'suspended';
              return (
                <article key={o.id} data-coaching className="ui-card flex flex-col overflow-hidden self-start">
                  <div className="p-4">
                    {/* the coaching: its logo, the name, where and since when; on the right the state and the delete */}
                    <div className="flex items-start gap-3">
                      {/* the logo of the coaching (what the principal put in the Institute Profile); the first letter when there is none */}
                      <CoachingLogo org={o} />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-ui-text truncate">{o.name}</h3>
                        <div className="mt-0.5 text-xs text-ui-muted flex items-center gap-1 min-w-0">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {o.city || 'City not given'} · since {formatDate(o.createdAt)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {isIdle(o) ? (
                            <span title="The principal is signed out" className="ui-badge ui-badge-danger">
                              Inactive
                            </span>
                          ) : (
                            <span className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</span>
                          )}
                          {o.id === 'default' && <span className="ui-badge">Demo</span>}
                          {o.admin?.resetRequestedAt && (
                            <span title="The principal pressed “Forgot your password?”: a code to choose a new one goes to the principal's email. Nothing for you to do." className="ui-badge ui-badge-warning">
                              <KeyRound className="w-3 h-3" />
                              Asked for a new password (by email)
                            </span>
                          )}
                        </div>
                      </div>
                      {o.admin?.email && (
                        <button
                          type="button"
                          title="Set a new password for the principal"
                          aria-label={`Set a new password for the principal of ${o.name}`}
                          onClick={() => setModal({ kind: 'principal', org: o })}
                          className="-mt-1 -mr-1 p-2 shrink-0 text-ui-muted hover:text-ui-text hover:bg-ui-surface-2 rounded-lg transition-colors"
                        >
                          <KeyRound className="w-4 h-4" />
                        </button>
                      )}
                      {o.id !== 'default' && (
                        <button
                          type="button"
                          title="Delete this coaching"
                          onClick={() => setModal({ kind: 'delete', org: o })}
                          className="-mt-1 -mr-1 p-2 shrink-0 text-ui-muted hover:text-ui-danger hover:bg-ui-danger-soft rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* the principal */}
                    <dl className="mt-3 pt-3 border-t border-ui-border space-y-1 text-xs text-ui-text-2">
                      <div className="flex gap-1.5">
                        <dt className="text-ui-muted shrink-0">Principal</dt>
                        <dd className="font-semibold text-ui-text truncate">{principal}</dd>
                      </div>
                      {o.admin?.email && (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <dt className="sr-only">Email</dt>
                          <Mail aria-hidden="true" className="w-3 h-3 shrink-0 text-ui-muted" />
                          <dd className="truncate" title={o.admin.email}>
                            {o.admin.email}
                          </dd>
                        </div>
                      )}
                      {o.admin?.phone && (
                        <div className="flex items-center gap-1.5">
                          <dt className="sr-only">Phone</dt>
                          <Phone aria-hidden="true" className="w-3 h-3 shrink-0 text-ui-muted" />
                          <dd>{o.admin.phone}</dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  {/* how big it is */}
                  <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-ui-border text-center">
                    {[
                      { label: 'Students', value: o.students },
                      { label: 'Teachers', value: o.teachers },
                      { label: 'Accounts', value: o.principals }
                    ].map(c => (
                      <div key={c.label} className="py-2.5">
                        <div className="text-base font-bold leading-none text-ui-text">{c.value}</div>
                        <div className="text-[11px] text-ui-muted mt-1">{c.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* only when there is something to do: a request to answer, a coaching that is switched off */}
                  {needsAction && (
                    <div className="px-4 py-3 border-t border-ui-border bg-ui-surface-2 flex flex-wrap items-center justify-between gap-2">
                      {o.status === 'pending' ? (
                        <>
                          <span className="text-xs text-ui-muted">Waiting for your answer</span>
                          <div className="flex gap-2">
                            <button type="button" disabled={busy} onClick={() => decide('approve', o)} className="ui-btn ui-btn-primary ui-btn-sm">
                              Approve
                            </button>
                            <button type="button" disabled={busy} onClick={() => decide('reject', o)} className="ui-btn ui-btn-secondary ui-btn-sm text-ui-danger">
                              Reject
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <span className="text-xs text-ui-muted">Switched off</span>
                          <button type="button" title="Switch on again" onClick={() => act(() => superApi.activate(o.id), `${o.name} is active again.`)} className="ui-btn ui-btn-secondary ui-btn-sm">
                            <PlayCircle className="w-3.5 h-3.5" />
                            Switch on
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ReviewsPanel />

      <ActivityPanel stamp={`${done} ${orgs.map(o => o.id + o.status).join()}`} />

      {modal?.kind === 'delete' && <DeleteModal org={modal.org} onClose={() => setModal(null)} onDone={msg => { flash('ok', msg); reload(); }} />}
      {modal?.kind === 'principal' && <PrincipalPasswordModal org={modal.org} onClose={() => setModal(null)} onDone={msg => { flash('ok', msg); reload(); }} />}
      {modal?.kind === 'mine' && <MyPasswordModal onClose={() => setModal(null)} onDone={msg => flash('ok', msg)} />}
    </Shell>
  );
};

// ---------- the page ----------

// What the Super Admin sees after signing in on the normal login page
export const SuperAdminApp: React.FC = () => {
  const { user, signOut } = useAuth();
  if (!user) return null;
  return <Dashboard user={user} onSignOut={signOut} />;
};
