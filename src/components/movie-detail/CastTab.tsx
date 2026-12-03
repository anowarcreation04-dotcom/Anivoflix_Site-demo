import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Star, User } from "lucide-react";
import { MovieCard } from "@/components/MovieCard";
import { fetchCatalog, type Movie } from "@/lib/movies";
import { fetchPersonCredits, normTitle, type CastMember } from "@/lib/tmdb";
import { cn } from "@/lib/utils";

// The first N people in TMDB billing order are the leads and get the "Main" tag.
const MAIN_CAST_COUNT = 2;

type Props = {
  currentMovieId: string;
  cast: CastMember[];
};

/**
 * "Cast" tab: the people acting in this drama. Tapping one lists every post on
 * this site that the same actor appears in (matched through TMDB credits).
 */
export function CastTab({ currentMovieId, cast }: Props) {
  const [selected, setSelected] = useState<CastMember | null>(null);

  const credits = useQuery({
    queryKey: ["tmdb-person-credits", selected?.id],
    enabled: Boolean(selected),
    queryFn: () => fetchPersonCredits(selected!.id),
    staleTime: 3_600_000,
    refetchOnWindowFocus: false,
  });

  const catalog = useQuery({
    queryKey: ["catalog-all"],
    enabled: Boolean(selected),
    queryFn: fetchCatalog,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const related = useMemo<Movie[]>(() => {
    if (!credits.data || !catalog.data) return [];
    const byTmdb = new Set(credits.data.map((c) => `${c.mediaType}:${c.id}`));
    const byTitle = new Map<string, { year: number | null }[]>();
    for (const c of credits.data) {
      const key = normTitle(c.title);
      if (!key) continue;
      byTitle.set(key, [...(byTitle.get(key) || []), { year: c.year }]);
    }
    return catalog.data.filter((m) => {
      if (m.tmdb_id && m.tmdb_type && byTmdb.has(`${m.tmdb_type}:${m.tmdb_id}`)) return true;
      const entries = byTitle.get(normTitle(m.title));
      if (!entries) return false;
      if (!m.year) return true;
      return entries.some((e) => e.year == null || Math.abs(e.year - (m.year as number)) <= 1);
    });
  }, [credits.data, catalog.data]);

  const loading = Boolean(selected) && (credits.isLoading || catalog.isLoading);

  return (
    <section className="mt-4 pb-10">
      {/* One row, swipe left/right. Billing order from TMDB, so the leads come first. */}
      <div className="flex gap-3.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:-mx-6 sm:px-6 pb-2 snap-x">
        {cast.map((p, i) => {
          const active = selected?.id === p.id;
          const isMain = i < MAIN_CAST_COUNT;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelected(active ? null : p)}
              className="group relative shrink-0 w-[76px] sm:w-24 flex flex-col items-center text-center snap-start focus:outline-none"
            >
              <span className="relative">
                <span
                  className={cn(
                    "block w-[72px] h-[72px] sm:w-24 sm:h-24 rounded-full overflow-hidden bg-white/5 ring-2 transition flex items-center justify-center",
                    active
                      ? "ring-red-500"
                      : isMain
                        ? "ring-amber-400/80 group-hover:ring-amber-300"
                        : "ring-white/10 group-hover:ring-white/40",
                  )}
                >
                  {p.profile_url ? (
                    <img src={p.profile_url} alt={p.name} loading="lazy" className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-6 h-6 text-white/30" />
                  )}
                </span>
                {isMain && (
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-1.5 py-[1px] text-[8px] font-extrabold uppercase tracking-wider text-black shadow-[0_2px_6px_rgba(0,0,0,0.5)] ring-1 ring-black/40">
                    <Star className="w-2 h-2 fill-current" /> Main
                  </span>
                )}
              </span>
              <span className={cn("mt-2.5 text-[11px] leading-tight font-semibold line-clamp-2", active ? "text-red-400" : "text-white/85")}>
                {p.name}
              </span>
              {p.character && (
                <span className="text-[10px] leading-tight text-white/40 line-clamp-1 w-full">{p.character}</span>
              )}
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="mt-6">
          <h3 className="text-sm font-bold mb-3 flex items-baseline gap-2">
            <span className="text-red-400">{selected.name}</span>
            <span className="text-white/80">Dramas &amp; Movies</span>
            {!loading && <span className="text-[11px] font-medium text-white/40">{related.length}</span>}
          </h3>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-white/50" />
            </div>
          ) : related.length === 0 ? (
            <p className="text-xs text-white/45 py-4">No other titles with this actor on the site yet.</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
              {related.map((m) => (
                <div key={m.id} className={cn(m.id === currentMovieId && "opacity-60")}>
                  <MovieCard movie={m} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
