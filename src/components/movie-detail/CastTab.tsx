import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, User } from "lucide-react";
import { MovieCard } from "@/components/MovieCard";
import { fetchCatalog, type Movie } from "@/lib/movies";
import { fetchPersonCredits, normTitle, type CastMember } from "@/lib/tmdb";
import { cn } from "@/lib/utils";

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
      <div className="grid grid-cols-4 sm:grid-cols-6 gap-x-2 gap-y-4">
        {cast.map((p) => {
          const active = selected?.id === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelected(active ? null : p)}
              className="group flex flex-col items-center text-center focus:outline-none"
            >
              <span
                className={cn(
                  "w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden bg-white/5 ring-2 transition flex items-center justify-center",
                  active ? "ring-red-500" : "ring-white/10 group-hover:ring-white/40",
                )}
              >
                {p.profile_url ? (
                  <img src={p.profile_url} alt={p.name} loading="lazy" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-6 h-6 text-white/30" />
                )}
              </span>
              <span className={cn("mt-1.5 text-[11px] leading-tight font-semibold line-clamp-2", active ? "text-red-400" : "text-white/85")}>
                {p.name}
              </span>
              {p.character && (
                <span className="text-[10px] leading-tight text-white/40 line-clamp-1">{p.character}</span>
              )}
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="mt-6">
          <h3 className="text-sm font-bold mb-3">
            <span className="text-red-400">{selected.name}</span> এর সব ড্রামা
          </h3>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-white/50" />
            </div>
          ) : related.length === 0 ? (
            <p className="text-xs text-white/45 py-4">এই সাইটে এই শিল্পীর আর কোনো কন্টেন্ট পাওয়া যায়নি।</p>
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
