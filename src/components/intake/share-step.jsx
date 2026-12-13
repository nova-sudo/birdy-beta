"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowRight, ListChecks, MessageSquare, Mic, Square, Upload } from "lucide-react";
import { Button, Disclosure, NativeSelectField, Notice, TextArea, TextField, cn } from "@/components/by";
import { INTAKE_CURRENCIES, NOTES_MIN, basicsComplete, timezones } from "@/lib/intake";
import { IntakeCard, StepHeading } from "./intake-shell";

const MODES = [
  { id: "upload", icon: Upload, tone: "bg-by-accent-soft text-by-accent", title: "Upload or paste a link", sub: "Docs, sheets, SOPs, Looms" },
  { id: "talk", icon: MessageSquare, tone: "bg-by-buyer-bg text-by-buyer", title: "Talk or type", sub: "Two minutes on how you run things" },
  { id: "none", icon: ListChecks, tone: "bg-by-success-bg text-by-success", title: "Continue without docs", sub: "We'll ask you the questions instead" },
];

/** Why the Share step can't continue yet, in the design's words, or null. */
export function shareProblem(intake, sourceCount = 0) {
  if (!basicsComplete(intake.basics)) return "Please add your agency name, your name, a valid email, timezone and currency.";
  if (intake.mode === "talk" && (intake.notes || "").trim().length < NOTES_MIN) {
    return "Add a few lines (100+ characters) about how you run things, or pick 'Continue without docs'.";
  }
  if (intake.mode === "upload" && sourceCount === 0 && (intake.notes || "").trim().length < NOTES_MIN) {
    return "Add a file or a link so we have something to read, or pick 'Continue without docs'.";
  }
  return null;
}

/**
 * Share what you have: how they'd like to share, the agency basics, and (by mode) the docs
 * section or the talk-or-type box. `sources` renders the docs, links and creative sections.
 */
export function ShareStep({ intake, update, onContinue, busy, saveError, readError, sources = null, sourceCount = 0 }) {
  const [tried, setTried] = useState(false);
  const basics = intake.basics || {};
  const setBasic = (key) => (e) => update({ basics: { [key]: e.target.value } });
  const problem = shareProblem(intake, sourceCount);
  const tzOptions = useMemo(() => {
    const list = timezones();
    const all = basics.timezone && !list.includes(basics.timezone) ? [basics.timezone, ...list] : list;
    return all.map((z) => ({ value: z, label: z.replaceAll("_", " ") }));
  }, [basics.timezone]);

  const next = () => {
    setTried(true);
    if (!problem) onContinue();
  };

  return (
    <>
      <StepHeading title="Share what you have">Drop in anything useful. We&rsquo;ll read it and only ask what&rsquo;s missing.</StepHeading>

      <div role="radiogroup" aria-label="How would you like to share?" className="mb-4 grid gap-2.5 sm:grid-cols-3">
        {MODES.map((m) => {
          const on = intake.mode === m.id;
          const Icon = m.icon;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => update({ mode: m.id })}
              className={cn(
                "flex flex-col items-start gap-3 rounded-[18px] border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-by-accent",
                on ? "border-by-accent-line bg-by-accent-soft" : "border-by-line bg-by-surface hover:border-by-line-strong",
              )}
            >
              <span className={cn("grid size-8 place-items-center rounded-by-md [&_svg]:size-4", on ? "bg-by-surface text-by-accent" : m.tone)}>
                <Icon aria-hidden="true" />
              </span>
              <span>
                <span className="block text-by-body font-semibold">{m.title}</span>
                <span className="block text-by-body-sm text-by-muted">{m.sub}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-4">
        <IntakeCard title="Agency basics">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Agency name" value={basics.agency_name || ""} onChange={setBasic("agency_name")} autoComplete="organization"
              error={tried && !basics.agency_name?.trim() ? "Add your agency name" : undefined} />
            <TextField label="Your name" value={basics.contact_name || ""} onChange={setBasic("contact_name")} autoComplete="name"
              error={tried && !basics.contact_name?.trim() ? "Add your name" : undefined} />
            <TextField label="Your email" type="email" value={basics.contact_email || ""} readOnly className="sm:col-span-2"
              help="The email you signed up with" />
            <NativeSelectField label="Timezone" value={basics.timezone || ""} onChange={setBasic("timezone")} options={tzOptions} />
            <NativeSelectField label="Default currency" value={basics.currency || ""} onChange={setBasic("currency")} options={INTAKE_CURRENCIES} />
          </div>
          <Disclosure label={<span><span className="font-semibold text-by-text">Optional details</span> <span className="text-by-muted">· Website, phone or WhatsApp</span></span>} className="mt-4">
            <div className="grid gap-4 pt-3 sm:grid-cols-2">
              <TextField label="Website URL" value={basics.website || ""} onChange={setBasic("website")} placeholder="youragency.co.uk" inputMode="url" />
              <TextField label="Phone or WhatsApp" value={basics.phone || ""} onChange={setBasic("phone")} type="tel" autoComplete="tel" />
            </div>
          </Disclosure>
        </IntakeCard>

        {intake.mode === "upload" && sources}

        {intake.mode === "talk" && (
          <IntakeCard title="Talk or type">
            <p className="-mt-2 mb-3 text-by-body-sm text-by-muted">No SOPs? Talk or type for two minutes about how your agency runs.</p>
            <NotesBox value={intake.notes || ""} onChange={(notes) => update({ notes })} />
          </IntakeCard>
        )}

        {intake.mode === "none" && (
          <Notice tone="info">No problem. We&rsquo;ll ask only what Birdy needs, and cover the rest on your kickoff call.</Notice>
        )}

        {tried && problem && <Notice tone="danger">{problem}</Notice>}
        {readError && <Notice tone="danger">{readError}</Notice>}
        {saveError && <Notice tone="danger">We couldn&rsquo;t save just now. Please try again.</Notice>}

        <div className="flex justify-center pt-2">
          <Button kind="primary" size="lg" loading={busy} onClick={next}>
            {intake.mode === "none" ? "Continue" : "Analyse & continue"} <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </>
  );
}

/** The talk-or-type box, with dictation where the browser offers speech recognition. */
export function NotesBox({ value, onChange }) {
  const [listening, setListening] = useState(false);
  const recognition = useRef(null);
  const Speech = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

  const toggle = () => {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const r = new Speech();
    r.continuous = true;
    r.interimResults = false;
    let base = value ? `${value.trimEnd()} ` : "";
    r.onresult = (e) => {
      let said = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) said += e.results[i][0].transcript;
      if (said) {
        base = `${base}${said.trim()} `;
        onChange(base);
      }
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recognition.current = r;
    r.start();
    setListening(true);
  };

  return (
    <div className="relative">
      <TextArea
        aria-label="Talk or type"
        rows={6}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Our clients are mostly… we judge ads by… our setters call within…"
        className="[&_textarea]:pr-14"
      />
      {Speech && (
        <Button kind="primary" iconOnly size="md" aria-label={listening ? "Stop dictation" : "Dictate"} onClick={toggle} className="absolute bottom-3 right-3 rounded-full">
          {listening ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
        </Button>
      )}
    </div>
  );
}
