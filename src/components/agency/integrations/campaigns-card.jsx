"use client";

import { useState } from "react";
import { Megaphone, Pencil } from "lucide-react";
import { Button, Card, Notice } from "@/components/by";
import { ContextCardHead } from "@/components/agency/context-parts";
import { CampaignsDialog } from "@/components/agency/integrations/campaigns-dialog";
import { campaignsSummary, unassignedText } from "@/lib/meta-scope";

/**
 * Which Meta campaigns count towards this client, with Edit (and Assign, for campaigns on the
 * account that no client has yet). Saving starts a Meta refresh on the server.
 * @param {object} props.group a client group from the client list
 * @param {(body: object) => void} [props.onSaved]
 */
export function CampaignsCard({ group, onSaved }) {
  const [open, setOpen] = useState(false);
  const connected = !!group.meta_ad_account_id;
  const unassigned = unassignedText(group.meta_scope);

  return (
    <Card padded className="px-5 py-4.5">
      <ContextCardHead icon={Megaphone} title="Campaigns" id="int-campaigns"
        action={connected && <Button kind="ghost" size="sm" className="text-by-accent hover:bg-by-accent-soft hover:text-by-accent" aria-label="Edit campaigns" onClick={() => setOpen(true)}><Pencil aria-hidden="true" className="size-3.5" />Edit</Button>} />
      {connected ? (
        <div className="flex flex-col gap-3">
          <p className="text-by-body text-by-text-2">
            Tracked: <span className="font-semibold text-by-text">{campaignsSummary(group.meta_scope)}</span>. Only these show on the Dashboard and in totals.
          </p>
          {unassigned && (
            <Notice tone="warning" action={<Button size="sm" onClick={() => setOpen(true)}>Assign</Button>}>{unassigned}</Notice>
          )}
        </div>
      ) : (
        <p className="text-by-body text-by-text-2">Meta is not connected</p>
      )}
      {connected && <CampaignsDialog open={open} onOpenChange={setOpen} group={group} onSaved={onSaved} />}
    </Card>
  );
}
