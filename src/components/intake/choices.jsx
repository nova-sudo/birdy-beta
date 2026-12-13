"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/components/by";

const PILL =
  "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-by-body-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-by-accent";
const ON = "border-by-accent bg-by-accent-soft text-by-accent";
const OFF = "border-by-line bg-by-surface text-by-text-2 hover:border-by-line-strong hover:text-by-text";

/** A label above a group of choices (the by kit's field label style). */
export function GroupLabel({ children, optional = false, hint }) {
  return (
    <div className="mb-2">
      <div className="text-by-body-sm font-medium text-by-text">
        {children}
        {optional && <span className="ml-1.5 font-normal text-by-muted">(optional)</span>}
      </div>
      {hint && <p className="mt-0.5 text-by-body-sm text-by-muted">{hint}</p>}
    </div>
  );
}

/** Pick one. options: [{value, label}] or strings. Clicking the picked one again leaves it picked. */
export function ChoicePills({ label, options, value, onChange, invalid = false, id }) {
  const opts = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  return (
    <div id={id} role="radiogroup" aria-label={label} aria-invalid={invalid || undefined} className="flex flex-wrap gap-2">
      {opts.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={cn(PILL, on ? ON : OFF, invalid && !on && "border-by-danger/60")}>
            {on && <Check className="size-3.5" aria-hidden="true" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Pick any. options: strings. */
export function ChipToggles({ label, options, value = [], onChange }) {
  const picked = new Set(value);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = picked.has(o);
        return (
          <button key={o} type="button" aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}
            className={cn(PILL, on ? ON : OFF)}>
            {on && <Check className="size-3.5" aria-hidden="true" />}
            {o}
          </button>
        );
      })}
    </div>
  );
}

/** Birdy's onboarding email with a Copy button, and what to do with it. */
export const TEAM_EMAIL = process.env.NEXT_PUBLIC_INTAKE_TEAM_EMAIL || "onboarding@birdy.ai";

export function CopyEmail({ line }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 rounded-by-md border border-by-line bg-by-canvas px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="truncate font-medium text-by-body">{TEAM_EMAIL}</span>
        <button type="button" className="inline-flex items-center gap-1.5 text-by-body-sm font-semibold text-by-accent"
          onClick={() => navigator.clipboard?.writeText(TEAM_EMAIL).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>
          {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="mt-1 text-by-body-sm text-by-muted">{line}</p>
    </div>
  );
}

/** The red line under a field that's missing. */
export function Issue({ children }) {
  return children ? <p className="mt-1.5 text-by-body-sm text-by-danger">{children}</p> : null;
}
