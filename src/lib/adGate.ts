export const FIRST_POPUNDER_AD_SNIPPET =
  "<script>(function(s){s.dataset.zone='11463586',s.src='https://zovidree.com/tag.min.js'})([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')))</script>";

export const SECOND_POPUNDER_AD_SNIPPET =
  '<script src="https://pl28801838.effectivecpmnetwork.com/0b/99/08/0b9908b59a350225fca21e5960cf3409.js"></script>';

/**
 * Loads exactly the two configured Popunder placements on public pages.
 *
 * Ad scripts are appended as real script elements. Putting scripts inside
 * innerHTML does not execute them in browsers, which was the main reason the
 * previous two-popunder implementation could silently do nothing.
 */
export async function injectGlobalPopunderAds(): Promise<() => void> {
  if (typeof document === "undefined") return () => {};

  // Prevent duplicate injection while allowing both configured placements
  // to be loaded exactly once on the public app.
  if (document.querySelector('[data-anivoflix-popunder-loader="true"]')) {
    return () => {};
  }

  const marker = document.createElement("meta");
  marker.dataset.anivoflixPopunderLoader = "true";
  document.head.appendChild(marker);

  const configs = [
    { key: "popunder", fallback: FIRST_POPUNDER_AD_SNIPPET },
    { key: "popunder_2", fallback: SECOND_POPUNDER_AD_SNIPPET },
  ];

  const codes: string[] = [];

  try {
    const { doc, getDoc } = await import("firebase/firestore");
    const { db } = await import("@/lib/firebase");

    const snapshots = await Promise.all(
      configs.map(({ key }) => getDoc(doc(db, "ads_settings", key))),
    );

    snapshots.forEach((snap, index) => {
      const fallback = configs[index].fallback;
      const data = snap.exists() ? snap.data() : null;
      const configured =
        data &&
        data.is_enabled !== false &&
        typeof data.code === "string" &&
        data.code.trim();

      // If an admin record is empty/invalid, use the known-good default
      // instead of silently dropping one of the two placements.
      codes.push(configured ? data.code.trim() : fallback);
    });
  } catch (error) {
    console.error("Failed to load Popunder settings; using both defaults:", error);
    codes.push(FIRST_POPUNDER_AD_SNIPPET, SECOND_POPUNDER_AD_SNIPPET);
  }

  const injected: HTMLElement[] = [];

  // Each placement is inserted as a real <script> node. This is important
  // for third-party ad code because script tags inside innerHTML do not run.
  for (const code of codes) {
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
  }

  // Do not remove third-party ad scripts during SPA route changes. Many
  // popunder providers register listeners/timers on window and removing the
  // tag immediately can disable the second placement after navigation.
  return () => {};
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
