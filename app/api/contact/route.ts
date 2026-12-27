import { createHmac } from "node:crypto";
import { renderEmail } from "@/emails/render";
import { Resend } from "resend";
import { NextResponse } from "next/server";
import { ContactNotification, contactNotificationText } from "@/emails/ContactNotification";
import { contactMailbox, validateContactFields } from "@/lib/contact-fields";

// Public form defenses. These are intentionally modest, bounded IN-PROCESS
// limits, not a distributed/serverless rate limiter. See owner setup document.
const BODY_LIMIT = 8_192;
const BODY_TIMEOUT = 4_000;
const OWNER_TIMEOUT = 8_000;
const KNOWN_REPLY_TIMEOUT = 1_500;
const RATE_WINDOW = 15 * 60_000;
const GLOBAL_ATTEMPTS = 20;
const SENDER_ATTEMPTS = 5;
const MAX_IN_FLIGHT = 3;
let windowEnd = 0;
let attempts = 0;
let inFlight = 0;
const senderAttempts = new Map<string, number>();

const response = (error: string, status: number, code?: string, headers?: Record<string, string>) =>
  NextResponse.json(
    code ? { error, code } : { error },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );

function fixedOrigin(raw: string): string | null {
  try {
    const url = new URL(raw);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (!(url.protocol === "https:" || (url.protocol === "http:" && loopback)) ||
        url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}

function deliveryConfig() {
  const mode = process.env.CONTACT_DELIVERY_MODE;
  // Do not silently claim a process-local Map protects a multi-instance host.
  // Public deployment must choose one real operating model explicitly.
  if (mode !== "single-process" && mode !== "edge-protected") return null;
  if (mode === "single-process" && process.env.VERCEL === "1") return null;
  const rawOrigins = (process.env.CONTACT_ALLOWED_ORIGINS ?? "").split(",").map(x => x.trim()).filter(Boolean);
  if (rawOrigins.length === 0 || rawOrigins.length > 12) return null;
  const validated = rawOrigins.map(fixedOrigin);
  if (validated.some(origin => !origin)) return null;
  const origins = new Set(validated as string[]);
  const to = contactMailbox(process.env.CONTACT_TO_EMAIL ?? "arnavpratap2003@gmail.com");
  const from = process.env.CONTACT_FROM_EMAIL ?? "Portfolio Contact <onboarding@resend.dev>";
  // A server-configured sender must also be one safe header line.
  if (!to || !from.trim() || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(from) || from.length > 300) return null;
  // An opt-in is restricted to already-authorized, administrator-controlled
  // inboxes. Never use a visitor address as an unrestricted reply destination.
  const knownReplies = new Map<string, string>();
  if (process.env.CONTACT_ENABLE_KNOWN_REPLY === "1") {
    const requested = (process.env.CONTACT_KNOWN_REPLY_TO ?? "").split(",").map(x => x.trim()).filter(Boolean);
    const allowed = requested.map(contactMailbox);
    if (allowed.length <= 10 && allowed.every(Boolean)) {
      for (const address of allowed as string[]) knownReplies.set(address.toLowerCase(), address);
    } else console.warn("Contact known-inbox acknowledgement is disabled: invalid allowlist.");
  }
  return { origins, from, to, knownReplies };
}

function expectedOrigin(request: Request, origins: Set<string>) {
  const origin = request.headers.get("origin");
  // Fetch Metadata is supplementary, not an authentication mechanism.
  // Older browsers may omit it; the exact Origin is still mandatory.
  const site = request.headers.get("sec-fetch-site");
  return !!origin && fixedOrigin(origin) === origin && origins.has(origin) &&
    (!site || site === "same-origin" || site === "none");
}

class InvalidBody extends Error {
  constructor(readonly status: 400 | 408 | 413 | 415, message: string) { super(message); }
}

/** Never call request.json(): its buffering is unbounded on a self-hosted route.
 * Count raw bytes as received, even without a Content-Length header. */
async function boundedJSON(request: Request): Promise<unknown> {
  const mime = request.headers.get("content-type") ?? "";
  const encoding = request.headers.get("content-encoding");
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(mime.trim()) ||
      (encoding && encoding.toLowerCase() !== "identity")) {
    throw new InvalidBody(415, "Contact requests must use UTF-8 JSON.");
  }
  const length = request.headers.get("content-length");
  if (length !== null) {
    if (!/^\d+$/.test(length)) throw new InvalidBody(400, "Invalid contact request length.");
    if (Number(length) > BODY_LIMIT) throw new InvalidBody(413, "Contact request is too large.");
  }
  if (!request.body) throw new InvalidBody(400, "Invalid request body.");
  const reader = request.body.getReader(), bytes = new Uint8Array(BODY_LIMIT);
  let count = 0, timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new InvalidBody(408, "Contact request timed out before delivery.")), BODY_TIMEOUT);
  });
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      if (value.byteLength > BODY_LIMIT - count) throw new InvalidBody(413, "Contact request is too large.");
      bytes.set(value, count);
      count += value.byteLength;
    }
    try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, count))); }
    catch { throw new InvalidBody(400, "Invalid UTF-8 JSON body."); }
  } catch (error) {
    // Cancellation is best effort: a hostile input stream must not block the
    // response by never settling its underlying cancellation promise.
    void reader.cancel().catch(() => {});
    if (error instanceof InvalidBody) throw error;
    throw new InvalidBody(400, "Invalid request body.");
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    try { reader.releaseLock(); } catch { /* An aborted stream may already be closed. */ }
  }
}

