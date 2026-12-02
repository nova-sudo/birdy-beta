"use client";

import { useState } from "react";
import { Power } from "lucide-react";
import { toast } from "sonner";
import { Card, Switch } from "@/components/by";
import { ContextCardHead } from "@/components/agency/context-parts";
import { setClientStatus } from "@/lib/client-integrations-api";
import { ACTIVE, INACTIVE, isActive } from "@/lib/client-status";

/**
 * Whether the client is active. Inactive clients drop out of the client lists and totals.
 * The switch moves at once and goes back if the save fails.
 * @param {{id: string, name: string, client_status?: string}} props.group
 * @param {() => void} [props.onChanged] called after a saved change, so the page reloads the client list
 */
export function StatusCard({ group, onChanged }) {
  const [active, setActive] = useState(isActive(group));
  const [saving, setSaving] = useState(false);

  const change = async (next) => {
    setActive(next);
    setSaving(true);
    try {
      await setClientStatus(group.id, next ? ACTIVE : INACTIVE);
      toast.success(`${group.name} marked as ${next ? ACTIVE : INACTIVE}`);
      onChanged?.();
    } catch (e) {
      setActive(!next);
      toast.error(e?.message || "Failed to update status");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padded className="px-5 py-4.5">
      <ContextCardHead icon={Power} title="Status" id="int-status" />
      <div className="flex items-center justify-between gap-4">
        <p className="text-by-body text-by-text-2 text-pretty">
          {active ? "Active: shown in client lists and counted in totals." : "Inactive: hidden from client lists and left out of totals."}
        </p>
        <Switch aria-label="Client is active" checked={active} disabled={saving} onCheckedChange={change} />
      </div>
    </Card>
  );
}
