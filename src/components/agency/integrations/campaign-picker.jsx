"use client";

// Which campaigns of a Meta ad account a client owns: a searchable list of ticks.
// Same behaviour as clients/MetaCampaignPicker, on the by kit.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Checkbox, Notice, Pill, SearchField, Skeleton, cn } from "@/components/by";
import { apiRequest } from "@/lib/api";

const STATUS = { ACTIVE: ["Active", "success"], PAUSED: ["Paused", "warning"], ARCHIVED: ["Archived", "neutral"], DELETED: ["Deleted", "neutral"] };
const statusOf = (s) => STATUS[s] ?? [String(s || "Unknown").toLowerCase().replace(/^./, (c) => c.toUpperCase()), "neutral"];

function Row({ checked, disabled, title, subtitle, badge, onChange }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-by-md border border-by-line px-3.5 py-3 hover:border-by-line-strong", checked && !disabled && "border-by-accent bg-by-accent-soft", disabled && "cursor-default opacity-60")}>
      <Checkbox aria-label={title} checked={checked} disabled={disabled} onCheckedChange={onChange} className="mt-0.5" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2"><span className="truncate font-semibold">{title}</span>{badge}</span>
        {subtitle && <span className="mt-0.5 block truncate text-by-body-sm text-by-muted">{subtitle}</span>}
      </span>
    </label>
  );
}

/**
 * @param {string} props.adAccountId
 * @param {string} props.groupId the client choosing, so campaigns it already owns stay tickable
 * @param {string[]|null} props.value the ticked ids; null means "All campaigns"
 * @param {(next: string[]|null) => void} props.onChange
 * @param {boolean} [props.required] a shared account must name its campaigns, so "All campaigns" is hidden
 */
export function CampaignPicker({ adAccountId, groupId, value, onChange, required = false }) {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");
  const requestId = useRef(0); // only the newest request may write state

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(`/api/facebook/adaccounts/${adAccountId}/campaigns`);
      const body = await res.json().catch(() => ({}));
      if (id !== requestId.current) return;
      if (!res.ok) throw new Error(body?.detail || "Could not load campaigns from Meta.");
      setCampaigns(body.campaigns || []);
    } catch (e) {
      if (id === requestId.current) setError(e?.message || "Could not load campaigns from Meta.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [adAccountId]);

  useEffect(() => {
    setCampaigns([]);
    setQuery("");
    load();
    return () => { requestId.current++; };
  }, [load]);

  const selected = useMemo(() => (Array.isArray(value) ? value : []), [value]);
  const live = useMemo(() => new Set(campaigns.map((c) => c.id)), [campaigns]);
  const removed = selected.filter((id) => !live.has(id));
  const q = query.trim().toLowerCase();
  const visible = q ? campaigns.filter((c) => c.name?.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)) : campaigns;
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const mine = (c) => !c.claimed_by || c.claimed_by.group_id === groupId;

  return (
    <div className="flex flex-col gap-3">
      <SearchField placeholder="Search campaigns by name or ID" aria-label="Search campaigns" value={query} onChange={(e) => setQuery(e.target.value)} />
      {error ? (
        <Notice tone="danger" action={<Button size="sm" onClick={load}>Retry</Button>}>{error}</Notice>
      ) : loading ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading campaigns">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full rounded-by-md" />)}
        </div>
      ) : (
        <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
          {!required && <Row checked={value === null} title="All campaigns" subtitle="Every campaign in this ad account, including new ones" onChange={() => onChange(null)} />}
          {visible.map((c) => {
            const [label, tone] = statusOf(c.effective_status);
            return (
              <Row key={c.id} checked={mine(c) && selected.includes(c.id)} disabled={!mine(c)} title={c.name || "Unnamed campaign"}
                subtitle={mine(c) ? `ID: ${c.id}` : `Used by ${c.claimed_by.name}`} badge={<Pill tone={tone}>{label}</Pill>} onChange={() => toggle(c.id)} />
            );
          })}
          {removed.map((id) => <Row key={id} checked title="Removed in Meta" subtitle={`ID: ${id}`} onChange={() => toggle(id)} />)}
          {visible.length === 0 && removed.length === 0 && (
            <p className="py-4 text-center text-by-body text-by-muted">{q ? "No campaigns match your search." : "No campaigns in this ad account."}</p>
          )}
        </div>
      )}
      {Array.isArray(value) && !loading && !error && <p className="text-by-body-sm text-by-muted">{selected.length} of {campaigns.length} selected</p>}
    </div>
  );
}
