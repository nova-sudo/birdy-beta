import { Badge } from "@/components/ui/badge";

const STYLES = {
  draft: ["In progress", "bg-pd-table-head text-pd-body"],
  submitted: ["Ready to set up", "bg-pd-primary-tint text-pd-primary"],
  setup_done: ["Setup done", "bg-pd-success-bg text-pd-success"],
};

export function IntakeStatusBadge({ status }) {
  const [label, cls] = STYLES[status] || STYLES.draft;
  return <Badge className={`text-[11px] font-bold ${cls}`}>{label}</Badge>;
}
