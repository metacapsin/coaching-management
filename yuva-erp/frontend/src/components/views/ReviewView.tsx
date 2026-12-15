import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { MAX_REVIEW, reviewsApi } from '../utils/reviewsApi';
import type { OwnReview } from '../utils/reviewsApi';
import { ApiError } from '../utils/api';
import { PageHeader } from '../ui/PageHeader';

// "Write a Review" (a teacher, a student or a parent). It is only a page of the menu: the app never asks or reminds anybody.

const errText = (err: unknown) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');

export const ReviewView: React.FC = () => {
  const [review, setReview] = useState<OwnReview | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const show = (r: OwnReview | null) => {
    setReview(r);
    setStars(r?.stars ?? 0);
    setComment(r?.comment ?? '');
  };

  useEffect(() => {
    reviewsApi
      .mine()
      .then(show)
      .catch(err => setNote({ ok: false, text: errText(err) }))
      .finally(() => setLoaded(true));
  }, []);

  const run = async (work: () => Promise<OwnReview | null>, done: string) => {
    setBusy(true);
    setNote(null);
    try {
      show(await work());
      setNote({ ok: true, text: done });
    } catch (err) {
      setNote({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stars) {
      setNote({ ok: false, text: 'Please choose 1 to 5 stars.' });
      return;
    }
    void run(() => reviewsApi.save(stars, comment), 'Your review is saved.');
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <PageHeader title="Write a Review" subtitle="Your own opinion about BatchSetu. It is your choice: nothing in the app depends on it." />

      {!loaded ? (
        <p className="text-xs text-ui-muted">Loading...</p>
      ) : (
        <form onSubmit={submit} className="ui-card p-4 sm:p-5 space-y-4">
          {review?.hidden && <p className="text-xs text-ui-danger">Your review is not shown publicly.</p>}

          <fieldset>
            <legend className="text-xs font-semibold text-ui-text-2">Stars</legend>
            <div className="mt-1 flex gap-1">
              {[1, 2, 3, 4, 5].map(n => (
                <button
                  key={n}
                  type="button"
                  aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
                  aria-pressed={stars === n}
                  onClick={() => setStars(n)}
                  className="p-1.5 rounded-lg hover:bg-ui-fill"
                >
                  <Star aria-hidden="true" className={`w-7 h-7 ${n <= stars ? 'fill-amber-400 text-amber-500' : 'text-ui-disabled'}`} />
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block text-xs font-semibold text-ui-text-2">
            Comment (you may leave it empty)
            <textarea value={comment} onChange={e => setComment(e.target.value)} maxLength={MAX_REVIEW} rows={5} className="ui-input mt-1 w-full font-normal" />
          </label>

          <p className="text-xs text-ui-muted">
            Everybody can read it on <a href="/reviews" target="_blank" rel="noopener noreferrer" className="underline">the reviews page</a>, with your first name, the stars, the comment and the date.
          </p>

          {note && (
            <p role={note.ok ? 'status' : 'alert'} className={`text-xs font-medium ${note.ok ? 'text-ui-success' : 'text-ui-danger'}`}>
              {note.text}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="ui-btn ui-btn-primary">
              {review ? 'Save changes' : 'Publish review'}
            </button>
            {review && !review.hidden && (
              <button type="button" disabled={busy} onClick={() => void run(async () => (await reviewsApi.remove(), null), 'Your review is removed.')} className="ui-btn ui-btn-secondary text-ui-danger">
                Remove my review
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
};
