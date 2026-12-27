
import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import "./globals.css";
import "./original-finishing.css";
import { ScrollProgress } from "@/components/ui/ScrollProgress";
import { SmoothScrollProvider } from "@/components/ui/SmoothScrollProvider";
import { LazyMotionProvider } from "@/components/ui/LazyMotionProvider";
import { PortfolioLoader } from "@/components/ui/PortfolioLoader";

// A blocked script must not hide native links behind the unhydrated 0% intro.
// No requests, cookies or user data: a tiny, bounded progressive-enhancement flag.
const startupGuard = "document.documentElement.setAttribute('data-portfolio-starting','');setTimeout(function(){document.documentElement.removeAttribute('data-portfolio-starting')},8000)";

// Next's route-prefetch module constructs IntersectionObserver at import
// time. Some WebViews/privacy tools expose a broken constructor rather than
// removing the API. Treat that actual failure as unavailable before Next
// imports: no shim, fake visibility, or bypass of the visitor's restriction.
// The visible, working native API is never overwritten or patched.
const viewportBootstrapGuard = "(function(){var Native=window.IntersectionObserver;if(typeof Native!=='function')return;var probe=null,failed=false;try{probe=new Native(function(){},{rootMargin:'200px'});probe.observe(document.createElement('span'))}catch(e){failed=true}finally{if(probe)try{probe.disconnect()}catch(e){failed=true}}if(failed){try{window.IntersectionObserver=undefined}catch(e){}if(typeof window.IntersectionObserver==='function')try{Object.defineProperty(window,'IntersectionObserver',{value:undefined,writable:true,configurable:true})}catch(e){}}})()";

const geist = localFont({
  src: "../public/fonts/Geist-Variable.woff2",
  display: "swap",
  variable: "--font-inter",
  preload: true,
});

export const metadata: Metadata = {
  metadataBase: new URL("https://arnavpratap.tech"),
  title: "Arnav Pratap | Full-Stack & AI Engineer | IIT Patna Research",
  description:
    "Final-year CSE student at VIT with 9.00 CGPA. IIT Patna research on RAG-based hate speech detection. Full-stack projects with real users and production impact.",
  keywords: [
    "Arnav Pratap",
    "Full Stack Developer",
    "AI Engineer",
    "IIT Patna",
    "VIT",
    "React",
    "Next.js",
    "Machine Learning",
    "Portfolio",
  ],
  authors: [{ name: "Arnav Pratap" }],
  creator: "Arnav Pratap",
  openGraph: {
    type: "website",
    locale: "en_US",
    title: "Arnav Pratap | Full-Stack & AI Engineer",
    description:
      "Final-year CSE student at VIT (9.00 CGPA). IIT Patna research on RAG-based hate speech detection. Full-stack projects with real users and production impact.",
    siteName: "Arnav Pratap — Portfolio",
    images: [
      {
        url: "/og-banner.png",
        width: 1200,
        height: 630,
        alt: "Arnav Pratap — Full-Stack & AI Engineer | IIT Patna Research",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Arnav Pratap | Full-Stack & AI Engineer",
    description:
      "IIT Patna research intern. VIT CSE 9.00 CGPA. Building production systems with React, Node.js, AWS & AI/ML.",
    images: ["/og-banner.png"],
  },
  robots: {
    index: process.env.NEXT_PUBLIC_PORTFOLIO_PREVIEW !== "1",
    follow: process.env.NEXT_PUBLIC_PORTFOLIO_PREVIEW !== "1",
  },
  icons: {
    icon: "/favicon.ico",
    apple: "/favicon-192.png",
  },
  alternates: {
    canonical: "https://arnavpratap.tech",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: "Arnav Pratap",
  url: "https://arnavpratap.tech",
  jobTitle: "Full-Stack & AI Engineer",
  // Match the visible portfolio: VIT is the university; IIT Patna is internship
  // experience, not a second claimed degree or a current employment relationship.
  affiliation: { "@type": "CollegeOrUniversity", name: "Vellore Institute of Technology" },
  description: "CSE student at VIT and two-time research intern at IIT Patna.",
  sameAs: [
    "https://github.com/Arnavpratap2004",
    "https://www.linkedin.com/in/arnavpratap2004/",
  ],
  knowsAbout: ["React", "Next.js", "Machine Learning", "RAG", "NLP", "Python"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: startupGuard }} />
        {/* JSON-LD structured data for Google rich results */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className={`${geist.variable} ${geist.className} overflow-x-hidden`} suppressHydrationWarning>
        <Script id="portfolio-viewport-availability" strategy="beforeInteractive">{viewportBootstrapGuard}</Script>
        <PortfolioLoader />
        {/* No additional panel enters the normal hero. Only a stalled or blocked script
            connection reveals a small, HTML-only route to the original public materials. */}
        <aside className="portfolio-startup-help" aria-label="Portfolio loading help">
          <p><strong>Arnav Pratap</strong> · Full-Stack &amp; AI Engineer</p>
          <p>The interactive portfolio hasn’t loaded. You can still open my work.</p>
          <nav aria-label="Direct portfolio links">
            <a href="/Arnav_Resume.pdf">Résumé</a>
            <a href="https://github.com/Arnavpratap2004">GitHub projects</a>
            <a href="mailto:arnavpratap2003@gmail.com">Email Arnav</a>
          </nav>
        </aside>
        {/* Skip-to-content for keyboard/screen reader users */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[9999] focus:px-4 focus:py-2 focus:bg-white focus:text-black focus:rounded-lg focus:text-sm focus:font-medium"
        >
          Skip to main content
        </a>
        <LazyMotionProvider>
          <SmoothScrollProvider>
            <ScrollProgress />
            {children}
          </SmoothScrollProvider>
        </LazyMotionProvider>
      </body>
    </html>
  );
}
