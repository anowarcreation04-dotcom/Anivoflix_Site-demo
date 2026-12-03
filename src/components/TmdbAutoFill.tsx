import { useRef, useState } from "react";
import { collection, doc, getDocs, updateDoc } from "firebase/firestore";
import { Loader2, Wand2, Square } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/firebase";
import { fetchCast, matchTmdb } from "@/lib/tmdb";
import { moviesListCache, movieCache } from "@/lib/movies";

/**
 * Admin tool: goes through every post, finds it on TMDB by title + year and saves
 * tmdb_id, cast, and any MISSING poster / year / rating / backdrop.
 * Existing values are never overwritten, and posts without a confident match are skipped.
 * updated_at is not touched, so the "Latest Release" order does not change.
 */
export function TmdbAutoFill() {
  const [running, setRunning] = useState(false);
  const [redo, setRedo] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, matched: 0, skipped: 0, failed: 0 });
  const [log, setLog] = useState<string[]>([]);
  const stopRef = useRef(false);

  const addLog = (line: string) => setLog((l) => [line, ...l].slice(0, 80));

  const run = async () => {
    stopRef.current = false;
    setRunning(true);
    setLog([]);
    try {
      const snap = await getDocs(collection(db, "movies"));
      const docs = snap.docs;
      const stats = { done: 0, total: docs.length, matched: 0, skipped: 0, failed: 0 };
      setProgress({ ...stats });

      let index = 0;
      const worker = async () => {
        while (!stopRef.current) {
          const d = docs[index++];
          if (!d) return;
          const data: any = d.data();
          const title: string = data.title || "";
          try {
            const already = typeof data.tmdb_id === "number" && Array.isArray(data.cast) && data.cast.length > 0;
            if (already && !redo) {
              stats.skipped++;
            } else {
              const match = await matchTmdb(title, data.year ?? null, data.type || "Series");
              if (!match) {
                stats.skipped++;
                addLog(`✗ মেলেনি: ${title}`);
              } else {
                const cast = await fetchCast(match.mediaType, match.id);
                const patch: Record<string, unknown> = {
                  tmdb_id: match.id,
                  tmdb_type: match.mediaType,
                  cast,
                };
                if (!data.poster_url && match.poster_url) patch.poster_url = match.poster_url;
                if (!data.backdrop_url && match.backdrop_url) patch.backdrop_url = match.backdrop_url;
                if (!data.year && match.year) patch.year = match.year;
                if (!data.rating && match.rating) patch.rating = match.rating;
                await updateDoc(doc(db, "movies", d.id), patch);
                stats.matched++;
                addLog(`✓ ${title} → ${match.title} (${cast.length} cast)`);
              }
            }
          } catch (e: any) {
            stats.failed++;
            addLog(`! এরর: ${title} (${e?.message || e})`);
          }
          stats.done++;
          setProgress({ ...stats });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      moviesListCache.clear();
      movieCache.clear();
      toast.success(stopRef.current ? "বন্ধ করা হয়েছে" : "TMDB Auto Fill শেষ");
    } catch (e: any) {
      toast.error(`Auto Fill ব্যর্থ: ${e?.message || e}`);
    } finally {
      setRunning(false);
    }
  };

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-4 max-w-2xl">
      <p className="text-sm text-white/60 leading-relaxed">
        সব পোস্টের টাইটেল ও সাল দিয়ে TMDB-তে খুঁজে Cast সেভ করবে। পোস্টার, সাল, রেটিং আর ব্যাকড্রপ
        শুধু যেগুলো খালি আছে সেগুলোতেই বসবে, আগের কিছু বদলাবে না। যেগুলো মিলবে না সেগুলো বাদ যাবে।
      </p>

      <label className="flex items-center gap-2 text-xs text-white/70">
        <input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} disabled={running} />
        যাদের Cast আগেই সেভ করা আছে তাদেরও আবার করো
      </label>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="inline-flex items-center gap-2 px-4 h-9 rounded-lg bg-gradient-to-r from-purple-600 to-pink-600 text-sm font-semibold disabled:opacity-50"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
          {running ? "চলছে..." : "সব কন্টেন্টে অটো ফিল শুরু করো"}
        </button>
        {running && (
          <button
            type="button"
            onClick={() => { stopRef.current = true; }}
            className="inline-flex items-center gap-2 px-3 h-9 rounded-lg bg-white/10 text-sm"
          >
            <Square className="w-3.5 h-3.5" /> Stop
          </button>
        )}
      </div>

      {progress.total > 0 && (
        <div className="space-y-2">
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-white/60">
            {progress.done}/{progress.total} · সফল {progress.matched} · বাদ {progress.skipped} · এরর {progress.failed}
          </p>
        </div>
      )}

      {log.length > 0 && (
        <div className="max-h-64 overflow-y-auto rounded-lg bg-black/40 border border-white/10 p-3 text-[11px] font-mono text-white/70 space-y-0.5">
          {log.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}
    </div>
  );
}
