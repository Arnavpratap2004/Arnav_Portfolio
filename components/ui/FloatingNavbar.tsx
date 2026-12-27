"use client";
import React, { useState, useEffect, useRef } from "react";
import {
    m,
    useScroll,
    useMotionValueEvent,
} from "framer-motion";
import { cn } from "@/lib/utils";

type SectionSpan = { id: string; top: number; bottom: number };

// IntersectionObserver resolves percentage root margins against the root WIDTH,
// including vertical margins. A sampled line must instead use the actual window
// height, or a wide desktop can collapse the entire active-section band.
export function navigationBand(viewportHeight: number) {
    const height = Math.max(2, Math.round(viewportHeight) || 2);
    const line = Math.min(height - 2, Math.max(0, Math.round(height * .30)));
    return { line, rootMargin: `-${line}px 0px -${height - line - 2}px 0px` };
}

export function sectionAtLine(spans: SectionSpan[], line: number) {
    const rows = spans.filter(s => Number.isFinite(s.top) && Number.isFinite(s.bottom) && s.bottom > s.top);
    if (!rows.length) return "/";
    // One and only one visible chapter wins, including fractional boundary
    // crossings, gaps while a lazy section mounts, and the footer tail.
    const intersected = rows.find(s => s.top <= line && s.bottom > line);
    if (intersected) return intersected.id;
    const preceding = rows.filter(s => s.bottom <= line).sort((a, b) => b.bottom - a.bottom)[0];
    return preceding?.id ?? rows.slice().sort((a, b) => a.top - b.top)[0].id;
}

