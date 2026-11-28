import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

// ---------------------------------------------------------------------------
// Ad blocker notice: texts + on/off switch, editable from the admin panel
// (Notices tab). Stored in Firestore: site_settings/adblock_notice
// ---------------------------------------------------------------------------
export type AdBlockNoticeSettings = {
  is_enabled: boolean;
  label: string;
  title: string;
  message: string; // **text** is shown highlighted
  button_text: string;
};

export const DEFAULT_ADBLOCK_NOTICE: AdBlockNoticeSettings = {
  is_enabled: true,
  label: "সতর্কবার্তা",
  title: "অ্যাডব্লকার চালু আছে",
  message:
    "**বিজ্ঞাপনের আয়** দিয়েই আমরা আমাদের সার্ভার চালাই। সাইট সচল রাখতে অনুগ্রহ করে **অ্যাডব্লকার বন্ধ করে দিন**।",
  button_text: "বন্ধ করেছি, আবার চেক করুন",
};

const ADBLOCK_NOTICE_DOC = ["site_settings", "adblock_notice"] as const;

const str = (v: unknown, fallback: string) =>
  typeof v === "string" && v.trim() ? v : fallback;

export async function fetchAdBlockNotice(): Promise<AdBlockNoticeSettings> {
  try {
    const snap = await getDoc(doc(db, ...ADBLOCK_NOTICE_DOC));
    if (!snap.exists()) return DEFAULT_ADBLOCK_NOTICE;
    const d = snap.data();
    return {
      is_enabled: d.is_enabled !== false,
      label: typeof d.label === "string" ? d.label : DEFAULT_ADBLOCK_NOTICE.label,
      title: str(d.title, DEFAULT_ADBLOCK_NOTICE.title),
      message: str(d.message, DEFAULT_ADBLOCK_NOTICE.message),
      button_text: str(d.button_text, DEFAULT_ADBLOCK_NOTICE.button_text),
    };
  } catch (error) {
    console.error("Failed to load ad blocker notice:", error);
    return DEFAULT_ADBLOCK_NOTICE;
  }
}

export async function saveAdBlockNotice(settings: AdBlockNoticeSettings) {
  await setDoc(
    doc(db, ...ADBLOCK_NOTICE_DOC),
    { ...settings, updated_at: serverTimestamp() },
    { merge: true },
  );
}

export async function setAdBlockNoticeEnabled(is_enabled: boolean) {
  await setDoc(
    doc(db, ...ADBLOCK_NOTICE_DOC),
    { is_enabled, updated_at: serverTimestamp() },
    { merge: true },
  );
}

// ---------------------------------------------------------------------------
// Ad blocker detection (browser only).
// Two checks, either one is enough:
//  1. Bait element: a hidden-from-view div with typical "ad" class names.
//     Ad blockers hide it, so its height becomes 0.
//  2. Network bait: requests to well known ad scripts. If BOTH fail while the
//     site's own file loads fine, a blocker is stopping them.
// ---------------------------------------------------------------------------
const BOT_RE =
  /bot|crawl|spider|slurp|googlebot|bingbot|lighthouse|pagespeed|headless|preview/i;

export function isLikelyBot(): boolean {
  return typeof navigator !== "undefined" && BOT_RE.test(navigator.userAgent || "");
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function isBaitHidden(): Promise<boolean> {
  const el = document.createElement("div");
  el.className = "adsbox ad-banner ad-placement ad-unit textads banner-ads pub_300x250";
  el.setAttribute(
    "style",
    "position:absolute;left:-9999px;top:-9999px;width:10px;height:10px;pointer-events:none;",
  );
  el.innerHTML = "&nbsp;";
  document.body.appendChild(el);
  // Blockers apply their hiding rules a moment after the element appears.
  await wait(150);
  const cs = window.getComputedStyle(el);
  const hidden =
    el.offsetHeight === 0 ||
    el.clientHeight === 0 ||
    cs.display === "none" ||
    cs.visibility === "hidden";
  el.remove();
  return hidden;
}

async function reachable(url: string, ownOrigin: boolean): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    await fetch(url, {
      method: "GET",
      mode: ownOrigin ? "same-origin" : "no-cors",
      cache: "no-store",
      signal: ctrl.signal,
    });
    return true;
  } catch (e: any) {
    // A timeout proves nothing, so treat it as "reachable" (no false alarm).
    return e?.name === "AbortError";
  } finally {
    clearTimeout(timer);
  }
}

async function areAdRequestsBlocked(): Promise<boolean> {
  if (!navigator.onLine) return false;
  // Control request: if the site's own file can't load, the connection is the
  // problem (offline / flaky), not an ad blocker.
  if (!(await reachable("/favicon.ico", true))) return false;
  const [a, b] = await Promise.all([
    reachable("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", false),
    reachable("https://securepubads.g.doubleclick.net/tag/js/gpt.js", false),
  ]);
  return !a && !b;
}

export async function detectAdBlock(): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    if (await isBaitHidden()) return true;
    return await areAdRequestsBlocked();
  } catch {
    return false;
  }
}
