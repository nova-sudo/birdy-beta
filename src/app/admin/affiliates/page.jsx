"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Download, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { confirm } from "@/components/ds";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api";
import { money, referralLink, toCsv } from "@/lib/affiliates";

const CARD = "rounded-xl border border-pd-border bg-pd-surface shadow-sm";
const TH = "bg-pd-table-head text-[11.5px] font-bold uppercase tracking-[.04em] text-pd-faint";
const COLUMNS = [
  { key: "username", label: "Affiliate" },
  { key: "referrals", label: "Referrals" },
  { key: "still_paying", label: "Still paying" },
  { key: "earned", label: "Earned", format: money },
  { key: "monthly", label: "Monthly recurring", format: money },
  { key: "revenue", label: "Revenue brought", format: money },
];

async function call(path, options) {
  const res = await apiRequest(path, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail || "Something went wrong. Try again.");
  return body;
}

function InviteDialog({ open, onClose, onAdded }) {
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const added = await call("/api/admin/affiliates", { method: "POST", body: JSON.stringify({ email, whop_username: username || null }) });
      toast.success(`@${added.username} added`);
      setEmail("");
      setUsername("");
      onAdded();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md rounded-xl">
        <DialogHeader>
          <DialogTitle className="font-pd-display">Invite an affiliate</DialogTitle>
          <DialogDescription>They see their hub when they sign in to Birdy with this email.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <Label htmlFor="aff-email" className="text-xs font-semibold text-pd-subtle">Birdy email</Label>
            <Input id="aff-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="aff-username" className="text-xs font-semibold text-pd-subtle">Whop username (if their Whop account uses another email)</Label>
            <Input id="aff-username" value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1" />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving && <Loader2 className="animate-spin" aria-hidden="true" />}Invite</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminAffiliatesPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "earned", down: true });
  const [inviting, setInviting] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await call("/api/admin/affiliates"));
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = (data?.rows ?? []).filter((r) => !q || `${r.username} ${r.email}`.toLowerCase().includes(q));
    const by = (a, b) => (typeof a === "string" ? a.localeCompare(b) : a - b);
    return found.sort((a, b) => by(a[sort.key], b[sort.key]) * (sort.down ? -1 : 1));
  }, [data, query, sort]);

  const copy = async (username) => {
    try {
      await navigator.clipboard.writeText(referralLink(username, window.location.origin));
      toast.success("Link copied");
    } catch {
      toast.error("Couldn’t copy the link.");
    }
  };

  const remove = async (row) => {
    const sure = await confirm({ title: `Remove @${row.username}?`, description: "Their hub closes. Their Whop link keeps working and keeps earning.", confirmLabel: "Remove" });
    if (!sure) return;
    try {
      await call(`/api/admin/affiliates/${encodeURIComponent(row.email)}`, { method: "DELETE" });
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "affiliates.csv" });
    a.click();
    URL.revokeObjectURL(url);
  };

  const totals = data?.totals;
  const stats = totals && [
    ["Affiliates", data.rows.length],
    ["Referred sign-ups", totals.referrals],
    ["Commission earned", money(totals.earned)],
    ["Earned in the last 30 days", money(totals.last_30_days)],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-pd-display text-xl font-bold text-pd-ink">Affiliates</h1>
          <p className="text-sm text-pd-subtle">Everyone referring Birdy and what their referrals have earned{data ? `, at ${data.rate}% per payment` : ""}.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={!rows.length}><Download aria-hidden="true" />Export CSV</Button>
          <Button onClick={() => setInviting(true)}><Plus aria-hidden="true" />Invite affiliate</Button>
        </div>
      </div>

      {stats && (
        <dl className={`${CARD} grid grid-cols-2 divide-x divide-pd-row-border sm:grid-cols-4`}>
          {stats.map(([label, value]) => (
            <div key={label} className="px-4 py-3">
              <dt className="text-xs text-pd-subtle">{label}</dt>
              <dd className="text-lg font-bold tabular-nums text-pd-ink">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <Input aria-label="Search affiliates" placeholder="Search by name or email" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-xs" />

      <div className={`${CARD} max-h-[60vh] overflow-auto`}>
        {error ? (
          <div className="p-6 text-sm text-pd-body">{error} <Button variant="outline" size="sm" onClick={load}>Try again</Button></div>
        ) : !data ? (
          <div className="space-y-2 p-4"><Skeleton className="h-8" /><Skeleton className="h-8" /></div>
        ) : !rows.length ? (
          <p className="p-6 text-sm text-pd-subtle">{data.rows.length ? "No one matches that search." : "No affiliates yet. Invite the first one."}</p>
        ) : (
          <Table>
            <TableHeader className="sticky top-0">
              <TableRow>
                {COLUMNS.map((c) => (
                  <TableHead key={c.key} className={TH} aria-sort={sort.key === c.key ? (sort.down ? "descending" : "ascending") : "none"}>
                    <button type="button" className="inline-flex cursor-pointer items-center gap-1 uppercase" onClick={() => setSort((s) => ({ key: c.key, down: s.key === c.key ? !s.down : true }))}>
                      {c.label}
                      {sort.key === c.key && (sort.down ? <ArrowDown className="size-3" aria-hidden="true" /> : <ArrowUp className="size-3" aria-hidden="true" />)}
                    </button>
                  </TableHead>
                ))}
                <TableHead className={TH}><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.email}>
                  <TableCell><div className="font-semibold text-pd-ink">@{r.username}</div><div className="text-xs text-pd-faint">{r.email}</div></TableCell>
                  {COLUMNS.slice(1).map((c) => <TableCell key={c.key} className="tabular-nums">{c.format ? c.format(r[c.key]) : r[c.key]}</TableCell>)}
                  <TableCell className="whitespace-nowrap">
                    <Button variant="ghost" size="sm" onClick={() => copy(r.username)} aria-label={`Copy ${r.username}'s link`}><Copy aria-hidden="true" /></Button>
                    <Button variant="ghost" size="sm" onClick={() => remove(r)} aria-label={`Remove ${r.username}`}><Trash2 aria-hidden="true" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <InviteDialog open={inviting} onClose={() => setInviting(false)} onAdded={() => { setInviting(false); load(); }} />
    </div>
  );
}
