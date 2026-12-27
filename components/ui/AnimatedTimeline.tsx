"use client";
import React, { useEffect, useId, useRef, useState } from "react";
import { m, useReducedMotion, useScroll } from "framer-motion";
import { cn } from "@/lib/utils";
import { viewportObserverAvailable } from "@/lib/viewport-motion";

interface TimelineItem {
    type: "experience" | "education";
    title: string;
    organization: string;
    location?: string;
    period: string;
    year: string;
    achievements?: string[];
    grade?: string;
    gradientFrom: string;
    gradientTo: string;
    accent?: readonly [string, string];
}

interface AnimatedTimelineProps {
    items: TimelineItem[];
    className?: string;
}

interface TimelineRowBounds {
    year: string;
    top: number;
    bottom: number;
}

/** The sticky marker labels the leading article at its actual viewport anchor.
 * Pick the first article that still reaches that anchor (or the next article
 * below a gap). Unlike enter/exit notifications this has no scroll-direction
 * history, and overlapping cards cannot advance past a still-leading article. */
export function selectTimelineYear(rows: readonly TimelineRowBounds[], anchor: number, fallback: string) {
    if (!Number.isFinite(anchor)) return fallback;
    const ordered = rows.filter(row => row.year && Number.isFinite(row.top) &&
        Number.isFinite(row.bottom) && row.bottom > row.top).sort((a, b) => a.top - b.top);
    return (ordered.find(row => row.bottom > anchor) ?? ordered.at(-1))?.year ?? fallback;
}

/** Track geometry only while the desktop timeline is near the viewport. A
 * static/mobile year needs no scroll reads. Each scroll/resize burst has at
 * most one scheduled frame, and terminal cleanup cancels that frame. */
export function bindTimelineYear(
    host: HTMLElement,
    marker: HTMLElement,
    firstYear: string,
    onYear: (year: string) => void,
    onCompact: (compact: boolean) => void,
) {
    const doc = host.ownerDocument;
    const win = doc.defaultView;
    if (!win) return () => {};
    const media = win.matchMedia("(max-width: 767px)");
    const cards = Array.from(host.querySelectorAll<HTMLElement>("article[data-timeline-year]"));
    const padding = 120;
    const isNearby = () => {
        const bounds = host.getBoundingClientRect();
        return bounds.bottom >= -padding && bounds.top <= win.innerHeight + padding;
    };
    let supportsObserver = typeof win.IntersectionObserver === "function";
    let nearby = supportsObserver ? isNearby() : true;
    let disposed = false;
    let listening = false;
    let frame: number | null = null;
    let published: string | undefined;

    const canTrack = () => !disposed && nearby && !media.matches && !doc.hidden;
    const publish = (year: string) => {
        if (!disposed && year !== published) {
            published = year;
            onYear(year);
        }
    };
    const measure = () => {
        frame = null;
        if (!canTrack() || (!supportsObserver && !isNearby())) return;
        const mark = marker.getBoundingClientRect();
        const rows = cards.map(card => {
            const { top, bottom } = card.getBoundingClientRect();
            return { year: card.dataset.timelineYear ?? "", top, bottom };
        });
        publish(selectTimelineYear(rows, (mark.top + mark.bottom) / 2, firstYear));
    };
    const schedule = () => {
        if (canTrack() && frame === null) frame = win.requestAnimationFrame(measure);
    };
    const unlisten = () => {
        if (listening) win.removeEventListener("scroll", schedule);
        listening = false;
        if (frame !== null) win.cancelAnimationFrame(frame);
        frame = null;
    };
    const refresh = () => {
        if (!canTrack()) {
            unlisten();
            return;
        }
        if (!listening) {
            win.addEventListener("scroll", schedule, { passive: true });
            listening = true;
        }
        schedule();
    };
    const mediaChange = () => {
        if (disposed) return;
        onCompact(media.matches);
        if (media.matches) publish(firstYear);
        refresh();
    };
    let observer: IntersectionObserver | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let resizeActive = false;
    if (supportsObserver) {
        try {
            observer = new win.IntersectionObserver(([entry]) => {
                if (!entry || disposed || !supportsObserver) return;
                nearby = entry.isIntersecting;
                refresh();
            }, { rootMargin: `${padding}px 0px` });
            observer.observe(host);
        } catch {
            // A present but blocked observer is the same as an absent one.
            // Disconnect any partially registered observer and use the
            // existing single-frame, near-viewport geometry fallback.
            supportsObserver = false;
            nearby = true;
            try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
            observer = null;
        }
    }
    if (typeof win.ResizeObserver === "function") {
        try {
            resizeObserver = new win.ResizeObserver(() => { if (resizeActive) schedule(); });
            resizeObserver.observe(host);
            resizeObserver.observe(marker);
            for (const card of cards) resizeObserver.observe(card);
            resizeActive = true;
        } catch {
            resizeActive = false;
            try { resizeObserver?.disconnect(); } catch { /* Observer unavailable. */ }
            resizeObserver = null;
        }
    }
    media.addEventListener("change", mediaChange);
    doc.addEventListener("visibilitychange", refresh);
    win.addEventListener("resize", refresh, { passive: true });
    mediaChange();

    return () => {
        if (disposed) return;
        disposed = true;
        unlisten();
        resizeActive = false;
        try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
        try { resizeObserver?.disconnect(); } catch { /* Observer unavailable. */ }
        media.removeEventListener("change", mediaChange);
        doc.removeEventListener("visibilitychange", refresh);
        win.removeEventListener("resize", refresh);
    };
}

