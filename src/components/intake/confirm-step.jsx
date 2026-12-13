"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CircleCheck, Plus } from "lucide-react";
import { BirdyAvatar, Button, Checkbox, Notice, Pill, Skeleton, TextField, cn } from "@/components/by";
import {
  HEADACHE_NEEDED, MAX_CHANGE_NEEDED, SECTION_LABELS, clientAnswer, describe, fetchIntakeSchema, pillOf, tally, tallyLine,
} from "@/lib/intake-confirm";
import { AgentEditor, ClientsEditor, FunnelEditor, ItemEditor, ReportingEditor } from "./confirm-editors";
import { IntakeCard } from "./intake-shell";

const label = (s) => SECTION_LABELS[s.key] || s.label;

function SourceList({ intake }) {
  const read = new Set(intake.analysis?.read || []);
  const rows = [];
  if ((intake.notes || "").trim()) rows.push({ id: "notes", name: "Your notes", state: "read" });
  for (const s of intake.sources || []) {
    if (s.kind === "link") rows.push({ id: s.id, name: s.label || s.url, state: "noted" });
    else rows.push({ id: s.id, name: s.name, state: read.has(s.name) ? "read" : s.text_chars ? "noted" : "unreadable", note: s.note });
  }
  if (intake.basics?.website) rows.push({ id: "web", name: `Website (${intake.basics.website})`, state: read.has("Your website") ? "read" : "unreadable" });
  if (!rows.length) return null;
  const pill = { read: ["success", "Read"], noted: ["neutral", "Noted"], unreadable: ["warning", "Couldn't open"] };
  return (
    <ul className="mt-4 flex flex-col divide-y divide-by-line-soft rounded-by-md border border-by-line">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-by-accent-soft text-by-caption font-semibold text-by-accent">
            {(r.name || "?").charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-by-body">{r.name}</span>
            {r.note && <span className="block text-by-body-sm text-by-muted">{r.note}</span>}
          </span>
          <Pill tone={pill[r.state][0]}>{pill[r.state][1]}</Pill>
        </li>
      ))}
    </ul>
  );
}