function digest(apiKey: string, text: string) {
  return createHmac("sha256", apiKey).update(text, "utf8").digest("hex");
}

function reserveAttempt(sender: string) {
  const now = Date.now();
  if (now >= windowEnd) { windowEnd = now + RATE_WINDOW; attempts = 0; senderAttempts.clear(); }
  const senderCount = senderAttempts.get(sender) ?? 0;
  if (attempts >= GLOBAL_ATTEMPTS || senderCount >= SENDER_ATTEMPTS) {
    return { ok: false as const, retryAfter: Math.max(1, Math.min(RATE_WINDOW / 1000, Math.ceil((windowEnd - now) / 1000))) };
  }
  if (inFlight >= MAX_IN_FLIGHT) return { ok: false as const, retryAfter: 3 };
  attempts++;
  senderAttempts.set(sender, senderCount + 1);
  inFlight++;
  let released = false;
  return { ok: true as const, release: () => { if (!released) { released = true; inFlight--; } } };
}

async function within<T>(promise: Promise<T>, milliseconds: number): Promise<{ complete: true; value: T } | { complete: false }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.then(value => ({ complete: true as const, value })),
      new Promise<{ complete: false }>(resolve => { timer = setTimeout(() => resolve({ complete: false }), milliseconds); }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    // This original no-secret response also keeps local production smoke
    // tests incapable of sending anything.
    return response("Email service is not configured.", 500);
  }
  const config = deliveryConfig();
  if (!config) return response("Contact delivery is not configured for safe public use.", 503, "service_unavailable");
  if (!expectedOrigin(request, config.origins)) return response("Contact requests must come from this portfolio.", 403, "origin_not_allowed");

  let payload: unknown;
  try { payload = await boundedJSON(request); }
  catch (error) {
    if (error instanceof InvalidBody) return response(error.message, error.status, "invalid_request");
    return response("Invalid contact request.", 400, "invalid_request");
  }
  const validated = validateContactFields(payload);
  if (!validated.ok) return response(validated.error, 400, "invalid_request");
  const { name, email, subject, message } = validated.fields;

  // No raw email, IP address, or submitted text is stored in the limiter.
  // The global cap also bounds Map growth; this is not an IP-based security
  // claim and a hostile caller cannot bypass it with X-Forwarded-For.
  const admission = reserveAttempt(digest(apiKey, "sender:" + email.toLowerCase()));
  if (!admission.ok) {
    return response("Contact form is temporarily limited. Please try again later.", 429, "rate_limited",
      { "Retry-After": String(admission.retryAfter) });
  }

  let releaseWhenFinished = false;
  try {
    const resend = new Resend(apiKey);
    const subjectLine = subject || "General enquiry";
    // Mail-provider timestamps are authoritative. A fresh application clock
    // would change an otherwise identical idempotent payload on every retry.
    const notification = { name, email, subject, message, timestamp: "See message date in your mail client" };
    const owner = {
      from: config.from,
      to: config.to,
      replyTo: email,
      subject: `[Portfolio] ${name} — ${subjectLine}`,
      html: renderEmail(ContactNotification(notification)),
      text: contactNotificationText(notification),
    };
    // Resend 6.12.3 supports the second options argument. The same exact
    // owner payload/config/key gets one provider idempotency key for 24h,
    // even across HTTP retries or different processes. No clock/token in
    // the payload changes a real retry's digest.
    const ownerKey = "portfolio-contact/v3/owner/" + digest(apiKey, JSON.stringify(owner));
    const ownerPromise = resend.emails.send(owner, { idempotencyKey: ownerKey });
    const sent = await within(ownerPromise, OWNER_TIMEOUT);
    if (!sent.complete) {
      // The SDK does not expose a typed cancellation option. Do not pretend
      // the email was not sent; hold the process slot until the underlying
      // attempt actually settles. An unchanged retry uses the same key.
      releaseWhenFinished = true;
      void ownerPromise.then(admission.release, admission.release);
      return response("Email acceptance could not be confirmed.", 504, "delivery_unconfirmed");
    }
    const { data, error } = sent.value;
    if (error || typeof data?.id !== "string" || !data.id.trim()) {
      console.warn("Contact notification was not acknowledged by the email provider.");
      const status = error?.name === "concurrent_idempotent_requests" ? 409 : 502;
      return response("Email acceptance could not be confirmed.", status, "delivery_unconfirmed");
    }

    // Optional, fixed-content receipt only to a server-approved known inbox;
    // the ordinary public visitor never receives an automatic email.
    const approvedReplyTo = config.knownReplies.get(email.toLowerCase());
    if (approvedReplyTo && approvedReplyTo.toLowerCase() !== config.to.toLowerCase()) {
      try {
        const receipt = {
          from: config.from, to: approvedReplyTo, replyTo: config.to,
          subject: "Portfolio contact acknowledgement",
          text: "A portfolio contact submission was accepted for delivery to the site owner. This does not confirm inbox delivery. No action is required if you did not expect this message.",
        };
        // Fixed payload deliberately permits at most one acknowledged reply
        // per approved inbox per provider idempotency window.
        const receiptKey = "portfolio-contact/v3/known-reply/" + digest(apiKey, JSON.stringify(receipt));
        const receiptPromise = resend.emails.send(receipt, { idempotencyKey: receiptKey });
        const result = await within(receiptPromise, KNOWN_REPLY_TIMEOUT);
        if (!result.complete) {
          releaseWhenFinished = true;
          void receiptPromise.then(admission.release, admission.release);
        } else if (result.value.error || !result.value.data?.id?.trim()) {
          console.warn("Optional known-inbox acknowledgement was not confirmed.");
        }
      } catch { console.warn("Optional known-inbox acknowledgement was not confirmed."); }
    }
    // Provider acceptance of the owner email, not inbox delivery or proof of
    // visitor identity. A secondary acknowledgement can never negate it.
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Contact notification could not be confirmed.");
    return response("Email acceptance could not be confirmed.", 502, "delivery_unconfirmed");
  } finally {
    if (!releaseWhenFinished) admission.release();
  }
}
