"use client";

import { useState } from "react";
import { ArrowRight, ChevronDown, Eye, EyeOff, Megaphone, MessageSquare, Phone, Workflow } from "lucide-react";
import { Button, Checkbox, Notice, TextField, cn } from "@/components/by";
import { apiRequest } from "@/lib/api";
import { ChipToggles, ChoicePills, CopyEmail, GroupLabel, Issue } from "./choices";
import { IconTile, IntakeCard, StepHeading } from "./intake-shell";

const CALL_TOOLS = [
  { value: "hotprospector", label: "HotProspector" },
  { value: "ghl_calls", label: "GHL calls" },
  { value: "none", label: "None" },
];
const OTHER_TOOLS = ["Calendly", "Hyros", "Stripe", "Google Sheets", "Aircall"];

/** What's missing on the Integrations step, in the design's words. `keyTyped` is the unsaved HP key. */
export function integrationIssues(i, keyTyped = "") {
  const out = [];
  const add = (field, message) => out.push({ field, message });
  if (!i.meta_profile?.trim()) add("meta_profile", "Add your Facebook profile link or User ID.");
  if (!i.meta_has_client_admin_access) add("meta_has_client_admin_access", "Tick to confirm this profile has admin access to your clients' ad accounts.");
  if (!i.ghl_agency?.trim()) add("ghl_agency", "Add your GHL agency name or ID.");
  if (!i.ghl_connection) add("ghl_connection", "Choose how you'll connect GoHighLevel.");
  if (!i.call_tool) add("call_tool", "Choose your call centre tool, or None.");
  if (i.call_tool === "hotprospector" && i.hp_credentials !== "kickoff") {
    if (!i.hp_api_uid?.trim()) add("hp_api_uid", "Add your HotProspector API UID.");
    if (!keyTyped.trim() && !i.hp_api_key_set) add("hp_api_key", "Add your HotProspector API key.");
  }
  return out;
}

