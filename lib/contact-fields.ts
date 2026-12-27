/** Shared, deliberately strict validation for the existing contact form.
 * Never interpret visitor text as an address list or mail header. */
export const CONTACT_MAX = { name: 120, email: 200, subject: 200, message: 500 } as const;
export type ContactFields = Record<keyof typeof CONTACT_MAX, string>;
export type ContactField = keyof ContactFields;

// Reject control characters in all single-line mail headers.
const HEADER_CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
// Permit ordinary line breaks and tabs in message text, not binary/control input.
const MESSAGE_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
const INVALID_SURROGATE = /[\ud800-\udfff]/;

function hasMalformedUnicode(value: string) {
  for (const character of value) {
    if (character.length === 1 && INVALID_SURROGATE.test(character)) return true;
  }
  return false;
}

/** Accept one ordinary ASCII dot-atom mailbox with a DNS-style domain.
 * Quoted/display-name/address-list/SMTPUTF8 syntax is intentionally unsupported.
 * The local atom may contain URI-reserved characters, which must be encoded
 * separately when placed in a mailto URI. */
export function contactMailbox(raw: string): string | null {
  if (raw.length > CONTACT_MAX.email || HEADER_CONTROL.test(raw) || hasMalformedUnicode(raw)) return null;
  const email = raw.trim();
  const index = email.indexOf("@");
  if (index < 1 || email.indexOf("@", index + 1) !== -1) return null;
  const local = email.slice(0, index), domain = email.slice(index + 1);
  const dotAtom = /^[A-Za-z0-9!#$%&'*+\/=?^_`{|}~.-]+$/;
  if (local.length > 64 || !dotAtom.test(local) || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  const labels = domain.split(".");
  const dnsLabel = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
  if (labels.length < 2 || domain.length > 253 || !labels.every(label => dnsLabel.test(label))) return null;
  return local + "@" + domain.toLowerCase();
}

const hasOwn = (value: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(value, key);
const labels: Record<ContactField, string> = { name: "Name", email: "Email", subject: "Subject", message: "Message" };
export function contactFieldError(field: ContactField, raw: string): string | null {
  if (raw.length > CONTACT_MAX[field]) return `${labels[field]} must be ${CONTACT_MAX[field]} characters or fewer.`;
  if (hasMalformedUnicode(raw) || (field === "message" ? MESSAGE_CONTROL : HEADER_CONTROL).test(raw)) {
    return `${labels[field]} contains unsupported characters.`;
  }
  const value = raw.trim();
  if (field === "name" && value.length < 2) return "Name must be at least 2 characters.";
  if (field === "email" && !contactMailbox(value)) return "Enter one valid email address.";
  if (field === "message" && value.length < 10) return "Message must be at least 10 characters.";
  return null;
}

export type ContactValidation = { ok: true; fields: ContactFields } | { ok: false; error: string; field?: ContactField };
export function validateContactFields(payload: unknown): ContactValidation {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, error: "Invalid contact request." };
  const input = payload as Record<string, unknown>;
  if (Object.keys(input).some(key => !hasOwn(CONTACT_MAX, key))) return { ok: false, error: "Unexpected contact request field." };
  const output = {} as ContactFields;
  for (const field of Object.keys(CONTACT_MAX) as ContactField[]) {
    const raw = field === "subject" && !hasOwn(input, field) ? "" :
      hasOwn(input, field) ? input[field] : undefined;
    if (typeof raw !== "string") return { ok: false, field, error: `${labels[field]} must be text.` };
    const error = contactFieldError(field, raw);
    if (error) return { ok: false, field, error };
    output[field] = field === "email" ? contactMailbox(raw)! : raw.trim();
  }
  return { ok: true, fields: output };
}

/** RFC 6068-style URI construction: encode the local part as data, leave
 * the one validated @ delimiter and DNS domain, and add only our subject. */
export function contactReplyMailto(email: string, subject?: string): string | null {
  const address = contactMailbox(email);
  if (!address) return null;
  const index = address.indexOf("@");
  const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, character =>
    "%" + character.charCodeAt(0).toString(16).toUpperCase());
  const recipient = encode(address.slice(0, index)) + address.slice(index);
  if (subject === undefined) return "mailto:" + recipient;
  if (HEADER_CONTROL.test(subject) || hasMalformedUnicode(subject)) return null;
  return "mailto:" + recipient + "?subject=" + encode(subject);
}
