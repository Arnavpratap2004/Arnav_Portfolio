"use client";

import { m } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FloatingLabelInput } from "./FloatingLabelInput";
import { FloatingLabelTextarea } from "./FloatingLabelTextarea";
import { SubmitButton, type SubmitButtonState } from "./SubmitButton";
import type { ContactFormValues } from "./types";
import { contactFieldError, validateContactFields } from "@/lib/contact-fields";

const PREVIEW = process.env.NEXT_PUBLIC_PORTFOLIO_PREVIEW === "1";
const RECIPIENT = "arnavpratap2003@gmail.com";

// Only these known server rejections are certified to occur before provider
// submission. A generic HTTP/network/parse error is still unconfirmed.
function rejectedBeforeDelivery(status: number, payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const { code, error } = payload as Record<string, unknown>;
  if (status === 500 && error === "Email service is not configured.") return "The email service is unavailable.";
  if (status === 503 && code === "service_unavailable") return "The email service is unavailable.";
  if (status === 403 && code === "origin_not_allowed") return "Open the original portfolio page to send from this form.";
  if ([400, 408, 413, 415].includes(status) && code === "invalid_request") return "The request was rejected. Check the fields or try again.";
  if (status === 429 && code === "rate_limited") return "The form is temporarily limited. Wait before retrying.";
  return null;
}

// Only the recipient is fixed. User text is escaped as data, never as extra mail headers.
export function emailDraft(data: ContactFormValues) {
  const clean = (value: string) => Array.from(value, c =>
    c.length === 1 && /[\uD800-\uDFFF]/.test(c) ? "\uFFFD" : c
  ).join("");
  const singleLine = (value: string) => clean(value).replace(/[\r\n]+/g, " ").trim();
  const subject = singleLine(data.subject) || "Portfolio enquiry";
  const body = clean(data.message.trim()).replace(/\r\n?|\n/g, "\r\n")
    + "\r\n\r\n" + singleLine(data.name) + "\r\n" + singleLine(data.email);
  return "mailto:" + RECIPIENT + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
}

interface ContactFormProps {
  isInView: boolean;
}