export function ConfirmStep({ intake, update, onBack, onFinish, busy, finishError, sources = null }) {
  const [schema, setSchema] = useState(null);
  const [schemaError, setSchemaError] = useState(false);
  const [open, setOpen] = useState(null);
  const [consent, setConsent] = useState(Boolean(intake.consent));
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState(null);
  const [adding, setAdding] = useState(false);
  const snapshot = useRef(null);

  useEffect(() => {
    fetchIntakeSchema().then(setSchema).catch(() => setSchemaError(true));
  }, []);

  const t = useMemo(() => (schema ? tally(intake, schema) : null), [intake, schema]);
  // The questions shown up top stay put while they're answered, so the page doesn't jump.
  if (t && snapshot.current === null) snapshot.current = t.needed;

  if (schemaError) return <Notice tone="danger">We couldn&rsquo;t load this step. Please refresh the page.</Notice>;
  if (!t) return <div className="flex flex-col gap-4"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;

  const currency = intake.basics?.currency || "GBP";
  const callTool = intake.integrations?.call_tool;
  const asked = schema.settings.filter((s) => snapshot.current.includes(s.key) && t.live.includes(s));
  const review = t.live.filter((s) => !snapshot.current.includes(s.key));
  const reviewFound = review.filter((s) => t.found.includes(s.key) || t.needed.includes(s.key));
  const reviewOptional = review.filter((s) => t.optional.includes(s.key));
  const nothingRead = !(intake.summary || []).length;
  const agency = intake.basics?.agency_name || "your agency";

  const editor = (s, forQuestion = false) => {
    switch (s.key) {
      case "agency_basics": {
        const b = intake.basics || {};
        const v = t.items.agency_basics.value || {};
        const saveExtra = (k, val) => update({ items: { agency_basics: clientAnswer({ niche: v.niche, core_offer: v.core_offer, [k]: val }) } });
        return (
          <div className="flex flex-col gap-4">
            <dl className="grid gap-x-4 gap-y-1 rounded-by-md border border-by-line bg-by-canvas p-3.5 text-by-body-sm sm:grid-cols-2">
              {[["Agency", b.agency_name], ["Contact", b.contact_name], ["Email", b.contact_email], ["Timezone", b.timezone], ["Currency", b.currency], ["Website", b.website]]
                .filter(([, x]) => x)
                .map(([k, x]) => (
                  <div key={k} className="flex gap-2"><dt className="text-by-muted">{k}</dt><dd className="min-w-0 truncate">{x}</dd></div>
                ))}
            </dl>
            <p className="text-by-body-sm text-by-muted">Change these on the Share step.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Niche / verticals" placeholder="Aesthetics clinics, dental" value={v.niche || ""} onChange={(e) => saveExtra("niche", e.target.value)} />
              <TextField label="Core offer" placeholder="Done-for-you lead gen" value={v.core_offer || ""} onChange={(e) => saveExtra("core_offer", e.target.value)} />
            </div>
          </div>
        );
      }
      case "client_roster":
        return (
          <ClientsEditor clients={intake.clients || {}} currency={currency} callTool={callTool} tracker={t.tracker}
            needed={forQuestion} showErrors={tried} onChange={(clients) => update({ clients })} />
        );
      case "crm_mapping":
        return <FunnelEditor value={intake.funnel || {}} onChange={(funnel) => update({ funnel })} />;
      case "scheduled_reports":
        return <ReportingEditor value={intake.reporting || {}} onChange={(reporting) => update({ reporting })} />;
      case "cadence_and_autonomy":
        return <AgentEditor value={intake.agent || {}} showErrors={tried} onChange={(agent) => update({ agent })} />;
      default:
        return (
          <ItemEditor setting={s} currency={currency} value={t.items[s.key].value}
            onChange={(value) => update({ items: { [s.key]: clientAnswer(value) } })} />
        );
    }
  };

  const finish = () => {
    setTried(true);
    if (t.needed.length) {
      const first = t.needed[0];
      setProblem(first === "top_headache" ? HEADACHE_NEEDED : first === "cadence_and_autonomy" ? MAX_CHANGE_NEEDED : "Please answer the questions above.");
      document.getElementById(`q-${first}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!consent) {
      setProblem("Tick the box to authorise Birdy, then finish.");
      document.getElementById("setup-consent")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setProblem(null);
    onFinish();
  };

  const row = (s) => {
    const item = t.items[s.key];
    const p = pillOf(s, item);
    const isOpen = open === s.key;
    const line = describe(s, item, intake);
    return (
      <li key={s.key} id={`q-${s.key}`} className="scroll-mt-6 py-3.5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-by-body font-semibold">{label(s)}</span>
              <Pill tone={p.tone} dot={false}>{p.label}</Pill>
            </div>
            {line && !isOpen && <p className="mt-0.5 text-by-body-sm text-by-muted">{line}</p>}
          </div>
          <Button kind={p.label === "Optional" ? "secondary" : "ghost"} size="sm" aria-expanded={s.key === "calling_tool" ? undefined : isOpen}
            onClick={() => (s.key === "calling_tool" ? onBack() : setOpen(isOpen ? null : s.key))}>
            {isOpen ? "Done" : p.label === "Optional" ? "Add" : "Edit"}
          </Button>
        </div>
        {isOpen && <div className="mt-4">{editor(s)}</div>}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1.5 text-by-body-sm font-semibold text-by-muted hover:text-by-text">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to integrations
      </button>

      <IntakeCard>
        <div className="flex gap-4">
          <BirdyAvatar size={40} />
          <div className="min-w-0 flex-1">
            <h1 className="font-by-display text-by-title font-bold tracking-[-0.01em]">
              {nothingRead ? `Let's set up Birdy for ${agency}` : `Here's what we picked up about ${agency}:`}
            </h1>
            {nothingRead ? (
              <p className="mt-1 text-by-body text-by-muted">
                {(intake.sources || []).length || intake.notes ? "A couple of quick questions, then you're done." : "Nothing to read yet, so we'll go through it together below."}
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-1.5">
                {intake.summary.slice(0, 5).map((b) => (
                  <li key={b} className="flex gap-2.5 text-by-body"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-by-accent" />{b}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <SourceList intake={intake} />
        <p className="mt-3 text-by-body-sm text-by-muted" aria-live="polite">{tallyLine(t)}</p>
      </IntakeCard>

      {asked.length > 0 ? (
        <h2 className="pt-2 font-by-display text-by-body-lg font-semibold">{asked.length === 1 ? "1 to answer" : `Just ${asked.length} to answer`}</h2>
      ) : (
        <p className="flex items-center gap-2 pt-2 text-by-body text-by-success">
          <CircleCheck className="size-4" aria-hidden="true" /> Nothing missing. Check the details below, then finish.
        </p>
      )}
      {asked.map((s, i) => {
        const answered = !t.needed.includes(s.key);
        return (
          <div key={s.key} id={`q-${s.key}`} className="scroll-mt-6">
            <IntakeCard number={i + 1} title={SECTION_LABELS[s.key] ? label(s) : s.question}
              aside={answered ? <Pill tone="success">Answered</Pill> : null}
              className={cn(tried && !answered && "border-by-danger/50")}>
              {editor(s, true)}
            </IntakeCard>
          </div>
        );
      })}

      {reviewFound.length + reviewOptional.length > 0 && (
        <IntakeCard>
          <h2 className="font-by-display text-by-body-lg font-semibold">Review your setup</h2>
          <ul className="divide-y divide-by-line-soft">{reviewFound.map(row)}</ul>
          {reviewOptional.length > 0 && (
            <>
              <h3 className="mt-4 text-by-caption font-semibold uppercase tracking-[0.06em] text-by-muted">Optional, add what you can</h3>
              <ul className="divide-y divide-by-line-soft">{reviewOptional.map(row)}</ul>
            </>
          )}
        </IntakeCard>
      )}

      {adding ? sources : (
        <button type="button" onClick={() => setAdding(true)}
          className="inline-flex w-fit items-center gap-2 text-by-body font-semibold text-by-accent">
          <Plus className="size-4" aria-hidden="true" /> Add another doc or link
        </button>
      )}

      <IntakeCard>
        <div id="setup-consent" className="scroll-mt-6">
          <Checkbox label="I authorise Birdy to access and manage my ad, CRM and call accounts" checked={consent}
            onCheckedChange={(v) => { setConsent(v === true); setProblem(null); }} />
        </div>
      </IntakeCard>

      {(problem || finishError) && <Notice tone="danger">{problem || finishError}</Notice>}
      <div className="flex justify-center pt-2">
        <Button kind="primary" size="lg" loading={busy} onClick={finish}>
          Finish <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

