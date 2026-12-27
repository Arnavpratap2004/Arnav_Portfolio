import type { CSSProperties, ReactNode } from "react";
import { contactReplyMailto } from "@/lib/contact-fields";

/**
 * The portfolio only needs these few, fixed HTML email shapes. They use
 * conservative nested presentation tables and inline styles rather than
 * a general HTML/Markdown renderer or a browser/parser dependency.
 * All message/visitor content is ordinary JSX text, never raw HTML.
 */
type Styled = { children?: ReactNode; style?: CSSProperties };
const table = { role: "presentation" as const, border: 0, cellPadding: 0, cellSpacing: 0, width: "100%", align: "center" as const };

/** A complete document with the preheader INSIDE the body, not a sibling of
 * it. The hidden filler prevents clients from exposing later card text in
 * their inbox snippet. Every preview character is escaped by our restricted email serializer. */
export function EmailDocument({ preview, style, children }: Styled & { preview: string }) {
  const preheader = Array.from(preview).slice(0, 150).join("");
  return (
    <html lang="en" dir="ltr">
      {/* eslint-disable-next-line @next/next/no-head-element -- standalone static email document, not a Next page/head manager */}
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta httpEquiv="Content-Type" content="text/html; charset=UTF-8" />
        <meta name="x-apple-disable-message-reformatting" />
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </head>
      <body style={{ backgroundColor: style?.backgroundColor, margin: 0, padding: 0, colorScheme: "light only" }}>
        <div aria-hidden="true" style={{ display: "none", overflow: "hidden", lineHeight: "1px", opacity: 0, maxWidth: 0, maxHeight: 0 }}>
          {preheader}
          <span>{("\u00a0\u200c").repeat(Math.max(0, 150 - Array.from(preheader).length))}</span>
        </div>
        <table {...table}>
          <tbody><tr><td style={style}>{children}</td></tr></tbody>
        </table>
      </body>
    </html>
  );
}

export function Container({ style, children }: Styled) {
  return (
    <table {...table} style={{ width: "100%", maxWidth: "600px", ...style }}>
      <tbody><tr style={{ width: "100%" }}><td>{children}</td></tr></tbody>
    </table>
  );
}

export function Section({ style, children }: Styled) {
  return (
    <table {...table} style={style}>
      <tbody><tr><td>{children}</td></tr></tbody>
    </table>
  );
}

export function Row({ style, children }: Styled) {
  return <table {...table} style={style}><tbody style={{ width: "100%" }}><tr style={{ width: "100%" }}>{children}</tr></tbody></table>;
}
export function Column({ style, children }: Styled) { return <td style={style}>{children}</td>; }

export function Text({ style, children }: Styled) {
  // The authored margins are simple one-to-four CSS lengths. Preserve
  // explicit longhands after shorthand for older desktop mail viewers
  // that do not reliably apply paragraph shorthand margins.
  const { marginTop, marginRight, marginBottom, marginLeft, ...rest } = style ?? {};
  const shorthand = rest.margin;
  const values = typeof shorthand === "number" ? [shorthand]
    : typeof shorthand === "string" ? shorthand.trim().split(/\s+/) : [];
  const [top, right = top, bottom = top, left = right] = values;
  return <p style={{
    fontSize: "14px", lineHeight: "24px", ...rest,
    marginTop: marginTop ?? top ?? "16px", marginRight: marginRight ?? right,
    marginBottom: marginBottom ?? bottom ?? "16px", marginLeft: marginLeft ?? left,
  }}>{children}</p>;
}
export function Heading({ as: Tag = "h1", style, children }: Styled & { as?: "h1" | "h2" | "h3" }) {
  return <Tag style={style}>{children}</Tag>;
}
export function Hr({ style }: Pick<Styled, "style">) {
  return <hr style={{ width: "100%", border: "none", borderTop: "1px solid #eaeaea", ...style }} />;
}

/** No user-supplied HTML/hrefs: even if a new caller accidentally supplies
 * a malformed link, only HTTPS and a validated, single-mailbox URI survive. */
export function safeEmailLink(href: string): string | null {
  // A URL parser may silently strip control characters. Reject them before
  // parsing, then keep the existing authored HTTPS destination unchanged.
  if (href.trim() !== href || /[\u0000-\u001f\u007f-\u009f]/.test(href)) return null;
  try {
    const url = new URL(href);
    if (url.protocol === "https:" && !url.username && !url.password) return href;
    if (url.protocol !== "mailto:" || url.hash) return null;
    const params = [...url.searchParams.entries()];
    if (params.length > 1 || (params.length === 1 && params[0][0] !== "subject")) return null;
    return contactReplyMailto(decodeURIComponent(url.pathname), params[0]?.[1]);
  } catch { return null; }
}

export function Link({ href, style, children }: Styled & { href: string }) {
  const link = safeEmailLink(href), linkStyle = { color: "#067df7", textDecorationLine: "none", ...style } satisfies CSSProperties;
  if (!link) return <span style={style}>{children}</span>;
  return <a href={link} target={link.startsWith("https:") ? "_blank" : undefined}
    rel={link.startsWith("https:") ? "noopener noreferrer" : undefined} style={linkStyle}>{children}</a>;
}
