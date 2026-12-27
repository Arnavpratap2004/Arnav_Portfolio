"use client";

import {Component, type ReactNode} from "react";

export type PortfolioChapter = "about" | "experience" | "projects" | "contact";
const chapters: Record<PortfolioChapter, {label: string; link: string; action: string}> = {
  about: {label: "Technical Arsenal", link: "/Arnav_Resume.pdf", action: "Read my résumé"},
  experience: {label: "Experience & Education", link: "/Arnav_Resume.pdf", action: "Read my résumé"},
  projects: {label: "Selected Projects", link: "https://github.com/Arnavpratap2004", action: "Browse my GitHub"},
  contact: {label: "Get in Touch", link: "mailto:arnavpratap2003@gmail.com", action: "Email Arnav"},
};

type Props = {chapter: PortfolioChapter; children: ReactNode};

/** A rejected lazy import must not replace the other working chapters. Adds no
 * wrapper or styling whatsoever on the normal, original-design render path. */
export class PortfolioSectionBoundary extends Component<Props, {failed: boolean}> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const chapter = chapters[this.props.chapter];
    const id = `recovery-title-${this.props.chapter}`;
    return (
      <section className="portfolio-section-recovery" aria-labelledby={id}>
        <div>
          <h2 id={id}>{chapter.label}</h2>
          <p>This section couldn’t load. The rest of the portfolio is still available.</p>
          <div className="portfolio-recovery-actions">
            <button type="button" onClick={() => {
              // Retry only after user action. A full navigation, including when the
              // current URL already has this hash, requests the original chunk again.
              const url = new URL(window.location.href);
              url.hash = this.props.chapter;
              window.history.replaceState(window.history.state, "", url);
              window.location.reload();
            }}>Reload this section</button>
            <a href={chapter.link}>{chapter.action}</a>
          </div>
        </div>
      </section>
    );
  }
}
