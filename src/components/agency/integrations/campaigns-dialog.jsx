"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, DialogBody, DialogContent, DialogFooter, Notice } from "@/components/by";
import { CampaignPicker } from "@/components/agency/integrations/campaign-picker";
import { saveMetaCampaigns } from "@/lib/client-integrations-api";

/** Choose which Meta campaigns count towards a client. An empty pick never saves. */
export function CampaignsDialog({ open, onOpenChange, group, onSaved }) {
  const shared = !!group?.meta_scope?.shared;
  const [value, setValue] = useState(group?.meta_campaign_ids ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Start from the stored pick only when the dialog opens: a background reload hands back a new
  // array every time and would wipe ticks that aren't saved yet.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      const ids = group?.meta_campaign_ids ?? null;
      setValue(shared && ids === null ? [] : ids);
      setError(null);
    }
    wasOpen.current = open;
  }, [open, group?.meta_campaign_ids, shared]);

  if (!group) return null;
  const empty = Array.isArray(value) && value.length === 0;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = await saveMetaCampaigns(group.id, value);
      toast.success("Campaigns saved — Meta data is refreshing");
      for (const g of body.converted || []) toast.info(`${g.name} now keeps the remaining campaigns`);
      onSaved?.(body);
      onOpenChange?.(false);
    } catch (e) {
      setError(e?.message || "Could not save campaigns.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!open} onOpenChange={(o) => !saving && onOpenChange?.(o)}>
      <DialogContent
        title={`Meta campaigns for ${group.name}`}
        description={shared ? "This ad account is shared with another client. Pick the campaigns that belong to this one." : "Choose which campaigns count towards this client."}
      >
        <DialogBody className="flex flex-col gap-3">
          {group.meta_ad_account_id && (
            <CampaignPicker adAccountId={group.meta_ad_account_id} groupId={group.id} value={value} required={shared}
              onChange={(next) => { setValue(next); setError(null); }} />
          )}
          {empty && <Notice tone="warning">Pick at least one campaign to save.</Notice>}
          {error && <Notice tone="danger">{error}</Notice>}
        </DialogBody>
        <DialogFooter className="justify-end">
          <Button kind="ghost" onClick={() => onOpenChange?.(false)} disabled={saving}>Cancel</Button>
          <Button kind="primary" onClick={save} disabled={saving || empty}>
            {saving && <Loader2 aria-hidden="true" className="animate-spin" />}Save campaigns
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
