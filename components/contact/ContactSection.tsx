"use client";

import { m, useReducedMotion } from "framer-motion";
import { useSafeInView, viewportObserverAvailable } from "@/lib/viewport-motion";
import { useEffect, useRef } from "react";
import { watchAmbientMotion } from "@/lib/ambient-motion.mjs";
import { ContactForm } from "./ContactForm";
import { ContactInfoPanel } from "./ContactInfoPanel";
import { MoonWalkMedia } from "./MoonWalkMedia";

// PERF: Module-level variants — created once, never re-allocated on render.
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

const badgeVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE_OUT } },
};

const headingVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, delay: 0.08, ease: EASE_OUT } },
};

const accentLineVariants = {
  // PERF: Replaced `width` animation (forces Layout + Paint) with `scaleX` (GPU-composited).
  hidden: { scaleX: 0, opacity: 0 },
  visible: { scaleX: 1, opacity: 1, transition: { duration: 0.6, delay: 0.3, ease: EASE_OUT } },
};

const subtitleVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.58, delay: 0.38, ease: EASE_OUT } },
};

export default function ContactSection() {
  const reducedMotion = Boolean(useReducedMotion()) || !viewportObserverAvailable();
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const section = sectionRef.current;
    return section ? watchAmbientMotion(section) : undefined;
  }, []);
  const isInView = useSafeInView(sectionRef, { amount: 0.15, once: true, fallback: true });

  // Unlike the one-time card entrance, video visibility must follow the actual section.
  const mediaInView = useSafeInView(sectionRef, { amount: 0.05, fallback: false });
  const presentContent = isInView || Boolean(reducedMotion);
  const animState = presentContent ? "visible" : "hidden";

  return (
    <section ref={sectionRef} data-portfolio-ambient="idle" className="contact-fidelity relative isolate min-h-[100svh] overflow-hidden bg-[#040c1a] lg:min-h-[calc(100svh-56px)]">
      <MoonWalkMedia isInView={mediaInView} />

      {/* Projects ends on #06090F and this section starts on #040c1a, so the boundary reads as a
          hard horizontal line — most obvious on mobile, where the stacked cards run right into it.
          Fading in from the previous section's colour blends the two. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-24 md:h-32 bg-gradient-to-b from-[#06090F] to-transparent"
      />

      <div className="contact-composition relative z-10 mx-auto flex min-h-[100svh] max-w-7xl flex-col justify-start px-4 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-20 sm:px-6 md:px-8 lg:min-h-[calc(100svh-56px)] lg:justify-center lg:py-9 xl:py-10">
        <div className="mb-6 max-w-3xl md:mb-7 xl:mb-8">
          <m.div
            variants={badgeVariants}
            initial={reducedMotion ? false : "hidden"}
            animate={animState}
            className="portal-badge"
          >
            <span className="portal-dot" />
            PORTAL OPEN
          </m.div>

          <m.h2
            variants={headingVariants}
            initial={reducedMotion ? false : "hidden"}
            animate={animState}
            className="section-heading"
          >
            Get in{" "}
            <span
              style={{
                background: "linear-gradient(135deg, #22D3EE 0%, #5EEAD4 100%)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              Touch
            </span>
          </m.h2>

          <m.div
            layout={false}
            variants={accentLineVariants}
            initial={reducedMotion ? false : "hidden"}
            animate={animState}
            className="heading-accent-line"
            style={{ width: 48, transformOrigin: "left" }}
          />

          <m.p
            variants={subtitleVariants}
            initial={reducedMotion ? false : "hidden"}
            animate={animState}
            className="section-subtitle"
          >
            Have a project in mind, or just want to connect?
          </m.p>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 md:gap-6 lg:grid-cols-[2fr_3fr] xl:gap-7">
          <ContactInfoPanel isInView={presentContent} />
          <ContactForm isInView={presentContent} />
        </div>
      </div>

      <style jsx global>{`
        /* A single optical material for the original two blue glass panels.
           The layered navy tint limits contrast loss over the bright lunar portal;
           no additional live backdrop-filter layers are introduced. */
        .contact-fidelity {
          --contact-glass: radial-gradient(ellipse at 6% 0%, rgba(140,190,241,.09), transparent 58%),
            linear-gradient(150deg, rgba(14,31,63,.87), rgba(7,17,39,.85) 60%, rgba(8,19,43,.90));
          --contact-edge: rgba(151,198,239,.27);
          --contact-shadow: 0 16px 48px rgba(1,5,17,.42), 0 0 42px rgba(14,42,89,.16), inset 0 1px 0 rgba(219,238,255,.12);
        }
        .contact-fidelity .portal-badge {
          display:inline-flex; align-items:center; gap:8px;
          background:linear-gradient(145deg, rgba(28,67,91,.67), rgba(10,35,57,.82));
          border:1px solid rgba(125,211,232,.34); border-radius:999px;
          box-shadow:inset 0 1px 0 rgba(205,242,255,.10);
          padding:5px 12px; font-size:10px; font-weight:600; letter-spacing:.12em;
          color:#8ed9e9; text-transform:uppercase; margin-bottom:13px;
        }
        .contact-fidelity .portal-dot {
          width:6px;height:6px;border-radius:50%;background:#7dd3e8;
          box-shadow:0 0 8px rgba(72,184,216,.66);
          animation:portal-pulse 2.2s ease-in-out infinite;
        }
        .contact-fidelity .section-heading {
          font-size:clamp(2.45rem,5.35vw,4.15rem);font-weight:800;color:#dce8f2;
          letter-spacing:-.025em;line-height:1.02;margin:0 0 9px;
          text-shadow:0 0 42px rgba(100,180,230,.14);
        }
        .contact-fidelity .heading-accent-line {
          height:2.5px; background:linear-gradient(90deg,#7dd3e8 0%,rgba(72,184,216,.72) 50%,rgba(72,184,216,0));
          border-radius:2px;margin-bottom:11px;
          box-shadow:0 0 10px rgba(72,184,216,.16);
        }
        .contact-fidelity .section-subtitle {
          font-size:.98rem;color:#a8bfd5;margin:0;font-weight:400;line-height:1.52;
        }
        .contact-fidelity .glass-card {
          position:relative;
        }
        .contact-fidelity .glass-card::before {
          content:"";position:absolute;inset:1px;border-radius:22px;
          border:1px solid rgba(219,238,255,.055);pointer-events:none;
        }
        .contact-fidelity .glass-card::after {
          content:"";position:absolute;left:20px;right:20px;top:0;height:1px;
          background:linear-gradient(90deg, transparent, rgba(206,238,255,.42) 28%, rgba(119,182,223,.14) 66%,transparent);
          pointer-events:none;
        }
        .contact-fidelity .glass-inner {
          box-shadow:inset 0 1px 0 rgba(218,238,255,.05);
        }
        .contact-fidelity .glass-card:focus-within { animation-play-state:paused !important; }
        .contact-fidelity :where(button,a):focus-visible {
          outline:2px solid #a6e7f2;
          outline-offset:3px;
        }
        @keyframes portal-pulse { 0%,100% {opacity:1;transform:scale(1)} 50% {opacity:.65;transform:scale(.82)} }
        @keyframes card-float { 0%,100% {transform:translateY(0)} 50% {transform:translateY(-3px)} }
        @keyframes breathe { 0%,100% {opacity:1} 50% {opacity:.55} }
        @keyframes ring-expand { 0% {transform:scale(1);opacity:.7} 100% {transform:scale(3);opacity:0} }
        @supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))) {
          .contact-fidelity {
            --contact-glass: linear-gradient(150deg,#10213b,#09132a 60%,#0a182e);
          }
        }
        @media (max-height:820px) and (min-width:1024px) {
          .contact-fidelity .section-heading {font-size:clamp(2.3rem,4.8vw,3.75rem)}
          .contact-fidelity .portal-badge {margin-bottom:10px}
          .contact-fidelity .section-subtitle {font-size:.92rem}
          .contact-fidelity .heading-accent-line {margin-bottom:9px}
        }
        @media (prefers-reduced-motion:reduce) {
          .contact-fidelity .info-card,.contact-fidelity .form-card,.contact-fidelity .status-dot,.contact-fidelity .status-ring,.contact-fidelity .portal-dot {
            animation:none!important;
          }
        }
        @media (max-width:767px) {
          .contact-fidelity {
            --contact-glass: radial-gradient(ellipse at 6% 0%, rgba(140,190,241,.07), transparent 58%),
              linear-gradient(150deg,rgba(14,31,63,.94),rgba(7,17,39,.94) 60%,rgba(8,19,43,.96));
          }
          .contact-fidelity .info-card,.contact-fidelity .form-card {animation:none!important}
        }
        @media (max-width:420px) {
          .contact-fidelity .info-card { padding:clamp(16px,5.5vw,22px)!important; }
          .contact-fidelity .form-card { padding:clamp(16px,6vw,26px)!important; }
        }
        @media (hover:none) and (pointer:coarse) {
          .contact-fidelity .info-card,.contact-fidelity .form-card {animation:none!important}
        }
      `}</style>
    </section>
  );
}
