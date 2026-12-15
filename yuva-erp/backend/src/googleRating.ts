// The Google rating of a coaching (for example 4.8 from 52 reviews) shown on its card, taken from Google by itself.
//
// It needs a Google Cloud key with "Places API (New)" turned on: GOOGLE_PLACES_API_KEY (in backend/.env, or in the
// settings of the hosting service). Without the key nothing is asked and nothing is shown. The key stays on the server.
//
// The coaching is looked up by its name and address (one request). The answer is kept in memory for some hours so
// that the home page does not ask Google for every visitor (it costs money after the free part of Google's month).
// A Google listing is taken only when its name shares a word with the coaching's name (a wrong match is worse than none).

export interface GoogleRating {
  rating: number; // 0 to 5, one decimal
  count: number;
  place: string; // the name of the Google listing it was taken from
}

type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<any> }>;

let fetcher: Fetcher = (url, init) => fetch(url, init);
/** For the tests: a fake Google. */
export function overrideFetcher(fn: Fetcher | null): void {
  fetcher = fn ?? ((url, init) => fetch(url, init));
}

const GOOD_FOR = 12 * 60 * 60 * 1000; // an answer is used for 12 hours
const BAD_FOR = 10 * 60 * 1000; // a failed or empty answer is not asked again for 10 minutes
const WAIT_MAX = 2500; // the home page never waits longer than this for Google

const remembered = new Map<string, { at: number; ttl: number; query: string; value: GoogleRating | null }>();

const COMMON = new Set(['the', 'and', 'coaching', 'classes', 'institute', 'academy', 'centre', 'center']);
const wordsOf = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
/** The words that tell one coaching from another (a name made only of common words keeps them all). */
const namingWords = (s: string): string[] => {
  const all = wordsOf(s);
  const own = all.filter((w) => w.length >= 3 && !COMMON.has(w));
  return own.length ? own : all;
};

/** The Google rating of a coaching, or null (no key, not found, Google did not answer). Never throws. */
export async function googleRatingOf(orgId: string, name: string, address: string): Promise<GoogleRating | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key || !name.trim()) return null;
  const query = [name, address].map((s) => s.trim()).filter(Boolean).join(', ');
  const before = remembered.get(orgId);
  if (before && before.query === query && Date.now() - before.at < before.ttl) return before.value;

  let value: GoogleRating | null = null;
  let ttl = BAD_FOR;
  try {
    const res = await fetcher('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.displayName,places.rating,places.userRatingCount',
      },
      body: JSON.stringify({ textQuery: query, maxResultCount: 1, languageCode: 'en', regionCode: 'IN' }),
      signal: AbortSignal.timeout(WAIT_MAX),
    });
    if (res.ok) {
      const place = (await res.json())?.places?.[0];
      const title = String(place?.displayName?.text ?? '');
      const rating = Number(place?.rating);
      const count = Number(place?.userRatingCount);
      const mine = new Set(namingWords(name));
      if (title && rating > 0 && rating <= 5 && count > 0 && wordsOf(title).some((w) => mine.has(w))) {
        value = { rating: Math.round(rating * 10) / 10, count: Math.round(count), place: title.slice(0, 120) };
        ttl = GOOD_FOR;
      }
    }
  } catch {
    /* Google did not answer in time: the card simply has no Google rating for now */
  }
  remembered.set(orgId, { at: Date.now(), ttl, query, value });
  return value;
}

export const forgetGoogleRatings = (): void => remembered.clear();
