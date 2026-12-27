"use client";
import React, { useRef, useState, useEffect, useMemo, useId } from "react";
import { m, useMotionValue, useMotionValueEvent, useScroll, useTransform, type MotionValue } from "framer-motion";
import { limitedConnection } from "@/lib/chapter-admission.mjs";
import { ParticleNebula } from "@/components/ui/ParticleNebula";
import { NarrativeProjectCard } from "@/components/ui/NarrativeProjectCard";
import { VortexPanel } from "@/components/ui/VortexPanel";

type Project = {
    title: string;
    description: string;
    imageSrc: string;
    imageAlt: string;
    techStack: string[];
    highlight: string;
    badge?: string;
    projectLink: string;
    sourceUnverified?: boolean;
};

/**
 * A whirlpool around a VERTICAL axis: cards enter low, orbit the axis while they climb, and
 * leave over the top. The axis is upright, so the orbit is horizontal — x and z are the circle,
 * y is the climb, and z is what earns the perspective scale that sells the swirl as 3D.
 *
 * Each card has one cycle coordinate `p`, wrapped into [0, 1):
 *   p -> 1   bottom of the column, just entering
 *   p ~ 0.5  mid-climb
 *   p -> 0   over the top, leaving
 * Scrolling decreases p, so every card rises. Cards are spaced evenly in p, which keeps the
 * column populated at every scroll position instead of draining out at one end.
 */
type VortexConfig = {
    // The orbit is an ELLIPSE, not a circle: wide in x, shallower in z. A circle ties the two
    // together, and the radius needed to throw neighbours off the left/right edges then also
    // drives translateZ so far forward that the near card doubles in size (measured 1283px on a
    // 1440 viewport). Splitting the axes buys the wide sweep without the runaway scale.
    // driftX must be the LARGER of the two lateral terms. The orbit swings a card +/-xRadius
    // every revolution, so when xRadius dominates each card just oscillates left-right and the
    // diagonal is unreadable while scrolling — the direction is there in the maths but invisible
    // on screen. With drift dominant the card tracks a clear bottom-right to top-left line and the
    // orbit becomes a swirl around that line rather than the main motion.
    driftX: number;      // lateral travel of the AXIS itself, bottom-right to top-left
    xRadius: number;     // lateral half-width of the orbit
    // zRadius, riseVh and spin are jointly constrained by a 3D intersection problem, so they
    // move together. A card is a tilted plane, and a fully revolving one sweeps half its own width
    // through Z. When two cards overlap on screen AND sit
    // at similar depth, those reaches meet and the browser renders the seam where the planes cross
    // — one card visibly slicing through the other rather than sitting in front of it.
    //
    // Neighbouring cards are the risk: they are closest vertically, and at one point in every
    // revolution their depths coincide exactly. Raising riseVh separates them vertically so they
    // overlap less when that happens, raising zRadius spreads the depths further apart, and
    // lowering facing shortens each plane's reach into Z. At 1.9 / 300 / 50 all three were too
    // tight at once and cards intersected.
    zRadius: number;     // depth half-width; this alone sets the near/far scale contrast
    riseVh: number;      // total vertical travel, in multiples of viewport height
    // Pushes the whole helix down to reserve a clear band at the top for the heading. The heading
    // cannot solve this by moving up instead: the floating nav sits at roughly y=32..88 on both
    // breakpoints, so top-24 is already the highest offset that clears it, and going higher trades
    // a collision with the cards for a collision with the nav. Moving the vortex is the axis that
    // is actually free.
    // Centres the column in the band BELOW the heading rather than in the whole viewport: the
    // heading occupies the top ~96px (desktop) / ~70px (mobile), so the usable band's midpoint sits
    // half that distance lower than the viewport midpoint.
    //
    // These two numbers were measured, not guessed: sampling 14 scroll positions and taking the
    // mean offset of the focus-plane card from the band midpoint. Sampling only three or four
    // positions is useless here — Lenis easing means the scroll lands near, not on, a focus point,
    // and the readings swung between -233 and +110 depending purely on where it stopped.
    //
    // NOTE this value is in 3D space, so perspective multiplies it before it reaches the screen.
    // The hero sits at the near point where the factor is largest (1.4x desktop, 1.22x mobile), so
    // the offset is the wanted on-screen shift DIVIDED by that factor — not the shift itself.
    yOffset: number;     // px the whole column is shifted down, pre-perspective
    // turns is bound to spin. Once a card revolves fully (spin = 1) it is edge-on for part of every
    // revolution, so the revolution rate decides how much of the time it is readable. At 2.2 turns
    // with full spin, measured card widths collapsed to 71-162px against a 420px base — cards spent
    // most of the scroll as slivers and the section read as flicker rather than rotation. One turn
    // per pass is what makes a full spin legible: each card faces the viewer once, goes edge-on at
    // the sides, and shows its back briefly at the far side of the orbit.
    turns: number;       // full revolutions completed during one bottom-to-top pass
    perspective: number; // parent perspective; front/back scale falls out of this
    // 0.8, not 1. rotateY sweeps (360p - 180) * spin across a pass, so full spin puts a card exactly
    // edge-on at p = 0.25 and 0.75 — the middle of the visible range, where it renders as a 23-99px
    // bright sliver. At 0.8 the edge-on angle moves out to p = 0.19 and 0.81, which sit inside the
    // entry and exit fades, so a card is already nearly transparent by the time it turns side-on.
    spin: number;        // 0..1 share of a FULL radial turn; 1 = card revolves once per orbit
    roll: number;        // max deg of z-roll, the cue that reads as "swirl" rather than "slide"
    cardScale: number;   // base size multiplier at the orbit's neutral depth
    thickness: number;   // px of slab depth, so a card turning side-on shows an edge not nothing
};

