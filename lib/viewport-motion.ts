"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** Chapter chunks mount only in the browser. Where the native observer is
 * missing (privacy tooling, older WebViews), reveal the actual content rather
 * than invoking Framer's viewport feature, which assumes the global exists.
 * Never install a global observer shim: it would falsely admit GPU/video.
 */
// One capability probe when the deferred browser module loads, outside any
// component render. A broken WebView constructor or observe() is equivalent
// to absent observation. The detached element never enters the real layout.
const documentObservation = typeof document === "undefined" ? undefined : (() => {
  if (typeof IntersectionObserver !== "function") return false;
  let observer: IntersectionObserver | undefined;
  try {
    observer = new IntersectionObserver(() => {});
    observer.observe(document.createElement("span"));
    return true;
  } catch {
    return false;
  } finally {
    try { observer?.disconnect(); } catch { /* An unusable observer is discarded. */ }
  }
})();

export function viewportObserverAvailable(): boolean {
  return typeof IntersectionObserver === "function" && documentObservation !== false;
}

/** For content, unavailable observation means visible; for expensive media it
 * means unavailable. The same threshold semantics are used on supported pages.
 * A constructor/observe failure must not replace a real chapter with an error.
 */
export function useSafeInView(
  ref: RefObject<HTMLElement | null>,
  { amount, once = false, fallback }: { amount: number; once?: boolean; fallback: boolean },
): boolean {
  const available = viewportObserverAvailable();
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const enteredOnce = useRef(false);
  useEffect(() => {
    if (!available || !ref.current || (once && enteredOnce.current) || failed) return;
    let alive = true, registered = false, observer: IntersectionObserver | undefined;
    const disconnect = () => {
      registered = false;
      try { observer?.disconnect(); } catch { /* An unusable observer is already fenced. */ }
    };
    try {
      observer = new IntersectionObserver(entries => {
        if (!alive || !registered) return;
        const entry = entries.find(candidate => candidate.target === ref.current);
        if (!entry) return;
        const entered = entry.isIntersecting && entry.intersectionRatio >= amount;
        if (entered || !once) setVisible(entered);
        if (entered && once) { enteredOnce.current = true; disconnect(); }
      }, { threshold: amount });
      observer.observe(ref.current);
      registered = true;
    } catch {
      disconnect();
      // Dispatch asynchronously to avoid a synchronous render/effect loop.
      queueMicrotask(() => { if (alive) setFailed(true); });
    }
    return () => { alive = false; disconnect(); };
  }, [available, ref, amount, once, failed]);
  return available && !failed ? visible : fallback;
}
