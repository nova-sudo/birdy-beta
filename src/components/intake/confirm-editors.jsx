"use client";

import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Button, Checkbox, Disclosure, NativeSelectField, Switch, TextArea, TextField } from "@/components/by";
import { INTAKE_CURRENCIES } from "@/lib/intake";
import { AUTO_APPLY, AUTONOMY, REPORT_PARTS, TARGETS, WEEKDAYS, blankClient, callToolLabel, onDefaults, symbolOf } from "@/lib/intake-confirm";
import { ChipToggles, ChoicePills, GroupLabel, Issue } from "./choices";
import { OptionalTag } from "./intake-shell";

const toNumber = (raw) => {
  const t = String(raw).replace(/[^\d.-]/g, "");
  if (t === "" || t === "-" || t === ".") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** A number input that keeps what's typed and reports a number (or null). */
export function NumberField({ label, value, onChange, prefix, suffix, help, error, className }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  return (
    <TextField
      label={label}
      inputMode="decimal"
      value={text}
      help={help}
      error={error}
      className={className}
      leading={prefix ? <span className="text-by-body-sm text-by-muted">{prefix}</span> : undefined}
      trailing={suffix ? <span className="text-by-body-sm text-by-muted">{suffix}</span> : undefined}
      onChange={(e) => {
        setText(e.target.value);
        onChange(toNumber(e.target.value));
      }}
    />
  );
}

function RowsField({ field, value = [], onChange }) {
  const rows = value.length ? value : [{}];
  const setRow = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div>
      <GroupLabel>{field.label}</GroupLabel>
      <div className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="grid min-w-0 flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${field.columns.length}, minmax(0, 1fr))` }}>
              {field.columns.map((c) =>
                c.options ? (
                  <NativeSelectField key={c.key} aria-label={c.label} value={r[c.key] || ""} onChange={(e) => setRow(i, { [c.key]: e.target.value })}
                    options={[{ value: "", label: c.label }, ...c.options.map((o) => ({ value: o, label: o }))]} />
                ) : (
                  <TextField key={c.key} aria-label={c.label} placeholder={c.label} value={r[c.key] || ""} onChange={(e) => setRow(i, { [c.key]: e.target.value })} />
                ),
              )}
            </div>
            <Button kind="ghost" size="sm" iconOnly aria-label={`Remove row ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
              <X aria-hidden="true" />
            </Button>
          </div>
        ))}
      </div>
      <Button kind="ghost" size="sm" className="mt-2" onClick={() => onChange([...rows, {}])}>
        <Plus aria-hidden="true" /> Add row
      </Button>
    </div>
  );
}

/** Any of the 20 settings, by its fields. */
export function ItemEditor({ setting, value = {}, onChange, currency }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  const sym = symbolOf(currency);
  if (setting.defaults) {
    const useDefaults = onDefaults(setting, value);
    const numbers = setting.fields.filter((f) => f.type === "number");
    return (
      <div className="flex flex-col gap-4">
        <Switch label="Use Birdy defaults" checked={useDefaults}
          onCheckedChange={(on) => onChange(on ? { use_birdy_defaults: true } : { ...setting.defaults, ...value, use_birdy_defaults: false })} />
        {useDefaults ? (
          <p className="text-by-body-sm text-by-muted">{numbers.map((f) => `${f.label}: ${setting.defaults[f.key]}`).join(" · ")}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            {numbers.map((f) => (
              <NumberField key={f.key} label={f.label} value={value[f.key] ?? setting.defaults[f.key]} onChange={(n) => set(f.key, n)} />
            ))}
          </div>
        )}
      </div>
    );
  }
  const visible = setting.fields.filter((f) => !f.show_if || value[f.show_if.field] === f.show_if.equals);
  return (
    <div className="flex flex-col gap-4">
      {visible.map((f) => {
        switch (f.type) {
          case "number": {
            const isMoney = f.money && !(setting.key === "performance_zones" && value.north_star === "ROAS");
            return <NumberField key={f.key} label={f.label} value={value[f.key]} prefix={isMoney ? sym : undefined} onChange={(n) => set(f.key, n)} className="sm:max-w-[260px]" />;
          }
          case "toggle":
            return <Switch key={f.key} label={f.label} checked={value[f.key] === true} onCheckedChange={(on) => set(f.key, on)} />;
          case "segmented":
            return (
              <div key={f.key}>
                <GroupLabel>{f.label}</GroupLabel>
                <ChoicePills label={f.label} options={f.options} value={value[f.key]} onChange={(v) => set(f.key, v)} />
              </div>
            );
          case "chips":
            return (
              <div key={f.key}>
                <GroupLabel>{f.label}</GroupLabel>
                <ChipToggles label={f.label} options={f.options} value={value[f.key] || []} onChange={(v) => set(f.key, v)} />
                {f.other && (
                  <TextField label="Other (optional)" placeholder="Something else" className="mt-3" value={value.other || ""} onChange={(e) => set("other", e.target.value)} />
                )}
              </div>
            );
          case "rows":
            return <RowsField key={f.key} field={f} value={value[f.key]} onChange={(v) => set(f.key, v)} />;
          default:
            return <TextField key={f.key} label={f.label} type={f.type === "email" ? "email" : "text"} inputMode={f.type === "url" ? "url" : undefined}
              value={value[f.key] || ""} onChange={(e) => set(f.key, e.target.value)} />;
        }
      })}
    </div>
  );
}

const complete = (r) => Boolean(r.name?.trim() && r.ghl_sub_account?.trim() && r.meta_ad_account?.trim());

/** Clients: one card per client, the kickoff opt-out, Add client. */
export function ClientsEditor({ clients, onChange, currency, callTool, tracker, needed, showErrors }) {
  const rows = clients.rows?.length ? clients.rows : [blankClient(currency, callToolLabel(callTool))];
  const [editTargets, setEditTargets] = useState({});
  const setRow = (id, patch) => onChange({ ...clients, rows: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const anyComplete = rows.some(complete);
  const kickoff = !tracker && (
    <Checkbox label="We'll map clients from our tracker on the kickoff call" checked={Boolean(clients.map_on_kickoff)}
      onCheckedChange={(v) => onChange({ ...clients, rows, map_on_kickoff: v === true })} />
  );
  const callOptions = [...new Set([callToolLabel(callTool), "Hot Prospector", "GoHighLevel calling", "No calling"])].filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      {tracker ? (
        <p className="text-by-body-sm text-by-success">Client tracker uploaded. Add or edit clients here if you like.</p>
      ) : rows.some((r) => r.from_ai) ? (
        <p className="text-by-body-sm text-by-muted">We pulled these from your notes. Check and edit.</p>
      ) : null}
      {rows.map((r, i) => {
        const sym = symbolOf(r.currency || currency);
        const req = !tracker && !clients.map_on_kickoff;
        const err = (v) => (showErrors && req && !anyComplete && !v?.trim() ? "Required" : undefined);
        const sharedTargets = i > 0 && clients.default_targets_for_all && !editTargets[r.id];
        return (
          <div key={r.id} className="rounded-by-lg border border-by-line bg-by-canvas p-4">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-by-body font-semibold">Client {i + 1}</h4>
              <Button kind="ghost" size="sm" onClick={() => onChange({ ...clients, rows: rows.length === 1 ? [blankClient(currency, callToolLabel(callTool))] : rows.filter((x) => x.id !== r.id) })}>
                <Trash2 aria-hidden="true" /> Remove
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Client name" value={r.name} error={err(r.name)} onChange={(e) => setRow(r.id, { name: e.target.value, from_ai: false })} />
              <TextField label="GHL sub-account" value={r.ghl_sub_account || ""} error={err(r.ghl_sub_account)} onChange={(e) => setRow(r.id, { ghl_sub_account: e.target.value })} />
              <TextField label="Meta ad account name or ID" value={r.meta_ad_account || ""} error={err(r.meta_ad_account)} onChange={(e) => setRow(r.id, { meta_ad_account: e.target.value })} />
              <NumberField label="Monthly ad budget (optional)" prefix={sym} value={r.monthly_ad_budget} onChange={(n) => setRow(r.id, { monthly_ad_budget: n })} />
            </div>
            <Disclosure className="mt-3" label={<span className="flex items-center gap-2"><span className="font-semibold text-by-text">More details</span><OptionalTag /></span>}>
              <div className="flex flex-col gap-4 pt-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <GroupLabel>Status</GroupLabel>
                    <ChoicePills label={`Client ${i + 1} status`} value={r.status || "active"} onChange={(v) => setRow(r.id, { status: v })}
                      options={[{ value: "active", label: "Active" }, { value: "paused", label: "Paused" }]} />
                  </div>
                  <NativeSelectField label="Currency" value={r.currency || currency} options={INTAKE_CURRENCIES.map((c) => ({ value: c.value, label: c.value }))}
                    onChange={(e) => setRow(r.id, { currency: e.target.value })} />
                  <NativeSelectField label="Call tool" value={r.call_tool || callToolLabel(callTool)} options={callOptions.map((o) => ({ value: o, label: o }))}
                    onChange={(e) => setRow(r.id, { call_tool: e.target.value })} />
                </div>
                {i === 0 && (
                  <Checkbox label="Use these targets as the default for all clients" checked={Boolean(clients.default_targets_for_all)}
                    onCheckedChange={(v) => onChange({ ...clients, rows, default_targets_for_all: v === true })} />
                )}
                {sharedTargets ? (
                  <p className="text-by-body-sm text-by-muted">
                    Uses default targets ·{" "}
                    <button type="button" className="font-semibold text-by-accent" onClick={() => setEditTargets({ ...editTargets, [r.id]: true })}>Edit</button>
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {TARGETS.map(([k, label, isMoney]) => (
                      <NumberField key={k} label={label} prefix={isMoney ? sym : undefined} value={r.targets?.[k]}
                        onChange={(n) => setRow(r.id, { targets: { ...(r.targets || {}), [k]: n } })} />
                    ))}
                  </div>
                )}
              </div>
            </Disclosure>
            {i === 0 && needed && <div className="mt-4">{kickoff}</div>}
          </div>
        );
      })}
      <div>
        <Button kind="secondary" onClick={() => onChange({ ...clients, rows: [...rows, blankClient(currency, callToolLabel(callTool))] })}>
          <Plus aria-hidden="true" /> Add client
        </Button>
      </div>
      {!needed && kickoff}
    </div>
  );
}

export function FunnelEditor({ value = {}, onChange }) {
  const fields = [["pipeline", "GHL pipeline used"], ["lead", "Lead stage or tag"], ["booked_call", "Booked call stage or tag"], ["showed", "Showed stage or tag"], ["closed", "Closed stage or tag"]];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([k, label]) => <TextField key={k} label={label} value={value[k] || ""} onChange={(e) => onChange({ ...value, [k]: e.target.value })} />)}
    </div>
  );
}

export function ReportingEditor({ value = {}, onChange }) {
  const include = value.include || [];
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div className="flex flex-col gap-4">
      <div>
        <GroupLabel>Frequency</GroupLabel>
        <ChoicePills label="Report frequency" options={["Daily", "Weekly"]} value={value.frequency} onChange={(v) => set({ frequency: v })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {value.frequency === "Weekly" && (
          <NativeSelectField label="Day" value={value.day || ""} options={[{ value: "", label: "Choose a day" }, ...WEEKDAYS.map((d) => ({ value: d, label: d }))]}
            onChange={(e) => set({ day: e.target.value })} />
        )}
        <TextField label="Time" type="time" value={value.time || ""} onChange={(e) => set({ time: e.target.value })} />
      </div>
      <div>
        <GroupLabel>What to include</GroupLabel>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
          {REPORT_PARTS.map((p) => (
            <Checkbox key={p} label={p} checked={include.includes(p)}
              onCheckedChange={(on) => set({ include: on === true ? [...include, p] : include.filter((x) => x !== p) })} />
          ))}
        </div>
      </div>
      <div>
        <GroupLabel>Who reads it</GroupLabel>
        <ChoicePills label="Who reads the report" options={["Internal team", "Client-facing"]} value={value.audience} onChange={(v) => set({ audience: v })} />
      </div>
    </div>
  );
}

export function AgentEditor({ value = {}, onChange, showErrors }) {
  const auto = value.autonomy === AUTO_APPLY;
  const max = value.max_budget_change;
  const missingMax = auto && (max == null || max === "");
  return (
    <div className="flex flex-col gap-4">
      <div>
        <GroupLabel>How hands-on</GroupLabel>
        <ChoicePills label="How hands-on" options={AUTONOMY} value={value.autonomy}
          onChange={(v) => onChange({ ...value, autonomy: v, max_budget_change: v === AUTO_APPLY ? max ?? null : null })} />
      </div>
      {auto && (
        <div id="mba-limit">
          <NumberField label="Max budget change without asking (%)" suffix="%" value={max} className="sm:max-w-[260px]"
            onChange={(n) => onChange({ ...value, max_budget_change: n == null ? null : Math.max(0, Math.min(100, n)) })}
            help={missingMax ? "Set a limit so Birdy knows when to stop and ask." : `Birdy will make budget changes of up to ${max}% on its own and ask you before anything bigger.`} />
          <Issue>{showErrors && missingMax ? "Set the biggest budget change Birdy can make without asking." : null}</Issue>
        </div>
      )}
      <TextArea label="Kill and scale rules (optional)" rows={3} value={value.rules || ""} onChange={(e) => onChange({ ...value, rules: e.target.value })} />
    </div>
  );
}
