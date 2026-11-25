import React from 'react';

const TONE = { plain: 'text-ui-text', good: 'text-ui-success', bad: 'text-ui-danger', warn: 'text-ui-warning' } as const;

export interface Stat {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: keyof typeof TONE; // green only for what is paid or joined, red for what is missing, amber for what waits
  onClick?: () => void;
}

// The numbers of a page side by side in one plain box: smaller and calmer than a card for every number.
export const StatStrip: React.FC<{ items: Stat[] }> = ({ items }) => (
  <div data-stats className={`grid gap-px bg-ui-border border border-ui-border rounded-xl overflow-hidden ${items.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4'}`}>
    {items.map(({ label, value, note, tone = 'plain', onClick }) => {
      const body = (
        <>
          <span className="block text-xs font-medium text-ui-text-2">{label}</span>
          <span className={`block mt-1 text-2xl font-bold tabular-nums break-words ${TONE[tone]}`}>{value}</span>
          {note && <span className="block mt-0.5 text-xs text-ui-muted">{note}</span>}
        </>
      );
      return onClick ? (
        <button key={label} type="button" onClick={onClick} className="min-w-0 text-left bg-ui-surface hover:bg-ui-surface-2 px-4 py-3 transition-colors">
          {body}
        </button>
      ) : (
        <div key={label} className="min-w-0 bg-ui-surface px-4 py-3">
          {body}
        </div>
      );
    })}
  </div>
);
