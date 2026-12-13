"use client";

import { Check } from "lucide-react";
import { BirdyAvatar, cn } from "@/components/by";
import { INTAKE_STEPS } from "@/lib/intake";

/** The bar across the top: Birdy's mark and name. */
export function IntakeTopBar() {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-by-line bg-by-surface px-6">
      <BirdyAvatar size={32} />
      <span className="font-by-display text-by-body-lg font-semibold text-by-text">Birdy</span>
    </header>
  );
}

/**
 * The intake's page: the top bar, the step's content in a centred column, and "Set up Birdy"
 * on the right listing the four steps. On a phone the rail becomes a short progress line above
 * the content.
 *
 * @param {string} props.step the current step id
 * @param {Record<string,string>} [props.hints] a hint to show under a step instead of its default, e.g. "2 left to answer"
 */
export function IntakeShell({ step, hints = {}, children }) {
  const index = Math.max(0, INTAKE_STEPS.findIndex((s) => s.id === step));
  const finished = step === "done";
  const pct = finished ? 100 : Math.round(((index + 0.5) / INTAKE_STEPS.length) * 100);
  return (
    <div className="flex min-h-svh flex-col bg-by-canvas font-by-body text-by-text">
      <IntakeTopBar />
      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1 px-4 pb-16 pt-8 sm:px-8 sm:pt-10">
          <div className="mx-auto w-full max-w-[632px]">
            <MobileProgress index={index} pct={pct} />
            {children}
          </div>
        </main>
        <aside aria-label="Set up Birdy" className="hidden w-[280px] shrink-0 border-l border-by-line bg-by-surface lg:block">
          <div className="sticky top-0 px-6 py-10">
          <h2 className="font-by-display text-by-body font-semibold">Set up Birdy</h2>
          <p className="mt-1 text-by-body-sm text-by-muted">We only ask what&rsquo;s missing.</p>
          <div className="mt-4 h-1 rounded-full bg-by-line-soft" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div className="h-1 rounded-full bg-by-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <ol className="mt-4">
            {INTAKE_STEPS.map((s, i) => {
              const done = finished || i < index;
              const now = !finished && i === index;
              return (
                <li key={s.id} aria-current={now ? "step" : undefined} className="flex gap-3 border-t border-by-line-soft py-4">
                  <StepMark done={done} now={now} />
                  <div className="min-w-0">
                    <div className={cn("text-by-body font-semibold", now ? "text-by-accent" : "text-by-text")}>{s.label}</div>
                    <div className="text-by-body-sm text-by-muted">{done ? s.done : hints[s.id] || s.hint}</div>
                  </div>
                </li>
              );
            })}
          </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}

function StepMark({ done, now }) {
  if (done) return <Check aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-by-success" strokeWidth={2.5} />;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full border-[1.5px]",
        now ? "border-by-accent" : "border-by-line-strong",
      )}
    >
      {now && <span className="size-2 rounded-full bg-by-accent" />}
    </span>
  );
}

function MobileProgress({ index, pct }) {
  const s = INTAKE_STEPS[index];
  return (
    <div className="mb-6 lg:hidden">
      <div className="flex justify-between text-by-body-sm">
        <span className="font-semibold">{s.label}</span>
        <span className="text-by-muted">Step {index + 1} of {INTAKE_STEPS.length}</span>
      </div>
      <div className="mt-2 h-1 rounded-full bg-by-line-soft">
        <div className="h-1 rounded-full bg-by-accent" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** A white section card with an optional number badge and title, as on every intake step. */
export function IntakeCard({ number, icon, title, aside, className, children }) {
  return (
    <section className={cn("rounded-[22px] border border-by-line bg-by-surface p-5 shadow-by-card sm:p-6", className)}>
      {(title || number || icon) && (
        <div className="mb-4 flex items-center gap-3">
          {number != null && (
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-by-accent-soft text-by-body-sm font-semibold text-by-accent">{number}</span>
          )}
          {icon}
          <h2 className="min-w-0 flex-1 text-by-body-lg font-semibold">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** A coloured square holding a step card's icon (Meta, GoHighLevel, Call centre, Slack). */
export function IconTile({ tone = "accent", children }) {
  const tones = {
    accent: "bg-by-accent-soft text-by-accent",
    blue: "bg-by-buyer-bg text-by-buyer",
    green: "bg-by-success-bg text-by-success",
    teal: "bg-by-clients-bg text-by-clients",
  };
  return <span className={cn("grid size-9 shrink-0 place-items-center rounded-by-md [&_svg]:size-4.5", tones[tone])}>{children}</span>;
}

/** The quiet "Optional" chip beside a label. */
export function OptionalTag() {
  return <span className="rounded-by-sm bg-by-sunken px-1.5 py-0.5 text-by-caption font-medium text-by-muted">Optional</span>;
}

/** The page heading on each step. */
export function StepHeading({ title, children }) {
  return (
    <div className="mb-5">
      <h1 className="font-by-display text-by-title font-bold tracking-[-0.01em]">{title}</h1>
      {children && <p className="mt-1 text-by-body text-by-muted">{children}</p>}
    </div>
  );
}