export const FloatingNav = ({
    navItems,
    className,
}: {
    navItems: {
        name: string;
        link: string;
        icon?: React.ReactNode;
    }[];
    className?: string;
}) => {
    const { scrollYProgress } = useScroll();

    const [visible, setVisible] = useState(false);
    const visibleRef = useRef(false);
    const bar = useRef<HTMLElement | null>(null);
    const [keyboardPinned, setKeyboardPinned] = useState(false);
    const [editingContact, setEditingContact] = useState(false);
    const showBar = (visible || keyboardPinned) && (!editingContact || keyboardPinned);
    useEffect(() => {
        const compact = typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 1023px)") : null;
        // The ambient upward-scroll dock must not sit across a focused phone
        // field as the browser opens/locates its keyboard. Keyboard navigation
        // still has the same explicit launcher and truthful expanded state.
        const check = () => {
            const target = document.activeElement;
            const phoneLayout = compact?.matches ?? window.innerWidth <= 1023;
            setEditingContact(phoneLayout && Boolean(target?.matches?.(".contact-fidelity input,.contact-fidelity textarea")));
        };
        let frame: number | null = null;
        const schedule = () => {
            if (frame !== null) cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => { frame = null; check(); });
        };
        document.addEventListener("focusin", schedule);
        document.addEventListener("focusout", schedule);
        compact?.addEventListener?.("change", schedule);
        check();
        return () => {
            if (frame !== null) cancelAnimationFrame(frame);
            document.removeEventListener("focusin", schedule);
            document.removeEventListener("focusout", schedule);
            compact?.removeEventListener?.("change", schedule);
        };
    }, []);
    const [activeSection, setActiveSection] = useState<string>("/");

    // Observe crossings of a thin, viewport-height-based line. This avoids
    // per-scroll document measurement in browsers with IntersectionObserver.
    // Resize/orientation and deferred chapter mounts re-evaluate the actual
    // geometry rather than relying on callback entry order.
    useEffect(() => {
        const chapters = navItems.flatMap(item => {
            const element = item.link === "/"
                ? document.querySelector<HTMLElement>("[data-portfolio-hero]")
                : item.link.startsWith("#") ? document.getElementById(item.link.slice(1)) : null;
            return element ? [{ id: item.link, element }] : [];
        });
        if (!chapters.length) return;
        let observation: IntersectionObserver | null = null;
        let raf: number | null = null;
        let disposed = false;
        let fallbackScroll = false;

        const resolve = () => {
            if (disposed) return;
            const { line } = navigationBand(window.innerHeight);
            const spans = chapters.map(({ id, element }) => {
                const { top, bottom } = element.getBoundingClientRect();
                return { id, top, bottom };
            });
            setActiveSection(sectionAtLine(spans, line + 1));
        };
        const schedule = () => {
            if (disposed || raf !== null) return;
            raf = requestAnimationFrame(() => { raf = null; resolve(); });
        };
        const refresh = () => {
            if (disposed) return;
            try { observation?.disconnect(); } catch { /* Broken observation is replaced. */ }
            observation = null;
            if (typeof IntersectionObserver === "function") {
                try {
                    const { rootMargin } = navigationBand(window.innerHeight);
                    observation = new IntersectionObserver(schedule, { root: null, rootMargin, threshold: 0 });
                    chapters.forEach(({ element }) => observation?.observe(element));
                } catch {
                    try { observation?.disconnect(); } catch { /* Broken observation is discarded. */ }
                    observation = null;
                }
            }
            // A geometry fallback is bounded to one frame per real scroll.
            // If observation starts working after a resize, remove it again.
            if (!observation && !fallbackScroll) {
                fallbackScroll = true;
                window.addEventListener("scroll", schedule, { passive: true });
            } else if (observation && fallbackScroll) {
                fallbackScroll = false;
                window.removeEventListener("scroll", schedule);
            }
            schedule();
        };

        refresh();
        window.addEventListener("resize", refresh, { passive: true });
        let layout: ResizeObserver | null = null;
        if (typeof ResizeObserver === "function" && document.body) {
            try {
                layout = new ResizeObserver(schedule);
                layout.observe(document.body);
            } catch {
                try { layout?.disconnect(); } catch { /* Use native window resize instead. */ }
                layout = null;
            }
        }
        return () => {
            disposed = true;
            try { observation?.disconnect(); } catch { /* No observer work survives cleanup. */ }
            try { layout?.disconnect(); } catch { /* No observer work survives cleanup. */ }
            if (raf !== null) cancelAnimationFrame(raf);
            window.removeEventListener("resize", refresh);
            if (fallbackScroll) window.removeEventListener("scroll", schedule);
        };
    }, [navItems]);

    useMotionValueEvent(scrollYProgress, "change", (current) => {
        // Check if current is not undefined and is a number
        if (typeof current === "number") {
            const direction = current - (scrollYProgress.getPrevious() ?? current);
            const nextVisible = scrollYProgress.get() >= 0.05 && direction < 0;

            // PERF: Avoid redundant React state updates on every scroll tick when nav visibility is unchanged.
            if (visibleRef.current !== nextVisible) {
                visibleRef.current = nextVisible;
                setVisible(nextVisible);
            }
        }
    });

    return (
        <>
            {/* Tab users need an entry point even when the scroll-only bar is offscreen.
                This is invisible to pointer browsing and never adds an idle navigation strip. */}
            <button type="button" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[5100] focus:rounded-lg focus:bg-[#0A0E17] focus:px-3 focus:py-2 focus:text-white"
                onFocus={() => setKeyboardPinned(true)} aria-controls="portfolio-navigation" aria-expanded={showBar}
                onBlur={e => { if (!bar.current?.contains(e.relatedTarget as Node | null)) setKeyboardPinned(false); }}
                onClick={() => bar.current?.querySelector<HTMLElement>("a:not(.hidden),a[href='#about']")?.focus()}>
                Jump to section navigation
            </button>
            <m.nav ref={bar} id="portfolio-navigation" aria-label="Section navigation"
                onFocusCapture={e => { if (e.target.matches(":focus-visible")) setKeyboardPinned(true); }}
                onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setKeyboardPinned(false); }}
                layout={false}
                initial={{
                    opacity: 1,
                    y: -100,
                }}
                animate={{
                    y: showBar ? 0 : -100,
                    opacity: showBar ? 1 : 0,
                }}
                transition={{
                    duration: 0.3,
                    ease: [0.16, 1, 0.3, 1],
                }}
                style={{ willChange: "transform, opacity" }}
                // A11Y: while the bar is slid off-screen it is invisible, so its links must not take
                // keyboard focus or be announced. inert removes the whole subtree until it slides back in.
                inert={!showBar}
                className={cn(
                    // True glass: translucent navy + backdrop blur/saturate (small fixed strip, so the
                    // per-frame filter cost is bounded — same tradeoff as the footer's backdrop-blur-xl).
                    "flex max-w-[calc(100vw-0.5rem)] fixed top-[calc(0.75rem+env(safe-area-inset-top))] sm:top-8 inset-x-0 mx-auto z-[5000] items-center justify-center gap-0.5 overflow-x-auto overscroll-contain sm:max-w-fit sm:overflow-visible sm:gap-1",
                    "rounded-full border border-white/10 bg-[#0A0E17]/60 backdrop-blur-xl backdrop-saturate-150",
                    "px-1.5 py-1.5 sm:px-2.5 sm:py-2",
                    "shadow-[0_12px_40px_rgba(3,6,16,0.55),inset_0_1px_0_rgba(255,255,255,0.06)]",
                    className
                )}
            >
                {/* Top hairline sheen */}
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

                {/* An in-document jump to the top of this same page, not a Next route
                    transition. The smooth-scroll provider handles this native link. */}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                <a
                    href="/"
                    aria-label="Back to top"
                    className="hidden sm:flex items-center pl-0.5 pr-1.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#6B48FF] to-[#D896FF] text-[12px] font-extrabold tracking-tight text-white shadow-[0_0_16px_rgba(107,72,255,0.45)] transition-shadow duration-300 hover:shadow-[0_0_24px_rgba(107,72,255,0.7)]">
                        AP
                    </span>
                </a>
                <span aria-hidden="true" className="hidden sm:block h-5 w-px bg-white/10" />

                {navItems.map((navItem, idx) => {
                    const isActive = activeSection === navItem.link;
                    return (
                        <a
                            key={`link=${idx}`}
                            href={navItem.link}
                            aria-label={navItem.name}
                            title={navItem.name}
                            aria-current={isActive ? "location" : undefined}
                            className={cn(
                                "relative items-center justify-center flex rounded-full min-h-[44px] min-w-[44px] px-1 sm:min-h-0 sm:min-w-0 sm:px-4 py-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                                isActive
                                    ? "text-white"
                                    : "text-neutral-400 hover:text-white hover:bg-white/[0.05]"
                            )}
                        >
                            {isActive && (
                                <m.span
                                    layoutId="activePill"
                                    className="absolute inset-0 rounded-full border border-white/10 bg-white/[0.07] shadow-[inset_0_0_16px_rgba(107,72,255,0.18)]"
                                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                                >
                                    <span className="absolute left-0 right-0 bottom-0 flex justify-center">
                                        <span className="w-1/2 h-px bg-gradient-to-r from-transparent via-[#9B70FF] to-transparent" />
                                    </span>
                                </m.span>
                            )}
                            {/* Show icon on mobile if available, otherwise show shortened text */}
                            <span className="relative z-10 block sm:hidden">
                                {navItem.icon || <span className="text-[10px] font-semibold uppercase tracking-[0.08em]">{navItem.name.slice(0, 3)}</span>}
                            </span>
                            <span className="relative z-10 hidden sm:block text-sm font-medium tracking-tight">{navItem.name}</span>
                        </a>
                    );
                })}

                <span aria-hidden="true" className="hidden sm:block h-5 w-px bg-white/10 mx-1" />

                <a
                    href="/Arnav_Resume.pdf"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="portfolio-nav-resume group relative inline-flex min-h-[44px] items-center text-xs sm:text-sm font-medium px-2.5 sm:min-h-0 sm:px-5 py-2 sm:py-2.5 rounded-full transition-transform duration-300 ease-out hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    title="View my resume"
                >
                    {/* Gradient border background — the site's signature purple ramp */}
                    <span className="absolute inset-0 rounded-full bg-gradient-to-r from-[#6B48FF] via-[#9B70FF] to-[#D896FF] opacity-80 group-hover:opacity-100 transition-opacity duration-300" />

                    {/* Inner background */}
                    <span className="absolute inset-[1.5px] rounded-full bg-[#0A0E17]/95 group-hover:bg-[#0A0E17]/85 transition-colors duration-300" />

                    {/* Glow effect on hover */}
                    <span className="absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300 blur-md bg-gradient-to-r from-[#6B48FF]/30 via-[#9B70FF]/30 to-[#D896FF]/30" />

                    {/* Content */}
                    <span className="relative z-10 flex items-center gap-1 sm:gap-1.5 text-white whitespace-nowrap">
                        <span className="hidden sm:inline">View Resume</span>
                        <span className="sm:hidden">Resume</span>
                        <svg
                            className="w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                    </span>

                    {/* Bottom glow accent */}
                    <span className="absolute inset-x-0 w-2/3 mx-auto -bottom-px bg-gradient-to-r from-transparent via-[#9B70FF] to-transparent h-px opacity-60 group-hover:opacity-100 transition-opacity duration-300" />
                </a>
            </m.nav>
        </>
    );
};