// The orbit is phased so its NEAR point lands at p = 0.5 — the midpoint of the climb, i.e. vertical
// centre — which is what makes the composition resolve on a big, centred, square-on hero card.
//
// This MUST be derived from turns rather than hard-coded. It used to be a flat -PI/2, which only
// centres the hero when turns is exactly 1; at any other rate the hero drifts off-centre (at
// turns = 1 with the wrong phase it peaked 427px above centre, half off the top of the screen).
// Solving theta(0.5) = PI/2 gives this. With it, the hero is centred, nearest AND square-on at
// any number of turns, so the revolution rate is free to change without breaking the composition.
const phaseFor = (turns: number) => Math.PI / 2 + turns * Math.PI;

// Sized against the reference composition: a hero card about half the viewport wide, with its
// neighbours large enough to run off the edges rather than tile neatly inside the frame. The
// billboard factor is high, but radial facing is 0 at the near point by construction, so the hero
// is square-on and readable and only the decorative off-centre cards take the steep angle.
const DESKTOP_VORTEX: VortexConfig = {
    driftX: 360, xRadius: 320, zRadius: 500, riseVh: 1.6, turns: 1, yOffset: 58,
    perspective: 1400, spin: 0.8, roll: 2, cardScale: 1, thickness: 16,
};

