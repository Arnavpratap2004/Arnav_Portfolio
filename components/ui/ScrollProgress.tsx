"use client";
import React, { useEffect, useRef } from "react";

export const ScrollProgress = () => {
    const progressRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        // Effect-local IDs avoid stale callbacks/IDs across StrictMode remount.
        let alive = true;
        let raf: number | null = null;
        let dimensionsRaf: number | null = null;
        let resizeTimeout: ReturnType<typeof setTimeout> | null = null;
        let maxScroll = 1;
        let resizeObserver: ResizeObserver | null = null;
        let mutationObserver: MutationObserver | null = null;
        let resizeActive = false, mutationActive = false;

        const updateMaxScroll = () => {
            // Healthy observers cache height outside the scroll hot path.
            maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        };

        const writeProgress = () => {
            raf = null;
            if (!alive) return;
            // An unavailable observer cannot report a lazy chapter's size/
            // insertion. On that compatibility path only, measure at most
            // once per actual scroll frame so the progress remains truthful.
            if (!resizeActive || !mutationActive) updateMaxScroll();
            const scrollPercent = Math.min(1, Math.max(0, window.scrollY / maxScroll));
            if (progressRef.current) {
                progressRef.current.style.transform = `scaleX(${scrollPercent})`;
            }
        };

        const scheduleProgress = () => {
            if (!alive || raf !== null) return;
            raf = window.requestAnimationFrame(writeProgress);
        };

        const scheduleDimensionRefresh = () => {
            if (!alive || document.body.classList.contains("portfolio-loader-active")) return;
            if (dimensionsRaf !== null) return;
            dimensionsRaf = window.requestAnimationFrame(() => {
                dimensionsRaf = null;
                if (!alive) return;
                updateMaxScroll();
                scheduleProgress();
            });
        };

        const handleResize = () => {
            if (!alive) return;
            if (resizeTimeout !== null) clearTimeout(resizeTimeout);
            resizeTimeout = setTimeout(() => {
                resizeTimeout = null;
                scheduleDimensionRefresh();
            }, 150);
        };

        // Observe lazy document growth independently via both native APIs.
        // A constructor or a partial observe failure must not take down the
        // root layout's progress bar, or leak the first registered observer.
        if (typeof ResizeObserver === "function") {
            try {
                resizeObserver = new ResizeObserver(() => { if (resizeActive) scheduleDimensionRefresh(); });
                resizeObserver.observe(document.documentElement);
                resizeObserver.observe(document.body);
                resizeActive = true;
            } catch {
                resizeActive = false;
                try { resizeObserver?.disconnect(); } catch { /* Observer unavailable. */ }
                resizeObserver = null;
            }
        }
        if (typeof MutationObserver === "function") {
            try {
                mutationObserver = new MutationObserver(() => { if (mutationActive) scheduleDimensionRefresh(); });
                mutationObserver.observe(document.body, { childList: true, subtree: true });
                mutationActive = true;
            } catch {
                mutationActive = false;
                try { mutationObserver?.disconnect(); } catch { /* Observer unavailable. */ }
                mutationObserver = null;
            }
        }

        updateMaxScroll();
        scheduleProgress();

        window.addEventListener("scroll", scheduleProgress, { passive: true });
        window.addEventListener("resize", handleResize, { passive: true });
        return () => {
            alive = resizeActive = mutationActive = false;
            window.removeEventListener("scroll", scheduleProgress);
            window.removeEventListener("resize", handleResize);
            try { resizeObserver?.disconnect(); } catch { /* Observer unavailable. */ }
            try { mutationObserver?.disconnect(); } catch { /* Observer unavailable. */ }
            if (raf !== null) cancelAnimationFrame(raf);
            if (dimensionsRaf !== null) cancelAnimationFrame(dimensionsRaf);
            if (resizeTimeout !== null) clearTimeout(resizeTimeout);
        };
    }, []);

    return (
        <div className="fixed top-0 left-0 right-0 z-50 h-1 bg-neutral-900/50">
            <div
                ref={progressRef}
                className="h-full bg-gradient-to-r from-purple-500 via-pink-500 to-orange-500 origin-left"
                style={{
                    transform: "scaleX(0)",
                    willChange: 'transform',
                }}
            />
        </div>
    );
};
