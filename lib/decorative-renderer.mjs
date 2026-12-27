import { limitedConnection } from "./chapter-admission.mjs";

const showStill = host => {
  if (host.dataset.renderState !== 'still') host.dataset.renderState = 'still';
};

// A decorative scene can only claim live pixels after a completed draw.
// Gate expensive creation on the actual visible chapter, honour explicit
// still/data preferences, and retain healthy resources during ordinary visits
// offscreen. The existing authored WebP is the visual fallback, not a new art
// path. No periodic polling or speculative GPU initialization.
export function watchDecorativeScene(host, open) {
  const doc = host.ownerDocument, win = doc?.defaultView;
  // Without both observers a renderer cannot safely own its size/visibility.
  // The exact source-derived still needs neither API nor a context.
  if (!win || typeof win.IntersectionObserver !== 'function' ||
      typeof win.ResizeObserver !== 'function') {
    showStill(host);
    return () => {};
  }

  const motion = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const connection = () => win.navigator?.connection;
  const permitted = () => !motion?.matches && !limitedConnection(connection());
  const source = connection();
  const listeners = new Set();
  let alive = true, visible = false, started = false, allowed = permitted();
  let syncing = false, releaseScene = null, observer, generation = 0;

  const release = () => {
    const cleanup = releaseScene;
    releaseScene = null;
    started = false;
    // Re-admission in the same React effect is a new resource lease.
    generation++;
    disposeDecorative(() => cleanup?.());
    listeners.clear();
  };
  const sceneVisible = () => alive && allowed && visible && !doc.hidden;
  const leaseContext = lease => ({
    visible() {
      // An old callback cannot see or influence a subsequently admitted
      // renderer, even if it was already selected for dispatch.
      if (!alive || lease !== generation) return false;
      // Some Network Information implementations omit change events. Read
      // the fresh preference when the real scene is about to do work; an
      // absent API alone never means Save-Data. No standalone polling.
      if (!syncing && permitted() !== allowed) sync();
      return lease === generation && sceneVisible();
    },
    onVisibility(listener) {
      if (!alive || lease !== generation) return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });

  function sync() {
    if (!alive || syncing) return;
    syncing = true;
    try {
      allowed = permitted();
      if (!allowed) {
        if (started) release();
        if (visible && !doc.hidden) showStill(host);
        return;
      }
      if (sceneVisible() && !started) {
        // Only a deliberately visible surface gets a first-draw fallback
        // and context. A terminal creation failure stays on that still
        // rather than retrying each scroll frame.
        started = true;
        showStill(host);
        try { releaseScene = open(leaseContext(++generation)) ?? null; }
        catch { showStill(host); }
      }
      for (const listener of [...listeners]) disposeDecorative(listener);
    } finally {
      syncing = false;
    }
  }

  try {
    observer = new win.IntersectionObserver(entries => {
      if (!alive) return;
      const entry = entries.find(e => e.target === host);
      if (!entry) return;
      visible = entry.isIntersecting && (entry.intersectionRatio === undefined || entry.intersectionRatio > 0);
      sync();
    }, { threshold: [0, 0.001] });
    observer.observe(host);
  } catch {
    // Some environments register part of observe() and then reject. A
    // queued notification from that unusable observer must not admit a GPU.
    alive = false;
    disposeDecorative(() => observer?.disconnect(), release);
    showStill(host);
    return () => {};
  }
  doc.addEventListener('visibilitychange', sync);
  motion?.addEventListener?.('change', sync);
  source?.addEventListener?.('change', sync);

  return () => {
    if (!alive) return;
    alive = false;
    disposeDecorative(() => observer.disconnect());
    doc.removeEventListener('visibilitychange', sync);
    motion?.removeEventListener?.('change', sync);
    source?.removeEventListener?.('change', sync);
    release();
  };
}

// Existing scroll/loader classes already identify the periods in which
// decorative motion is visually frozen. Listen only while the owning chapter
// is visible, so a paused scene need not keep polling via requestAnimationFrame.
export function ambientPaintPaused(doc, includeLoader = false) {
  return doc.documentElement.classList.contains('is-scrolling') ||
    Boolean(includeLoader && doc.body?.classList.contains('portfolio-loader-active'));
}
export function watchAmbientPause(doc, listener, includeLoader = false) {
  const Observer = doc.defaultView?.MutationObserver;
  if (typeof Observer !== 'function') return null;
  let previous = ambientPaintPaused(doc, includeLoader);
  let observer, active = true;
  try {
    observer = new Observer(() => {
      if (!active) return;
      const next = ambientPaintPaused(doc, includeLoader);
      if (next !== previous) { previous = next; listener(next); }
    });
    observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
    if (includeLoader && doc.body) observer.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    return () => { active = false; disposeDecorative(() => observer.disconnect()); };
  } catch {
    active = false;
    disposeDecorative(() => observer?.disconnect());
    return null;
  }
}

/** Actual renderer-host dimensions, not the mobile browser's reported
 * viewport. A capped DPR is read again after rotation/zoom/display changes. */
export function decorativeSize(host, maxPixelRatio) {
  const width = Math.max(1, Math.round(host.clientWidth || 0));
  const height = Math.max(1, Math.round(host.clientHeight || 0));
  const ratio = host.ownerDocument?.defaultView?.devicePixelRatio;
  const pixelRatio = Math.min(Number.isFinite(ratio) && ratio > 0 ? ratio : 1, maxPixelRatio);
  return { width, height, pixelRatio };
}

/** Decorative graphics must never own the page lifecycle. The scene is the
 * resource owner's responsibility; this guard controls availability separately
 * from visibility of its last valid frame. */
export function decorativeRenderer(host, create, canvasOf, { restoresContext = true } = {}) {
  let renderer, canvas;
  const fallback = () => showStill(host);
  const releaseUnusable = () => disposeDecorative(
    () => renderer?.dispose?.(),
    () => renderer?.forceContextLoss?.(),
    () => renderer?.gl?.getExtension?.('WEBGL_lose_context')?.loseContext?.(),
  );
  try {
    renderer = create();
    canvas = canvasOf(renderer);
    if (!canvas?.addEventListener) { fallback(); releaseUnusable(); return null; }
  } catch {
    fallback();
    releaseUnusable();
    return null;
  }

  let state = 'ready';
  const listeners = new Set();
  const changed = next => {
    if (state === next) return;
    state = next;
    if (next !== 'ready') fallback();
    for (const listener of [...listeners]) disposeDecorative(() => listener(next));
  };
  const unavailable = () => {
    if (state !== 'disposed') changed('failed');
  };
  const lost = event => {
    if (state === 'disposed' || state === 'failed') return;
    if (!restoresContext) { unavailable(); return; }
    event.preventDefault?.();
    changed('lost');
  };
  const restored = () => {
    // 'ready' permits a redraw but must not expose the lost canvas yet.
    if (state === 'lost') changed('ready');
  };
  // Pending textures/programs and a cleared backing store are not live art.
  // The source-derived still is retained until surface.draw actually succeeds.
  fallback();
  try {
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
  } catch {
    disposeDecorative(
      () => canvas.removeEventListener('webglcontextlost', lost),
      () => canvas.removeEventListener('webglcontextrestored', restored),
      releaseUnusable,
    );
    return null;
  }
  const surface = {
    renderer,
    available: () => state === 'ready',
    unavailable,
    invalidate() { if (state === 'ready') fallback(); },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    draw(draw) {
      if (!surface.available()) return false;
      try {
        draw();
      } catch {
        unavailable();
        return false;
      }
      if (!surface.available()) return false;
      if (host.dataset.renderState !== 'live') host.dataset.renderState = 'live';
      return true;
    },
    dispose() {
      if (state === 'disposed') return;
      state = 'disposed';
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      listeners.clear();
    },
  };
  return surface;
}

/** The GPU may already be lost while releasing resources. One failed cleanup
 * must not prevent any other owned resource from being released. */
export function disposeDecorative(...disposers) {
  for (const dispose of disposers) {
    try { dispose(); } catch { /* Already unavailable; preserve the readable section. */ }
  }
}

/** TextureLoader allocates a texture before calling back, and does not provide
 * abort. Own that placeholder immediately; cancel the local wait on teardown
 * and prevent callbacks from resurrecting a timed-out/unmounted renderer. */
export function ownedDecorativeLoads({ timeoutMs = 12000, timer = globalThis } = {}) {
  let closed = false;
  const resources = new Set(), pending = new Set();
  return {
    load(begin) {
      if (closed) return Promise.reject(new Error('Decorative asset owner closed'));
      return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (callback, result) => {
          if (settled) return;
          settled = true;
          timer.clearTimeout(deadline);
          pending.delete(cancel);
          callback(result);
        };
        const cancel = () => finish(reject, new Error('Decorative asset owner closed'));
        const deadline = timer.setTimeout(() => finish(reject, new Error('Decorative asset load timed out')), timeoutMs);
        pending.add(cancel);
        try {
          const resource = begin(value => finish(resolve, value), error => finish(reject, error));
          resources.add(resource);
        } catch (error) { finish(reject, error); }
      });
    },
    dispose() {
      if (closed) return;
      closed = true;
      for (const cancel of [...pending]) cancel();
      for (const resource of resources) disposeDecorative(() => resource?.dispose());
      resources.clear();
    },
  };
}
