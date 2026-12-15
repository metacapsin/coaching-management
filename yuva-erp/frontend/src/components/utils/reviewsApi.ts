import { request } from './api';

// The public reviews of the coachings (nobody signs in to read or write one), and the list of the Super Admin.

export interface PublicReview {
  id: string;
  name: string;
  stars: number;
  comment: string;
  date: string; // YYYY-MM-DD
}

export interface Rating {
  count: number;
  average: number;
  distribution?: Record<number, number>; // how many reviews have 5, 4, 3, 2, 1 stars
}

export type CoachingReviews = Rating & { reviews: PublicReview[] };

export const MAX_REVIEW = 500;

const path = (orgId: string) => `/public/reviews/${encodeURIComponent(orgId)}`;

export const reviewsApi = {
  list: (orgId: string) => request<CoachingReviews>('GET', path(orgId), undefined, { auth: false }),
  add: (orgId: string, review: { name: string; stars: number; comment: string; website?: string }) => request<CoachingReviews>('POST', path(orgId), review, { auth: false }),
  all: () => request<{ reviews: (PublicReview & { coaching: string; hidden: boolean })[] }>('GET', '/super/reviews').then(r => r.reviews),
  setHidden: (id: string, hidden: boolean) => request<unknown>('PUT', `/super/reviews/${id}`, { hidden })
};
