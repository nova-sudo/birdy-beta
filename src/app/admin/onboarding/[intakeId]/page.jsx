"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, FileText, Loader2, RefreshCw, UserRoundCog, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { confirm } from "@/components/ds";
import { IntakeStatusBadge } from "@/components/admin/IntakeStatusBadge";
import { checklist } from "@/components/intake/done-step";
import { apiRequest } from "@/lib/api";
import { markIntakeSetupDone, rerunIntakeReading, setIntakeChecklist, signInAs, useIntake } from "@/lib/admin-api";
import { SECTION_LABELS, describe, fetchIntakeSchema, itemsView, pillOf } from "@/lib/intake-confirm";

const CALL = { hotprospector: "HotProspector", ghl_calls: "GHL calls", none: "None" };
const GHL = { admin_added: "Invite sent", kickoff: "Set up on kickoff" };
const SLACK = { invited: "Invite sent", kickoff: "Set up on kickoff" };

function Section({ title, children, aside }) {
  return (
    <section className="rounded-xl border border-pd-border bg-pd-surface p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold uppercase tracking-[.04em] text-pd-faint">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Facts({ rows }) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== null && v !== "");
  if (!shown.length) return <p className="text-sm text-pd-subtle">Nothing given.</p>;
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {shown.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-pd-subtle">{k}</dt>
          <dd className="break-words text-pd-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

async function download(intakeId, src, kind) {
  const res = await apiRequest(`/api/admin/intakes/${encodeURIComponent(intakeId)}/sources/${encodeURIComponent(src.id)}/${kind}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || "Couldn't download that");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = kind === "file" ? src.name : `${src.name}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function AdminIntakePage({ params }) {
  const { intakeId } = use(params);
  const { data: intake, isLoading, error, mutate } = useIntake(intakeId);
  const [schema, setSchema] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => { fetchIntakeSchema().then(setSchema).catch(() => {}); }, []);

  if (isLoading) return <div className="flex flex-col gap-4"><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  if (error || !intake) return <p className="text-sm text-pd-subtle">{error?.status === 404 ? "No such intake." : "Couldn't load this intake."}</p>;

  const b = intake.basics || {};
  const i = intake.integrations || {};
  const locked = intake.status === "setup_done";
  const run = async (name, fn, done) => {
    setBusy(name);
    try {
      const out = await fn();
      if (out && typeof out === "object" && out.user_id) mutate(out, false);
      else await mutate();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(e.message || "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  const setupDone = async () => {
    const sure = await confirm({
      title: `Mark ${b.agency_name || "this agency"} as set up?`,
      description: "Their answers become read-only, and their next login goes to the plan step (checkout), then the app.",
      confirmLabel: "Setup done",
    });
    if (sure) run("done", () => markIntakeSetupDone(intakeId), "Marked as set up");
  };

  const items = schema ? itemsView(intake, schema.settings) : null;

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/onboarding" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-pd-subtle hover:text-pd-ink">
        <ArrowLeft className="h-4 w-4" /> Onboarding
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="truncate font-pd-display text-xl font-bold text-pd-ink">{b.agency_name || "Unnamed agency"}</h2>
            <IntakeStatusBadge status={intake.status} />
          </div>
          <p className="text-sm text-pd-subtle">{[b.contact_name, intake.owner?.email].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={!intake.owner?.email || busy}
            onClick={() => run("as", () => signInAs(intake.owner.email, "/welcome"))}>
            <UserRoundCog className="h-4 w-4" /> Sign in as
          </Button>
          <Button variant="outline" size="sm" disabled={locked || Boolean(busy)} onClick={() => run("read", () => rerunIntakeReading(intakeId), "Reading again. Refresh in a minute.")}>
            {busy === "read" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Re-run reading
          </Button>
          <Button size="sm" disabled={locked || intake.status === "draft" || Boolean(busy)} onClick={setupDone}>
            <CheckCircle2 className="h-4 w-4" /> Setup done
          </Button>
        </div>
      </div>

      <Section title="Connect checklist">
        <ul className="divide-y divide-pd-row-border">
          {checklist(intake).map((row) => (
            <li key={row.key} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-pd-ink">{row.title} <span className="font-normal text-pd-subtle">· {row.owner === "you" ? "Agency's action" : "Birdy handles"}</span></div>
                <div className="text-xs text-pd-subtle">{row.note}</div>
              </div>
              {row.state === "na" || row.state === "optional" ? (
                <span className="text-xs text-pd-faint">{row.state === "na" ? "N/A" : "Optional"}</span>
              ) : (
                <Button variant={row.state === "done" ? "ghost" : "outline"} size="xs" disabled={locked || Boolean(busy)}
                  className={row.state === "done" ? "text-pd-success" : undefined}
                  aria-label={row.state === "done" ? `${row.title} done. Mark as to do` : `Mark ${row.title} done`}
                  onClick={() => run(`ck-${row.key}`, () => setIntakeChecklist(intakeId, { [row.key]: row.state === "done" ? "todo" : "done" }))}>
                  {row.state === "done" ? <><CheckCircle2 className="h-3.5 w-3.5" /> Done</> : "Mark done"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Agency">
          <Facts rows={[["Agency", b.agency_name], ["Contact", b.contact_name], ["Email", b.contact_email], ["Timezone", b.timezone],
            ["Currency", b.currency], ["Website", b.website], ["Phone / WhatsApp", b.phone]]} />
        </Section>
        <Section title="Integrations">
          <Facts rows={[
            ["Facebook profile / ID", i.meta_profile], ["Facebook email", i.meta_email],
            ["Admin on client ad accounts", i.meta_has_client_admin_access ? "Yes" : undefined],
            ["GHL agency", i.ghl_agency], ["GHL connection", GHL[i.ghl_connection]], ["GHL sub-accounts", i.ghl_sub_accounts],
            ["Call centre", CALL[i.call_tool]],
            ["HotProspector", i.call_tool === "hotprospector" ? (intake.hp_connected ? `Connected (UID ${i.hp_api_uid || "?"})` : i.hp_credentials === "kickoff" ? "On the kickoff call" : "Not connected") : undefined],
            ["Slack workspace", i.slack_workspace_url], ["Report channel", i.slack_report_channel], ["Slack connection", SLACK[i.slack_connection]],
            ["Other tools", [...(i.other_tools || []), i.other_tool].filter(Boolean).join(", ")],
          ]} />
        </Section>
      </div>

      <Section title="What the reading picked up" aside={<span className="text-xs text-pd-faint">{intake.analysis?.status ? `Reading: ${intake.analysis.status}` : ""}</span>}>
        {(intake.summary || []).length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-pd-body">{intake.summary.map((s) => <li key={s}>{s}</li>)}</ul>
        ) : <p className="text-sm text-pd-subtle">No summary yet.</p>}
      </Section>

      <Section title="Files and links">
        {(intake.sources || []).length === 0 ? <p className="text-sm text-pd-subtle">Nothing shared.</p> : (
          <ul className="divide-y divide-pd-row-border">
            {intake.sources.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-pd-ink">{s.kind === "link" ? s.label || s.url : s.name}</div>
                  <div className="truncate text-xs text-pd-subtle">
                    {s.kind === "link" ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{s.url}</a>
                      : [s.section === "creative" ? "Creative" : "Doc", s.stored ? "stored" : "not stored", s.text_chars ? `${s.text_chars.toLocaleString()} characters read` : null, s.note].filter(Boolean).join(" · ")}
                  </div>
                </div>
                {s.kind === "file" && (
                  <div className="flex gap-1.5">
                    {s.text_chars > 0 && (
                      <Button variant="outline" size="xs" onClick={() => download(intakeId, s, "text").catch((e) => toast.error(e.message))}>
                        <FileText className="h-3.5 w-3.5" /> Text
                      </Button>
                    )}
                    {s.stored && (
                      <Button variant="outline" size="xs" onClick={() => download(intakeId, s, "file").catch((e) => toast.error(e.message))}>
                        <Download className="h-3.5 w-3.5" /> File
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {(intake.notes || "").trim() && (
          <div className="mt-4">
            <div className="mb-1 text-xs font-semibold text-pd-subtle">Talk or type</div>
            <p className="whitespace-pre-wrap rounded-lg bg-pd-table-head p-3 text-sm text-pd-body">{intake.notes}</p>
          </div>
        )}
      </Section>

      <Section title="Settings">
        {!items ? <Skeleton className="h-40" /> : (
          <ul className="divide-y divide-pd-row-border">
            {schema.settings.map((s) => {
              const item = items[s.key];
              const p = pillOf(s, item);
              const line = describe(s, item, intake);
              return (
                <li key={s.key} className="grid gap-1 py-2.5 sm:grid-cols-[220px_1fr_auto] sm:items-start sm:gap-4">
                  <div className="text-sm font-semibold text-pd-ink">{s.num}. {SECTION_LABELS[s.key] || s.label}</div>
                  <div className="text-sm text-pd-body">{line || <span className="text-pd-faint">—</span>}
                    {item.source?.length > 0 && <span className="ml-1.5 text-xs text-pd-faint">from {item.source.join(", ")}</span>}
                  </div>
                  <span className="text-xs font-semibold text-pd-subtle">{p.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="Clients">
        {intake.clients?.map_on_kickoff && <p className="mb-2 text-sm text-pd-body">The agency will map clients on the kickoff call.</p>}
        {(intake.clients?.rows || []).filter((r) => r.name).length === 0 ? <p className="text-sm text-pd-subtle">No client rows.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-xs text-pd-faint">{["Client", "GHL sub-account", "Meta ad account", "Budget", "Status", "Call tool", "Targets"].map((h) => <th key={h} className="py-1.5 pr-4 font-semibold">{h}</th>)}</tr></thead>
              <tbody>
                {intake.clients.rows.filter((r) => r.name).map((r) => (
                  <tr key={r.id} className="border-t border-pd-row-border align-top">
                    <td className="py-1.5 pr-4 font-semibold text-pd-ink">{r.name}{r.from_ai && <span className="ml-1 text-xs font-normal text-pd-faint">(from docs)</span>}</td>
                    <td className="py-1.5 pr-4">{r.ghl_sub_account || "—"}</td>
                    <td className="py-1.5 pr-4">{r.meta_ad_account || "—"}</td>
                    <td className="py-1.5 pr-4 tabular-nums">{r.monthly_ad_budget ?? "—"} {r.currency || ""}</td>
                    <td className="py-1.5 pr-4">{r.status || "active"}</td>
                    <td className="py-1.5 pr-4">{r.call_tool || "—"}</td>
                    <td className="py-1.5 pr-4 text-xs">{Object.entries(r.targets || {}).filter(([, v]) => v != null).map(([k, v]) => `${k}: ${v}`).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <p className="text-xs text-pd-faint">
        Finish filled: {Object.entries(intake.applied || {}).filter(([k]) => k !== "at").map(([k, v]) => `${k.replace("_", " ")} ${v ? "✓" : "✗"}`).join(" · ") || "not yet"}
      </p>
    </div>
  );
}
