import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { request } from '../utils/api';
import { useAuth } from '../../Context/AuthContext';
import { formatDate } from '../utils/helpers';
import { PageHeader } from '../ui/PageHeader';

export interface RulesData {
  coaching: string;
  audience?: 'teacher' | 'student';
  custom?: boolean;
  rules: { title: string; intro: string; sections: { title: string; items: string[] }[]; closing: string };
  mustAccept: boolean;
  acceptedAt: string | null;
}

// The text of the rules and regulations for the teachers (the server writes it with the name of the coaching).
// With `publicOrgId` it is the public text of that coaching (the website shows it to anybody who wants to join).
// `audience`: the principal can read the rules for the students and the parents too (the others get the rules that fit them).
export const RulesText: React.FC<{ onLoaded?: (data: RulesData) => void; publicOrgId?: string; audience?: 'teacher' | 'student'; reloadKey?: number }> = ({ onLoaded, publicOrgId, audience, reloadKey }) => {
  const [data, setData] = useState<RulesData | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    (publicOrgId
      ? request<RulesData>('GET', `/public/rules/${encodeURIComponent(publicOrgId)}`, undefined, { auth: false })
      : request<RulesData>('GET', audience === 'student' ? '/rules?for=student' : '/rules')
    )
      .then(d => {
        if (!alive) return;
        setData(d);
        onLoaded?.(d);
      })
      .catch(err => alive && setError(err instanceof Error ? err.message : 'The rules could not be loaded.'));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience, reloadKey]);
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) {
    return (
      <p className="text-sm text-slate-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading the rules...
      </p>
    );
  }
  const r = data.rules;
  return (
    <article className="text-sm text-slate-700 leading-relaxed">
      {/* (on the public page it is the heading of the page itself) */}
      {React.createElement(publicOrgId ? 'h1' : 'h2', { className: 'text-lg font-bold text-slate-900' }, r.title)}
      <p className="mt-2">{r.intro}</p>
      {r.sections.map(section => (
        <section key={section.title} className="mt-5">
          <h3 className="text-sm font-bold text-slate-900">{section.title}</h3>
          <ul className="mt-2 space-y-1.5 list-disc pl-5">
            {section.items.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-6 p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-800">{r.closing}</p>
    </article>
  );
};


type RulesBody = RulesData['rules'];

// The principal changes the rules for the students and parents (one point on each line).
const RulesEditor: React.FC<{ initial: RulesBody; custom: boolean; onSaved: () => void; onCancel: () => void }> = ({ initial, custom, onSaved, onCancel }) => {
  const [title, setTitle] = useState(initial.title);
  const [intro, setIntro] = useState(initial.intro);
  const [closing, setClosing] = useState(initial.closing);
  const [sections, setSections] = useState(initial.sections.map(s => ({ title: s.title, items: s.items.join('\n') })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setSection = (i: number, patch: Partial<{ title: string; items: string }>) =>
    setSections(list => list.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const save = async (body: object) => {
    setBusy(true);
    setError('');
    try {
      await request('PUT', '/rules/student', body);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The rules could not be saved.');
      setBusy(false);
    }
  };
  const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
  return (
    <div className="space-y-4 text-sm">
      <label className="block">
        <span className="font-semibold text-slate-900">Title</span>
        <input className={field} value={title} onChange={e => setTitle(e.target.value)} maxLength={150} />
      </label>
      <label className="block">
        <span className="font-semibold text-slate-900">Introduction</span>
        <textarea className={field} rows={3} value={intro} onChange={e => setIntro(e.target.value)} maxLength={2000} />
      </label>
      {sections.map((s, i) => (
        <div key={i} className="rounded-lg border border-slate-200 p-3 space-y-2">
          <div className="flex items-center gap-2">
            <input aria-label={`Heading of section ${i + 1}`} className={field} value={s.title} onChange={e => setSection(i, { title: e.target.value })} maxLength={150} />
            <button type="button" aria-label={`Remove section ${i + 1}`} onClick={() => setSections(list => list.filter((_, k) => k !== i))} className="ui-btn p-2">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
          <textarea
            aria-label={`Points of section ${i + 1}, one on each line`}
            className={field}
            rows={Math.min(12, Math.max(3, s.items.split('\n').length + 1))}
            value={s.items}
            onChange={e => setSection(i, { items: e.target.value })}
          />
        </div>
      ))}
      <button type="button" onClick={() => setSections(list => [...list, { title: `${list.length + 1}. New section`, items: '' }])} className="ui-btn inline-flex items-center gap-1.5">
        <Plus className="w-4 h-4" /> Add a section
      </button>
      <p className="text-xs text-slate-500">Write one point on each line.</p>
      <label className="block">
        <span className="font-semibold text-slate-900">Closing declaration</span>
        <textarea className={field} rows={3} value={closing} onChange={e => setClosing(e.target.value)} maxLength={2000} />
      </label>
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => save({ rules: { title, intro, closing, sections: sections.map(s => ({ title: s.title, items: s.items.split('\n') })) } })}
          className="ui-btn ui-btn-primary"
        >
          {busy ? 'Saving...' : 'Save the rules'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="ui-btn">Cancel</button>
        {custom && (
          <button
            type="button"
            disabled={busy}
            onClick={() => window.confirm('Go back to the standard rules of the app? Your own text will be lost.') && save({ reset: true })}
            className="ui-btn inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" /> Back to the standard rules
          </button>
        )}
      </div>
    </div>
  );
};

// The page "Rules & Regulations" (the principal and the teachers read it at any time).
export const RulesView: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<RulesData | null>(null);
  // the principal reads the rules for the teachers and the rules for the students and parents
  const [audience, setAudience] = useState<'teacher' | 'student'>('teacher');
  const [editing, setEditing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const canEdit = user?.role === 'admin' && audience === 'student';
  return (
    <div className="space-y-6">
      <PageHeader
        title="Rules & Regulations"
        subtitle={
          user?.role === 'admin'
            ? audience === 'student'
              ? 'The rules for the students and parents of your coaching. Tick the box in the New Admission form and the student and the parent get them by email and agree to them at the first sign in.'
              : 'The rules for the teachers of your coaching. Every new teacher gets them by email when you add the teacher, and agrees to them at the first sign in.'
            : 'The rules and regulations of your coaching. You agreed to them at your first sign in.'
        }
      >
        {user?.role !== 'admin' && data?.acceptedAt && (
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            You agreed on {formatDate(data.acceptedAt)}
          </p>
        )}
      </PageHeader>
      {user?.role === 'admin' && (
        <div className="ui-tabs" role="group" aria-label="Rules for">
          {(['teacher', 'student'] as const).map((a, i) => (
            <button
              key={a}
              type="button"
              onClick={() => { setAudience(a); setEditing(false); }}
              aria-pressed={audience === a}
              className="ui-tab"
            >
              Step {i + 1}: {a === 'teacher' ? 'For teachers' : 'For students & parents'}
            </button>
          ))}
        </div>
      )}
      {canEdit && !editing && (
        <div className="max-w-4xl flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setEditing(true)} disabled={!data} className="ui-btn inline-flex items-center gap-1.5">
            <Pencil className="w-4 h-4" /> Change these rules
          </button>
          <span className="text-xs text-slate-500">{data?.custom ? 'These are your own rules.' : 'These are the standard rules of the app. You can change them.'}</span>
        </div>
      )}
      <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-4xl">
        {canEdit && editing && data ? (
          <RulesEditor
            initial={data.rules}
            custom={Boolean(data.custom)}
            onCancel={() => setEditing(false)}
            onSaved={() => { setEditing(false); setReloadKey(k => k + 1); }}
          />
        ) : (
          <RulesText onLoaded={setData} audience={audience} reloadKey={reloadKey} />
        )}
      </div>
    </div>
  );
};
