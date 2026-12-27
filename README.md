<p align="center">
  <img src="public/favicon-192.png" alt="Arnav Pratap" width="96" height="96" />
</p>

<h1 align="center">Arnav Pratap — Portfolio</h1>

<p align="center">
  A dark, cinematic personal portfolio built with Next.js 16 and hand-written WebGL backgrounds,
  <br />designed to keep scrolling responsive on integrated graphics.
</p>

<p align="center">
  <a href="https://arnavpratap.tech"><strong>Live site → arnavpratap.tech</strong></a>
</p>

<p align="center">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js_16-000000?style=flat&logo=next.js&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/React_19-20232A?style=flat&logo=react&logoColor=61DAFB" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat&logo=tailwindcss&logoColor=white" />
  <img alt="Framer Motion" src="https://img.shields.io/badge/Framer_Motion-0055FF?style=flat&logo=framer&logoColor=white" />
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-000000?style=flat&logo=three.js&logoColor=white" />
</p>

<p align="center">
  <img src="public/og-banner.png" alt="Portfolio preview" width="100%" />
</p>

---

**Original-design refinement:** [Implementation notes, mobile alignment, verification and known limits](docs/original-fidelity/PORTFOLIO-REFINEMENT.md). The existing visual identity, content and original imagery are retained.

## Overview

This is my personal portfolio — the place I point people to when they ask what I build. It's a
single-page experience with an animated intro, a WebGL neural background, an interactive skills
grid, a scroll-driven project showcase, and a contact form that notifies my configured owner inbox when its delivery service and ingress protections are configured.
The optional offline/static review offers an unsent email draft.

I'm a final-year CSE student at VIT (9.00 CGPA) and a two-time research intern at IIT Patna working
on NLP and multi-agent LLM systems. I care a lot about the details — motion that feels intentional,
and a page that stays smooth even on a laptop without a discrete GPU.

## Highlights

- **Cinematic intro loader** — a neural web grows from the core, implodes at 100%, and detonates into a supernova as the site reveals.
- **Split hero** — animated name typing, rim-lit portrait, floating capability chips, and a slow orbital ring.
- **Technical Arsenal** — a skills grid with per-category accent colours, cursor-tracking 3D tilt, and proficiency meters.
- **Experience & Education timeline** — scroll-synced year markers over an animated line-wave field.
- **Selected Projects** — six original 3D slabs moving with vertical scroll on desktop and phone, with an accessible readable list for reduced motion, constrained connections and short viewports.
- **Contact form** — a validated, bounded Resend-powered owner notification; the offline/static review prepares an unsent draft. Unrestricted visitor auto-replies are disabled. See the [safe delivery setup](docs/original-fidelity/CONTACT-DELIVERY.md).
- **Details** — a custom gradient scrollbar, brand-matched favicon, glassmorphism navbar, and full reduced-motion support.

## Tech Stack

| Area | Tools |
|------|-------|
| **Framework** | Next.js 16 (App Router), React 19, TypeScript |
| **Styling** | Tailwind CSS, CSS Modules |
| **Animation** | Framer Motion, Lenis (smooth scroll) |
| **Graphics** | Three.js + OGL (custom GLSL shaders), Canvas 2D |
| **Backend** | Next.js Route Handlers, Resend (transactional email) |
| **Forms** | React Hook Form |
| **Icons** | Tabler Icons, Lucide, Devicons |
| **Tooling** | ESLint, Sharp (image pipeline), Vercel |

## Architecture & Performance

Every background on this site is hand-written — no drop-in libraries — so I could tune exactly how
much work happens per frame. The original performance target is 60fps on integrated graphics, not a guarantee for every device.
The site uses:

- **Scroll- and visibility-gated rendering** — the `is-scrolling` class on `<html>` pauses or down-scales ambient work while the page moves. Offscreen/hidden chapters park their renderers and CSS decoration; cold GPU contexts are admitted only on visible, motion-permitted scenes and stay on their source-derived still until the first successful draw.
- **Intent-aware chapter loading** — nearby sections can mount in advance on ordinary connections. Save Data avoids discretionary prefetch; selecting or actually reaching a chapter can still load it. Deliberate navigation accounts for its final dimensions without blocking user interruption.
- **Throttled decorative renderers** — WebGL backgrounds run below display refresh rate (24–30fps) at reduced device-pixel ratios, where the slow motion is imperceptible but the savings are not.
- **Composited-only motion** — animations stick to `transform`/`opacity`; no `backdrop-filter` or `filter` animates over moving content.

