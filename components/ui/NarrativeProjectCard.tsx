"use client";
import React, { useId, useRef, useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import Image from "next/image";

interface NarrativeProjectCardProps {
    title: string;
    description: string;
    imageSrc: string;
    imageAlt: string;
    techStack: string[];
    highlight: string;
    projectLink: string;
    liveLink?: string;
    badge?: string;
    className?: string;
    sourceUnverified?: boolean;
    revealImmediately?: boolean;
    expandDetails?: boolean;
    position?: number;
    total?: number;
}

export const NarrativeProjectCard = ({
    title,
    description,
    imageSrc,
    imageAlt,
    techStack,
    highlight,
    projectLink,
    liveLink,
    badge,
    className,
    sourceUnverified = false,
    revealImmediately = false,
    expandDetails = false,
    position, total,
}: NarrativeProjectCardProps) => {
    const descriptionId = useId();
    const [expanded, setExpanded] = useState(expandDetails);
    const [hasMore, setHasMore] = useState(true);
    const [disclosureFocused, setDisclosureFocused] = useState(false);
    const descriptionRef = useRef<HTMLParagraphElement>(null);
    const cardRef = useRef<HTMLDivElement>(null);
    const [isHovered, setIsHovered] = useState(false);
    const [isVisible, setIsVisible] = useState(revealImmediately);
    // PERF: Compute touch capability in the lazy initializer to avoid a mount-time state update.
    const [isTouchDevice] = useState(() => typeof window !== "undefined" && window.matchMedia("(hover: none), (pointer: coarse)").matches);
    const pendingMouseEventRef = useRef<{ clientX: number; clientY: number } | null>(null);
    const hasRevealedRef = useRef(revealImmediately);


    // Progressive discovery layers
    const [layer1Visible, setLayer1Visible] = useState(revealImmediately);
    const [layer2Visible, setLayer2Visible] = useState(revealImmediately);
    const [layer3Visible, setLayer3Visible] = useState(revealImmediately);
    // The staggered reveal is a desktop flourish. On a phone the cards are stacked full-width and
    // scrolled past far faster, so the full chain (700ms timer + 300ms CSS delay + 500ms fade)
    // leaves visibly empty card bodies behind a quick scroll. Matches Tailwind's `sm` breakpoint,
    // so these timings and the `sm:` delay classes below always switch together.
    const [isCompactReveal] = useState(
        () => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches
    );

    const revealAll = useCallback(() => {
        hasRevealedRef.current = true;
        setIsVisible(true);
        setLayer1Visible(true);
        setLayer2Visible(true);
        setLayer3Visible(true);
    }, []);

    // Intersection Observer for scroll-based visibility
    useEffect(() => {
        if (hasRevealedRef.current) return;
        let alive = true, observing = false;
        let observer: IntersectionObserver | null = null;
        const timers: ReturnType<typeof setTimeout>[] = [];
        const fallback = () => {
            observing = false;
            try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
            observer = null;
            timers.forEach(clearTimeout);
            timers.length = 0;
            queueMicrotask(() => { if (alive) revealAll(); });
        };
        if (typeof IntersectionObserver === "function" && cardRef.current) {
            try {
                observer = new IntersectionObserver(([entry]) => {
                    if (!alive || !observing || !entry?.isIntersecting || hasRevealedRef.current) return;
                    hasRevealedRef.current = true;
                    observing = false;
                    try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
                    setIsVisible(true);
                    // Progressive reveal on scroll.
                    const [d1, d2, d3] = isCompactReveal ? [0, 80, 160] : [100, 400, 700];
                    timers.push(setTimeout(() => { if (alive) setLayer1Visible(true); }, d1));
                    timers.push(setTimeout(() => { if (alive) setLayer2Visible(true); }, d2));
                    timers.push(setTimeout(() => { if (alive) setLayer3Visible(true); }, d3));
                }, { threshold: 0.3 });
                observing = true;
                observer.observe(cardRef.current);
            } catch {
                // Privacy tooling can reject observe after construction.
                // Readable project text must not depend on a working API.
                fallback();
            }
        } else fallback();

        return () => {
            alive = observing = false;
            try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
            timers.forEach(clearTimeout);
        };
    }, [isCompactReveal, revealAll]);

    // An expanded description is the actual paragraph, not an overlay copy.
    // Hide a redundant disclosure when the original line clamp already fits;
    // retain a focused button until blur so resizing cannot steal keyboard focus.
    useEffect(() => {
        if (expanded || !descriptionRef.current) return;
        const element = descriptionRef.current;
        let alive = true, observing = false;
        const measure = () => {
            if (alive && element.clientHeight > 0) setHasMore(element.scrollHeight > element.clientHeight + 1);
        };
        const frame = requestAnimationFrame(measure);
        let observer: ResizeObserver | null = null;
        if (typeof ResizeObserver === "function") {
            try {
                observer = new ResizeObserver(() => { if (observing) measure(); });
                observer.observe(element);
                observing = true;
            } catch {
                observing = false;
                try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
                observer = null;
            }
        }
        // Native resize and initial measurement still show a working
        // disclosure even when observer setup is unavailable.
        window.addEventListener("resize", measure, { passive: true });
        return () => {
            alive = observing = false;
            cancelAnimationFrame(frame);
            try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
            window.removeEventListener("resize", measure);
        };
    }, [description, expanded]);

    // RAF reference for throttling
    const rafRef = useRef<number | null>(null);

    // Magnetic button effect - throttled with requestAnimationFrame for 120Hz smoothness
    const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        if (!cardRef.current || isTouchDevice || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

        pendingMouseEventRef.current = { clientX: e.clientX, clientY: e.clientY };
        if (rafRef.current !== null) return;

        // PERF: Coalesce high-frequency mousemove events into one DOM read/write batch per frame.
        rafRef.current = requestAnimationFrame(() => {
            const pendingEvent = pendingMouseEventRef.current;
            rafRef.current = null;
            pendingMouseEventRef.current = null;
            if (!cardRef.current || !pendingEvent) return;

            const rect = cardRef.current.getBoundingClientRect();
            const x = pendingEvent.clientX - rect.left;
            const y = pendingEvent.clientY - rect.top;

            // Update only compositor variables, never the complete project component on
            // every mouse move. A four-degree envelope keeps paragraphs readable.
            const style = cardRef.current.style;
            const px = Math.max(-1, Math.min(1, x / Math.max(1, rect.width) * 2 - 1));
            const py = Math.max(-1, Math.min(1, y / Math.max(1, rect.height) * 2 - 1));
            style.setProperty("--project-pointer-x", x.toFixed(1) + "px");
            style.setProperty("--project-pointer-y", y.toFixed(1) + "px");
            style.setProperty("--project-tilt-y", (-px * 4).toFixed(2) + "deg");
            style.setProperty("--project-tilt-x", (py * 3).toFixed(2) + "deg");
        });
    }, [isTouchDevice]);

    // Cleanup RAF on unmount
    useEffect(() => {
        return () => {
            if (rafRef.current) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
        };
    }, []);

    const handleMouseEnter = () => {
        if (isTouchDevice || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        setIsHovered(true);
        setLayer2Visible(true);
        setLayer3Visible(true);
    };

    const handleMouseLeave = () => {
        setIsHovered(false);
        if (rafRef.current !== null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
        pendingMouseEventRef.current = null;
        cardRef.current?.style.removeProperty("--project-tilt-x");
        cardRef.current?.style.removeProperty("--project-tilt-y");
    };

    return (
        <div
            ref={cardRef}
            className={cn(
                "relative group",
                className
            )}
            onFocusCapture={revealAll}
            onMouseMove={handleMouseMove}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            style={{
                transform: isHovered && !isTouchDevice
                    ? "perspective(1000px) rotateX(var(--project-tilt-x,0deg)) rotateY(var(--project-tilt-y,0deg)) scale(1.008)"
                    : "perspective(1000px) rotateX(0deg) rotateY(0deg) scale(1)",
                transition: "transform 0.3s ease-out",
            }}
        >
            {/* Card Container */}
            <div className={cn(
                "relative overflow-hidden rounded-2xl project-card-container archive-study",
                "bg-neutral-950",
                "border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.5)]",
                "transition-[border-color,box-shadow] duration-500",
                isHovered && "border-fuchsia-500/50 shadow-2xl shadow-fuchsia-500/20"
            )}>
                {/* Magnetic Glass Glare Effect */}
                <div
                    className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none mix-blend-overlay"
                    style={{
                        background: `radial-gradient(600px circle at var(--project-pointer-x,50%) var(--project-pointer-y,50%), rgba(255, 255, 255, 0.2), transparent 40%)`,
                    }}
                />
                <div
                    className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
                    style={{
                        background: `radial-gradient(600px circle at var(--project-pointer-x,50%) var(--project-pointer-y,50%), rgba(217, 70, 239, 0.15), transparent 40%)`,
                    }}
                />

                {position && total ? <span className="archive-folio" aria-hidden="true">{String(position).padStart(2, "0")}<i>/</i>{String(total).padStart(2, "0")}</span> : null}
                {/* Badge */}
                {badge && (
                    <div className="absolute top-3 right-3 z-20 max-w-[45%]">
                        <span className="archive-badge inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-full text-[10px] sm:text-xs font-semibold">
                            <svg className="w-3 h-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                            </svg>
                            {badge}
                        </span>
                    </div>
                )}

                {/* Image with Reveal Effect */}
                <div className={cn(
                    "relative h-40 sm:h-48 overflow-hidden",
                    "transition-opacity duration-700",
                    isVisible ? "opacity-100" : "opacity-0 group-focus-within:!opacity-100"
                )}>
                    <Image
                        src={imageSrc}
                        alt={imageAlt}
                        fill
                        // The readable archive, whether stacked or opened from the orbit,
                        // stays lazy so six covers never compete with the first reveal.
                        loading="lazy"
                        quality={60}
                        className={cn(
                            "object-cover transition-transform duration-700",
                            isHovered ? "scale-[1.035] brightness-95" : "scale-100 brightness-100"
                        )}
                        sizes="(max-width: 768px) 100vw, 50vw"
                    />

                    {/* Image Overlay with Progressive Discovery */}
                    <div className={cn(
                        "absolute inset-0 bg-gradient-to-t from-neutral-900 via-neutral-900/50 to-transparent",
                        "transition-opacity duration-500",
                        isHovered ? "opacity-50" : "opacity-45"
                    )} />

                    {/* Keep the original artwork visible. A second copy of the full paragraph
                        inside a fixed-height cover used to be cut off at both ends on hover. */}
                    <div aria-hidden="true" className={cn(
                        "pointer-events-none absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full border border-white/20 bg-[#101525]/90 px-3 py-1.5 text-[10px] font-medium text-white transition-opacity duration-200",
                        isHovered && layer3Visible ? "opacity-100" : "opacity-0"
                    )}>Project details below <span aria-hidden="true">↓</span></div>
                </div>

                {/* Content Area */}
                <div className="p-4 sm:p-5 space-y-2 sm:space-y-3">
                    {/* Layer 1: Title */}
                    <h3 className={cn(
                        "archive-study-title text-lg sm:text-xl font-bold text-white",
                        "transition-[opacity,transform] duration-500",
                        layer1Visible
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 translate-y-4 group-focus-within:!opacity-100 group-focus-within:!translate-y-0 group-focus-within:!delay-0",
                        isHovered && "translate-x-1"
                    )}>
                        {title}
                    </h3>

                    {/* The result belongs permanently in the reading order on every stacked
                        layout, including the responsive and reduced-motion desktop archive. */}
                    <div className={cn(
                        "transition-[opacity,transform] duration-300",
                        layer1Visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 group-focus-within:!opacity-100 group-focus-within:!translate-y-0 group-focus-within:!delay-0"
                    )}>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-fuchsia-500/90 via-purple-500/90 to-fuchsia-400/90 px-2.5 py-1 text-[11px] font-bold text-white shadow-[0_2px_10px_rgba(217,70,239,0.35)]">
                            <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-white/90" />
                            {highlight}
                        </span>
                    </div>

                    {/* Layer 2: Tech Stack Tags */}
                    <div className={cn(
                        "flex flex-wrap gap-2",
                        "transition-[opacity,transform] duration-300 delay-0 sm:duration-500 sm:delay-100",
                        layer2Visible
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 translate-y-4 group-focus-within:!opacity-100 group-focus-within:!translate-y-0 group-focus-within:!delay-0"
                    )}>
                        {techStack.map((tech, index) => (
                            <span
                                key={tech}
                                className={cn(
                                    "archive-tech px-3 py-1 text-[10px] sm:text-xs font-medium rounded-full",
                                    "bg-neutral-800 text-neutral-300 border border-neutral-700",
                                    "transition-[transform,background-color,border-color,color] duration-300",
                                    isHovered && "hover:scale-105 hover:-translate-y-0.5 hover:bg-teal-500/20 hover:border-teal-500/50 hover:text-teal-300"
                                )}
                                style={{
                                    transitionDelay: `${index * 50}ms`,
                                }}
                            >
                                {tech}
                            </span>
                        ))}
                    </div>

                    {/* Layer 3: Full Description (Line Clamped to reduce height) */}
                    <div className={cn(
                        "transition-[opacity,transform] duration-300 delay-0 sm:duration-500 sm:delay-200",
                        layer3Visible
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 translate-y-4 group-focus-within:!opacity-100 group-focus-within:!translate-y-0 group-focus-within:!delay-0"
                    )}>
                        <p id={descriptionId} ref={descriptionRef} className={cn("archive-description text-neutral-400 text-xs sm:text-sm leading-relaxed",
                            !expanded && "line-clamp-3 sm:line-clamp-4")}>
                            {description}
                        </p>

                    </div>

                    {/* Dual CTA Buttons */}
                    <div className={cn(
                        "pt-2 flex flex-wrap items-center gap-3 transition-[opacity,transform] duration-300 delay-75 sm:duration-500 sm:delay-300",
                        layer3Visible
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 translate-y-4 group-focus-within:!opacity-100 group-focus-within:!translate-y-0 group-focus-within:!delay-0"
                    )}>
                        {/* GitHub Button */}
                        <a
                            href={projectLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`View ${title} on GitHub${sourceUnverified ? " (public access not verified)" : ""}`}
                            className={cn(
                                "inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 min-h-11 md:min-h-0 rounded-full text-xs sm:text-sm font-semibold",
                                "bg-gradient-to-r from-teal-600 to-cyan-600 text-white",
                                "overflow-hidden group/btn",
                                "transition-[transform,box-shadow] duration-300",
                                "hover:shadow-lg hover:shadow-teal-500/30 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                            )}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <svg aria-hidden="true" className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                            </svg>
                            <span>GitHub</span>
                        </a>

                        {(hasMore || expanded || disclosureFocused) && (
                        <button
                            type="button"
                            aria-label={expanded ? `Show less about ${title}` : `Read more about ${title}`}
                            aria-controls={descriptionId}
                            aria-expanded={expanded}
                            onFocus={() => setDisclosureFocused(true)}
                            onBlur={() => setDisclosureFocused(false)}
                            onClick={() => setExpanded(value => !value)}
                            className="inline-flex min-h-11 items-center text-xs font-medium text-fuchsia-300 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 rounded"
                        >
                            {expanded ? "Show less" : "Read more"}
                        </button>
                        )}

                        {/* Live Demo Button (if available) */}
                        {liveLink && (
                            <a
                                href={liveLink}
                                aria-label={`Open ${title} live demo`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={cn(
                                    "inline-flex items-center justify-center gap-2 px-5 py-2 min-h-11 md:min-h-0 rounded-full text-sm font-semibold",
                                    "border border-white/20 text-white bg-white/5",
                                    "transition-[transform,border-color,background-color] duration-300",
                                    "hover:border-teal-500/50 hover:bg-white/10 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                                )}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                </svg>
                                <span>Live Demo</span>
                            </a>
                        )}
                    </div>
                    {sourceUnverified && (
                        <p className={cn("text-xs leading-relaxed text-neutral-400 transition-opacity", !layer3Visible && "opacity-0 group-focus-within:opacity-100")}>
                            Public source access could not be verified. <a href="mailto:arnavpratap2003@gmail.com" className="text-fuchsia-300 underline underline-offset-2">Ask for source access</a>.
                        </p>
                    )}
                </div>

                {/* Progress bar that fills on scroll visibility */}
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-neutral-800">
                    <div
                        className={cn(
                            "h-full w-full bg-gradient-to-r from-teal-500 via-cyan-400 to-teal-300 origin-left",
                            "transition-transform duration-1000 ease-out"
                        )}
                        style={{ transform: isVisible ? "scaleX(1)" : "scaleX(0)" }}
                    />
                </div>
            </div>
        </div>
    );
};
