"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { Search } from "lucide-react";
import { useIntakes } from "@/lib/admin-api";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { IntakeStatusBadge } from "@/components/admin/IntakeStatusBadge";

const TH = "bg-pd-table-head text-[11.5px] font-bold uppercase tracking-[.04em] text-pd-faint";
const TR = "border-b border-pd-row-border hover:bg-pd-table-head";
const FILTERS = [["", "All"], ["submitted", "Ready to set up"], ["draft", "In progress"], ["setup_done", "Setup done"]];
const ago = (iso) => (iso ? formatDistanceToNow(new Date(iso.endsWith("Z") ? iso : `${iso}Z`), { addSuffix: true }) : "—");

export default function AdminOnboardingPage() {
  const [status, setStatus] = useState("submitted");
  const [search, setSearch] = useState("");
  const { data, isLoading, error } = useIntakes(status);
  // Searched here, not on the server: a contact's email typed in must never end up in a URL.
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = data?.intakes || [];
    return q ? all.filter((r) => [r.agency_name, r.contact_name, r.email].some((v) => (v || "").toLowerCase().includes(q))) : all;
  }, [data, search]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-pd-display text-xl font-bold text-pd-ink">Onboarding</h2>
          <p className="text-sm text-pd-subtle">Sign-up intakes from /start. Set each account up, then mark it Setup done.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pd-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search agencies or contacts…"
            aria-label="Search agencies or contacts" className="pl-9" />
        </div>
      </div>

      <div role="group" aria-label="Show intakes" className="flex flex-wrap gap-1.5">
        {FILTERS.map(([v, label]) => (
          <button key={v} type="button" aria-pressed={status === v} onClick={() => setStatus(v)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${status === v ? "bg-pd-primary text-white" : "bg-pd-surface text-pd-body border border-pd-border"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-pd-border bg-pd-surface shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="border-b border-pd-border hover:bg-pd-table-head">
              <TableHead className={TH}>Agency</TableHead>
              <TableHead className={TH}>Status</TableHead>
              <TableHead className={TH}>Shared</TableHead>
              <TableHead className={TH}>Settings found</TableHead>
              <TableHead className={TH}>Submitted</TableHead>
              <TableHead className={TH}>Last change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && !data && [0, 1, 2].map((i) => (
              <TableRow key={i} className={TR}><TableCell colSpan={6}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
            ))}
            {error && (
              <TableRow className={TR}><TableCell colSpan={6} className="py-10 text-center text-sm text-pd-subtle">Couldn&rsquo;t load intakes.</TableCell></TableRow>
            )}
            {data && rows.length === 0 && (
              <TableRow className={TR}><TableCell colSpan={6} className="py-10 text-center text-sm text-pd-subtle">No intakes here.</TableCell></TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id} className={TR}>
                <TableCell>
                  <Link href={`/admin/onboarding/${r.id}`} className="block min-w-0">
                    <div className="truncate text-sm font-semibold text-pd-ink hover:text-pd-primary">{r.agency_name || "Unnamed agency"}</div>
                    <div className="truncate text-xs text-pd-subtle">{[r.contact_name, r.email].filter(Boolean).join(" · ")}</div>
                  </Link>
                </TableCell>
                <TableCell><IntakeStatusBadge status={r.status} /></TableCell>
                <TableCell className="tabular-nums text-sm text-pd-body">{r.sources}</TableCell>
                <TableCell className="tabular-nums text-sm text-pd-body">{r.found} / 20</TableCell>
                <TableCell className="text-xs text-pd-subtle">{ago(r.submitted_at)}</TableCell>
                <TableCell className="text-xs text-pd-subtle">{ago(r.updated_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
