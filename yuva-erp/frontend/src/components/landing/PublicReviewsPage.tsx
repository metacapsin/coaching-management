import React, { useEffect, useState } from 'react';
import { ArrowLeft, MessageSquare } from 'lucide-react';
import { reviewsApi } from '../utils/reviewsApi';
import type { PublicReview } from '../utils/reviewsApi';
import { Stars } from '../ui/Stars';
import { EmptyState } from '../ui/EmptyState';
import { formatDate, plural } from '../utils/helpers';

// The reviews of BatchSetu, open to anybody (/reviews). Only what the writer chose to say: no role and no coaching.
export const PublicReviewsPage: React.FC = () => {
  const [data, setData] = useState<{ count: number; average: number; reviews: PublicReview[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const before = document.title;
    document.title = 'BatchSetu reviews';
    reviewsApi.list().then(setData).catch(() => setFailed(true));
    return () => {
      document.title = before;
    };
  }, []);

  return (
    <div className="ui-layer min-h-screen bg-ui-bg text-ui-text py-8 px-4">
      <main className="ui-card max-w-3xl mx-auto p-5 sm:p-8">
        <h1 className="ui-title">BatchSetu reviews</h1>
        <p className="ui-subtitle mt-1">What people who use BatchSetu say about it.</p>

        {failed ? (
          <p role="alert" className="mt-6 text-sm text-ui-danger">The reviews could not be loaded. Please reload the page.</p>
        ) : !data ? (
          <p className="mt-6 text-sm text-ui-muted">Loading...</p>
        ) : data.count === 0 ? (
          <EmptyState icon={MessageSquare} title="No reviews yet" />
        ) : (
          <>
            <div className="mt-6 flex items-center gap-3">
              <span className="text-3xl font-bold leading-none">{data.average.toFixed(1)}</span>
              <Stars value={data.average} className="w-5 h-5" />
              <span className="text-xs text-ui-muted">{plural(data.count, 'review')}</span>
            </div>
            <ul className="mt-4 divide-y divide-ui-border border-t border-ui-border">
              {data.reviews.map(r => (
                <li key={r.id} className="py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sm font-semibold">{r.name}</span>
                    <Stars value={r.stars} />
                    <span className="text-xs text-ui-muted">{formatDate(r.date)}</span>
                  </div>
                  {r.comment && <p className="mt-1.5 text-sm text-ui-text-2 whitespace-pre-wrap break-words">{r.comment}</p>}
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="mt-8 pt-6 border-t border-ui-border flex justify-center">
          <a href="/" className="ui-btn ui-btn-primary">
            <ArrowLeft className="w-4 h-4" />
            Back to BatchSetu
          </a>
        </div>
      </main>
    </div>
  );
};
