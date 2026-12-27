"use client";

import { useEffect, useRef } from "react";
import { limitedConnection } from "../../lib/chapter-admission.mjs";

// Use the maintained package's actual contract; do not own a permanent RAF.
import type Lenis from "lenis";
type LenisInstance = Lenis;

type AnchorJourney = {
  target: HTMLElement | null;
  hash: string;
  path: string;
  phase: "boot" | "moving" | "settled";
  lenis: LenisInstance | null;
  offset: number;
  corrections: number;
  movement: number;
  settledGeometry: ReturnType<typeof readAnchorGeometry>;
  chapters: HTMLElement[];
  requestPrefix: boolean;
  cold: boolean;
  waitingForLayout: boolean;
  interimUsed: boolean;
  layoutQuietTimer: number | null;
  layoutTailTimer: number | null;
  frame: number | null;
  bootTimer: number | null;
  quietTimer: number | null;
  deadline: number | null;
  release?: () => void;
};

const ANCHOR_WINDOW_MS = 4500;
// A real cold chapter fetch/layout can outlive the normal animation by
// seconds. Only that explicit, unfinished request gets the separate bounded
// window. No ongoing observer or idle correction after user interruption.
const COLD_ANCHOR_WINDOW_MS = 22000;
const LAYOUT_QUIET_MS = 200;
const MAX_CORRECTIONS = 3;
const GEOMETRY_EPSILON = 3;

// Lenis's animatedScroll and debounced dimensions are not necessarily current
// after a mobile details disclosure changes the document layout.
export function readAnchorGeometry(target: HTMLElement | null, offset: number) {
  const root = document.scrollingElement ?? document.documentElement;
  const actual = Number.isFinite(window.scrollY) ? window.scrollY : root.scrollTop;
  const viewport = root.clientHeight || window.innerHeight;
  if (!Number.isFinite(actual) || !Number.isFinite(viewport) || !Number.isFinite(root.scrollHeight)) return null;
  if (target && typeof target.getBoundingClientRect !== "function") return null;
  const position = target ? actual + target.getBoundingClientRect().top + offset : 0;
  if (!Number.isFinite(position)) return null;
  const limit = Math.max(0, root.scrollHeight - viewport);
  return { actual, goal: Math.min(limit, Math.max(0, Math.round(position))), limit };
}

