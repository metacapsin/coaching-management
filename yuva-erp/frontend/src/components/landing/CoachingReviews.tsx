import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Star, X } from 'lucide-react';
import { MAX_REVIEW, reviewsApi } from '../utils/reviewsApi';
import type { CoachingReviews, Rating } from '../utils/reviewsApi';
import { ApiError } from '../utils/api';
import { Dialog } from '../ui/Dialog';
import { Stars } from '../ui/Stars';
import { formatDate, plural } from '../utils/helpers';

// The reviews of one coaching, in a pop-up of its card on the website: read them, or write one (no sign in).
export const CoachingReviewsWindow: React.FC<{
  orgId: string;
  coaching: string;
  onClose: () => void;
  onRating: (rating: Rating) => void;
}> = ({ orgId, coaching, onClose, onRating }) => {
  const [data, setData] = useState<CoachingReviews | null>(null);
  const [name, setName] = useState('');
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [website, setWebsite] = useState(''); // a trap for robots: people never see it
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const show = (next: CoachingReviews) => {
    setData(next);
    onRating({ count: next.count, average: next.average, distribution: next.distribution });
  };

  useEffect(() => {
    reviewsApi.list(orgId).then(show).catch(() => setError('The reviews could not be loaded. Please try again.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Please write your name.');
    if (!stars) return setError('Please choose 1 to 5 stars.');
    setBusy(true);
    setError('');
    try {
      show(await reviewsApi.add(orgId, { name, stars, comment, website }));
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <Dialog label={`Reviews of ${coaching}`} onEscape={onClose} className="ui-layer fixed inset-0 z-[80] flex items-start justify-center p-3 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto">
      <div className="ui-card w-full max-w-lg my-4 text-left text-ui-text">
        {/* (the first part of a pop-up stays on top while it scrolls: theme.css) */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-ui-border bg-ui-surface rounded-t-[inherit]">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold break-words">{coaching}</h2>
            {data && data.count > 0 ? (
              <p className="mt-1 flex items-center gap-2 text-xs text-ui-muted">
                <span className="text-sm font-bold text-ui-text">{data.average.toFixed(1)}</span>
                <Stars value={data.average} />
                {plural(data.count, 'review')}
              </p>
            ) : (
              <p className="mt-1 text-xs text-ui-muted">{data ? 'No reviews yet' : 'Loading...'}</p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 text-ui-muted hover:text-ui-text hover:bg-ui-fill rounded-lg shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 pb-5">
        {data && data.count > 0 && data.distribution && (
          <div className="mt-4 space-y-1" aria-label="Reviews by stars">
            {[5, 4, 3, 2, 1].map(n => {
              const k = data.distribution?.[n] ?? 0;
              return (
                <div key={n} className="flex items-center gap-2 text-xs text-ui-muted">
                  <span className="w-6 text-right">{n}★</span>
                  <div className="flex-1 h-2 rounded-full bg-ui-fill overflow-hidden">
                    <div className="h-full rounded-full bg-amber-400" style={{ width: `${(k / data.count) * 100}%` }} />
                  </div>
                  <span className="w-6">{k}</span>
                </div>
              );
            })}
          </div>
        )}
        {sent ? (
          <p role="status" className="mt-4 text-sm font-medium text-ui-success">Thank you, your review is shown below.</p>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <p className="text-sm font-semibold">Write a review</p>
            <fieldset className="flex gap-1">
              <legend className="sr-only">Stars</legend>
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} aria-pressed={stars === n} onClick={() => setStars(n)} className="p-1 rounded-lg hover:bg-ui-fill">
                  <Star aria-hidden="true" className={`w-7 h-7 ${n <= stars ? 'fill-amber-400 text-amber-500' : 'text-ui-disabled'}`} />
                </button>
              ))}
            </fieldset>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={40} aria-label="Your name" placeholder="Your name" autoComplete="name" className="ui-input w-full" />
            <textarea value={comment} onChange={e => setComment(e.target.value)} maxLength={MAX_REVIEW} rows={3} aria-label="Comment" placeholder="Your experience (you may leave it empty)" className="ui-input w-full" />
            <input value={website} onChange={e => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" className="hidden" />
            <p className="text-[11px] text-ui-muted">Your name, stars and comment are shown to everybody.</p>
            <button type="submit" disabled={busy} className="ui-btn ui-btn-primary">
              Publish review
            </button>
          </form>
        )}
        {error && <p role="alert" className="mt-2 text-xs font-medium text-ui-danger">{error}</p>}

        {data && data.reviews.length > 0 && (
          <ul className="mt-4 divide-y divide-ui-border border-t border-ui-border">
            {data.reviews.map(r => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-sm font-semibold break-all">{r.name}</span>
                  <Stars value={r.stars} />
                  <span className="text-xs text-ui-muted">{formatDate(r.date)}</span>
                </div>
                {r.comment && <p className="mt-1 text-sm text-ui-text-2 whitespace-pre-wrap break-words">{r.comment}</p>}
              </li>
            ))}
          </ul>
        )}
        </div>
      </div>
    </Dialog>,
    document.body
  );
};
