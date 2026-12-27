"use client";

import {useEffect, useRef} from "react";
import {watchAmbientMotion} from "@/lib/ambient-motion.mjs";

import { IconBrandGithub, IconBrandLinkedin, IconMail, IconFileText } from "@tabler/icons-react";

const SOCIAL_LINKS = [
  {
    label: "GitHub",
    href: "https://github.com/Arnavpratap2004",
    icon: IconBrandGithub,
  },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/arnavpratap2004/",
    icon: IconBrandLinkedin,
  },
  {
    label: "Email",
    href: "mailto:arnavpratap2003@gmail.com",
    icon: IconMail,
  },
  {
    label: "Resume",
    href: "/Arnav_Resume.pdf",
    icon: IconFileText,
    download: "Arnav_Pratap_Resume.pdf",
  },
];

export function Footer() {
  const footerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const footer = footerRef.current;
    return footer ? watchAmbientMotion(footer) : undefined;
  }, []);
  return (
    // Auto height on mobile: the fixed h-14 could not contain the wrapped rows, so the
    // social icons were clipped by the footer's own bottom edge.
    // pb keeps the last row clear of the home-indicator bar on notched phones; env() resolves
    // to 0 everywhere else, so this costs nothing on ordinary devices.
    <footer ref={footerRef} data-portfolio-ambient="idle" className="relative w-full border-t border-cyan-200/[0.16] bg-[#040c1a]/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] sm:min-h-14 sm:pb-0 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-cyan-200/20 before:to-transparent">
      <div className="mx-auto flex min-h-full max-w-7xl flex-col items-center justify-between gap-3 px-4 py-4 sm:min-h-14 sm:flex-row sm:flex-wrap sm:py-0 sm:px-6 md:px-8">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 sm:justify-start">
          <span className="text-[14px] font-semibold tracking-tight text-slate-100">
            Arnav Pratap
          </span>
          <span className="text-xs tabular-nums text-slate-300/80">&copy; 2026-2027</span>
          <span className="inline-flex items-center gap-[6px] rounded-full border border-cyan-200/[0.15] bg-white/[0.035] px-[10px] py-[3px] text-[11px] text-slate-300/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.035)]">
            <span aria-hidden="true" className="relative flex h-[6px] w-[6px] flex-shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-green-400 opacity-60" />
              <span className="relative inline-flex h-[6px] w-[6px] rounded-full bg-green-400" />
            </span>
            Open to full-time roles
          </span>
        </div>

        <div className="flex items-center gap-2">
          {SOCIAL_LINKS.map(({ label, href, icon: Icon, download }) => (
            <a
              key={label}
              href={href}
              aria-label={label}
              {...(download ? { download } : { target: "_blank", rel: "noopener noreferrer" })}
              className="footer-social-action flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-cyan-100/[0.16] bg-white/[0.025] text-slate-300/85 transition-[color,border-color,background-color] duration-200 hover:border-cyan-300/45 hover:bg-cyan-200/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/85 focus-visible:ring-offset-2 focus-visible:ring-offset-[#040c1a]"
            >
              <Icon aria-hidden="true" size={16} strokeWidth={1.7} className="sm:size-3.5" />
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
