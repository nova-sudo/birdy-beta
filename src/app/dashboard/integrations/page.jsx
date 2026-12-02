import { Suspense } from "react";
import { IntegrationsTab } from "@/components/agency/integrations-tab";

// Agency Ops's Integrations page, under "More": one client's status, campaigns and connections.
export default function AgencyOpsIntegrationsPage() {
  return (
    <Suspense fallback={null}>
      <IntegrationsTab />
    </Suspense>
  );
}