The original project describes profiling on an Intel UHD iGPU. This refinement checked renderer behavior, real Chromium interactions and responsive layouts, but did not repeat that hardware or battery benchmark.

## Project Structure

```
.
├── app/
│   ├── api/contact/route.ts   # Validated owner contact notification endpoint
│   ├── layout.tsx             # Fonts, metadata, JSON-LD, providers
│   ├── page.tsx              # Section composition + lazy mounting
│   ├── globals.css           # Design tokens, scrollbar, keyframes
│   └── favicon.ico
├── components/
│   ├── sections/             # Hero, About, Experience, Projects, Footer
│   ├── contact/              # Contact section, form, and media
│   └── ui/                   # Loaders, navbar, WebGL backgrounds, skill grid
├── lib/                      # Shared utilities
└── public/                   # Images, fonts, video, resume
```

## Getting Started

**Prerequisites:** Node.js 20.9.0 or newer and npm. The project uses locked Next.js 16.5.3 and Lenis 1.3.32.

Clone the repository or open an extracted source checkout containing `package.json`. Install the lockfile dependencies with npm ci.

```bash
# 1. Clone this repository.
git clone https://github.com/Arnavpratap2004/Arnav_Portfolio.git
cd Arnav_Portfolio

# 2. Install the locked dependencies.
npm ci

# 3. Start the site: no mail credentials are needed to view it.
# To test real contact delivery later, follow the contact delivery setup
# for the API key, verified sender, allowed origins and protected operating model.
# Never commit keys.

# 4. Run
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

> Mail credentials are only needed for production contact delivery. The rest of the site runs without them. Configure the verified sender, exact allowed origins and safe delivery mode using [CONTACT-DELIVERY.md](docs/original-fidelity/CONTACT-DELIVERY.md) and the secret-free [environment example](docs/original-fidelity/contact.env.example). Public deployment requires real upstream rate protection unless it is one long-lived Node process.

### Production

```bash
npm run build
npm run start
```

## Featured Projects

| Project | Description | Repo |
|---------|-------------|------|
| **CAD-RAG Framework** | Context-aware dynamic RAG for zero-day hate-speech detection (IIT Patna, IEEE paper) | [Code](https://github.com/Arnavpratap2004/DyHate-RAG) |
| **StockSense** | Role-based inventory dashboard with real-time tracking and Recharts analytics | [Code](https://github.com/Arnavpratap2004/StockSense) |
| **Homelia** | Full-stack home-decor e-commerce platform with RBAC and cart management | [Code](https://github.com/Arnavpratap2004/Homelia) |
| **Study-Mate** | AI document organiser using AWS Textract, Comprehend, S3, and DynamoDB | [Code](https://github.com/Arnavpratap2004/Study-Mate) |
| **Mess Feedback System** | Campus-wide feedback platform serving 500+ students daily | [Code](https://github.com/Arnavpratap2004/Mess_Feedback_System) |
| **Auction Platform** | Real-time WebSocket bidding handling 200+ concurrent users | [Code (public access not verified)](https://github.com/Arnavpratap2004/Auction-Platform) |

## Contact

- **Website** — [arnavpratap.tech](https://arnavpratap.tech)
- **Email** — [arnavpratap2003@gmail.com](mailto:arnavpratap2003@gmail.com)
- **LinkedIn** — [in/arnavpratap2004](https://www.linkedin.com/in/arnavpratap2004/)
- **GitHub** — [@Arnavpratap2004](https://github.com/Arnavpratap2004)

---

<p align="center">
  Designed and built by Arnav Pratap.
</p>

### Mobile project Vortex
The phone Projects chapter uses the original six 3D project slabs. Scroll the normal page vertically to rotate the cards; reverse the scroll to go back. There are no manual orbit navigation buttons. Keep scrolling past project six to continue into Contact. Reduced-motion, data-saving and very short phone viewports use the readable project list. [Current scroll gallery, tests and known limits](docs/original-fidelity/PORTFOLIO-REFINEMENT.md).
