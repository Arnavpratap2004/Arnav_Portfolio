import {limitedConnection} from "./chapter-admission.mjs";

// Decorative CSS loops are optional. Keep their elements and original style,
// but do not keep a compositor animation running for a chapter nobody can
// see. The state is owned outside React so scrolling never re-renders a page.
export function watchAmbientMotion(element, env = {win: window, doc: document}) {
    const {win, doc} = env;
    const motion = win.matchMedia?.("(prefers-reduced-motion: reduce)");
    const connection = () => win.navigator?.connection;
    const observedConnection = connection();
    let shown = false;
    let disposed = false;
    let current = null;
    let observer = null;
    let registered = false;
    const write = () => {
        if (disposed) return;
        const state = shown && !doc.hidden && !motion?.matches && !limitedConnection(connection()) ? "active" : "idle";
        if (state !== current) {
            current = state;
            element.dataset.portfolioAmbient = state;
        }
    };
    const resync = () => {
        if (disposed) return;
        // After a hidden-tab restore or a mobile orientation change, verify
        // the actual position rather than trusting a pre-background callback.
        if (observer) {
            const box = element.getBoundingClientRect();
            shown = box.bottom > 0 && box.top < win.innerHeight && box.right > 0 && box.left < win.innerWidth;
        }
        write();
    };
    write();
    if (typeof win.IntersectionObserver === "function") {
        try {
            observer = new win.IntersectionObserver(entries => {
                if (disposed || !registered) return;
                const entry = entries.find(candidate => candidate.target === element);
                if (entry) { shown = entry.isIntersecting && entry.intersectionRatio > 0; write(); }
            }, {threshold: 0});
            observer.observe(element);
            registered = true;
            resync();
        } catch {
            registered = false;
            try { observer?.disconnect(); } catch { /* A broken observer is discarded. */ }
            observer = null;
            shown = false;
            write();
        }
    }
    // Without observation this artwork is deliberately static; no window,
    // document or connection listener is needed for a permanent still.
    if (!registered) return () => { disposed = true; element.dataset.portfolioAmbient = "idle"; };
    doc.addEventListener("visibilitychange", resync);
    win.addEventListener("resize", resync, {passive: true});
    if (motion?.addEventListener) motion.addEventListener("change", write);
    else motion?.addListener?.(write);
    observedConnection?.addEventListener?.("change", write);
    return () => {
        disposed = true;
        registered = false;
        try { observer?.disconnect(); } catch { /* A stale callback is already fenced. */ }
        doc.removeEventListener("visibilitychange", resync);
        win.removeEventListener("resize", resync);
        if (motion?.removeEventListener) motion.removeEventListener("change", write);
        else motion?.removeListener?.(write);
        observedConnection?.removeEventListener?.("change", write);
        element.dataset.portfolioAmbient = "idle";
    };
}