export const SmoothScrollProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const mountedRef = useRef(false);
  const lenisRef = useRef<LenisInstance | null>(null);

  // PERF: Broadcast scroll activity via a class on <html>. Ambient background animations
  // (canvas loops, shard rotation) pause while it is set, handing the full frame budget to
  // scrolling — their motion is imperceptible mid-scroll anyway.
  useEffect(() => {
    const root = document.documentElement;
    let timer: number | null = null;

    const onActivity = () => {
      if (timer === null) root.classList.add("is-scrolling");
      else window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        root.classList.remove("is-scrolling");
      }, 160);
    };

    window.addEventListener("scroll", onActivity, { passive: true });
    // PERF: scroll events fire only AFTER the first scrolled frame renders, so ambient
    // canvases (GlassBackground composer) could land one full render on that same frame —
    // measured as a recurring ~33ms scroll-start hitch in About. wheel/touchmove fire
    // BEFORE the frame moves, closing the gap; a wheel with no scroll just freezes
    // ambients for a harmless 160ms.
    window.addEventListener("wheel", onActivity, { passive: true });
    window.addEventListener("touchmove", onActivity, { passive: true });
    return () => {
      window.removeEventListener("scroll", onActivity);
      window.removeEventListener("wheel", onActivity);
      window.removeEventListener("touchmove", onActivity);
      if (timer !== null) window.clearTimeout(timer);
      root.classList.remove("is-scrolling");
    };
  }, []);

  useEffect(() => {
    let startPromise: Promise<LenisInstance | null> | null = null;
    let bootGeneration = 0;
    let disposed = false;
    let activeJourney: AnchorJourney | null = null;
    mountedRef.current = true;
    // A11Y: reduced motion keeps native scrolling: no eased wheel smoothing and no Lenis RAF loop.
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const startLenis = (): Promise<LenisInstance | null> => {
      if (disposed || !mountedRef.current) return Promise.resolve(null);
      if (reducedMotionQuery.matches) return Promise.resolve(null);
      if (lenisRef.current) return Promise.resolve(lenisRef.current);
      if (startPromise) return startPromise;

      // PERF: Keep Lenis out of the critical hydration bundle until the user actually starts scrolling.
      const generation = bootGeneration;
      const pending: Promise<LenisInstance | null> = import("lenis")
        .then(({ default: Lenis }) => {
          if (disposed || !mountedRef.current || reducedMotionQuery.matches || generation !== bootGeneration) return null;
          if (lenisRef.current) return lenisRef.current;

          const lenis = new Lenis({
            lerp: 0.1,
            wheelMultiplier: 1.1,
            smoothWheel: true,
            syncTouch: false, // keep the original native-touch project corridor
            smoothKeyboard: false,
            anchors: false, // our bounded chapter journey is the only anchor owner
            autoRaf: true, // maintained Lenis v1.3.30+ parks this loop at idle
            // The browser is our authoritative scroll range after a deferred
            // chapter's growth or mobile viewport change. No duplicate,
            // debounced ResizeObserver which can fail during construction.
            autoResize: false,
            naiveDimensions: true,
          });
          lenisRef.current = lenis;
          return lenis;
        })
        .catch(() => null)
        .finally(() => {
          if (startPromise === pending) startPromise = null;
        });
      startPromise = pending;
      return pending;
    };

    // Native in-page navigation normally moves the keyboard reading position as well.
    // Our eased scrolling must restore that behavior without a second viewport jump.
    const focusTarget = (target: HTMLElement) => {
      const added = !target.hasAttribute("tabindex") && target.tabIndex < 0;
      if (added) target.tabIndex = -1;
      target.focus({ preventScroll: true });
      if (added) target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
    };

    const connection = () => (window.navigator as Navigator & {
      connection?: EventTarget & { saveData?: boolean; effectiveType?: string };
    } | undefined)?.connection;

    // These are the actual top-level lazy chapter wrappers, not a guess based
    // on viewport distances. The generic main/skip/Home anchors need no prefix.
    const chapterPrefix = (target: HTMLElement | null) => {
      const chapters: HTMLElement[] = [];
      if (!target?.hasAttribute("data-chapter-admitted")) return chapters;
      for (let element: Element | null = target, n = 0; element && n < 12; element = element.previousElementSibling, n++) {
        if (element.hasAttribute("data-chapter-admitted")) chapters.push(element as HTMLElement);
      }
      return chapters;
    };

    const current = (journey: AnchorJourney) =>
      !disposed && activeJourney === journey && journey.path === window.location.pathname &&
      journey.hash === window.location.hash && journey.target?.isConnected !== false;

    const clearTimer = (value: number | null) => {
      if (value !== null) window.clearTimeout(value);
    };

    const closeJourney = (journey: AnchorJourney, interrupt = false) => {
      if (activeJourney !== journey) return;
      activeJourney = null;
      clearTimer(journey.bootTimer);
      clearTimer(journey.quietTimer);
      clearTimer(journey.deadline);
      clearTimer(journey.layoutQuietTimer);
      clearTimer(journey.layoutTailTimer);
      if (journey.frame !== null) cancelAnimationFrame(journey.frame);
      journey.release?.();
      if (interrupt && journey.phase === "moving") {
        // Stop only our own still-running programmatic movement at its actual
        // position. The user's input/default scroll remains untouched.
        try {
          if (journey.lenis && lenisRef.current === journey.lenis) {
            // Maintained Lenis resize() synchronizes targetScroll, and its
            // same-target scrollTo returns before the `immediate` reset. The
            // public reset is necessary to cancel even that running glide.
            journey.lenis.reset();
          } else {
            const geometry = readAnchorGeometry(journey.target, journey.offset);
            if (geometry) window.scrollTo({ top: geometry.actual, behavior: "auto" });
          }
        } catch { /* Optional smoothing cannot interfere with the user's input. */ }
      }
    };

    const validJourney = (journey: AnchorJourney) => {
      if (current(journey)) return true;
      // A native hash/history movement may already have superseded our
      // native fallback. Stop only the still-owned Lenis programme here.
      closeJourney(journey, Boolean(journey.lenis));
      return false;
    };

    const markSettled = (journey: AnchorJourney, movement = journey.movement) => {
      if (!validJourney(journey) || movement !== journey.movement) return;
      clearTimer(journey.quietTimer);
      journey.quietTimer = null;
      journey.phase = "settled";
      journey.settledGeometry = readAnchorGeometry(journey.target, journey.offset);
      queueVerification(journey);
    };

    // A native fallback has no Lenis onComplete. scrollend or a quiet interval
    // determines when it stopped; it does not assume a fixed travel time.
    const nativeQuiet = (journey: AnchorJourney) => {
      if (!current(journey)) return;
      clearTimer(journey.quietTimer);
      const movement = journey.movement;
      journey.quietTimer = window.setTimeout(() => markSettled(journey, movement), 160);
    };

    const move = (journey: AnchorJourney, initial: boolean, immediate = false) => {
      if (!validJourney(journey)) return;
      if (document.hidden) { closeJourney(journey, true); return; }
      journey.phase = "moving";
      journey.settledGeometry = null;
      clearTimer(journey.quietTimer);
      journey.quietTimer = null;
      const movement = ++journey.movement;
      const lenis = !reducedMotionQuery.matches && lenisRef.current === journey.lenis ? journey.lenis : null;
      if (lenis) {
        try {
          // Reconcile actual viewport position with the optional engine without
          // a scroll or overlapping animation. reset() truly stops the old
          // glide; resize() alone does not. Numeric destinations bypass the
          // maintained package's changed element scroll-margin semantics.
          lenis.reset();
          lenis.resize();
          const geometry = readAnchorGeometry(journey.target, journey.offset);
          if (geometry && Number.isFinite(lenis.limit) && geometry.goal > lenis.limit + GEOMETRY_EPSILON) {
            // The native viewport and library can disagree (mobile dynamic
            // viewport/rounding). A current native destination remains valid.
            throw new Error("Anchor beyond the easing layer's refreshed limit");
          }
          lenis.scrollTo(geometry?.goal ?? (journey.target ?? 0), {
            ...(geometry ? {} : { offset: journey.offset }),
            ...(immediate ? { immediate: true } : { duration: initial ? 1.05 : 0.32 }),
            onComplete: () => markSettled(journey, movement),
          });
          return;
        } catch {
          // Native scrolling remains available if the optional easing layer fails.
          try { lenis.reset(); } catch { /* Already unavailable. */ }
          journey.lenis = null;
        }
      }
      journey.lenis = null;
      if (initial) journey.offset = 0;
      const behavior = reducedMotionQuery.matches || immediate ? "auto" : "smooth";
      if (initial && journey.target) {
        journey.target.scrollIntoView({ behavior, block: "start" });
      } else {
        const geometry = readAnchorGeometry(journey.target, journey.offset);
        if (geometry || !journey.target) window.scrollTo({ top: geometry?.goal ?? 0, behavior });
        else journey.target.scrollIntoView({ behavior, block: "start" });
      }
      if (!readAnchorGeometry(journey.target, journey.offset)) closeJourney(journey);
      else if (behavior === "auto") markSettled(journey, movement);
      else nativeQuiet(journey);
    };

    function verify(journey: AnchorJourney, final = false) {
      if (!validJourney(journey)) return;
      if (document.hidden) { closeJourney(journey, true); return; }
      if (!final && journey.phase !== "settled") return;
      const geometry = readAnchorGeometry(journey.target, journey.offset);
      if (!geometry) { closeJourney(journey, true); return; }
      if (!final && journey.waitingForLayout) {
        // If the selected chapter itself is ready but an earlier chunk is
        // still pending, a single provisional move can reveal it rather than
        // leave the visitor a whole screen away. Reserve the real correction
        // budget for when the whole requested prefix is measured.
        const viewport = document.scrollingElement?.clientHeight || window.innerHeight;
        const targetReady = journey.target?.getAttribute("data-chapter-admitted") === "true" &&
          !journey.target.querySelector("[data-chapter-loading]");
        if (journey.layoutQuietTimer === null && !journey.interimUsed && targetReady &&
            Math.abs(geometry.goal - geometry.actual) > viewport * 0.5) {
          journey.interimUsed = true;
          move(journey, false);
        }
        return;
      }
      if (Math.abs(geometry.goal - geometry.actual) <= GEOMETRY_EPSILON) {
        if (final) closeJourney(journey, true);
        return;
      }
      // Spend smooth correction attempts only on settled geometry. A neutral
      // last measurement remains available if several upstream changes have
      // already used the animation budget. It is never an unbounded retry.
      if (!final && journey.corrections >= MAX_CORRECTIONS) return;
      if (!final) journey.corrections++;
      // A last measured correction is immediate only if the bounded journey
      // would otherwise finish at the wrong place. Healthy moves keep easing.
      move(journey, false, final);
      if (final) closeJourney(journey);
    }

    function queueVerification(journey: AnchorJourney) {
      if (!current(journey) || journey.frame !== null) return;
      // Measure after the completed animation and any browser layout instead
      // of interrupting the driver's onComplete bookkeeping.
      journey.frame = requestAnimationFrame(() => {
        journey.frame = null;
        verify(journey);
      });
    }

    // Explicit distant anchors cannot be certified against unrendered
    // content-visibility placeholders. Promote only the relevant wrappers for
    // the journey. On ordinary networks request the preceding chapters too;
    // Saver/2G only waits for its target or naturally admitted predecessors.
    function pendingChapterLayout(journey: AnchorJourney) {
      if (limitedConnection(connection())) journey.requestPrefix = false;
      let pending = false;
      for (const chapter of journey.chapters) {
        const admitted = chapter.getAttribute("data-chapter-admitted") === "true";
        const requested = journey.requestPrefix && chapter !== journey.target;
        if (requested) {
          if (chapter.getAttribute("data-anchor-prefix") !== journey.hash) chapter.setAttribute("data-anchor-prefix", journey.hash);
        } else chapter.removeAttribute("data-anchor-prefix");
        if (chapter === journey.target || admitted || requested) {
          if (!chapter.hasAttribute("data-anchor-layout")) chapter.setAttribute("data-anchor-layout", "");
          if (!admitted || chapter.querySelector("[data-chapter-loading]")) pending = true;
        }
      }
      return pending;
    }

    function refreshChapterLayout(journey: AnchorJourney, geometryChanged = false) {
      if (!current(journey) || journey.chapters.length === 0) return;
      if (pendingChapterLayout(journey)) {
        if (!journey.cold) {
          journey.cold = true;
          clearTimer(journey.deadline);
          journey.deadline = window.setTimeout(() => verify(journey, true), COLD_ANCHOR_WINDOW_MS);
        }
        journey.waitingForLayout = true;
        clearTimer(journey.layoutQuietTimer);
        clearTimer(journey.layoutTailTimer);
        journey.layoutQuietTimer = journey.layoutTailTimer = null;
        return;
      }
      if (!journey.waitingForLayout) return;
      // MutationObserver signals readiness, ResizeObserver verifies the new
      // measured layout. Do not spend correction attempts between individually
      // resolving chunks or during their first size/layout notifications.
      if (journey.layoutQuietTimer !== null && !geometryChanged) return;
      clearTimer(journey.layoutQuietTimer);
      journey.layoutQuietTimer = window.setTimeout(() => {
        journey.layoutQuietTimer = null;
        if (!current(journey)) return;
        if (pendingChapterLayout(journey)) { refreshChapterLayout(journey); return; }
        journey.waitingForLayout = false;
        // The shorter, ordinary late-layout tail starts only when the required
        // content exists. The original cold hard deadline is never extended.
        clearTimer(journey.layoutTailTimer);
        journey.layoutTailTimer = window.setTimeout(() => verify(journey, true), ANCHOR_WINDOW_MS);
        queueVerification(journey);
      }, LAYOUT_QUIET_MS);
    }

    const watchJourney = (journey: AnchorJourney) => {
      if (!readAnchorGeometry(journey.target, journey.offset)) return;
      const stop = () => closeJourney(journey, true);
      const wheel = (event: WheelEvent) => {
        if (!event.ctrlKey && event.deltaY !== 0) stop();
      };
      const touch = (event: TouchEvent) => {
        if (event.touches.length > 0) stop();
      };
      const key = (event: KeyboardEvent) => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key === "Tab") { stop(); return; }
        if (!["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) return;
        stop(); // never consume the key, even when it edits a native field
      };
      const pointer = () => {
        // A new pointer interaction cancels our programme, not the actual
        // event. A subsequent anchor click creates its own fresh journey.
        stop();
      };
      const visibility = () => { if (document.hidden) stop(); };
      const changedLayout = () => {
        if (!validJourney(journey)) return;
        refreshChapterLayout(journey, true);
        if (journey.phase === "settled") {
          const geometry = readAnchorGeometry(journey.target, journey.offset);
          // Record observed target reflows even when the viewport did not
          // move. Then a later native anchor adjustment can be compared to
          // its own measured layout shift rather than all accumulated drift.
          if (geometry && journey.settledGeometry &&
              Math.abs(geometry.actual - journey.settledGeometry.actual) <= GEOMETRY_EPSILON) {
            journey.settledGeometry = geometry;
          }
          queueVerification(journey);
        }
      };
      const changedChapters = () => {
        if (!validJourney(journey)) return;
        refreshChapterLayout(journey);
        if (journey.phase === "settled" && journey.waitingForLayout) queueVerification(journey);
      };
      document.documentElement.classList.add("portfolio-anchor-journey");
      const scroll = () => {
        if (journey.phase === "moving" && !journey.lenis) nativeQuiet(journey);
        if (journey.phase === "settled" && journey.settledGeometry) {
          const geometry = readAnchorGeometry(journey.target, journey.offset);
          const previous = journey.settledGeometry;
          if (geometry && Math.abs(geometry.actual - previous.actual) > GEOMETRY_EPSILON) {
            const layoutDelta = geometry.goal - previous.goal;
            const actualDelta = geometry.actual - previous.actual;
            const matchesLayout = Math.abs(layoutDelta) > GEOMETRY_EPSILON &&
              Math.abs(layoutDelta - actualDelta) <= GEOMETRY_EPSILON;
            const clampedByShrink = previous.actual > geometry.limit + GEOMETRY_EPSILON &&
              Math.abs(geometry.actual - geometry.limit) <= GEOMETRY_EPSILON;
            if (matchesLayout || clampedByShrink) {
              // Native anchoring/scroll-range clamping can legitimately move
              // the viewport during its own layout change. The exact geometry
              // proves this movement; arbitrary user/assistive scroll still wins.
              journey.settledGeometry = geometry;
              changedLayout();
            } else {
              closeJourney(journey);
            }
          }
        }
      };
      const scrollEnd = (event: Event) => {
        // Maintained Lenis dispatches its own scrollend on the next frame.
        // A just-destroyed instance may still deliver that one-shot event;
        // it must not settle a different native journey.
        if ((event as CustomEvent<{ lenisScrollEnd?: boolean }>).detail?.lenisScrollEnd) return;
        if (journey.phase === "moving" && !journey.lenis) markSettled(journey);
      };
      // Capture interruption before Lenis's wheel/touch handler, and never call
      // preventDefault. A wheel gesture still uses the original scroll engine.
      window.addEventListener("wheel", wheel, { capture: true, passive: true });
      window.addEventListener("touchmove", touch, { capture: true, passive: true });
      document.addEventListener("keydown", key, true);
      document.addEventListener("pointerdown", pointer, { capture: true, passive: true });
      document.addEventListener("visibilitychange", visibility);
      window.addEventListener("resize", changedLayout, { passive: true });
      window.addEventListener("scroll", scroll, { passive: true });
      window.addEventListener("scrollend", scrollEnd);
      window.addEventListener("pagehide", stop);
      const net = connection();
      net?.addEventListener?.("change", changedChapters);
      let observer: ResizeObserver | null = null;
      let chapterObserver: MutationObserver | null = null;
      let observingResize = false, observingChapters = false;
      if (typeof ResizeObserver === "function") {
        try {
          observer = new ResizeObserver(() => { if (observingResize) changedLayout(); });
          observer.observe(document.documentElement);
          if (document.body) observer.observe(document.body);
          if (journey.target) {
            observer.observe(journey.target);
            if (journey.target.parentElement) observer.observe(journey.target.parentElement);
            // Preceding lazy sections can shift the selected destination.
            let sibling = journey.target.previousElementSibling;
            for (let n = 0; sibling && n < 12; n++, sibling = sibling.previousElementSibling) observer.observe(sibling);
          }
          observingResize = true;
        } catch {
          observingResize = false;
          try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
          observer = null;
        }
      }
      if (journey.chapters.length > 0 && typeof MutationObserver === "function") {
        try {
          chapterObserver = new MutationObserver(() => { if (observingChapters) changedChapters(); });
          for (const chapter of journey.chapters) chapterObserver.observe(chapter, {
            attributes: true, attributeFilter: ["data-chapter-admitted"], childList: true, subtree: true,
          });
          observingChapters = true;
        } catch {
          observingChapters = false;
          try { chapterObserver?.disconnect(); } catch { /* Observer unavailable. */ }
          chapterObserver = null;
        }
      }
      let fallbackTimer: number | null = null;
      let fallbackGeometry = readAnchorGeometry(journey.target, journey.offset);
      const checkFallbackLayout = () => {
        fallbackTimer = null;
        if (!validJourney(journey) || document.hidden) { closeJourney(journey, true); return; }
        const geometry = readAnchorGeometry(journey.target, journey.offset);
        // Apply the same ownership check as real scroll events before any
        // correction. Even with failed observers, an unrelated movement
        // must cancel our programme rather than be pulled back to a hash.
        if (journey.phase === "settled" && geometry && journey.settledGeometry &&
            Math.abs(geometry.actual - journey.settledGeometry.actual) > GEOMETRY_EPSILON) {
          scroll();
          if (!current(journey)) return;
        }
        const layoutChanged = geometry && (!fallbackGeometry ||
          Math.abs(geometry.goal - fallbackGeometry.goal) > GEOMETRY_EPSILON ||
          Math.abs(geometry.limit - fallbackGeometry.limit) > GEOMETRY_EPSILON);
        fallbackGeometry = geometry;
        if (!observingResize && layoutChanged) changedLayout();
        else if (!observingChapters && journey.chapters.length > 0) changedChapters();
        if (current(journey)) fallbackTimer = window.setTimeout(checkFallbackLayout, 250);
      };
      journey.release = () => {
        observingResize = observingChapters = false;
        clearTimer(fallbackTimer);
        fallbackTimer = null;
        try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
        try { chapterObserver?.disconnect(); } catch { /* Observer unavailable. */ }
        document.documentElement.classList.remove("portfolio-anchor-journey");
        for (const chapter of journey.chapters) {
          chapter.removeAttribute("data-anchor-prefix");
          chapter.removeAttribute("data-anchor-layout");
        }
        net?.removeEventListener?.("change", changedChapters);
        window.removeEventListener("wheel", wheel, true);
        window.removeEventListener("touchmove", touch, true);
        document.removeEventListener("keydown", key, true);
        document.removeEventListener("pointerdown", pointer, true);
        document.removeEventListener("visibilitychange", visibility);
        window.removeEventListener("resize", changedLayout);
        window.removeEventListener("scroll", scroll);
        window.removeEventListener("scrollend", scrollEnd);
        window.removeEventListener("pagehide", stop);
      };
      journey.deadline = window.setTimeout(() => verify(journey, true), ANCHOR_WINDOW_MS);
      refreshChapterLayout(journey);
      // Compatibility only: while an explicit anchor is still owned and its
      // normal observation path failed, periodically verify current DOM.
      // The journey's existing hard/tail deadline and every real user input
      // release this timer. Healthy browsers never install it.
      if (!observingResize || (journey.chapters.length > 0 && !observingChapters)) {
        fallbackTimer = window.setTimeout(checkFallbackLayout, 250);
      }
    };

    const beginJourney = (target: HTMLElement | null, keyboard = false, prefix = false) => {
      if (activeJourney) closeJourney(activeJourney, true);
      if (keyboard) {
        const focus = target ?? document.querySelector<HTMLElement>("main");
        if (focus) focusTarget(focus);
      }
      const journey: AnchorJourney = {
        target, hash: window.location.hash, path: window.location.pathname,
        phase: "boot", lenis: null, offset: target ? -12 : 0, corrections: 0,
        movement: 0, settledGeometry: null, chapters: chapterPrefix(target),
        requestPrefix: prefix && !limitedConnection(connection()),
        cold: false, waitingForLayout: false, interimUsed: false, layoutQuietTimer: null, layoutTailTimer: null,
        frame: null, bootTimer: null, quietTimer: null, deadline: null,
      };
      activeJourney = journey;
      watchJourney(journey);
      const begin = (lenis: LenisInstance | null) => {
        if (!validJourney(journey) || journey.phase !== "boot") return;
        clearTimer(journey.bootTimer);
        journey.bootTimer = null;
        journey.lenis = reducedMotionQuery.matches || lenisRef.current !== lenis ? null : lenis;
        move(journey, true);
      };
      // A deferred import must not leave a selected native anchor waiting if a
      // constrained network never completes the optional Lenis module.
      journey.bootTimer = window.setTimeout(() => begin(null), 450);
      void startLenis().then(begin);
    };

    const destroyLenis = () => {
      ++bootGeneration;
      lenisRef.current?.reset();
      lenisRef.current?.destroy();
      lenisRef.current = null;
      startPromise = null;
    };
    const handleMotionChange = () => {
      if (!reducedMotionQuery.matches) { void startLenis(); return; }
      const old = activeJourney;
      const geometry = old && readAnchorGeometry(old.target, old.offset);
      const resume = old && current(old) && (old.waitingForLayout || old.phase !== "settled" ||
        (geometry && Math.abs(geometry.goal - geometry.actual) > GEOMETRY_EPSILON));
      if (old) closeJourney(old, true);
      destroyLenis();
      // Honour the already-selected destination natively, never replay the
      // stale eased request or push/focus the same link a second time.
      if (resume && old) {
        beginJourney(old.target, false, old.requestPrefix);
        notifyChapter();
      }
    };
    reducedMotionQuery.addEventListener("change", handleMotionChange);

    const hashTarget = (hash: string) => {
      let id = hash.slice(1);
      try { id = decodeURIComponent(id); } catch { /* Keep malformed raw IDs. */ }
      return document.getElementById(id);
    };
    // pushState deliberately doesn't emit hashchange. Inform only our lazy
    // chapter admission listener of an explicit same-document selection.
    const notifyChapter = () => window.dispatchEvent?.(new Event("portfolio:chapter-request"));

    const onAnchorClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const origin = event.target;
      if (!(origin instanceof Element)) return;

      // Same-page path links (the nav's "Home" item and the monogram both href="/"):
      // on a one-page site a Next <Link> to the current route is a same-route navigation
      // that does not reliably scroll back to top — and it certainly does not ride the
      // eased scroll every other nav action uses. Intercept it and ease to the top.
      if (!origin.closest("a[href^='#']")) {
        const pathAnchor = origin.closest<HTMLAnchorElement>("a[href='/']");
        if (pathAnchor && window.location.pathname === "/") {
          event.preventDefault();
          if (window.location.hash) history.pushState(null, "", window.location.pathname + window.location.search);
          beginJourney(null, event.detail === 0);
        }
        return;
      }

      const anchor = origin.closest<HTMLAnchorElement>("a[href^='#']");
      if (!anchor) return;

      const hash = anchor.getAttribute("href");
      if (!hash || hash === "#") return;

      const target = hashTarget(hash);
      if (!target) return;

      event.preventDefault();
      if (window.location.hash !== hash) history.pushState(null, "", hash);
      beginJourney(target, event.detail === 0, true);
      notifyChapter();
    };

    const onPopState = () => {
      if (activeJourney) closeJourney(activeJourney, Boolean(activeJourney.lenis));
      const target = window.location.hash ? hashTarget(window.location.hash) : null;
      if (target) { beginJourney(target); notifyChapter(); }
      // With no hash, respect the browser's existing history scroll restoration.
    };
    const onHashChange = () => {
      if (activeJourney && activeJourney.hash !== window.location.hash) closeJourney(activeJourney, Boolean(activeJourney.lenis));
    };

    // Same-page links should use the same eased scroll path as wheel input instead of falling back
    // to an abrupt browser jump (especially noticeable when a deferred section is just mounting).
    document.addEventListener("click", onAnchorClick);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onHashChange);

    const onScrollIntent = () => {
      void startLenis();
    };

    const listenerOptions: AddEventListenerOptions = { passive: true, once: true };
    // PERF: Passive one-shot listeners avoid blocking the first wheel/touch/scroll event while deferring Lenis boot cost.
    window.addEventListener("wheel", onScrollIntent, listenerOptions);
    window.addEventListener("touchstart", onScrollIntent, listenerOptions);
    window.addEventListener("scroll", onScrollIntent, listenerOptions);

    // PERF: Also boot Lenis during post-hydration idle — otherwise the first wheel gesture races
    // the async import and lands as raw native scroll before smoothing kicks in.
    let idleId: number | undefined;
    const idleTimer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(() => void startLenis(), { timeout: 1500 });
      } else {
        void startLenis();
      }
    }, 600);

    return () => {
      if (activeJourney) closeJourney(activeJourney);
      disposed = true;
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
      mountedRef.current = false;
      document.removeEventListener("click", onAnchorClick);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("wheel", onScrollIntent);
      window.removeEventListener("touchstart", onScrollIntent);
      window.removeEventListener("scroll", onScrollIntent);
      window.clearTimeout(idleTimer);
      if (idleId !== undefined && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      destroyLenis();
    };
  }, []);

  return <>{children}</>;
};
