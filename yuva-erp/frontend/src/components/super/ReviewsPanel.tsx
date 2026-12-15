import React, { useEffect, useState } from 'react';
import { reviewsApi } from '../utils/reviewsApi';
import { Stars } from '../ui/Stars';
import { formatDate } from '../utils/helpers';

type Row = Awaited<ReturnType<typeof reviewsApi.all>>[number];

// The reviews, for the Super Admin: hide one that is abuse or spam (and show it again). Nothing is shown while there is none.
export const ReviewsPanel: React.FC = () => {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => reviewsApi.all().then(list => setRows(Array.isArray(list) ? list : []));

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  const toggle = async (r: Row) => {
    setBusy(true);
    setError('');
    try {
      await reviewsApi.setHidden(r.id, !r.hidden);
      await load();
    } catch {
      setError('The review could not be changed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!rows.length) return null;
  return (
    <section className="space-y-3">
      <div>
        <h2 className="ui-section">Reviews ({rows.length})</h2>
        <p className="text-xs text-ui-muted">Hide only abuse or spam. A low rating that is honest stays.</p>
      </div>
      {error && <p role="alert" className="text-xs text-ui-danger">{error}</p>}
      <ul className="ui-card divide-y divide-ui-border max-h-96 overflow-y-auto" tabIndex={0} aria-label="Reviews">
        {rows.map(r => (
          <li key={r.id} className="p-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-semibold text-ui-text">{r.name}</span>
                {r.coaching && <span className="text-xs text-ui-muted">for {r.coaching}</span>}
                <Stars value={r.stars} className="w-3.5 h-3.5" />
                <span className="text-xs text-ui-muted">{formatDate(r.date)}</span>
                {r.hidden && <span className="ui-badge ui-badge-warning">Hidden</span>}
              </div>
              {r.comment && <p className="mt-1 text-xs text-ui-text-2 whitespace-pre-wrap break-words">{r.comment}</p>}
            </div>
            <button type="button" disabled={busy} onClick={() => void toggle(r)} className="ui-btn ui-btn-secondary ui-btn-sm shrink-0">
              {r.hidden ? 'Show' : 'Hide'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
