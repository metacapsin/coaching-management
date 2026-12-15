import { request } from './api';

// The reviews of BatchSetu: the public list, and the list of the Super Admin.

export interface PublicReview {
  id: string;
  name: string; // the first name only
  stars: number;
  comment: string;
  date: string; // YYYY-MM-DD
}

export const reviewsApi = {
  list: () => request<{ count: number; average: number; reviews: PublicReview[] }>('GET', '/public/reviews', undefined, { auth: false }),
  all: () => request<{ reviews: (PublicReview & { hidden: boolean })[] }>('GET', '/super/reviews').then(r => r.reviews),
  setHidden: (id: string, hidden: boolean) => request<unknown>('PUT', `/super/reviews/${id}`, { hidden })
};