export const AnimatedTimeline = ({ items, className }: AnimatedTimelineProps) => {
    const reducedMotion = Boolean(useReducedMotion()) || !viewportObserverAvailable();
    const containerRef = useRef<HTMLDivElement>(null);
    const markerRef = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ["start center", "end center"],
    });

    const firstYear = items[0]?.year || "";
    const [currentYear, setCurrentYear] = useState(firstYear);
    // Single-column mobile timeline reveals cards on much taller boxes than the desktop
    // two-column layout, so the desktop trigger leaves long empty stretches mid-scroll.
    const [isCompact, setIsCompact] = useState(
        () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches
    );
    useEffect(() => {
        if (containerRef.current && markerRef.current) {
            return bindTimelineYear(containerRef.current, markerRef.current, items[0]?.year || "", setCurrentYear, setIsCompact);
        }
    }, [items]);

    return (
        <div ref={containerRef} className={cn("career-timeline relative", className)}>
            {/* Floating Year Indicator */}
            {/* Floats only from md up. There the cards are half-width and alternate sides, so the
                centred pill hovers in an empty gutter. On mobile the cards are full-width, so a
                floating centre pill would sit permanently on top of the text it is labelling — and
                each card already carries its own period badge, making it redundant there. */}
            <m.div
                aria-hidden="true"
                className="relative md:sticky md:top-24 z-20 flex justify-center mb-8 md:mb-12 pointer-events-none"
                ref={markerRef}
            >
                {/* PERF: backdrop-blur removed — a sticky blurred pill re-filters its backdrop on
                    every scroll frame. The near-opaque navy underlay keeps the same look. */}
                <div className={cn(
                    "timeline-year relative px-6 py-2 md:px-8 md:py-3 rounded-full border overflow-hidden"
                )}>
                    {/* Now that the pill genuinely floats over the cards, the underlay has to be
                        near-opaque or the card text reads straight through it while scrolling. */}
                    <div className="timeline-year-inlay absolute inset-px rounded-full z-0" />
                    <span className="relative z-10 text-xl md:text-2xl font-extrabold tabular-nums bg-gradient-to-r from-purple-200 via-fuchsia-200 to-pink-300 bg-clip-text text-transparent tracking-[0.16em] drop-shadow-[0_0_12px_rgba(216,180,254,0.28)]">
                        {isCompact ? firstYear : currentYear}
                    </span>
                </div>
            </m.div>

            {/* Progress Line — left on mobile, center on desktop */}
            <div aria-hidden="true" className="timeline-spine absolute left-[19px] md:left-1/2 top-0 bottom-0 w-[2px] md:-translate-x-1/2 origin-top">
                <m.div
                    className="timeline-spine-progress absolute inset-0"
                    style={{ scaleY: reducedMotion ? 1 : scrollYProgress, transformOrigin: "top" }}
                />
            </div>

            {/* Timeline Items */}
            <div className="space-y-10 md:space-y-16 relative perspective-1000">
                {items.map((item, index) => (
                    <TimelineCard
                        key={index}
                        item={item}
                        index={index}
                        isCompact={isCompact}
                        reducedMotion={Boolean(reducedMotion)}
                    />
                ))}
            </div>
        </div>
    );
};

