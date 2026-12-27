"use client";

/* eslint-disable react-hooks/refs -- react-hook-form register exposes a ref callback that must be forwarded. */

import { AlertCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FieldError, Path, RegisterOptions, UseFormRegister } from "react-hook-form";
import { C } from "./tokens";
import type { ContactFormValues } from "./types";

type FieldName = Path<ContactFormValues>;

interface FloatingLabelInputProps {
  name: FieldName;
  label: string;
  register: UseFormRegister<ContactFormValues>;
  rules?: RegisterOptions<ContactFormValues, FieldName>;
  error?: FieldError;
  type?: "text" | "email";
  value?: string;
  shakeKey?: number;
}

export function FloatingLabelInput({ name, label, register, rules, error, type = "text", value = "", shakeKey = 0 }: FloatingLabelInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const active = isFocused || value.length > 0;
  const field = register(name, rules);
  const maxLength = name === "name" ? 120 : name === "email" ? 200 : 200;

  useEffect(() => {
    if (!error || shakeKey === 0) return;
    const element = wrapperRef.current;
    if (!element) return;

    element.classList.remove("shake");
    void element.offsetWidth;
    element.classList.add("shake");

    const timeout = setTimeout(() => element.classList.remove("shake"), 400);
    return () => clearTimeout(timeout);
  }, [error, shakeKey]);

  return (
    <div ref={wrapperRef} className="relative w-full">
      <input
        id={name}
        type={type}
        autoComplete={name === "name" ? "name" : name === "email" ? "email" : undefined}
        aria-required={Boolean(rules?.required)}
        name={field.name}
        ref={field.ref}
        maxLength={maxLength}
        onChange={field.onChange}
        onBlur={(event) => {
          setIsFocused(false);
          field.onBlur(event);
        }}
        onFocus={() => setIsFocused(true)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? name + "-error" : undefined}
        // 16px on mobile is deliberate: iOS Safari auto-zooms the page when a focused input's
        // font-size is under 16px, and the user is left pinch-zoomed out of the layout.
        className="contact-editable h-[44px] w-full rounded-xl px-4 pb-1.5 pt-[18px] text-[16px] sm:text-[0.85rem] outline-none transition-[border-color,box-shadow,background] duration-200"
        style={{
          background: "linear-gradient(155deg, rgba(255,255,255,.065), rgba(255,255,255,.029))",
          border: "1px solid " + (error ? "rgba(255,120,148,.80)" : isFocused ? "rgba(148,226,243,.85)" : "rgba(151,198,239,.22)"),
          boxShadow: error ? "0 0 0 2px rgba(255,120,148,.38), inset 0 1px 0 rgba(255,255,255,.04)" : isFocused ? "0 0 0 2px rgba(148,226,243,.50), inset 0 1px 0 rgba(255,255,255,.07)" : "inset 0 1px 0 rgba(219,238,255,.045)",
          color: "#dce8f2",
        }}
      />
      <label
        htmlFor={name}
        className="pointer-events-none absolute left-4 transition-[top,transform,font-size,letter-spacing,color] duration-200 ease-out"
        style={{
          top: active ? 6 : 22,
          transform: active ? "none" : "translateY(-50%)",
          fontSize: active ? 10.5 : 13.5,
          letterSpacing: active ? "0.08em" : 0,
          // The brighter frost label stays legible on the original translucent navy surface.
          color: active ? "#7dd3e8" : "#c1d2e3",
          fontWeight: active ? 700 : 600,
        }}
      >
        {label}
      </label>
      {error && (
        <p id={name + "-error"} className="mt-1.5 flex items-center gap-1 text-xs font-semibold" style={{ color: C.error }}>
          <AlertCircle size={12} />
          {error.message}
        </p>
      )}
    </div>
  );
}
