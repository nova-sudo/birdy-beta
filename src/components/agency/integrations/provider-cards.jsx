"use client";

import Image from "next/image";
import { Clock, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Pill } from "@/components/by";
import { useRefresh } from "@/components/agency/integrations/use-refresh";
import { ghlIcon, hpIcon, metaIcon } from "@/lib/icons";

const when = (iso) => (iso ? new Date(iso).toLocaleString() : "Never");

function ProgressLine({ progress }) {
  if (!progress || progress.status === "complete") return null;
  const { presets_done = 0, presets_total = 13, presets_failed = 0, current_step } = progress;
  const step = { presets: `Fetching presets (${presets_done}/${presets_total})`, leads: "Fetching leads…", lead_counts: "Calculating lead counts…", done: "Finishing…" }[current_step] || "Working…";
  return <p className="text-by-body-sm text-by-muted">{step}{presets_failed > 0 ? ` · ${presets_failed} will retry` : ""}</p>;
}

function ProviderCard({ name, icon, connected, details, lastRefresh, status, progress, error, onRefresh }) {
  const running = status === "running";
  return (
    <Card padded className="flex flex-col gap-3 px-5 py-4.5" role="region" aria-label={name}>
      <div className="flex items-center gap-2.5">
        <Image src={icon} alt="" width={30} height={30} className="rounded-[9px]" />
        <h3 className="min-w-0 flex-1 truncate font-by-display text-by-body-lg font-semibold">{name}</h3>
        <Pill tone={connected ? "success" : "neutral"}>{connected ? "Connected" : "Not connected"}</Pill>
      </div>
      {connected ? (
        <>
          <dl className="flex flex-col gap-1.5 text-by-body">
            {details.map(({ label, value }) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-by-muted">{label}</dt>
                <dd className="max-w-[60%] truncate text-right font-medium">{value}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4">
              <dt className="text-by-muted">Last refresh</dt>
              <dd className="flex items-center gap-1 font-medium"><Clock aria-hidden="true" className="size-3.5" />{running ? "Refreshing…" : when(lastRefresh)}</dd>
            </div>
          </dl>
          {onRefresh && (
            <Button size="sm" disabled={running} onClick={onRefresh}>
              <RefreshCw aria-hidden="true" className={running ? "animate-spin" : undefined} />{running ? "Refreshing…" : "Invalidate & refresh"}
            </Button>
          )}
          {running && <ProgressLine progress={progress} />}
          {status === "error" && <p role="alert" className="text-by-body-sm text-by-danger">Refresh failed{error ? `: ${error}` : ""}</p>}
        </>
      ) : (
        <p className="text-by-body text-by-text-2">This integration is not connected for this client.</p>
      )}
    </Card>
  );
}

/**
 * GoHighLevel, Meta Ads and HotProspector for one client: what is connected, and a refresh for the
 * first two.
 * @param {object} props.group a client group from the client list
 * @param {() => void} [props.onRefreshed] called when a refresh finishes, so the page reloads the client list
 */
export function ProviderCards({ group, onRefreshed }) {
  const refresh = useRefresh(group, onRefreshed);
  const meta = group.facebook?.name && group.facebook.name !== "Unknown Ad Account" ? group.facebook.name : group.name;
  return (
    <div className="grid gap-[18px] md:grid-cols-2 lg:grid-cols-3">
      <ProviderCard name="GoHighLevel" icon={ghlIcon} connected={!!group.ghl_location_id}
        details={[{ label: "Location", value: group.gohighlevel?.name || "—" }, { label: "Location ID", value: group.ghl_location_id || "—" }]}
        lastRefresh={group.last_ghl_refresh} status={refresh.status.ghl} error={refresh.errors.ghl} onRefresh={() => refresh.start("ghl")} />
      <ProviderCard name="Meta Ads" icon={metaIcon} connected={!!group.meta_ad_account_id}
        details={[{ label: "Account", value: meta }, { label: "Account ID", value: group.facebook?.ad_account_id || group.meta_ad_account_id || "—" }, { label: "Currency", value: group.facebook?.currency || group.ad_account_currency || "—" }]}
        lastRefresh={group.last_meta_refresh} status={refresh.status.meta} progress={refresh.progress} error={refresh.errors.meta} onRefresh={() => refresh.start("meta")} />
      <ProviderCard name="HotProspector" icon={hpIcon} connected={!!(group.hotprospector && Object.keys(group.hotprospector).length > 0)}
        details={[{ label: "Group ID", value: group.hotprospector_group_id || "—" }]}
        lastRefresh={group.last_hp_refresh} status="idle" onRefresh={() => toast.info("HotProspector refresh coming soon")} />
    </div>
  );
}
