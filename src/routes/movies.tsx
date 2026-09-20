import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Header } from "@/components/Header";
import { MovieCard } from "@/components/MovieCard";
import { fetchMovies } from "@/lib/movies";

export const Route = createFileRoute("/movies")({
  head: () => ({
    meta: [
      { title: "Movies — AnivoFlix" },
      { name: "description", content: "Browse movies on AnivoFlix." },
      { property: "og:title", content: "Movies — AnivoFlix" },
      { property: "og:description", content: "Browse movies on AnivoFlix." },
    ],
    links: [{ rel: "canonical", href: "https://anivoflix.com/movies" }],
  }),
  component: MoviesPage,
});

function MoviesPage() {
  const [visibleCount, setVisibleCount] = useState(24);
  
  // লিমিট ১০০০ করা হয়েছে যাতে সব মুভি একসাথে লোড হয়
  const { data: allMovies = [], isLoading } = useQuery({
    queryKey: ["movies", "all-movies-page-v3"],
    queryFn: () => fetchMovies({ onlyPublished: true, limitCount: 1000 }),
  });

  // নিখুঁত ফিল্টারিং: যেগুলোর টাইপ সিরিজ বা টিভি শো নয়, সেগুলো মুভি হিসেবে গণ্য হবে
  const movies = allMovies.filter((m: any) => {
    const t = (m.type || "").toLowerCase();
    const c = (m.category || "").toLowerCase();
    
    // যদি স্পষ্ট সিরিজ বা ড্রামা/অ্যানিমে হয়, তবে বাদ যাবে
    const isSeries = t.includes("series") || c.includes("series") || 
                     t.includes("tv") || c.includes("tv") || 
                     t.includes("drama") || c.includes("drama") ||
                     t.includes("anime") || c.includes("anime");

    return !isSeries;
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-6 pb-4">
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight">
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-white via-[#FFE7BE] to-[#9333EA]">All Movies</span>
        </h1>
        <p className="text-white/50 text-xs sm:text-sm mt-1">Browse all uploaded movies ({movies.length} movies found).</p>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 pb-10 mt-6">
        {isLoading ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5 sm:gap-4">
            {Array.from({ length: 14 }).map((_, i) => (
              <div key={i} className="aspect-[2/3] rounded-2xl bg-white/5" />
            ))}
          </div>
        ) : movies.length === 0 ? (
          <div className="text-center py-20 text-white/40">No movies found.</div>
        ) : (
          <>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5 sm:gap-4">
            {movies.slice(0, visibleCount).map((m: any) => (
              <MovieCard key={m.id} movie={m} />
            ))}
          </div>
          
          {/* মুভির সংখ্যা visibleCount এর বেশি হলেই Show More বাটন দেখাবে */}
          {visibleCount < movies.length && (
            <div className="flex justify-center mt-8">
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + 24)}
                className="px-7 py-3 rounded-xl bg-white/10 border border-white/15 text-white font-semibold hover:bg-white/15 transition shadow-lg"
              >
                Show More ({movies.length - visibleCount} more)
              </button>
            </div>
          )}
          </>
        )}
      </div>
    </div>
  );
}