export function ContactForm({ isInView }: ContactFormProps) {
  const [buttonState, setButtonState] = useState<SubmitButtonState>("idle");
  const [shakeKey, setShakeKey] = useState(0);
  const [deliveryNote, setDeliveryNote] = useState<"draft" | "unconfirmed" | "not-sent" | "accepted" | null>(null);
  const [deliveryDetail, setDeliveryDetail] = useState<string | null>(null);
  const [earlierUnconfirmed, setEarlierUnconfirmed] = useState(false);
  const submittingRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  const {
    register,
    control,
    handleSubmit,
    getValues,
    reset,
    formState: { errors },
  } = useForm<ContactFormValues>({
    defaultValues: {
      name: "",
      email: "",
      subject: "",
      message: "",
    },
  });

  const values = useWatch({ control });

  const onSubmit = async (data: ContactFormValues) => {
    if (submittingRef.current) return;
    const validated = validateContactFields(data);
    if (!validated.ok) {
      setDeliveryNote("not-sent");
      setDeliveryDetail(validated.error);
      setButtonState("error");
      return;
    }
    setDeliveryDetail(null);
    if (PREVIEW) {
      setDeliveryNote("draft");
      // Form validation has passed; only the visitor can send in their own mail app.
      window.location.assign(emailDraft(validated.fields));
      return;
    }
    const submitted = { ...data };
    setDeliveryNote(null);
    submittingRef.current = true;
    setButtonState("loading");
    const request = new AbortController();
    requestRef.current = request;
    // Do not leave the button in an infinite sending state. A lost response is
    // explicitly unconfirmed, never a reason to clear the visitor’s draft or retry automatically.
    const timeout = window.setTimeout(() => request.abort(), 15_000);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validated.fields),
      });

      const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      if (type !== "application/json") throw new Error("No contact API acknowledgement.");
      const result: unknown = await response.json();
      if (!response.ok) {
        const rejection = rejectedBeforeDelivery(response.status, result);
        if (rejection) {
          setDeliveryDetail(rejection);
          setDeliveryNote("not-sent");
          setButtonState("error");
          return;
        }
        throw new Error("No contact API acknowledgement.");
      }
      if (!result || typeof result !== "object" || (result as Record<string, unknown>).success !== true) {
        throw new Error("No contact API acknowledgement.");
      }

      setButtonState("success");
      setDeliveryNote("accepted");
      // An acknowledgement applies to the submitted snapshot, not edits made while waiting.
      const current = getValues();
      if ((Object.keys(submitted) as (keyof ContactFormValues)[]).every(k => submitted[k] === current[k])) reset();
      else setDeliveryDetail("Your newer edits remain here.");
      setEarlierUnconfirmed(false);
    } catch {
      setButtonState("error");
      setDeliveryNote("unconfirmed");
      setEarlierUnconfirmed(true);
    } finally {
      window.clearTimeout(timeout);
      requestRef.current = null;
      submittingRef.current = false;
    }
  };

  const onInvalid = () => {
    if (submittingRef.current) return;
    setDeliveryNote(null);
    setDeliveryDetail(null);
    setShakeKey((key) => key + 1);
    setButtonState("idle");
  };

  const resetButton = useCallback(() => setButtonState("idle"), []);

  return (
    <m.div
      layout={false}
      // PERF: Entrance no longer animates filter:blur — blur animation re-rasters this large
      // backdrop-filtered card every frame (measured as a ~350ms hitch entering Contact).
      initial={{ opacity: 0, y: 40 }}
      animate={isInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 40 }}
      transition={{ duration: 0.75, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="glass-card form-card"
      style={{
        background: "var(--contact-glass, rgba(8,18,45,.87))",
        // PERF: blur(16px) reads the same as 28px over the video while shrinking the filter kernel.
        backdropFilter: "blur(16px) saturate(160%)",
        WebkitBackdropFilter: "blur(16px) saturate(160%)",
        border: "1px solid var(--contact-edge, rgba(151,198,239,.27))",
        borderRadius: 24,
        boxShadow: "var(--contact-shadow, 0 16px 48px rgba(1,5,17,.42))",
        padding: 26,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        animation: isInView ? "card-float 7s ease-in-out 1.15s infinite" : "none",
        willChange: "transform",
      }}
    >
      <div className="mb-0 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: "#a5bed5" }}>
        <span className="h-px flex-1" style={{ background: "linear-gradient(90deg, transparent, rgba(164,207,240,.3), transparent)" }} />
        Send a Transmission
        <span className="h-px flex-1" style={{ background: "linear-gradient(90deg, transparent, rgba(164,207,240,.3), transparent)" }} />
      </div>

      <form aria-label="Contact Arnav" onSubmit={(event) => handleSubmit(onSubmit, onInvalid)(event)} noValidate className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <FloatingLabelInput
            name="name"
            label="Your Name"
            register={register}
            value={values?.name ?? ""}
            error={errors.name}
            shakeKey={shakeKey}
            rules={{
              required: "Name is required",
              minLength: { value: 2, message: "Name must be at least 2 characters" },
              validate: (value) => contactFieldError("name", value) ?? true,
            }}
          />
          <FloatingLabelInput
            name="email"
            label="Email Address"
            type="email"
            register={register}
            value={values?.email ?? ""}
            error={errors.email}
            shakeKey={shakeKey}
            rules={{
              required: "Email is required",
              validate: (value) => contactFieldError("email", value) ?? true,
            }}
          />
        </div>

        <FloatingLabelInput
          name="subject"
          label="Subject (optional)"
          register={register}
          value={values?.subject ?? ""}
          error={errors.subject}
          shakeKey={shakeKey}
          rules={{ validate: (value) => contactFieldError("subject", value) ?? true }}
        />

        <FloatingLabelTextarea
          name="message"
          label="Your Message"
          register={register}
          value={values?.message ?? ""}
          error={errors.message}
          shakeKey={shakeKey}
          rules={{
            required: "Message is required",
            minLength: { value: 10, message: "Message must be at least 10 characters" },
            maxLength: { value: 500, message: "Message must be 500 characters or fewer" },
            validate: (value) => contactFieldError("message", value) ?? true,
          }}
        />

        <SubmitButton state={buttonState} onAutoReset={resetButton} draftMode={PREVIEW} failureConfirmed={deliveryNote === "not-sent"} />
        <div role="status" aria-live="polite" aria-atomic="true"
          className={deliveryNote || PREVIEW ? "text-xs leading-relaxed text-[#bdd0df]" : "sr-only"}>
          {PREVIEW && (deliveryNote === "draft"
            ? "Continue in your email app to send. Nothing has been sent here."
            : "Preview: opens a draft in your email app.")}
          {deliveryNote === "unconfirmed" && <>Delivery wasn’t confirmed. Your text is still here. Retrying unchanged within 24 hours is designed to avoid duplicates.{" "}
            <a className="text-[#7dd3e8] underline underline-offset-2" href={emailDraft({ name: values?.name ?? "", email: values?.email ?? "", subject: values?.subject ?? "", message: values?.message ?? "" })}>Open an email draft</a> instead (this may repeat a submitted message).</>}
          {deliveryNote === "not-sent" && <>This attempt wasn’t submitted. {deliveryDetail} Your text is still here. {earlierUnconfirmed && "An earlier attempt may have been accepted."}{" "}
            <a className="text-[#7dd3e8] underline underline-offset-2" href={emailDraft({ name: values?.name ?? "", email: values?.email ?? "", subject: values?.subject ?? "", message: values?.message ?? "" })}>Open an email draft</a> instead.</>}
          {deliveryNote === "accepted" && <>The submitted message was accepted for delivery. {deliveryDetail}</>}
        </div>
      </form>
      <style jsx global>{"@keyframes shake { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-7px); } 40% { transform: translateX(7px); } 60% { transform: translateX(-5px); } 80% { transform: translateX(5px); } } .shake { animation: shake 400ms ease both; }"}</style>
    </m.div>
  );
}
