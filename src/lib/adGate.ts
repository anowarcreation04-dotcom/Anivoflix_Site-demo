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
 * Gates a Play/Download/Telegram button click behind a Popunder-style ad.
 *
 * Rules (unchanged from the old Direct Link version):
 *  - First click on a given button (or first click after the 5-minute
 *    cooldown expires) shows the ad instead of running the real action.
 *  - Within 5 minutes of that click, further clicks on that exact button run
 *    the real action directly (no ad) — "click once for the ad, click again
 *    for the destination", per button.
 *
 * What changed: the ad no longer replaces the current page. It opens in a
 * separate tab/window (popunder behaviour), so the visitor stays on the
 * movie page and their view is never lost.
 */
export function runGatedClick(buttonKey: string, adUrl: string, action: () => void): void {
  if (typeof window === "undefined") {
    action();
    return;
  }

  const storageKey = `anivoflix_adgate_${buttonKey}`;

  try {
    const stored = window.localStorage.getItem(storageKey);
    const lastTriggeredAt = stored ? Number(stored) : 0;
    const withinCooldown = lastTriggeredAt > 0 && Date.now() - lastTriggeredAt < DIRECT_LINK_COOLDOWN_MS;

    if (withinCooldown) {
      action();
      return;
    }

    window.localStorage.setItem(storageKey, String(Date.now()));
  } catch {
    // If localStorage is unavailable, fail open and just run the action.
    action();
    return;
  }

  // Script mode: the admin pasted Popunder script code instead of a URL. The
  // script listens for clicks on the page, so this very click triggers the
  // popunder. The real action waits for the next click (same rule as before).
  if (isScriptCode(adUrl)) {
    preloadAdScript(adUrl);
    return;
  }

  // Link mode: open the ad in a new tab/window and keep this page where it is.
  let popup: Window | null = null;
  try {
    popup = window.open(adUrl, "_blank", "noopener,noreferrer");
  } catch {
    popup = null;
  }

  // If the browser blocked the popup, don't strand the visitor: run the
  // real action instead of showing nothing.
  if (!popup) {
    action();
    return;
  }

  // Try to bring focus back to this page (works in some desktop browsers).
  try {
    window.focus();
  } catch {
    // ignore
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
