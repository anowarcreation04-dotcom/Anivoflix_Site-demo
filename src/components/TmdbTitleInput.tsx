import { useEffect, useRef, useState } from "react";
import { Loader2, Star } from "lucide-react";
import { Input } from "@/components/ui/input";
import { hasTmdbKey, searchTmdb, type TmdbResult } from "@/lib/tmdb";

type Props = {
  value: string;
  contentType: string;
  onChange: (title: string) => void;
  onPick: (result: TmdbResult) => void;
  placeholder?: string;
};

/**
 * Title field for the admin "Add / Edit content" dialog.
 * While the admin types, TMDB is searched (debounced) and matching titles are
 * listed. Tapping one fills year, rating, poster and backdrop automatically.
 */
export function TmdbTitleInput({ value, contentType, onChange, onPick, placeholder }: Props) {
  const [results, setResults] = useState<TmdbResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  // Set right after a pick, so the title we just wrote does not trigger a new search.
  const skipNextSearch = useRef(false);

  useEffect(() => {
    if (skipNextSearch.current) {
      skipNextSearch.current = false;
      return;
    }
    const q = value.trim();
    if (q.length < 2 || !hasTmdbKey()) {
      setResults([]);
      setError("");
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const found = await searchTmdb(q, contentType, controller.signal);
        setResults(found);
        setOpen(true);
      } catch (e: any) {
        if (e?.name !== "AbortError") setError("TMDB সার্চ করা যায়নি");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, contentType]);

  // Close the list when tapping outside.
  useEffect(() => {
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, []);

  const pick = (r: TmdbResult) => {
    skipNextSearch.current = true;
    setOpen(false);
    setResults([]);
    onPick(r);
  };

  return (
    <div ref={wrapRef} className="relative">
      <Input
        placeholder={placeholder || "Inception"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        className="bg-white/5 border-white/10 h-8 text-xs px-2 pr-7"
      />
      {loading && <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin text-white/40" />}

      {!hasTmdbKey() && value.trim().length >= 2 && (
        <p className="mt-1 text-[10px] text-amber-300/80">
          TMDB API key বসানো নেই — VITE_TMDB_API_KEY সেট করুন।
        </p>
      )}
      {error && <p className="mt-1 text-[10px] text-red-300/80">{error}</p>}

      {open && results.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-[#111] shadow-2xl">
          {results.map((r) => (
            <button
              key={`${r.mediaType}-${r.id}`}
              type="button"
              onClick={() => pick(r)}
              className="flex w-full items-center gap-2 border-b border-white/5 px-2 py-1.5 text-left last:border-b-0 hover:bg-white/10"
            >
              {r.poster_thumb ? (
                <img src={r.poster_thumb} alt="" className="h-12 w-8 shrink-0 rounded object-cover bg-white/5" />
              ) : (
                <div className="h-12 w-8 shrink-0 rounded bg-white/5" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-white/90">{r.title}</p>
                <p className="flex items-center gap-1.5 text-[10px] text-white/50">
                  <span>{r.year ?? "—"}</span>
                  {r.rating !== null && (
                    <span className="flex items-center gap-0.5 text-yellow-400/90">
                      <Star className="h-2.5 w-2.5 fill-current" />
                      {r.rating}
                    </span>
                  )}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
