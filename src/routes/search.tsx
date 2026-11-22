import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpLeft, Search as SearchIcon, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Header } from "@/components/Header";
import { MovieCard } from "@/components/MovieCard";
import { fetchSearchMovies } from "@/lib/movies";

export const Route = createFileRoute("/search")({
  validateSearch: z.object({ q: z.string().optional().default("") }),
  head: () => ({
    meta: [
      { title: "Search — Anivoflix.Com" },
      { name: "description", content: "Search the Anivoflix.Com catalog to find movies and series by title across every genre." },
      { property: "og:title", content: "Search — Anivoflix.Com" },
      { property: "og:description", content: "Search the Anivoflix.Com catalog to find movies and series by title across every genre." },
      { property: "og:url", content: "https://anivoflix.com/search" },
    ],
    links: [{ rel: "canonical", href: "https://anivoflix.com/search" }],
  }),
  component: SearchPage,
});

const MAX_SUGGESTIONS = 8;

function SearchPage() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [text, setText] = useState(q);
  // `term` is the search that has actually been run (shows poster results).
  const [term, setTerm] = useState(q.trim());
  // While typing, only the name suggestions are shown. After a suggestion is
  // tapped (or Enter is pressed) the search runs and results are shown.
  const [typing, setTyping] = useState(false);
  const [liveTerm, setLiveTerm] = useState("");

  // Debounce what is typed so suggestions update live without hammering the DB.
  useEffect(() => {
    const t = window.setTimeout(() => setLiveTerm(text.trim()), 200);
    return () => window.clearTimeout(t);
  }, [text]);

  const { data: suggestionMovies = [], isFetching: suggesting } = useQuery({
    queryKey: ["movies", "search", liveTerm],
    queryFn: () => fetchSearchMovies(liveTerm),
    enabled: typing && !!liveTerm,
  });

  const { data: movies = [], isFetching } = useQuery({
    queryKey: ["movies", "search", term],
    queryFn: () => fetchSearchMovies(term),
    enabled: !!term && !typing,
  });

  // Unique titles, best (starts-with) matches first, capped.
  const suggestions = (() => {
    const low = liveTerm.toLowerCase();
    const seen = new Set<string>();
    const titles: string[] = [];
    for (const m of suggestionMovies as any[]) {
      const key = m.title.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      titles.push(m.title.trim());
    }
    titles.sort((a, b) => Number(b.toLowerCase().startsWith(low)) - Number(a.toLowerCase().startsWith(low)));
    return titles.slice(0, MAX_SUGGESTIONS);
  })();

  const runSearch = (value: string) => {
    const next = value.trim();
    setText(value);
    setTerm(next);
    setTyping(false);
    inputRef.current?.blur();
    navigate({ to: "/search", search: { q: next }, replace: true });
  };

  const goBack = () => {
    if (window.history.length > 1) router.history.back();
    else navigate({ to: "/" });
  };

  return (
    <div className="min-h-screen pb-28">
      {/* Desktop keeps the normal site header */}
      <div className="hidden md:block">
        <Header />
      </div>

      {/* Full-width search bar (replaces the logo on mobile) */}
      <div className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b border-white/10 md:static md:border-0 md:bg-transparent">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex items-center gap-2">
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            className="md:hidden p-2 -ml-1 rounded-full text-white/80 hover:text-white hover:bg-white/10 shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) runSearch(text);
            }}
            className="flex-1 flex items-center gap-2 bg-white/5 border border-white/10 rounded-full h-11 px-4 focus-within:border-pink-400 transition"
          >
            <SearchIcon className="h-4 w-4 text-white/50 shrink-0" />
            <input
              ref={inputRef}
              autoFocus
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setTyping(true);
              }}
              onFocus={() => {
                if (text.trim() && text.trim() !== term) setTyping(true);
              }}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Search movies, series, anime…"
              aria-label="Search posts"
              className="flex-1 min-w-0 bg-transparent outline-none text-sm text-white placeholder:text-white/40 [&::-webkit-search-cancel-button]:hidden"
            />
            {text && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setText("");
                  setTyping(true);
                  inputRef.current?.focus();
                }}
                className="p-1 rounded-full text-white/60 hover:text-white shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>
        </div>
      </div>

      {typing ? (
        /* Typing: name suggestions only. Tapping one runs that search. */
        <div className="max-w-7xl mx-auto sm:px-6">
          {!text.trim() ? (
            <p className="text-muted-foreground text-center py-16 px-4">Type a title to search the catalog.</p>
          ) : suggestions.length === 0 ? (
            <p className="text-muted-foreground text-center py-16 px-4">
              {suggesting || liveTerm !== text.trim() ? "Searching…" : `No matches for "${text.trim()}".`}
            </p>
          ) : (
            <ul>
              {suggestions.map((title) => (
                <li key={title}>
                  <button
                    type="button"
                    onClick={() => runSearch(title)}
                    className="w-full flex items-center gap-3 px-4 py-3.5 text-left text-sm text-white border-b border-white/5 hover:bg-white/5 active:bg-white/10"
                  >
                    <SearchIcon className="h-4 w-4 text-white/40 shrink-0" />
                    <span className="flex-1 truncate">{title}</span>
                    <ArrowUpLeft className="h-4 w-4 text-white/40 shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          {!term ? (
            <p className="text-muted-foreground text-center py-16">Type a title to search the catalog.</p>
          ) : isFetching && movies.length === 0 ? (
            <p className="text-muted-foreground text-center py-16">Searching…</p>
          ) : movies.length === 0 ? (
            <p className="text-muted-foreground text-center py-16">No matches for "{term}". Try a different title.</p>
          ) : (
            <>
              <p className="text-sm text-white/50 mb-4">
                {movies.length} result{movies.length === 1 ? "" : "s"} for <span className="text-gradient-neon font-semibold">"{term}"</span>
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {movies.map((m: any) => <MovieCard key={m.id} movie={m} />)}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
