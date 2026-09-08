import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { MovieCard, MovieRow } from "@/components/MovieCard";
import { HeroSlider } from "@/components/HeroSlider";
import { fetchMovies } from "@/lib/movies";
import { useEffect, useRef, useState } from "react";

export const Route = createFileRoute("/")({
  // Fetch the above-the-fold data on the server so the first HTML the
  // browser gets already has real content — the client then reuses this
  // via initialData instead of re-fetching from scratch after hydration.
  // This removes one full network round-trip (JS parse → Firestore →
  // render) from what the person actually has to wait through.
  loader: async () => {
    try {
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 1200));
      const [newest, trending, featured] = await Promise.race([
        Promise.all([
          fetchMovies({ onlyPublished: true, limitCount: 12 }),
          fetchMovies({ onlyPublished: true, trendingOnly: true, limitCount: 12 }),
          fetchMovies({ onlyPublished: true, featured: true }),
        ]),
        timeout,
      ]);
      return { newest, trending, featured };
    } catch {
      return { newest: [], trending: [], featured: [] };
    }
  },
  head: () => ({
    meta: [
      { title: "AnivoFlix" },
      { name: "description", content: "Discover movies, series and mini dramas on AnivoFlix." },
      { property: "og:title", content: "AnivoFlix" },
      { property: "og:description", content: "Discover movies, series and mini dramas on AnivoFlix." },
      { property: "og:url", content: "https://anivoflix.com/" },
    ],
    links: [{ rel: "canonical", href: "https://anivoflix.com/" }],
  }),
  component: Home_,
});

function Home_() {
  const loaderData = Route.useLoaderData();
  const [showAllNew, setShowAllNew] = useState(false);
  const [loadLanguageRows, setLoadLanguageRows] = useState(false);
  const languageRowsRef = useRef<HTMLDivElement>(null);

  // Fetch lower-priority language rows only when the user is actually
  // approaching them. This avoids competing with the first paint on mobile.
  useEffect(() => {
    const target = languageRowsRef.current;
    if (!target || loadLanguageRows) return;
    if (!("IntersectionObserver" in window)) {
      setLoadLanguageRows(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setLoadLanguageRows(true);
          observer.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [loadLanguageRows]);

  const { data: newest = [], isLoading: newestLoading } = useQuery({
    queryKey: ["home", "new-release", showAllNew ? "all" : "initial"],
    queryFn: () => fetchMovies({ onlyPublished: true, limitCount: showAllNew ? 60 : 12 }),
    initialData: !showAllNew && loaderData?.newest?.length ? loaderData.newest : undefined,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    gcTime: 600_000,
  });

  const { data: featured = [], isLoading: featuredLoading } = useQuery({
    queryKey: ["home", "featured-slider"],
    queryFn: () => fetchMovies({ onlyPublished: true, featured: true }),
    initialData: loaderData?.featured?.length ? loaderData.featured : undefined,
    staleTime: 10_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: false,
    gcTime: 600_000,
  });

  const { data: trending = [], isLoading: trendingLoading } = useQuery({
    queryKey: ["home", "trending"],
    queryFn: () => fetchMovies({ onlyPublished: true, trendingOnly: true, limitCount: 12 }),
    initialData: loaderData?.trending?.length ? loaderData.trending : undefined,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    gcTime: 600_000,
  });

  const { data: bengali = [], isLoading: bengaliLoading } = useQuery({
    queryKey: ["home", "bengali"],
    queryFn: () => fetchMovies({ onlyPublished: true, language: "Bengali", limitCount: 12 }),
    enabled: loadLanguageRows,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    gcTime: 600_000,
  });

  const { data: hindi = [], isLoading: hindiLoading } = useQuery({
    queryKey: ["home", "hindi"],
    queryFn: () => fetchMovies({ onlyPublished: true, language: "Hindi", limitCount: 12 }),
    enabled: loadLanguageRows,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    gcTime: 600_000,
  });

  const homeLoading = newestLoading || trendingLoading || featuredLoading;
  const newVisible = showAllNew ? newest : newest.slice(0, 12);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col pb-20 md:pb-0">
      <Header />

      {homeLoading ? (
        <div className="w-full h-[240px] sm:h-[340px] md:h-[400px] lg:h-[460px] bg-white/5 relative flex items-center justify-center">
          <div className="text-white/20 font-black text-4xl tracking-tighter uppercase italic select-none">Loading...</div>
        </div>
      ) : (
        <HeroSlider movies={featured.length > 0 ? featured : newest.slice(0, 5)} intervalMs={2500} />
      )}

      <div className="max-w-7xl mx-auto py-10 space-y-10 w-full flex-1 px-4">
        <MovieRow title="Trending" movies={trending.slice(0, 12)} isLoading={trendingLoading} />

        <section className="space-y-4">
          <div className="flex items-center justify-between px-3 sm:px-6">
            <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <span className="w-1 h-5 rounded-full bg-gradient-to-b from-purple-500 to-pink-400" />
              New Release
            </h2>
          </div>
          {newestLoading ? (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4 px-3 sm:px-6">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] rounded-2xl bg-white/[0.04] border border-white/5" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4 px-3 sm:px-6">
              {newVisible.map((movie: any) => (
                <div key={movie.id} className="min-w-0">
                  <MovieRowCard movie={movie} />
                </div>
              ))}
            </div>
          )}
          {!newestLoading && !showAllNew && newest.length >= 12 && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowAllNew(true)}
                className="rounded-full border border-white/10 bg-white/5 px-5 py-2 text-xs font-bold uppercase tracking-widest text-white/70 hover:text-white hover:border-pink-400/50 hover:bg-pink-400/10 transition"
              >
                Show More
              </button>
            </div>
          )}
          {showAllNew && !newestLoading && newest.length > 12 && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowAllNew(false)}
                className="rounded-full border border-white/10 bg-white/5 px-5 py-2 text-xs font-bold uppercase tracking-widest text-white/70 hover:text-white hover:border-pink-400/50 hover:bg-pink-400/10 transition"
              >
                Show Less
              </button>
            </div>
          )}
        </section>

        <div ref={languageRowsRef} className="below-fold-section">
          <MovieRow title="Bengali" movies={bengali} isLoading={bengaliLoading} />
          <MovieRow title="Hindi" movies={hindi} isLoading={hindiLoading} />
        </div>
      </div>
    </div>
  );
}

function MovieRowCard({ movie }: { movie: any }) {
  return <MovieCard movie={movie} />;
}
