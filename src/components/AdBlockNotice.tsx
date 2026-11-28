import { useEffect, useState, type ReactNode } from "react";
import { ShieldOff } from "lucide-react";
import {
  DEFAULT_ADBLOCK_NOTICE,
  detectAdBlock,
  fetchAdBlockNotice,
  isLikelyBot,
  type AdBlockNoticeSettings,
} from "@/lib/adblockNotice";

// "**text**" in the message is shown highlighted.
function renderMessage(message: string): ReactNode[] {
  return message.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <span
        key={i}
        className="box-decoration-clone rounded-md bg-red-500/30 px-[7px] py-px font-semibold text-white"
      >
        {part.slice(2, -2)}
      </span>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

/**
 * Full-screen notice shown ONLY when an ad blocker is detected.
 * Nothing is rendered on the server or for visitors without a blocker.
 * There is no close button: the visitor can only turn the blocker off and
 * press the button, which reloads the page and checks again.
 */
export function AdBlockNotice() {
  const [settings, setSettings] = useState<AdBlockNoticeSettings>(DEFAULT_ADBLOCK_NOTICE);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || isLikelyBot()) return;
    let cancelled = false;
    let running = false;

    const check = async () => {
      if (running) return;
      running = true;
      try {
        const s = await fetchAdBlockNotice();
        if (cancelled) return;
        setSettings(s);
        if (!s.is_enabled) {
          setBlocked(false);
          return;
        }
        const found = await detectAdBlock();
        if (!cancelled) setBlocked(found);
      } finally {
        running = false;
      }
    };

    void check();
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Lock page scrolling while the notice is up.
  useEffect(() => {
    if (!blocked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [blocked]);

  if (!blocked) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="adblock-title"
      className="fixed inset-0 z-[2147483000] flex items-center justify-center px-5 bg-black/55 backdrop-blur-md"
    >
      <div
        className="w-full max-w-md rounded-[20px] border-[1.5px] border-red-500/75 bg-[#14121b] px-5 pt-7 pb-6 text-center"
        style={{
          fontFamily: "'Hind Siliguri', 'Baloo Da 2', sans-serif",
          boxShadow:
            "0 0 22px rgba(239,68,68,0.55), 0 0 60px rgba(239,68,68,0.28), inset 0 0 18px rgba(239,68,68,0.10)",
        }}
      >
        <div
          className="mx-auto mb-4 flex h-[58px] w-[58px] items-center justify-center rounded-full border-[1.5px] border-red-500 bg-red-600/15"
          style={{ boxShadow: "0 0 16px rgba(239,68,68,0.6)" }}
        >
          <ShieldOff className="h-7 w-7 text-red-300" aria-hidden="true" />
        </div>

        {settings.label && (
          <div className="mb-2.5 flex items-center justify-center gap-2.5">
            <span className="h-px w-[34px] bg-red-500/70" />
            <span className="text-[13px] font-semibold tracking-[0.25em] text-red-400">{settings.label}</span>
            <span className="h-px w-[34px] bg-red-500/70" />
          </div>
        )}

        <h2
          id="adblock-title"
          className="mb-3 bg-gradient-to-r from-white via-red-200 to-red-400 bg-clip-text text-[28px] font-bold leading-[1.3] text-transparent"
        >
          {settings.title}
        </h2>

        <p className="mb-5 whitespace-pre-line text-base font-normal leading-[1.9] text-white/80">
          {renderMessage(settings.message)}
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full rounded-xl border border-white/35 bg-red-600 px-4 py-3 text-[15px] font-semibold text-white transition hover:bg-red-500 active:scale-[0.98]"
          style={{ boxShadow: "0 0 18px rgba(239,68,68,0.6)" }}
        >
          {settings.button_text}
        </button>
      </div>
    </div>
  );
}