// Timeline Card Component
interface TimelineCardProps {
    item: TimelineItem;
    index: number;
    isCompact: boolean;
    reducedMotion: boolean;
}

// Exact original achievement text, with typographic emphasis as text nodes rather
// than injected markup. The additional action verbs and numeric percentages already
// occur in the original sentences; no claims or values are introduced here.
const EMPHASIS = /(\b(?:Proposed|Designed|Developed|Built|Automated|Improved|Optimized|Created|Led|Achieved|Increased|Reduced|Architected|Engineered|Raised)\b|\b\d+(?:\.\d+)?%)/gi;
function AchievementText({ text }: { text: string }) {
    return <>{text.split(EMPHASIS).map((part, index) =>
        index % 2 === 0 ? part : <strong key={index} className={part.endsWith("%") ? "timeline-metric" : "keyword-highlight"}>{part}</strong>
    )}</>;
}

const TimelineCard = ({ item, index, isCompact, reducedMotion }: TimelineCardProps) => {
    const titleId = useId();
    const isLeft = index % 2 === 0;
    const accent = item.accent ?? ["#A855F7", "#EC4899"];
    return (
        <m.article
            aria-labelledby={titleId}
            initial={reducedMotion ? "visible" : "hidden"}
            animate={reducedMotion ? "visible" : undefined}
            whileInView={reducedMotion ? undefined : "visible"}
            data-side={isLeft ? "left" : "right"}
            data-timeline-year={item.year}
            style={{ "--timeline-accent-start": accent[0], "--timeline-accent-end": accent[1] } as React.CSSProperties}
            // Mobile cards are near-viewport-height, so requiring 30% inside a viewport shrunk by
            // 100px meant a card sat invisible until it was almost centred — a screen of empty
            // background ahead of it. Trigger as soon as its top edge approaches instead.
            viewport={
                reducedMotion ? undefined : isCompact
                    ? { once: true, amount: 0.05, margin: "0px 0px 100px 0px" }
                    : { once: true, amount: 0.3, margin: "-100px 0px" }
            }
            className={cn(
                "timeline-card relative",
                /* Mobile: single column with left line */
                "pl-12 md:pl-0",
                /* Desktop: alternating left/right */
                "md:flex md:items-center md:gap-8",
                isLeft ? "md:flex-row" : "md:flex-row-reverse"
            )}
        >
            {/* Connecting Line Dot */}
            <m.div
                aria-hidden="true"
                className={cn(
                    "timeline-node absolute z-10 pointer-events-none",
                    /* Mobile: perfectly aligned to 2px line at left-[19px] (19px line + 1px center = 20px. Dot width is 20px, so left should be 10px to center it) */
                    "left-[10px] top-8",
                    /* Desktop: centered */
                    "md:left-1/2 md:-translate-x-1/2 md:top-auto"
                )}
                variants={{
                    hidden: { scale: 0, opacity: 0 },
                    visible: { scale: 1, opacity: 1, transition: reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 20 } }
                }}
            >
                <span className="timeline-connector absolute top-1/2 -translate-y-1/2" />
                <span className="timeline-node-ring relative flex w-5 h-5 items-center justify-center rounded-full">
                    <span className="timeline-node-core h-2 w-2 rounded-full" />
                </span>
            </m.div>

            {/* Card */}
            <m.div 
                // Mobile rises instead of sliding in from the side: in a single column the desktop
                // alternating left/right slide reads as cards drifting in from random directions,
                // and the outward one pushed 40px past the viewport edge mid-animation.
                // PERF: no scale — same reasoning as the skill cards. These are text-dense cards;
                // a scaling layer is re-rasterised every frame, a translating one is just moved.
                variants={{
                    hidden: {
                        opacity: 0,
                        x: isCompact ? 0 : isLeft ? -40 : 40,
                        y: isCompact ? 24 : 0,
                    },
                    visible: {
                        opacity: 1,
                        x: 0,
                        y: 0,
                        transition: reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 100, damping: 20, mass: 1 }
                    }
                }}
                className={cn(
                    /* Mobile: full width */
                    "w-full",
                    /* Desktop: half width with alignment */
                    "md:w-[calc(50%-2.5rem)]",
                    isLeft ? "md:text-right md:pr-4" : "md:text-left md:pl-4"
                )}
            >
                <div className={cn(
                    // PERF: explicit list rather than `transition-all` — these cards are framer-
                    // animated on reveal, and `all` made every inline transform/opacity write
                    // during that animation also drive CSS transitions.
                    "timeline-panel relative p-[1px] rounded-3xl transition-shadow duration-300 group/card overflow-hidden"
                )}>
                    {/* Inner Card Background — PERF: backdrop-blur removed; the card scrolls over the
                        wave canvas, so the blur re-filtered every frame while being ~invisible behind
                        an 80%-opaque fill. Slightly higher opacity preserves the glass look. */}
                    <div aria-hidden="true" className="timeline-panel-inlay absolute inset-px rounded-[23px] z-0" />
                    
                    {/* Glowing Orb behind card content */}
                    <div aria-hidden="true" className="timeline-panel-ambient absolute inset-0 pointer-events-none z-0" />
                    <div aria-hidden="true" className="timeline-panel-specular absolute inset-x-6 top-0 h-px pointer-events-none" />

                    <div className="timeline-panel-content relative z-10 p-5 md:p-6 h-full flex flex-col justify-center text-left">
                        {/* Period Badge */}
                        <div className="flex justify-start mb-4 md:mb-5">
                            <div className={cn(
                                "timeline-period inline-flex max-w-full items-start gap-2 px-3 py-1.5 rounded-full border text-[10.5px] md:text-[11.5px] font-semibold tabular-nums tracking-[0.10em] leading-snug uppercase"
                            )}>
                                <span className={cn(
                                    "timeline-period-dot mt-[0.32em] shrink-0 w-1.5 h-1.5 rounded-full"
                                )} />
                                <span className="min-w-0 text-slate-100/95">{item.period}</span>
                            </div>
                        </div>

                        {/* Title */}
                        <h3 id={titleId} className="text-xl md:text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-br from-white to-white/[0.82] mb-2 leading-[1.18] tracking-[-0.025em]">
                            {item.title}
                        </h3>

                        {/* Organization */}
                        <p className="text-slate-300 font-medium mb-1 text-xs md:text-sm leading-relaxed flex flex-col md:flex-row md:flex-wrap md:items-baseline gap-y-0.5 md:gap-x-2">
                            <span className="timeline-organization min-w-0 font-semibold">
                                {item.organization}
                            </span>
                            {item.location && (
                                <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap text-xs text-slate-400">
                                    <span aria-hidden="true" className="hidden md:inline text-purple-300/45">•</span>
                                    <span>{item.location}</span>
                                </span>
                            )}
                        </p>

                        {/* Grade for Education */}
                        {item.grade && (
                            <p className="timeline-grade text-xs font-semibold tabular-nums tracking-wide mb-3 mt-1.5 inline-flex px-2.5 py-1 border rounded-lg w-fit">
                                {item.grade}
                            </p>
                        )}

                        {/* Achievements */}
                        {item.achievements && (
                            <div className="timeline-achievements mt-4 md:mt-5 pt-4 md:pt-5 border-t">
                                <ul className="space-y-2.5 md:space-y-3 text-left">
                                    {item.achievements.map((achievement, achIndex) => (
                                        <m.li
                                            key={achIndex}
                                            variants={{
                                                hidden: { opacity: 0, x: -10 },
                                                visible: { opacity: 1, x: 0, transition: reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 150, damping: 15, delay: achIndex * 0.1 + 0.2 } }
                                            }}
                                            className={cn(
                                                // PERF: `transition-colors`, not `all`. Framer drives opacity+x on this
                                                // element via variants; `all` had CSS transitioning those same inline
                                                // writes on top of framer's own interpolation, every frame of the reveal.
                                                "timeline-achievement relative pl-5 text-[12.5px] md:text-sm text-slate-300/95 leading-relaxed transition-colors duration-200"
                                            )}
                                        >
                                            <span aria-hidden="true" className="timeline-achievement-dot absolute left-0 top-[0.64em] w-1.5 h-1.5 rounded-full border" />
                                            <AchievementText text={achievement} />
                                        </m.li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                </div>
            </m.div>

            {/* Spacer for opposite side — hidden on mobile */}
            <div aria-hidden="true" className="hidden md:block md:w-[calc(50%-2.5rem)]" />
        </m.article>
    );
};

TimelineCard.displayName = "TimelineCard";

// All finishing styles live within the original timeline, never global site chrome.
export const TimelineStyles = () => (
    <style jsx global>{`
        .career-timeline .timeline-year {
            border-color: rgba(216,180,254,.26);
            background: linear-gradient(160deg, rgba(238,216,255,.16), rgba(115,83,160,.06));
            box-shadow: 0 8px 28px rgba(3,6,16,.44), 0 0 24px rgba(168,85,247,.12);
        }
        .career-timeline .timeline-year-inlay {
            background: radial-gradient(ellipse at 50% 0%, rgba(146,93,213,.16), transparent 72%), #0b1020;
            box-shadow: inset 0 1px 0 rgba(236,215,255,.13), inset 0 -1px 0 rgba(0,0,0,.35);
        }
        .career-timeline .timeline-spine {
            border-radius: 2px;
            background: linear-gradient(180deg, rgba(168,85,247,.04), rgba(208,197,233,.26) 12%, rgba(208,197,233,.18) 88%, rgba(168,85,247,.02));
            box-shadow: 0 0 0 1px rgba(2,5,14,.34);
        }
        .career-timeline .timeline-spine-progress {
            border-radius: 2px;
            background: linear-gradient(180deg, rgba(168,85,247,.2), #b881f8 26%, #df78bb 76%, #f7b2e0);
            box-shadow: 0 0 10px rgba(215,119,244,.38);
        }
        .career-timeline .timeline-connector {
            left: 50%;
            width: 28px;
            height: 1px;
            background: linear-gradient(90deg, color-mix(in srgb,var(--timeline-accent-start) 75%,white), color-mix(in srgb,var(--timeline-accent-end) 30%,transparent));
        }
        .career-timeline .timeline-node-ring {
            border: 1px solid color-mix(in srgb,var(--timeline-accent-start) 65%,white);
            background: radial-gradient(circle, color-mix(in srgb,var(--timeline-accent-start) 34%,#0a101e), #080d19 72%);
            box-shadow: 0 0 0 3px color-mix(in srgb,var(--timeline-accent-start) 14%,transparent), 0 0 13px color-mix(in srgb,var(--timeline-accent-start) 46%,transparent);
        }
        .career-timeline .timeline-node-core {
            background: color-mix(in srgb,var(--timeline-accent-start) 18%,white);
            box-shadow: 0 0 6px color-mix(in srgb,var(--timeline-accent-start) 75%,transparent);
        }
        .career-timeline .timeline-panel {
            background-color: rgba(177,146,211,.2);
            background: linear-gradient(145deg, color-mix(in srgb,var(--timeline-accent-start) 25%,#30313d), rgba(190,201,223,.13) 43%, rgba(155,163,195,.12));
            box-shadow: 0 14px 36px rgba(1,4,13,.28);
        }
        .career-timeline .timeline-panel-inlay {
            background: linear-gradient(155deg, rgba(15,23,42,.94), rgba(7,11,21,.96) 56%, rgba(10,15,28,.95));
            box-shadow: inset 0 1px 0 rgba(218,230,255,.07);
        }
        .career-timeline .timeline-panel-ambient {
            background: radial-gradient(ellipse at 95% 0%, color-mix(in srgb,var(--timeline-accent-end) 13%,transparent), transparent 53%);
        }
        .career-timeline .timeline-panel-specular {
            background: linear-gradient(90deg, transparent, color-mix(in srgb,var(--timeline-accent-start) 62%,transparent), color-mix(in srgb,var(--timeline-accent-end) 35%,transparent), transparent);
        }
        .career-timeline .timeline-panel::after {
            content: "";
            position: absolute;
            pointer-events: none;
            z-index: 11;
            left: 0;
            top: 42px;
            width: 1px;
            height: 32px;
            transform: translateY(-50%);
            background: linear-gradient(transparent, color-mix(in srgb,var(--timeline-accent-start) 78%,white), transparent);
        }
        .career-timeline .timeline-period {
            border-color: color-mix(in srgb,var(--timeline-accent-start) 20%,rgba(222,230,251,.12));
            background: linear-gradient(155deg, color-mix(in srgb,var(--timeline-accent-start) 11%,#0d1525), rgba(8,14,27,.92));
            box-shadow: inset 0 1px 0 rgba(255,255,255,.075);
        }
        .career-timeline .timeline-period-dot {
            background: color-mix(in srgb,var(--timeline-accent-start) 63%,white);
            box-shadow: 0 0 8px color-mix(in srgb,var(--timeline-accent-start) 66%,transparent);
        }
        .career-timeline .timeline-organization {
            color: #d8b4fe;
            color: color-mix(in srgb,var(--timeline-accent-start) 63%,white);
        }
        @supports (background-clip: text) and (color: color-mix(in srgb, red, blue)) {
            .career-timeline .timeline-organization {
                background: linear-gradient(110deg, color-mix(in srgb,var(--timeline-accent-start) 66%,white), color-mix(in srgb,var(--timeline-accent-end) 60%,white));
                background-clip: text;
                color: transparent;
            }
        }
        .career-timeline .timeline-grade {
            border-color: color-mix(in srgb,var(--timeline-accent-start) 21%,transparent);
            color: color-mix(in srgb,var(--timeline-accent-start) 36%,white);
            background: color-mix(in srgb,var(--timeline-accent-start) 7%,rgba(15,23,42,.62));
        }
        .career-timeline .timeline-achievements {
            border-color: color-mix(in srgb,var(--timeline-accent-start) 11%,rgba(190,201,223,.1));
        }
        .career-timeline .timeline-achievement-dot {
            border-color: color-mix(in srgb,var(--timeline-accent-start) 56%,rgba(174,185,209,.43));
            background: color-mix(in srgb,var(--timeline-accent-start) 16%,transparent);
        }
        .career-timeline .keyword-highlight {
            font-weight: 600;
            color: #dfc5fc;
            transition: color .2s ease;
        }
        .career-timeline .timeline-metric {
            color: #f3dcff;
            font-weight: 650;
            font-variant-numeric: tabular-nums;
        }
        @media (min-width: 768px) {
            .career-timeline .timeline-connector { width: 56px; }
            .career-timeline [data-side="left"] .timeline-connector {
                left: auto;
                right: 50%;
                background: linear-gradient(270deg, color-mix(in srgb,var(--timeline-accent-start) 75%,white), color-mix(in srgb,var(--timeline-accent-end) 30%,transparent));
            }
            .career-timeline .timeline-panel::after { top: 50%; }
            .career-timeline [data-side="left"] .timeline-panel::after { left: auto; right: 0; }
        }
        @media (hover: hover) {
            .career-timeline .timeline-panel:hover {
                box-shadow: 0 16px 40px rgba(1,4,13,.38), 0 0 22px color-mix(in srgb,var(--timeline-accent-start) 13%,transparent);
            }
            .career-timeline .timeline-achievement:hover { color: #f1f5f9; }
            .career-timeline .timeline-achievement:hover .keyword-highlight { color: #f3dbff; }
            .career-timeline .timeline-achievement:hover .timeline-achievement-dot {
                background: color-mix(in srgb,var(--timeline-accent-start) 68%,white);
                box-shadow: 0 0 7px color-mix(in srgb,var(--timeline-accent-start) 45%,transparent);
            }
        }
        @media (prefers-reduced-motion: reduce) {
            .career-timeline * { transition-duration: 0s !important; }
        }
    `}</style>
);
