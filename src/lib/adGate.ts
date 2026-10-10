export const POPUNDER_AD_SNIPPET =
  '<script src="https://pl28801838.profitableratecpmnetwork.com/0b/99/08/0b9908b59a350225fca21e5960cf3409.js"></script>';

export const DEFAULT_DIRECT_LINK_PLAYER = "https://omg10.com/4/9952290";
export const DEFAULT_DIRECT_LINK_DOWNLOAD_TELEGRAM =
  "https://www.profitableratecpmnetwork.com/apwc0p5hb?key=b6f67e83f420f8866a0416190f5239fd";

/**
 * Loads the single configured Popunder placement on public pages.
 *
 * Ad scripts are appended as real script elements. Putting scripts inside
 * innerHTML does not execute them in browsers, which was the main reason the
 * previous popunder implementation could silently do nothing.
 */
export async function injectGlobalPopunderAds(): Promise<() => void> {
  if (typeof document === "undefined") return () => {};

  // Prevent duplicate injection across route changes on the public app.
  if (document.querySelector('[data-anivoflix-popunder-loader="true"]')) {
    return () => {};
  }

  const marker = document.createElement("meta");
  marker.dataset.anivoflixPopunderLoader = "true";
  document.head.appendChild(marker);

  let code = POPUNDER_AD_SNIPPET;

  try {
    const { doc, getDoc } = await import("firebase/firestore");
    const { db } = await import("@/lib/firebase");

    const snap = await getDoc(doc(db, "ads_settings", "popunder"));
    const data = snap.exists() ? snap.data() : null;
    const configured =
      data &&
      data.is_enabled !== false &&
      typeof data.code === "string" &&
      data.code.trim();

    // If the admin record is empty/invalid, fall back to the known-good default.
    if (configured) code = data.code.trim();
  } catch (error) {
    console.error("Failed to load Popunder settings; using default:", error);
  }

  const injected: HTMLElement[] = [];

  // Each placement is inserted as a real <script> node. This is important
  // for third-party ad code because script tags inside innerHTML do not run.
  for (const source of extractScripts(code)) {
    const script = document.createElement("script");
    script.dataset.anivoflixPopunderScript = "true";

    for (const [name, value] of Object.entries(source.attributes)) {
      if (name !== "src") script.setAttribute(name, value);
    }

    if (source.src) {
      script.src = source.src;
      script.async = false;
    } else {
      script.textContent = source.content;
    }

    document.body.appendChild(script);
    injected.push(script);
  }

  // Do not remove the third-party ad script during SPA route changes. Many
  // popunder providers register listeners/timers on window and removing the
  // tag immediately can disable the placement after navigation.
  return () => {};
}

/**
 * Fetches the two configurable Direct Link ad URLs (Player, and
 * Download + Telegram) from Firestore, falling back to the known-good
 * defaults if an admin record is missing/disabled/empty.
 */
export async function getDirectLinkUrls(): Promise<{ player: string; downloadTelegram: string }> {
  const result = {
    player: DEFAULT_DIRECT_LINK_PLAYER,
    downloadTelegram: DEFAULT_DIRECT_LINK_DOWNLOAD_TELEGRAM,
  };

  try {
    const { doc, getDoc } = await import("firebase/firestore");
    const { db } = await import("@/lib/firebase");

    const [playerSnap, dtSnap] = await Promise.all([
      getDoc(doc(db, "ads_settings", "direct_link_player")),
      getDoc(doc(db, "ads_settings", "direct_link_download_telegram")),
    ]);

    const playerData = playerSnap.exists() ? playerSnap.data() : null;
    if (playerData && playerData.is_enabled !== false && typeof playerData.code === "string" && playerData.code.trim()) {
      result.player = playerData.code.trim();
    }

    const dtData = dtSnap.exists() ? dtSnap.data() : null;
    if (dtData && dtData.is_enabled !== false && typeof dtData.code === "string" && dtData.code.trim()) {
      result.downloadTelegram = dtData.code.trim();
    }
  } catch (error) {
    console.error("Failed to load Direct Link settings; using defaults:", error);
  }

  return result;
}

/** True when an admin-entered ad value is script code rather than a plain URL. */
function isScriptCode(value: string): boolean {
  return /<script\b/i.test(value);
}

/**
 * Loads an ad network's script (Popunder code) once. Scripts with the same
 * src that are already on the page (e.g. the global Popunder) are not added
 * twice. Safe to call repeatedly.
 */