// A phone is narrow, so the orbit has to be tight or cards get sliced by the side edges (at a
// wider radius they screenshotted as half-titles with cropped chips, which reads as a layout bug
// rather than as depth). Depth and climb carry the effect instead of lateral swing.
const MOBILE_VORTEX: VortexConfig = {
    driftX: 88, xRadius: 82, zRadius: 150, riseVh: 1.06, turns: 1, yOffset: 12,
    perspective: 920, spin: 0.8, roll: 3, cardScale: 1, thickness: 12,
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Hermite smoothstep, used for the entry/exit fades so cards never pop at the wrap seam.
const smoothstep = (edge0: number, edge1: number, x: number) => {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
};

const TWO_PI = Math.PI * 2;

// Spin-up. Six cards spaced evenly around the cycle means something is ALWAYS in the upper half of
// the frame — that is a property of an evenly-populated loop, not of the fade tuning, so no fade
// band can clear the opening shot. Instead the cards start bunched at and below centre and fan out
// to even spacing over the first stretch of the section: the section opens on the first project
// alone at centre with clear space above it for the heading, and the vortex builds as you scroll.
const SPINUP_END = 0.2;   // fraction of the section over which spacing reaches even
// Capped just above 0.6: cards start at p = 0.5 + (i/total)*MIN_SPREAD, so the last card sits at
// 0.5 + 5*MIN_SPREAD/6 and anything past 1.0 wraps back above the heading — which is what the
// bunching exists to prevent. Raised from 0.5 because at that value the opening pair were only
// 0.083 apart in cycle (~175px) against a card ~262px tall, and visibly stacked on each other.
const MIN_SPREAD = 0.62;  // spacing at the very start, as a share of even spacing

// Where in the cycle a card fades in (bottom) and out (top). Both bands sit at the extremes of
// p, which is where a card is furthest off-screen vertically — so the jump from top back to
// bottom always happens while the card is fully transparent.
const FADE_IN_LO = 0.80;
const FADE_IN_HI = 0.97;
const FADE_OUT_LO = 0.03;
const FADE_OUT_HI = 0.20;

// Share the original cycle/depth formula between the animation and its interaction
// policy. Only the single nearest front card belongs in the Tab order. Back-facing
// and out-of-view cards are inert instead of becoming overlapping phantom links.
export function projectOrbitPhase(progress: number, index: number, total: number) {
    const spread = MIN_SPREAD + (1 - MIN_SPREAD) * clamp01(progress / SPINUP_END);
    const raw = 0.5 + (index / total) * spread - progress;
    return ((raw % 1) + 1) % 1;
}

// The same evenly spaced physical slabs follow native vertical scroll.
// Let compact cards travel along an open helix, not recycle around its seam.
// At project 1 there is no phantom project 6 above the heading, and at the
// last project another copy of project 1 does not appear to invite a wrap.
// The existing fade bands naturally hide phases outside the visible pass.
export function compactOrbitPhase(progress: number, index: number, total: number) {
    return 0.5 + index / Math.max(1, total) - progress;
}

const COMPACT_START_REST = 0.065;
const COMPACT_END_REST = 0.09;
// Use the actual sticky-stage height (svh), rather than the browser's
// changing address-bar viewport, for the finite scroll corridor.
export function compactCorridorFraction(top: number, hostHeight: number, stageHeight: number) {
    const travel = hostHeight - stageHeight;
    return travel > 0 ? clamp01(-top / travel) : 0;
}

export function compactScrollProgress(scroll: number, total: number) {
    const last = Math.max(0, total - 1) / Math.max(1, total);
    return last * clamp01((scroll - COMPACT_START_REST) / (1 - COMPACT_START_REST - COMPACT_END_REST));
}

export function projectOrbitAccess(progress: number, total: number, turns: number, compact = false) {
    let frontMask = 0;
    let primary = -1;
    let closest = -Infinity;
    const depthOrder: { index: number; depth: number }[] = [];
    for (let i = 0; i < total; i++) {
        const phase = compact ? compactOrbitPhase(progress, i, total) : projectOrbitPhase(progress, i, total);
        const depth = Math.sin(phaseFor(turns) - phase * turns * TWO_PI);
        const opacity = (1 - smoothstep(FADE_IN_LO, FADE_IN_HI, phase))
            * smoothstep(FADE_OUT_LO, FADE_OUT_HI, phase);
        depthOrder.push({ index: i, depth });
        if (depth > 0.35 && opacity >= 0.015) {
            frontMask |= 1 << i;
            if (depth > closest + 1e-9) {
                primary = i;
                closest = depth;
            }
        }
    }
    // Paint each complete glass slab in physical-depth order; two separate slabs can no
    // longer literally slice through a foreground word. Keep authored 3D faces inside
    // each slab. Change stacking values only when two depths genuinely cross.
    depthOrder.sort((a, b) => Math.round((a.depth - b.depth) * 1e7) || b.index - a.index);
    const layers: number[] = [];
    depthOrder.forEach(({ index }, rank) => { layers[index] = rank + 1; });
    return { frontMask, primary, layers, stackKey: depthOrder.map(v => v.index).join(":") };
}


// Invert the authored spin-up curve so a direct selection lands squarely on the
// same card that ordinary scrolling reveals (rather than guessing an offset).
export function projectFocusProgress(index: number, total: number) {
    const base = Math.max(0, Math.min(total - 1, index)) / Math.max(1, total);
    return base < SPINUP_END ? base * MIN_SPREAD / (1 - base * (1 - MIN_SPREAD) / SPINUP_END) : base;
}

function useMediaQuery(query: string) {
    const [matches, setMatches] = useState(
        () => typeof window !== "undefined" && window.matchMedia(query).matches
    );

    useEffect(() => {
        const mediaQuery = window.matchMedia(query);
        const handleChange = () => setMatches(mediaQuery.matches);

        handleChange();
        mediaQuery.addEventListener("change", handleChange);
        return () => mediaQuery.removeEventListener("change", handleChange);
    }, [query]);

    return matches;
}

type GalleryConnection = EventTarget & { saveData?: boolean; effectiveType?: string };
const galleryConnection = () => typeof navigator !== "undefined"
    ? (navigator as Navigator & { connection?: GalleryConnection }).connection : undefined;

function useLimitedGalleryConnection() {
    const [limited, setLimited] = useState(() => limitedConnection(galleryConnection()));
    useEffect(() => {
        const info = galleryConnection();
        const update = () => setLimited(limitedConnection(galleryConnection()));
        update();
        info?.addEventListener?.("change", update);
        return () => info?.removeEventListener?.("change", update);
    }, []);
    return limited;
}

type VortexCardProps = {
    project: Project;
    index: number;
    total: number;
    progress: MotionValue<number>;
    config: VortexConfig;
    viewportH: number;
    front: boolean;
    foreground: boolean;
    stackLayer?: number;
    compact?: boolean;
};

export const VortexCard = React.memo(function VortexCard({
    project, index, total, progress, config, viewportH, front, foreground, stackLayer = 1, compact = false,
}: VortexCardProps) {
    const { driftX, xRadius, zRadius, riseVh, turns, spin, roll, cardScale, yOffset, thickness } = config;
    const rise = viewportH * riseVh;
    // At a short but still animated phone height, leave breathing room under
    // the temporary reverse-scroll navigation bar. Normal portrait and desktop
    // geometry are unchanged. This offset is fixed for the measured viewport,
    // not an extra animation or a scroll-dependent layout adjustment.
    const compactClearance = compact ? Math.min(18, Math.max(0, (580 - viewportH) * .2)) : 0;

    // Cycle coordinate. Everything below is a pure function of it, so the whole card is driven by
    // motion values with no React re-render per frame.
    const p = useTransform(progress, (s: number) => {
        // Spacing ramps from MIN_SPREAD to fully even. The 0.5 base puts card 0 exactly at the
        // near point at s = 0, so the section opens on the first project as a centred hero with
        // every other card below it rather than mid-cycle with two cards over the heading.
        return compact ? compactOrbitPhase(s, index, total) : projectOrbitPhase(s, index, total);
    });

    // Angle around the upright axis. p decreases as you scroll, so theta unwinds steadily and
    // every card sweeps the same direction — that shared direction is what reads as a whirlpool
    // instead of as cards independently drifting.
    // Note the MINUS: the orbit is traversed in the direction that reinforces the axis drift.
    // With +, the two lateral terms run in anti-phase — as a card climbs, drift carries it
    // right-to-left while the orbit carries it left-to-right, and they cancel to roughly zero.
    // Measured: every card sat within +/-80px of screen centre, a vertical stack with no readable
    // diagonal at all. Reversed, both terms sweep the same way and the diagonal is unmistakable.
    const theta = useTransform(p, (v: number) => phaseFor(turns) - v * turns * TWO_PI);

    // The climb. p = 1 sits below the viewport, p = 0 above it, so a card crosses the full height.
    const y = useTransform(p, (v: number) => (v - 0.5) * rise + yOffset + compactClearance);

    // The axis is SLANTED, not upright: it drifts right-to-left as the card climbs, so the column
    // runs bottom-right to top-left and cards spiral around that diagonal. An upright axis put the
    // whole helix in one vertical stripe down the middle of the screen. The orbit rides on top of
    // the drifting axis, so a card both circles and travels.
    //
    // p = 1 is the bottom of the climb and p = 0 the top, so (pp - 0.5) puts the axis at +driftX
    // (right) on entry and -driftX (left) on exit. Flip the sign of this term to reverse the
    // diagonal.
    const x = useTransform<number, number>(
        [p, theta],
        ([pp, th]) => (pp - 0.5) * 2 * driftX + Math.cos(th) * xRadius
    );
    // Depth around the same circle, a quarter-turn out of phase with x. This is what makes the
    // orbit a real circle in 3D rather than a flat left-right slide, and perspective turns it
    // into the near/far size change on its own — no hand-authored scale ramp.
    const z = useTransform(theta, (th: number) => Math.sin(th) * zRadius);

    // Cards turn to follow the orbit, so they read as panels carried around a column rather than
    // as flat images sliding about. cos(theta) is the card's own lateral offset on the circle, so
    // this is 0 at the near point (hero square-on and readable), positive on the right of the axis
    // and negative on the left — each card angled outward, away from the column.
    //
    // Deliberately periodic rather than the exact radial form (90deg - theta). Exact radial grows
    // without bound as a card revolves, so at more than one turn it has to be clamped, and the
    // clamp then pins every card at the ceiling for most of each revolution — the turning stops
    // reading as turning. cos is bounded by construction, needs no clamp, and cannot wrap into the
    // discontinuous flip that exact radial hits when a card passes the far side of the orbit.
    const rotateY = useTransform(theta, (th: number) => (90 - th * (180 / Math.PI)) * spin);
    const rotateZ = useTransform(theta, (th: number) => Math.cos(th) * roll);

    const opacity = useTransform(p, (v: number) => {
        const entering = 1 - smoothstep(FADE_IN_LO, FADE_IN_HI, v);
        const leaving = smoothstep(FADE_OUT_LO, FADE_OUT_HI, v);
        return entering * leaving;
    });

    // PERF: opacity 0 still composites and paints. Flipping visibility drops cards that are
    // mid-recycle out of paint entirely.
    const visibility = useTransform(opacity, (o: number) => (o < 0.015 ? "hidden" : "visible"));
    // Only a card near the front of the orbit takes pointer input, so the ones swinging round the
    // back cannot swallow clicks meant for the card the viewer is actually looking at.
    const pointerEvents = useTransform(z, (v: number) => (v > zRadius * 0.35 ? "auto" : "none"));

    return (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none" style={{ perspective: `${config.perspective}px`, zIndex: stackLayer }}>
            {/* Widths are sized so the card is still inside the viewport at the NEAR point of
                the orbit, where perspective scales it up. That factor is set by zRadius against
                perspective, so it moves whenever depth separation is retuned: raising zRadius to
                165 took the phone factor to 1.22x and a 320px base re-clipped the hero at 382px on
                a 390px screen. Re-check this whenever zRadius changes. Neighbours are meant to
                bleed off the edges; the hero is not. */}
            <m.div
                layout={false}
                inert={!front}
                aria-hidden={!front}
                data-vortex-index={index}
                className={compact ? "orbit-card-compact" : "w-[68vw] max-w-[260px] md:w-[420px] md:max-w-none"}
                style={{
                    x, y, z, rotateY, rotateZ, opacity, visibility, pointerEvents: compact && !foreground ? "none" : pointerEvents,
                    scale: cardScale,
                    // Without preserve-3d here the slab's side faces are composited into this
                    // element's own plane and the card renders as a flat image with no edge.
                    // Caveat: opacity below 1 forces transform-style back to flat, so the thickness
                    // shows across the fully-opaque band (p 0.20..0.80) and collapses during the
                    // entry and exit fades -- which is exactly where the card is near-transparent.
                    transformStyle: "preserve-3d",
                    willChange: "transform, opacity",
                }}
            >
                <VortexPanel {...project} position={index + 1} total={total} priority={index === 0} thickness={thickness} foreground={foreground} compact={compact} />
            </m.div>
        </div>
    );
});
// PERF: Module-level constant — 6 project objects not re-allocated on every render.
const projects: Project[] = [
    {
        title: "CAD-RAG Framework",
        description:
            "Research project at IIT Patna addressing the challenge of detecting hate speech in evolving online discourse. Proposed a novel Context-Aware Dynamic Rationale Generation (CAD-RAG) framework combining retrieval-augmented generation with socio-temporal context. Built a dynamic knowledge base integrating evolving slur lexicons and incident reports, with a multi-query retrieval mechanism for detecting emerging 'zero-day' hate speech patterns.",
        imageSrc: "/cad-rag-framework.webp",
        imageAlt: "Illustration of a neural network and rationale-generation console",
        techStack: ["Python", "NLP", "RAG", "PyTorch", "Research"],
        highlight: "IIT Research",
        badge: "IIT Patna • IEEE Paper",
        projectLink: "https://github.com/Arnavpratap2004/DyHate-RAG",
    },
    {
        title: "Real-time Auction Platform",
        description:
            "Built and deployed a production-grade real-time auction platform for a college club event. Engineered WebSocket-based live bidding with instant notifications, handling 200+ concurrent users with zero downtime. Features include real-time bid updates, countdown timers, user authentication, bid history tracking, and admin dashboard for item management.",
        imageSrc: "/auction-platform.webp",
        imageAlt: "Illustration of students using a live-bidding display at a campus auction",
        techStack: ["React", "WebSocket", "Node.js", "MongoDB", "Express"],
        highlight: "200+ Concurrent Users",
        projectLink: "https://github.com/Arnavpratap2004/Auction-Platform",
        sourceUnverified: true,
    },
    {
        title: "Mess Feedback System",
        description:
            "Designed and built a comprehensive feedback platform for hostel dining services, now used by 500+ students daily. Implemented dynamic reporting with real-time analytics dashboards showing meal-wise satisfaction trends, complaint categorization, and targeted insights that helped improve dining quality scores by 30%.",
        imageSrc: "/mess-feedback.webp",
        imageAlt: "Illustration of a dining-hall feedback kiosk with meal-rating choices",
        techStack: ["HTML", "CSS", "JavaScript", "Analytics"],
        highlight: "500+ Daily Users",
        projectLink: "https://github.com/Arnavpratap2004/Mess_Feedback_System",
    },
    {
        title: "Smart Study Material Organizer",
        description:
            "Engineered an AI-driven document intelligence pipeline using AWS cloud services. Automated text extraction via Textract, intelligent document categorization with Comprehend, and semantic indexing through Lambda functions — achieving 95% classification accuracy. Enables lightning-fast retrieval of study materials across thousands of uploaded documents.",
        imageSrc: "/smart-study-organizer.webp",
        imageAlt: "Concept illustration of a study calendar next to organized document folders",
        techStack: ["AWS", "Textract", "Comprehend", "Lambda", "Python"],
        highlight: "95% Accuracy",
        badge: "AWS AI Pipeline",
        projectLink: "https://github.com/Arnavpratap2004/Study-Mate",
    },
    {
        title: "StockSense — Inventory Management",
        description:
            "Full-stack inventory management system with a premium 'Dark Industrial Precision' UI. Features real-time stock tracking, automated transaction logging, role-based access control, comprehensive reporting dashboards, and audit trail functionality. Built with a data-dense dark aesthetic optimized for warehouse operations.",
        imageSrc: "/stocksense.webp",
        imageAlt: "Inventory dashboard artwork with stock-status table, trend and category charts",
        techStack: ["Next.js", "Tailwind CSS", "PostgreSQL", "Prisma"],
        highlight: "Full-Stack App",
        projectLink: "https://github.com/Arnavpratap2004/StockSense",
    },
    {
        title: "Homelia — E-Commerce Platform",
        description:
            "Modern e-commerce platform for home decor and furnishings with complete shopping experience. Implemented user authentication with role-based access, shopping cart management, product search and filtering, order processing, and responsive mobile-first design. Comprehensive E2E test suite covering all critical user journeys.",
        imageSrc: "/homelia.webp",
        imageAlt: "Furniture catalogue artwork showing product cards and add-to-cart controls",
        techStack: ["React", "Prisma", "Node.js", "Tailwind CSS"],
        highlight: "Full E2E Tested",
        projectLink: "https://github.com/Arnavpratap2004/Homelia",
    },
];

export function Projects() {
    const containerRef = useRef<HTMLDivElement>(null);
    const isMobileLayout = useMediaQuery("(max-width: 767px)");
    const coarsePointer = useMediaQuery("(hover: none) and (pointer: coarse)");
    // Phone and touch layouts use the same physical slabs with a finite,
    // native sticky-scroll corridor, never an independent touch carousel.
    const compact = isMobileLayout || coarsePointer;
    const shortViewport = useMediaQuery("(max-height: 500px)");
    const veryShortDesktopViewport = useMediaQuery("(max-height: 420px)");
    const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
    const saveDataLayout = useLimitedGalleryConnection();
    const stageRef = useRef<HTMLDivElement>(null);
    const [archiveVisible, setArchiveVisible] = useState(false);
    const [archiveFallback, setArchiveFallback] = useState(false);
    const browseRef = useRef<HTMLButtonElement>(null);
    const archiveHeadingRef = useRef<HTMLHeadingElement>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const dialogId = useId();
    const dialogTitleId = useId();
    const naturalList = prefersReducedMotion || saveDataLayout || (compact ? shortViewport : veryShortDesktopViewport);
    // If the viewport changes while the modal is open, hold the underlying gallery
    // until dismissal so native focus isolation and recovery stay intact.
    const listLayout = (naturalList || archiveFallback) && !archiveVisible;

    const openArchive = () => {
        const dialog = dialogRef.current;
        if (!dialog || dialog.open) return;
        if (typeof dialog.showModal === "function") {
            dialog.showModal();
            setArchiveVisible(true);
        } else {
            setArchiveFallback(true);
            requestAnimationFrame(() => archiveHeadingRef.current?.focus());
        }
    };

    const restoreGalleryFocus = (preventScroll = true) => {
        // The layout may have switched (e.g. tablet rotation) while the modal was
        // open. Restore to the equivalent heading when there is no orbit opener.
        requestAnimationFrame(() => {
            (browseRef.current || archiveHeadingRef.current)?.focus({ preventScroll });
        });
    };

    const closeArchive = () => {
        setArchiveVisible(false);
        restoreGalleryFocus();
    };


    const config = useMemo(
        () => (compact ? MOBILE_VORTEX : DESKTOP_VORTEX),
        [compact]
    );

    // The climb is expressed in viewport heights, so it needs a real pixel height to resolve
    // against. Measured once here and passed down rather than read per card — six resize
    // listeners for one shared number is six times the work for the same answer.
    const [viewportH, setViewportH] = useState(900);
    useEffect(() => {
        let timeout: ReturnType<typeof setTimeout>;
        const measure = () => setViewportH(compact ? stageRef.current?.clientHeight || window.innerHeight : window.innerHeight);
        const onResize = () => {
            clearTimeout(timeout);
            timeout = setTimeout(measure, 150);
        };
        measure();
        window.addEventListener("resize", onResize, { passive: true });
        return () => {
            window.removeEventListener("resize", onResize);
            clearTimeout(timeout);
        };
    }, [compact, listLayout]);

    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ["start start", "end end"]
    });

    // PERF: scrollYProgress updates on every scroll frame anywhere on the page, not just while
    // this section is on screen. Bound straight to the cards it meant that scrolling through
    // About re-wrote all six cards' transforms every frame for content nobody could see. This
    // mirror only tracks while the section is near the viewport, so off-screen the cards go quiet.
    const gatedProgress = useMotionValue(0);
    const progress = gatedProgress;
    const readCompactProgress = () => {
        const host = containerRef.current;
        const stage = stageRef.current;
        if (!host || !stage) return 0;
        const rect = host.getBoundingClientRect();
        return compactScrollProgress(compactCorridorFraction(rect.top, rect.height, stage.clientHeight), projects.length);
    };
    const isNearRef = useRef(false);
    const [access, setAccess] = useState(() => projectOrbitAccess(0, projects.length, config.turns, compact));
    const accessRef = useRef(access);

    const syncAccess = (value: number) => {
        const next = projectOrbitAccess(value, projects.length, config.turns, compact);
        if (next.frontMask === accessRef.current.frontMask && next.primary === accessRef.current.primary && next.stackKey === accessRef.current.stackKey) return;
        const focused = document.activeElement?.closest<HTMLElement>("[data-vortex-index]");
        if (focused && (compact ? next.primary !== Number(focused.dataset.vortexIndex) : !(next.frontMask & (1 << Number(focused.dataset.vortexIndex))))) {
            browseRef.current?.focus({ preventScroll: true });
        }
        accessRef.current = next;
        setAccess(next);
    };
    useMotionValueEvent(progress, "change", syncAccess);

    useEffect(() => {
        if (!listLayout) gatedProgress.set(compact ? readCompactProgress() : scrollYProgress.get());
        syncAccess(progress.get());
        // The subscription above handles subsequent scroll frames.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [compact, listLayout, naturalList, progress]);

    useMotionValueEvent(scrollYProgress, "change", (value) => {
        if (!compact && isNearRef.current && !listLayout) gatedProgress.set(value);
    });

    useEffect(() => {
        const element = containerRef.current;
        if (!element || listLayout) return;
        let raf = 0;
        let active = true, observing = false, resizeActive = false;
        let observer: IntersectionObserver | null = null;
        let resize: ResizeObserver | null = null;
        const resync = () => gatedProgress.set(compact ? readCompactProgress() : scrollYProgress.get());
        // A direct phone scroll can reach the pinned corridor before the
        // asynchronous observer reports proximity (especially on cold boot
        // or after a layout/toolbar shift). Measure the top-level lazy
        // wrapper, not a hidden child that could force offscreen layout.
        const proximityElement = element.closest?.(".lazy-section-projects") ?? element;
        const measureNearby = () => {
            const rect = proximityElement.getBoundingClientRect();
            return rect.bottom >= -600 && rect.top <= window.innerHeight + 600;
        };
        const queue = () => {
            if (!active || raf || (!compact && observing && !isNearRef.current)) return;
            raf = requestAnimationFrame(() => {
                raf = 0;
                if (!active) return;
                // Native scroll, not a delayed/stale IO notification or
                // optional easing loop, controls the compact foreground.
                // Do not write any of the six motion values when still far
                // away; coalesce one cheap wrapper read per native frame.
                if (compact || !observing) isNearRef.current = measureNearby();
                if (isNearRef.current) resync();
            });
        };
        // On a phone, use live sticky geometry on every native scroll frame.
        // Framer's cached document offset can lag a viewport/orientation change;
        // this direct measurement eliminates that one-frame stale-card race.
        // It changes no scroll position and cancels no touch or wheel event.
        if (compact && typeof ResizeObserver === "function") {
            try {
                resize = new ResizeObserver(() => { if (resizeActive) queue(); });
                resize.observe(element);
                if (stageRef.current) resize.observe(stageRef.current);
                if (document.body) resize.observe(document.body);
                resizeActive = true;
            } catch {
                resizeActive = false;
                try { resize?.disconnect(); } catch { /* Observer unavailable. */ }
                resize = null;
            }
        }
        if (typeof IntersectionObserver === "function") {
            try {
                observer = new IntersectionObserver(([entry]) => {
                    if (!active || !observing || !entry) return;
                    isNearRef.current = entry.isIntersecting;
                    // Resume with the actual page position; no wrapping or autoplay.
                    if (entry.isIntersecting) resync();
                }, { rootMargin: "600px 0px" });
                observing = true;
                observer.observe(element);
            } catch {
                observing = false;
                try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
                observer = null;
            }
        }
        // The compact corridor always uses native scroll. A desktop whose
        // observer fails also gets the same cheap, coalesced proximity check
        // and never loses the six project states or traps page navigation.
        const nativeFallback = compact || !observing;
        if (nativeFallback) {
            window.addEventListener("scroll", queue, { passive: true });
            window.addEventListener("resize", queue, { passive: true });
        }
        if (!observing) {
            isNearRef.current = measureNearby();
            if (isNearRef.current) resync();
        }
        return () => {
            active = observing = resizeActive = false;
            isNearRef.current = false;
            if (raf) cancelAnimationFrame(raf);
            if (nativeFallback) {
                window.removeEventListener("scroll", queue);
                window.removeEventListener("resize", queue);
            }
            try { observer?.disconnect(); } catch { /* Observer unavailable. */ }
            try { resize?.disconnect(); } catch { /* Observer unavailable. */ }
        };
        // compact determines the progress mapping; listLayout determines admission.
    }, [gatedProgress, scrollYProgress, listLayout, compact]);

    const inspectProject = (index: number) => {
        if (compact) return;
        const host = containerRef.current;
        if (!host) return;
        const rect = host.getBoundingClientRect();
        const travel = Math.max(0, rect.height - window.innerHeight);
        window.scrollTo({ top: window.scrollY + rect.top + projectFocusProgress(index, projects.length) * travel,
            behavior: prefersReducedMotion ? "auto" : "smooth" });
    };

    const viewList = () => {
        setArchiveFallback(true);
        requestAnimationFrame(() => archiveHeadingRef.current?.focus());
    };

    if (listLayout) {
        return (
            <section ref={containerRef} className="w-full relative bg-[#06090F] min-h-screen py-20 sm:py-28 overflow-hidden">
                <div className="relative z-10 text-center w-full px-4 mb-10 pointer-events-none">
                    <h2 ref={archiveHeadingRef} tabIndex={-1} className="text-4xl font-bold text-white tracking-tight mb-3">
                        Selected <span className="text-gradient-display">Projects</span>
                    </h2>
                    <p className="text-neutral-400 max-w-lg mx-auto text-sm">
                        Things I&apos;ve designed, built and shipped
                    </p>
                    {archiveFallback && !naturalList && (
                        <button type="button" onClick={() => { setArchiveFallback(false); restoreGalleryFocus(false); }}
                            className="pointer-events-auto mt-2 min-h-11 px-3 text-xs text-neutral-300 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70">
                            Back to animated gallery
                        </button>
                    )}
                </div>
                <div className="relative z-10 max-w-2xl mx-auto px-4 space-y-6">
                    {projects.map((project, index) => (
                        <NarrativeProjectCard key={index} {...project} position={index + 1} total={projects.length} revealImmediately={naturalList || archiveFallback} />
                    ))}
                </div>
            </section>
        );
    }

    return (
        // Keep the cold placeholder and measured sticky corridor in sync.
        // The desktop corridor and its focus points are unchanged.
        <section ref={containerRef} className={compact ? "w-full relative bg-[#06090F] orbit-compact-section" : "w-full relative bg-[#06090F] h-[400vh]"}>
            <div ref={stageRef} className={compact ? "orbit-viewport orbit-compact-stage sticky [position:-webkit-sticky] top-0 w-full" : "orbit-viewport sticky [position:-webkit-sticky] top-0 h-[100svh] md:h-screen w-full"}>
                <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 0 }}>
                    <ParticleNebula />
                </div>

                {/* Resting desktop and mobile heading positions are unchanged.
                    When the original global navigation reappears, the heading
                    clears its measured strip while the 3D scene and progress
                    stay pinned at the same document position. */}
                <div className="orbit-heading absolute top-8 md:top-12 left-1/2 -translate-x-1/2 text-center w-full px-4 pointer-events-none" style={{ zIndex: 110 }}>
                    <h2 className="relative text-3xl md:text-5xl font-bold text-white tracking-tight drop-shadow-[0_2px_24px_rgba(0,0,0,0.95)]">
                        <span className="absolute left-1/2 top-1/2 -z-10 h-[240%] w-[150%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] bg-[#06090F]/85 blur-2xl" aria-hidden="true" />
                        Selected <span className="text-gradient-display">Projects</span>
                    </h2>
                    <div className={compact ? "orbit-utility-row" : "contents"}>
                    <button ref={browseRef} type="button" aria-haspopup="dialog" aria-controls={dialogId}
                        onClick={openArchive}
                        className="orbit-archive-link pointer-events-auto mt-1.5 min-h-11 px-3 rounded-full text-xs font-medium text-neutral-300 drop-shadow-[0_1px_8px_rgba(0,0,0,0.95)] underline decoration-white/40 underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
                    >
                        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.2"><path d="m2 5 6-3 6 3-6 3zM2 8l6 3 6-3M2 11l6 3 6-3"/></svg>Read all project details
                    </button>
                    {compact && <button type="button" onClick={viewList}
                        className="orbit-list-link pointer-events-auto ml-1 min-h-11 px-2 rounded-full text-xs text-neutral-300 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70">View as list</button>}
                    </div>
                </div>

                {/* Each slab shares the same full-viewport perspective and pivot. Its six
                    faces still exist in 3D, but physically separate slabs cannot bisect
                    one another’s labels. Discrete depth crossings update stacking. */}
                <div
                    className={compact ? "orbit-compact-track absolute inset-0 w-full h-full" : "absolute inset-0 w-full h-full"}
                    style={{ zIndex: 1 }}
                >
                    {projects.map((project, index) => (
                        <VortexCard
                            key={index}
                            project={project}
                            index={index}
                            total={projects.length}
                            progress={progress}
                            config={config}
                            viewportH={viewportH}
                            front={compact ? access.primary === index : Boolean(access.frontMask & (1 << index))}
                            foreground={access.primary === index}
                            stackLayer={access.layers[index]}
                            compact={compact}
                        />
                    ))}
                </div>
                {compact ? (
                    <div className="orbit-scroll-guide" aria-hidden="true" data-active-project={access.primary}>
                        <span className="orbit-counter">{String(Math.max(0, access.primary) + 1).padStart(2, "0")}<i>/</i>{String(projects.length).padStart(2, "0")}</span>
                        <span>{access.primary === projects.length - 1 ? "Continue to contact" : "Scroll to explore"}</span>
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" width="15" height="15"><path d="M8 2v11m-4-4 4 4 4-4"/></svg>
                    </div>
                ) : (
                    <nav className="orbit-index" aria-label="Select a project in the orbital gallery">
                        <span className="orbit-counter" aria-hidden="true">{String(Math.max(0, access.primary) + 1).padStart(2, "0")}<i>/</i>{String(projects.length).padStart(2, "0")}</span>
                        <div className="orbit-index-buttons">
                            {projects.map((project, index) => <button key={project.title} type="button"
                                aria-label={`Show ${project.title} in the orbit`} title={project.title}
                                aria-current={access.primary === index ? "true" : undefined}
                                onClick={() => inspectProject(index)}><span aria-hidden="true" /></button>)}
                        </div>
                    </nav>
                )}
            </div>
            <dialog ref={dialogRef} id={dialogId} aria-labelledby={dialogTitleId} onClose={closeArchive}
                data-lenis-prevent="" className="fixed inset-0 m-auto w-[min(94vw,760px)] max-h-[88dvh] overflow-y-auto overscroll-contain rounded-2xl border border-white/15 bg-[#06090F] p-0 text-white shadow-2xl backdrop:bg-black/70">
                <div className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-white/10 bg-[#06090F] px-4 py-3 sm:px-6">
                    <h2 id={dialogTitleId} className="text-lg sm:text-xl font-semibold">Project details</h2>
                    <button type="button" onClick={() => dialogRef.current?.close()} className="min-h-11 shrink-0 rounded-full px-3 text-sm text-neutral-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70">
                        Close
                    </button>
                </div>
                {archiveVisible && (
                    <div className="space-y-6 p-4 sm:p-6">
                        {projects.map((project, index) => (
                            <NarrativeProjectCard key={project.title} {...project} position={index + 1} total={projects.length} revealImmediately expandDetails />
                        ))}
                    </div>
                )}
            </dialog>
        </section>
    );
}
