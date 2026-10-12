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

  let code: string | null = POPUNDER_AD_SNIPPET;

  try {
    const { doc, getDoc } = await import("firebase/firestore");
    const { db } = await import("@/lib/firebase");

    const snap = await getDoc(doc(db, "ads_settings", "popunder"));
    const data = snap.exists() ? snap.data() : null;
    if (data) {
      if (data.is_enabled === false) {
        // Admin turned it OFF: do not load any popunder.
        code = null;
      } else if (typeof data.code === "string" && data.code.trim()) {
        code = data.code.trim();
      }
    }
  } catch (error) {
    console.error("Failed to load Popunder settings; using default:", error);
  }

  if (!code) return () => {};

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
export async function getDirectLinkUrls(): Promise<{ player: string | null; downloadTelegram: string | null }> {
  const result: { player: string | null; downloadTelegram: string | null } = {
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

    // Admin switch OFF => null => no ad redirect at all.
    const playerData = playerSnap.exists() ? playerSnap.data() : null;
    if (playerData) {
      if (playerData.is_enabled === false) result.player = null;
      else if (typeof playerData.code === "string" && playerData.code.trim()) result.player = playerData.code.trim();
    }

    const dtData = dtSnap.exists() ? dtSnap.data() : null;
    if (dtData) {
      if (dtData.is_enabled === false) result.downloadTelegram = null;
      else if (typeof dtData.code === "string" && dtData.code.trim()) result.downloadTelegram = dtData.code.trim();
    }
  } catch (error) {
    console.error("Failed to load Direct Link settings; using defaults:", error);
  }

  return result;
}

const DIRECT_LINK_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Gates a Play/Download/Telegram button click behind a Direct Link ad.
 *
 * First click on a given button (or first click after the 5-minute cooldown
 * expires) navigates the SAME tab to the Direct Link ad instead of running
 * the real action. Within 5 minutes of that click, further clicks on that
 * exact button run the real action directly (no ad), matching "click once
 * for the ad, click again for the destination" per-button behavior.
 */
export function runGatedClick(buttonKey: string, directLinkUrl: string | null, action: () => void): void {
  // Ad disabled from the admin panel: just run the real action.
  if (!directLinkUrl || typeof window === "undefined") {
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

  window.location.href = directLinkUrl;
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
