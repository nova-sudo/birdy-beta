"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { BirdyAvatar, cn } from "@/components/by";
import { apiRequest } from "@/lib/api";
import { linkKind } from "@/lib/intake-extract";

const POLL_MS = 1500;
const GIVE_UP_MS = 110_000;
const LINE_MS = 2200;

/** The lines the reading card works through, from what the agency shared. */
export function readingLines(intake) {
  const lines = [];
  if ((intake.notes || "").trim()) lines.push("Listening to your notes");
  for (const s of intake.sources || []) {
    if (s.kind === "link") lines.push(`Noting ${s.label || `your ${linkKind(s.url)}`}`);
    else if (s.section === "docs") lines.push(`Reading ${s.name}`);
  }
  if ((intake.basics?.website || "").trim()) lines.push("Opening your website");
  lines.push("Matching it to Birdy's setup");
  return lines;
}

/**
 * "Reading what you shared": starts the AI reading, polls it, and calls onDone(ok) when it ends.
 * The lines tick over on a timer; the last stays busy until the reading really finishes.
 */
export function ReadingStep({ intake, onDone }) {
  const lines = useMemo(() => readingLines(intake), [intake]);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setShown((n) => Math.min(n + 1, lines.length - 1)), LINE_MS);
    return () => clearInterval(t);
  }, [lines.length]);

  useEffect(() => {
    let live = true;
    const started = Date.now();
    (async () => {
      try {
        const res = await apiRequest("/api/intake/analyse", { method: "POST" });
        // Read enough times already: what was found before stays, and the team picks up the rest.
        if (res.status === 429) return live && onDone("skip");
        if (!res.ok) throw new Error("start");
        while (live && Date.now() - started < GIVE_UP_MS) {
          await new Promise((r) => setTimeout(r, POLL_MS));
          const s = await apiRequest("/api/intake/analyse/status");
          const { status } = s.ok ? await s.json() : { status: "running" };
          if (status === "done") return live && onDone(true);
          if (status === "failed") return live && onDone(false);
        }
        if (live) onDone(false);
      } catch {
        if (live) onDone(false);
      }
    })();
    return () => { live = false; };
    // Start once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto mt-6 max-w-[480px] rounded-[24px] border border-by-line bg-by-surface p-8 shadow-by-card" aria-live="polite">
      <BirdyAvatar size={56} />
      <h1 className="mt-5 font-by-display text-by-title font-semibold">Reading what you shared</h1>
      <p className="mt-1 text-by-body text-by-muted">This usually takes under a minute.</p>
      <ol className="mt-6 flex flex-col gap-3">
        {lines.map((line, i) => {
          const done = i < shown;
          const now = i === shown;
          return (
            <li key={`${line}-${i}`} className={cn("flex items-center gap-3 text-by-body transition-opacity duration-300", i > shown && "opacity-40")}>
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full [&_svg]:size-3.5",
                done ? "bg-by-success-bg text-by-success" : now ? "bg-by-accent-soft text-by-accent" : "bg-by-line-soft text-by-muted")}>
                {done ? <Check aria-hidden="true" /> : now ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              </span>
              <span className="min-w-0 truncate">{line}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
