import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, ExternalLink } from "lucide-react";
import { fetchNotices } from "@/lib/notices";

const HEAD_FONT = { fontFamily: "'Baloo Da 2', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif" } as const;
const BODY_FONT = { fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', sans-serif" } as const;

const ROTATE_MS = 4000;
// The notice box has a fixed size. Long text shrinks (from MAX_FS down to
// MIN_FS) until everything fits inside the box.
const MAX_FS = 15;
const MIN_FS = 9;
const CONTENT_HEIGHT = 88; // px

export function NoticeBoard() {
  const [index, setIndex] = useState(0);

  const { data } = useQuery({
    queryKey: ["site", "notices"],
    queryFn: fetchNotices,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const items = (data?.items ?? []).filter((i) => i.is_active && (i.title.trim() || i.text.trim()));
  const count = items.length;
  const enabled = !!data?.is_enabled && count > 0;

  // Keep the index valid if the list shrinks.
  useEffect(() => {
    if (index >= count && count > 0) setIndex(0);
  }, [count, index]);

  // Auto-switch every 4 seconds. Re-armed after every change, so tapping a dot
  // also restarts the 4 second timer.
  useEffect(() => {
    if (!enabled || count < 2) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % count), ROTATE_MS);
    return () => clearTimeout(t);
  }, [enabled, count, index]);

  const boxRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const current = count > 0 ? items[Math.min(index, count - 1)] : null;
  const signature = current ? `${current.id}|${current.title}|${current.text}|${current.link_url}` : "";

  const fit = useCallback(() => {
    const box = boxRef.current;
    const content = contentRef.current;
    if (!box || !content) return;
    const limit = box.clientHeight - 8;
    for (let size = MAX_FS; size >= MIN_FS; size -= 0.5) {
      box.style.setProperty("--nfs", `${size}px`);
      if (content.offsetHeight <= limit) break;
    }
  }, []);

  // Re-fit whenever the shown notice changes.
  useLayoutEffect(() => {
    fit();
  }, [fit, enabled, signature]);

  // Re-fit when the width changes (rotation, resize) or the web font finishes loading.
  useEffect(() => {
    const box = boxRef.current;
    if (!enabled || !box) return;
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => fit());
      ro.observe(box);
    }
    (document as any).fonts?.ready?.then(() => fit());
    return () => ro?.disconnect();
  }, [fit, enabled]);

  if (!enabled || !current) return null;

  const n = current;

  return (
    <section className="max-w-7xl mx-auto w-full px-3 sm:px-6 pt-4">
      <style>{`@keyframes noticeFade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}`}</style>
      <div className="relative overflow-hidden rounded-2xl border border-purple-500/25 bg-gradient-to-b from-purple-500/[0.08] to-white/[0.02] shadow-[0_0_30px_-12px_rgba(168,85,247,0.45)]">
        {/* left accent bar */}
        <span className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-purple-500 to-pink-500" />

        {/* top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] bg-black/20 pl-5 pr-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-pink-500" />
            <Megaphone size={15} className="shrink-0 text-pink-300" />
            <h2
              style={HEAD_FONT}
              className="truncate bg-gradient-to-r from-white via-purple-200 to-pink-300 bg-clip-text text-[14px] font-extrabold uppercase tracking-wider text-transparent"
            >
              {data!.headline}
            </h2>
          </div>

          {count > 1 && (
            <div className="flex shrink-0 items-center gap-1.5">
              {items.map((it, i) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`নোটিশ ${i + 1}`}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    i === index ? "w-6 bg-gradient-to-r from-purple-500 to-pink-400" : "w-1.5 bg-white/25"
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Fixed-size content area. Long text shrinks to fit. */}
        <div
          ref={boxRef}
          style={{ height: CONTENT_HEIGHT, ["--nfs" as any]: `${MAX_FS}px` }}
          className="flex items-center justify-center overflow-hidden px-5"
        >
          <div
            ref={contentRef}
            key={n.id}
            style={{ animation: "noticeFade .35s ease-out" }}
            className="flex w-full flex-col items-center gap-1 text-center"
          >
            {n.title.trim() && (
              <p
                style={{ ...HEAD_FONT, fontSize: "calc(var(--nfs) + 1px)" }}
                className="font-extrabold leading-snug text-white break-words"
              >
                {n.title}
              </p>
            )}
            {n.text.trim() && (
              <p
                style={{ ...BODY_FONT, fontSize: "var(--nfs)" }}
                className="font-medium leading-[1.55] text-white/75 whitespace-pre-line break-words"
              >
                {n.text}
              </p>
            )}
            {n.link_url.trim() && (
              <a
                style={BODY_FONT}
                href={n.link_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-0.5 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 px-3.5 py-1 text-[12px] font-bold text-white shadow-md shadow-pink-600/25 transition hover:scale-[1.03] active:scale-95"
              >
                {n.link_label.trim() || "বিস্তারিত দেখুন"}
                <ExternalLink size={11} />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
