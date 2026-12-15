import { request } from './api';

// The reviews of BatchSetu: the public list, the own review, and the list of the Super Admin.

export interface PublicReview {
  id: string;
  name: string; // the first name only
  stars: number;
  comment: string;
  date: string; // YYYY-MM-DD
}

export interface OwnReview {
  stars: number;
  comment: string;
  hidden: boolean;
}

export const MAX_REVIEW = 500;

export const reviewsApi = {
  list: () => request<{ count: number; average: number; reviews: PublicReview[] }>('GET', '/public/reviews', undefined, { auth: false }),
  mine: () => request<{ review: OwnReview | null }>('GET', '/reviews/mine').then(r => r.review),
  save: (stars: number, comment: string) => request<{ review: OwnReview }>('PUT', '/reviews/mine', { stars, comment }).then(r => r.review),
  remove: () => request<unknown>('DELETE', '/reviews/mine'),
  all: () => request<{ reviews: (PublicReview & { hidden: boolean })[] }>('GET', '/super/reviews').then(r => r.reviews),
  setHidden: (id: string, hidden: boolean) => request<unknown>('PUT', `/super/reviews/${id}`, { hidden })
};
