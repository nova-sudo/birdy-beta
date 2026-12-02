"use client";

import { useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plug } from "lucide-react";
import { EmptyState, SectionHeader, Skeleton } from "@/components/by";
import { PAGE, scopedSubtitle } from "@/components/agency/section-parts";
import { resolveSection } from "@/components/agency/sections";
import { SectionMore } from "@/components/agency/section-more";
import { sectionTabHref, useSectionTabs } from "@/components/agency/tabs";
import { SubHeading } from "@/components/agency/context-parts";
import { StatusCard } from "@/components/agency/integrations/status-card";
import { CampaignsCard } from "@/components/agency/integrations/campaigns-card";
import { ProviderCards } from "@/components/agency/integrations/provider-cards";
import { useRefresh } from "@/components/agency/integrations/use-refresh";
import { DEFAULT_DATE_PRESET } from "@/lib/constants";
import { useClientGroups } from "@/lib/useClientGroups";

/**
 * Agency Ops' Integrations page, under "More": one client's status, which Meta campaigns count,
 * and its connections. It only makes sense for one client, so without `?client=` it asks for one.
 */
export function IntegrationsTab({ section: which = "ops" }) {
  const section = resolveSection(which);
  const router = useRouter();
  const search = useSearchParams();
  const tabs = useSectionTabs(section);
  const clientId = search.get("client") || null;
  const { clientGroups, loading, invalidate } = useClientGroups(DEFAULT_DATE_PRESET, { includeDaily: false });
  const found = clientId ? clientGroups.find((g) => g.id === clientId) ?? null : null;
  // A reload of the client list empties it for a moment. Keep showing the last client meanwhile,
  // so the cards (and a refresh they are following) are not torn down after every change.
  const last = useRef(null);
  if (found) last.current = found;
  else if (!clientId || (!loading && last.current?.id !== clientId)) last.current = null;
  const group = found ?? (last.current?.id === clientId ? last.current : null);
  const refresh = useRefresh(group, invalidate);

  return (
    <div className={PAGE}>
      <SectionHeader
        section={section.kit}
        subtitle={scopedSubtitle(group)}
        tabs={tabs}
        tab="integrations"
        more={<SectionMore section={section} tab="integrations" />}
        onTabChange={(value) => router.push(sectionTabHref(section, value, search))}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-7 pt-8 pb-12">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-[18px]">
          {!clientId ? (
            <EmptyState icon={<Plug />} title="Pick a client">Integrations are set per client. Choose one from the client switcher.</EmptyState>
          ) : !group ? (
            loading ? (
              <div className="flex flex-col gap-[18px]" aria-busy="true" aria-label="Loading client">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full rounded-by-lg" />)}
              </div>
            ) : (
              <EmptyState icon={<Plug />} title="Client not found">It may have been removed. Choose another from the client switcher.</EmptyState>
            )
          ) : (
            <>
              <div>
                <h2 className="font-by-display text-[length:1.1875rem] leading-[1.25] font-bold">{group.name}</h2>
                <p className="mt-1 text-by-body text-by-text-2 text-pretty">Set whether this client is active, which Meta campaigns count, and check its connections.</p>
              </div>
              <StatusCard key={`${group.id}-${group.client_status}`} group={group} onChanged={invalidate} />
              <CampaignsCard group={group} onSaved={() => { refresh.markRunning("meta"); invalidate(); }} />
              <SubHeading className="-mb-1.5 mt-1">Integrations</SubHeading>
              <ProviderCards group={group} refresh={refresh} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
