"use client";

// The affiliate's page: Birdy's read, four figures that pick what the chart
// draws, the link to share, and what each plan has earned.

import { useCallback, useEffect, useState } from "react";
import { Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { BirdyAvatar, Button, Card, EmptyState, LineChart, Table, TableBody, TableHead, TableScroll, Td, Th, Tr, cn } from "@/components/by";
import { apiRequest } from "@/lib/api";
import { briefing, money, referralLink } from "@/lib/affiliates";

const whole = (n) => Math.round(n).toLocaleString("en-US");
// The chart's axis is narrow: a round tick drops its cents, or its first digits get cut off.
const shortMoney = (n) => (Number.isInteger(n) ? `$${n.toLocaleString("en-US")}` : money(n));
const METRICS = [
  { key: "earned", label: "Earned", format: money, axis: shortMoney },
  { key: "referrals", label: "Referrals", format: whole, integers: true },
  { key: "still_paying", label: "Still paying", format: whole, integers: true },
  { key: "monthly", label: "Monthly recurring", format: money, axis: shortMoney },
];

const dayLabel = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function AffiliateHub() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [metric, setMetric] = useState("earned");

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await apiRequest("/api/affiliates/me");
      if (!res.ok) throw new Error();
      setData(await res.json());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (failed) return <EmptyState title="Your earnings didn’t load" action={<Button onClick={load}>Try again</Button>}>Whop may be slow to answer. Your referrals are safe.</EmptyState>;
  if (!data) return <p role="status" className="p-8 text-by-body text-by-muted">Loading your earnings…</p>;
  if (!data.affiliate) return <EmptyState icon={<Link2 />} title="You’re not an affiliate yet">Affiliates are invited. Ask your Birdy contact to add this email.</EmptyState>;

  const link = referralLink(data.username, window.location.origin);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn’t copy. Select the link and copy it.");
    }
  };
  const shown = METRICS.find((m) => m.key === metric);
  const days = data.history;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-by-display text-by-title font-semibold text-by-text">Affiliate Hub</h1>
          <p className="text-by-body-sm text-by-text-2">What your referrals have earned you, and how to send more.</p>
        </div>
        <Button kind="primary" onClick={copy}><Copy aria-hidden="true" />Copy my link</Button>
      </header>

      <Card padded className="flex items-center gap-3">
        <BirdyAvatar size={40} />
        <p className="text-by-body text-by-text">{briefing(data)}</p>
      </Card>

      <Card className="overflow-hidden">
        <div role="group" aria-label="Chart shows" className="grid grid-cols-2 border-b border-by-line sm:grid-cols-4">
          {METRICS.map((m) => (
            <button key={m.key} type="button" aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}
              className={cn("cursor-pointer px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-by-accent", metric === m.key ? "bg-by-accent-soft" : "hover:bg-by-sunken")}>
              <span className="block text-by-body-sm text-by-text-2">{m.label}</span>
              <span className="block font-by-display text-by-title font-semibold tabular-nums text-by-text">{m.format(data[m.key])}</span>
            </button>
          ))}
        </div>
        <div className="p-4">
          <LineChart values={days.map((d) => d[metric])} labels={days.map((d, i) => (i % 15 === 0 ? dayLabel(d.date) : ""))}
            pointLabels={days.map((d) => dayLabel(d.date))} format={shown.axis ?? shown.format} integers={shown.integers} aria-label={`${shown.label} over the last ${days.length} days`} />
        </div>
      </Card>

      <Card padded>
        <h2 className="font-by-display text-by-heading font-semibold text-by-text">Your link</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-by-md bg-by-sunken px-3 py-2 text-by-body-sm text-by-text">{link}</code>
          <Button onClick={copy}>Copy</Button>
        </div>
        <p className="mt-2 text-by-body-sm text-by-text-2">You earn {data.rate}% of each payment from people who sign up through it. Whop pays 30 days after a payment.</p>
      </Card>

      <Card className="overflow-hidden">
        <h2 className="px-4 pt-4 pb-2 font-by-display text-by-heading font-semibold text-by-text">Earnings by plan</h2>
        <TableScroll className="max-h-80">
          <Table>
            <TableHead><Tr><Th>Plan</Th><Th>Referrals</Th><Th>Still paying</Th><Th>Earned</Th></Tr></TableHead>
            <TableBody>
              {data.plans.map((p) => {
                const s = data.by_plan[p.plan_id] ?? { referrals: 0, still_paying: 0, earned: 0 };
                return <Tr key={p.plan_id}><Td>{p.name}</Td><Td>{s.referrals}</Td><Td>{s.still_paying}</Td><Td>{money(s.earned)}</Td></Tr>;
              })}
            </TableBody>
          </Table>
        </TableScroll>
      </Card>
    </div>
  );
}
