"use client";

import { ArrowUpRight, Check, Circle } from "lucide-react";
import { BirdyAvatar, Button, Pill, cn } from "@/components/by";
import { IntakeCard } from "./intake-shell";

const FB_REQUESTS = "https://developers.facebook.com/requests/";

/** The connect checklist: what's left before Birdy goes live, and whose move it is. */
export function checklist(intake) {
  const i = intake.integrations || {};
  const done = intake.checklist || {};
  const state = (key, fallback = "todo") => (done[key] === "done" ? "done" : fallback);
  return [
    {
      key: "meta", title: "Meta tester invite", owner: "you", state: state("meta"),
      note: "We send it to your Facebook profile first. Then accept it here.",
      action: { label: "Open Facebook requests", href: FB_REQUESTS },
    },
    {
      key: "ghl", title: "GoHighLevel", owner: "birdy", state: state("ghl"),
      note: i.ghl_connection === "kickoff" ? "We'll connect it together on your kickoff call." : "Thanks for adding us. We'll take it from here.",
    },
    {
      key: "slack", title: "Slack", owner: "birdy", state: i.slack_connection ? state("slack") : "optional",
      note: i.slack_connection === "invited" ? "Thanks for the invite. We'll set up your report channel." : i.slack_connection === "kickoff" ? "We'll connect it together on your kickoff call." : "Add it any time from Settings.",
    },
    i.call_tool === "hotprospector"
      ? {
          key: "hp", title: "HotProspector", owner: i.hp_api_key_set ? "birdy" : "you",
          state: state("hp"),
          note: i.hp_api_key_set ? "Your API details are saved." : "Have your API UID and key ready for the kickoff call.",
        }
      : { key: "hp", title: "HotProspector", owner: "birdy", state: "na", note: "You're not using HotProspector." },
    intake.clients?.map_on_kickoff
      ? { key: "clients", title: "Client mapping", owner: "you", state: state("clients"), note: "Bring your client tracker to the kickoff call." }
      : { key: "clients", title: "Client mapping", owner: "birdy", state: state("clients"), note: "We'll match your clients to their ad and CRM accounts." },
  ];
}

const STATE_PILL = { todo: ["warning", "To do"], done: ["success", "Done"], optional: ["neutral", "Optional"], na: ["neutral", "N/A"] };

export function DoneStep({ intake, onEdit }) {
  const name = (intake.basics?.contact_name || "").split(" ")[0];
  const locked = intake.status === "setup_done";
  return (
    <div className="flex flex-col gap-4">
      <IntakeCard>
        <BirdyAvatar size={56} />
        <h1 className="mt-5 font-by-display text-by-title font-bold tracking-[-0.01em]">Intake received</h1>
        <p className="mt-2 text-by-body-lg">
          Thanks{name ? `, ${name}` : ""}. You&rsquo;re all set &mdash; we&rsquo;ll review everything and follow up in your group chat within one working day.
        </p>
        <p className="mt-2 text-by-body text-by-muted">Birdy isn&rsquo;t live yet. The steps below finish your setup.</p>
      </IntakeCard>

      <IntakeCard title="Connect checklist">
        <ul className="divide-y divide-by-line-soft">
          {checklist(intake).map((row) => {
            const [tone, label] = STATE_PILL[row.state];
            return (
              <li key={row.key} className="flex items-start gap-3 py-3.5">
                <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full [&_svg]:size-3.5",
                  row.state === "done" ? "bg-by-success-bg text-by-success" : "bg-by-line-soft text-by-muted")}>
                  {row.state === "done" ? <Check aria-hidden="true" /> : <Circle aria-hidden="true" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-by-body font-semibold">{row.title}</span>
                    <span className="text-by-body-sm text-by-muted">{row.owner === "you" ? "Your action" : "Birdy handles"}</span>
                  </div>
                  <p className="mt-0.5 text-by-body-sm text-by-muted">{row.note}</p>
                  {row.action && row.state !== "done" && (
                    <a href={row.action.href} target="_blank" rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-by-body-sm font-semibold text-by-accent hover:underline">
                      {row.action.label} <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
                <Pill tone={tone}>{label}</Pill>
              </li>
            );
          })}
        </ul>
      </IntakeCard>

      {!locked && (
        <div className="flex justify-center">
          <Button kind="ghost" onClick={onEdit}>Edit your answers</Button>
        </div>
      )}
    </div>
  );
}