export function preloadAdScript(value: string): void {
  if (typeof document === "undefined" || !value || !isScriptCode(value)) return;

  for (const source of extractScripts(value)) {
    if (source.src && document.querySelector(`script[src="${source.src}"]`)) continue;

    const script = document.createElement("script");
    script.dataset.anivoflixGateScript = "true";
    for (const [name, attrValue] of Object.entries(source.attributes)) {
      if (name !== "src") script.setAttribute(name, attrValue);
    }
    if (source.src) {
      script.src = source.src;
      script.async = false;
    } else {
      script.textContent = source.content;
    }
    document.body.appendChild(script);
  }
}

const DIRECT_LINK_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Gates a Play/Download/Telegram button click behind a Direct Link ad.
 *
 * Rules:
 *  - First click on a given button (or first click after the 5-minute
 *    cooldown expires) sends the visitor to the Direct Link ad in the SAME
 *    tab and returns `true` (the real action did not run yet).
 *  - Within 5 minutes of that click, clicking the same button runs the real
 *    action directly (no ad) and returns `false`.
 *
 * The caller saves a "replay" (see saveAdReplay) when this returns `true`, so
 * that when the visitor comes back with the browser's Back button the page
 * they originally asked for opens automatically.
 */
export function runGatedClick(buttonKey: string, adUrl: string, action: () => void): boolean {
  if (typeof window === "undefined") {
    action();
    return false;
  }

  const storageKey = `anivoflix_adgate_${buttonKey}`;

  try {
    const stored = window.localStorage.getItem(storageKey);
    const lastTriggeredAt = stored ? Number(stored) : 0;
    const withinCooldown = lastTriggeredAt > 0 && Date.now() - lastTriggeredAt < DIRECT_LINK_COOLDOWN_MS;

    if (withinCooldown) {
      action();
      return false;
    }

    window.localStorage.setItem(storageKey, String(Date.now()));
  } catch {
    // If localStorage is unavailable, fail open and just run the action.
    action();
    return false;
  }

  // Script mode: the admin pasted Popunder script code instead of a URL. The
  // script listens for clicks on the page, so this very click triggers it.
  if (isScriptCode(adUrl)) {
    preloadAdScript(adUrl);
    return false;
  }

  window.location.href = adUrl;
  return true;
}

// ---- Auto-open after returning from the ad (Back button) ----------------
// Must stay shorter than DIRECT_LINK_COOLDOWN_MS so a replay can never hit
// the ad gate a second time.
const AD_REPLAY_KEY = "anivoflix_adgate_replay";
const AD_REPLAY_MAX_AGE_MS = 4 * 60 * 1000;

export type AdReplay =
  | { movieId: string; kind: "server"; server: "main" | "telegram" }
  | { movieId: string; kind: "episode"; episodeIndex: number };

export function saveAdReplay(replay: AdReplay): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(AD_REPLAY_KEY, JSON.stringify({ ...replay, at: Date.now() }));
  } catch {
    // ignore
  }
}

/** Returns (and clears) the pending replay for this movie, if still fresh. */
export function takeAdReplay(movieId: string): AdReplay | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(AD_REPLAY_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(AD_REPLAY_KEY);
    const data = JSON.parse(raw);
    if (!data || data.movieId !== movieId) return null;
    if (Date.now() - Number(data.at) > AD_REPLAY_MAX_AGE_MS) return null;
    return data as AdReplay;
  } catch {
    return null;
  }
}

type ScriptSource = {
  src?: string;
  content: string;
  attributes: Record<string, string>;
};

function extractScripts(code: string): ScriptSource[] {
  const trimmed = code.trim();
  const results: ScriptSource[] = [];
  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(trimmed))) {
    const attrText = match[1] || "";
    const attributes: Record<string, string> = {};
    const attrRegex = /([:\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(attrText))) {
      attributes[attrMatch[1]] = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? "";
    }

    results.push({
      src: attributes.src,
      content: match[2] || "",
      attributes,
    });
  }

  // Also support an admin-entered raw JavaScript snippet.
  if (results.length === 0 && trimmed) {
    results.push({ content: trimmed, attributes: {} });
  }

  return results;
}

// Kept as a no-op compatibility export for older imports. The site no longer
// injects the separate OneClick flow; only the two Popunder placements run.
export function clearOneClickAdArtifacts(): void {
  if (typeof document === "undefined") return;
  document
    .querySelectorAll('script[data-anivoflix-one-click="true"], script[data-anivoflix-global-one-click="true"]')
    .forEach((node) => node.remove());
}

export function triggerOneClickAd(): void {
  // Intentionally disabled: the public site now uses only the two Popunders.
}

export function injectGlobalOneClickAd(): () => void {
  return () => {};
}