export function IntegrationsStep({ intake, update, flush, onContinue, busy }) {
  const i = intake.integrations || {};
  const set = (patch) => update({ integrations: patch });
  const [issues, setIssues] = useState([]);
  const [error, setError] = useState(null);
  const [howTo, setHowTo] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(Boolean(i.slack_workspace_url || i.slack_report_channel || i.slack_connection || i.other_tools?.length || i.other_tool));
  const [key, setKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const issue = (f) => issues.find((x) => x.field === f)?.message;
  const change = (patch) => {
    set(patch);
    setError(null);
    setIssues((list) => list.filter((x) => !(x.field in patch)));
  };
  const hpNow = i.call_tool === "hotprospector" && i.hp_credentials !== "kickoff";
  const keySaved = i.hp_api_key_set && !replacing;

  const next = async () => {
    const found = integrationIssues(i, keySaved ? "" : key);
    if (found.length) {
      setIssues(found);
      setError(found.length === 1 ? found[0].message : "A few details are missing. Check the highlighted fields.");
      document.getElementById(`integration-${found[0].field}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSaving(true);
    try {
      // The key goes to the encrypted HotProspector connection, never onto the intake.
      if (hpNow && key.trim()) {
        const res = await apiRequest("/api/hotprospector/connect", {
          method: "POST",
          body: JSON.stringify({ api_uid: i.hp_api_uid.trim(), api_key: key.trim() }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          setIssues([{ field: "hp_api_key", message: typeof body.detail === "string" ? body.detail : "Those HotProspector details didn't work. Check them and try again." }]);
          return;
        }
        set({ hp_api_key_set: true, hp_api_key_last4: key.trim().slice(-4) });
        setKey("");
        setReplacing(false);
      }
      await flush();
      onContinue();
    } catch {
      setError("We couldn't save just now. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <StepHeading title="Connect your tools">No logins needed. Give us the details and we&rsquo;ll connect everything on our side.</StepHeading>
      <div className="flex flex-col gap-4">
        <IntakeCard icon={<IconTile tone="blue"><Megaphone aria-hidden="true" /></IconTile>} title="Meta">
          <div className="flex flex-col gap-4">
            <div id="integration-meta_profile">
              <TextField label="Facebook profile link or User ID" value={i.meta_profile || ""} onChange={(e) => change({ meta_profile: e.target.value })}
                help="We use this to send your Meta tester invite." error={issue("meta_profile")} />
              <button type="button" aria-expanded={howTo} onClick={() => setHowTo(!howTo)}
                className="mt-2 inline-flex items-center gap-1 text-by-body-sm font-semibold text-by-accent">
                How to find your ID <ChevronDown className={cn("size-3.5 transition-transform", howTo && "rotate-180")} aria-hidden="true" />
              </button>
              {howTo && (
                <p className="mt-1.5 text-by-body-sm text-by-muted">
                  Open your Facebook profile and copy the link from the address bar (facebook.com/yourname or profile.php?id=…). Or find your numeric ID under Settings → Accounts Centre.
                </p>
              )}
            </div>
            <TextField label="Email on that Facebook account (optional)" type="email" inputMode="email" value={i.meta_email || ""} onChange={(e) => change({ meta_email: e.target.value })} />
            <div id="integration-meta_has_client_admin_access">
              <Checkbox label="This profile has admin access to my clients' ad accounts" checked={Boolean(i.meta_has_client_admin_access)}
                onCheckedChange={(v) => change({ meta_has_client_admin_access: v === true })} />
              <Issue>{issue("meta_has_client_admin_access")}</Issue>
            </div>
          </div>
        </IntakeCard>

        <IntakeCard icon={<IconTile tone="accent"><Workflow aria-hidden="true" /></IconTile>} title="GoHighLevel">
          <div className="flex flex-col gap-4">
            <div id="integration-ghl_agency">
              <TextField label="GHL agency name or ID" value={i.ghl_agency || ""} onChange={(e) => change({ ghl_agency: e.target.value })} error={issue("ghl_agency")} />
            </div>
            <div id="integration-ghl_connection">
              <GroupLabel>Connection</GroupLabel>
              <ChoicePills label="Connection" invalid={Boolean(issue("ghl_connection"))} value={i.ghl_connection}
                options={[{ value: "admin_added", label: "Invite sent" }, { value: "kickoff", label: "Set up on kickoff" }]}
                onChange={(v) => change({ ghl_connection: v })} />
              {i.ghl_connection === "admin_added" && <CopyEmail line="In your GHL agency view, go to Settings → Team, add this email and set the role to Agency Admin." />}
              {i.ghl_connection === "kickoff" && <p className="mt-2 text-by-body-sm text-by-muted">We&rsquo;ll connect it together on your kickoff call.</p>}
              <Issue>{issue("ghl_connection")}</Issue>
            </div>
            <TextField label="Rough number of sub-accounts (optional)" inputMode="numeric" value={i.ghl_sub_accounts ?? ""}
              onChange={(e) => change({ ghl_sub_accounts: e.target.value.replace(/[^\d]/g, "") })} className="sm:max-w-[240px]" />
          </div>
        </IntakeCard>

        <IntakeCard icon={<IconTile tone="green"><Phone aria-hidden="true" /></IconTile>} title="Call centre">
          <div className="flex flex-col gap-4">
            <div id="integration-call_tool">
              <GroupLabel>Call centre tool</GroupLabel>
              <ChoicePills label="Call centre tool" options={CALL_TOOLS} value={i.call_tool} invalid={Boolean(issue("call_tool"))}
                onChange={(v) => change({ call_tool: v })} />
              <Issue>{issue("call_tool")}</Issue>
            </div>
            {i.call_tool === "hotprospector" && (
              <div>
                <GroupLabel>HotProspector API details</GroupLabel>
                <ChoicePills label="HotProspector API details" value={i.hp_credentials === "kickoff" ? "kickoff" : "now"}
                  options={[{ value: "now", label: "Add API details now" }, { value: "kickoff", label: "We'll share this on the kickoff call" }]}
                  onChange={(v) => change({ hp_credentials: v })} />
              </div>
            )}
            {hpNow && (
              <div className="flex flex-col gap-4 rounded-by-md border border-by-line bg-by-canvas p-4">
                <div id="integration-hp_api_uid">
                  <TextField label="API UID" autoComplete="off" value={i.hp_api_uid || ""} onChange={(e) => change({ hp_api_uid: e.target.value })} error={issue("hp_api_uid")} />
                </div>
                <div id="integration-hp_api_key">
                  {keySaved ? (
                    <div>
                      <GroupLabel>API Key</GroupLabel>
                      <div className="flex items-center justify-between rounded-by-md border border-by-line bg-by-surface px-3 py-2.5">
                        <span className="text-by-body">Saved key ending ••{i.hp_api_key_last4 || ""}</span>
                        <button type="button" className="text-by-body-sm font-semibold text-by-accent" onClick={() => setReplacing(true)}>Replace</button>
                      </div>
                    </div>
                  ) : (
                    <TextField label="API Key" type={showKey ? "text" : "password"} autoComplete="off" value={key}
                      onChange={(e) => { setKey(e.target.value); setIssues((l) => l.filter((x) => x.field !== "hp_api_key")); }}
                      error={issue("hp_api_key")}
                      trailing={
                        <button type="button" aria-label={showKey ? "Hide API key" : "Show API key"} onClick={() => setShowKey(!showKey)} className="text-by-muted hover:text-by-text">
                          {showKey ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                        </button>
                      } />
                  )}
                </div>
                <p className="text-by-body-sm text-by-muted">Stored privately for our setup team. Birdy never posts or logs in as you.</p>
              </div>
            )}
          </div>
        </IntakeCard>

        <IntakeCard>
          <button type="button" aria-expanded={extrasOpen} onClick={() => setExtrasOpen(!extrasOpen)}
            className="flex w-full items-center justify-between text-left text-by-body-lg font-semibold">
            Optional integrations (Slack &amp; other tools)
            <ChevronDown className={cn("size-4.5 text-by-muted transition-transform", extrasOpen && "rotate-180")} aria-hidden="true" />
          </button>
          {extrasOpen && (
            <div className="mt-5 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <IconTile tone="teal"><MessageSquare aria-hidden="true" /></IconTile>
                <h3 className="text-by-body-lg font-semibold">Slack</h3>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="Workspace URL (optional)" inputMode="url" placeholder="youragency.slack.com" value={i.slack_workspace_url || ""} onChange={(e) => change({ slack_workspace_url: e.target.value })} />
                <TextField label="Report channel name (optional)" placeholder="#birdy-ai-suggestions" value={i.slack_report_channel || ""} onChange={(e) => change({ slack_report_channel: e.target.value })} />
              </div>
              <div>
                <GroupLabel>Connection</GroupLabel>
                <ChoicePills label="Slack connection" value={i.slack_connection}
                  options={[{ value: "invited", label: "Invite sent" }, { value: "kickoff", label: "Set up on kickoff" }]}
                  onChange={(v) => change({ slack_connection: v })} />
                {i.slack_connection === "invited" && <CopyEmail line="Invite this email to your Slack workspace." />}
                {i.slack_connection === "kickoff" && <p className="mt-2 text-by-body-sm text-by-muted">We&rsquo;ll connect it together on your kickoff call.</p>}
              </div>
              <div className="border-t border-by-line pt-4">
                <GroupLabel optional hint="Helps us see what else is in your stack.">Other tools</GroupLabel>
                <ChipToggles label="Other tools" options={OTHER_TOOLS} value={i.other_tools || []} onChange={(v) => change({ other_tools: v })} />
              </div>
              <TextField label="Other (optional)" value={i.other_tool || ""} onChange={(e) => change({ other_tool: e.target.value })} />
            </div>
          )}
        </IntakeCard>

        {error && <Notice tone="danger">{error}</Notice>}
        <div className="flex justify-center pt-2">
          <Button kind="primary" size="lg" loading={busy || saving} onClick={next}>
            Continue <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </>
  );
}
