// TMDB (The Movie Database) helper — used by the admin panel to auto-fill
// year, rating, poster and backdrop when a title is typed.
//
// API key: put it in .env as VITE_TMDB_API_KEY=xxxxxxxx (build-time variable),
// or paste it into TMDB_API_KEY_FALLBACK below.
// Both a v3 API key (32 chars) and a v4 "Read Access Token" (starts with "eyJ") work.

const TMDB_API_KEY_FALLBACK = "756104f13b53740e56393deb93f68d1f";

const API_KEY: string =
  ((import.meta as any).env?.VITE_TMDB_API_KEY as string | undefined)?.trim() ||
  TMDB_API_KEY_FALLBACK;

const API_BASE = "https://api.themoviedb.org/3";
const IMG_BASE = "https://image.tmdb.org/t/p";

export type TmdbResult = {
  id: number;
  mediaType: "movie" | "tv";
  title: string;
  year: number | null;
  rating: number | null;
  overview: string;
  poster_url: string | null;
  backdrop_url: string | null;
  poster_thumb: string | null;
};

export const hasTmdbKey = () => API_KEY.length > 0;

const buildUrl = (path: string, params: Record<string, string>) => {
  const url = new URL(`${API_BASE}${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  // v4 read-access tokens go in the header, v3 keys go in the query string.
  if (!API_KEY.startsWith("eyJ")) url.searchParams.set("api_key", API_KEY);
  return url.toString();
};

const buildInit = (signal?: AbortSignal): RequestInit => ({
  signal,
  headers: API_KEY.startsWith("eyJ")
    ? { Authorization: `Bearer ${API_KEY}`, accept: "application/json" }
    : { accept: "application/json" },
});

/**
 * Search TMDB. `Movie` content searches movies; everything else
 * (Series, Anime, Serial, TV Show, ...) searches TV shows.
 */
export async function searchTmdb(
  query: string,
  contentType: string,
  signal?: AbortSignal,
): Promise<TmdbResult[]> {
  const q = query.trim();
  if (!q || !hasTmdbKey()) return [];

  const mediaType: "movie" | "tv" = contentType === "Movie" ? "movie" : "tv";
  const res = await fetch(
    buildUrl(`/search/${mediaType}`, { query: q, include_adult: "false", language: "en-US", page: "1" }),
    buildInit(signal),
  );
  if (!res.ok) throw new Error(`TMDB error ${res.status}`);
  const data = await res.json();

  return (data.results || []).slice(0, 8).map((r: any): TmdbResult => {
    const date: string = (mediaType === "movie" ? r.release_date : r.first_air_date) || "";
    const year = date ? parseInt(date.slice(0, 4), 10) : NaN;
    const rating = typeof r.vote_average === "number" && r.vote_average > 0
      ? Math.round(r.vote_average * 10) / 10
      : null;
    return {
      id: r.id,
      mediaType,
      title: (mediaType === "movie" ? r.title : r.name) || "",
      year: Number.isFinite(year) ? year : null,
      rating,
      overview: r.overview || "",
      poster_url: r.poster_path ? `${IMG_BASE}/w500${r.poster_path}` : null,
      backdrop_url: r.backdrop_path ? `${IMG_BASE}/w1280${r.backdrop_path}` : null,
      poster_thumb: r.poster_path ? `${IMG_BASE}/w92${r.poster_path}` : null,
    };
  });
}
