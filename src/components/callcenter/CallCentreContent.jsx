"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Stagger, StaggerItem } from "@/components/motion"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import BirdyAvatar from "@/components/birdy/BirdyAvatar"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent } from "@/components/ui/dropdown-menu"
import StyledTable from "@/components/ui/table-container"
import { PageTabPanel, PageTabs } from "@/components/portfolio"
import ColumnsMenu from "@/components/views/ColumnsMenu"
import { usePageViews } from "@/lib/usePageViews"
import { useRememberViewCatalogue } from "@/lib/view-catalogues"
import { apiRequest } from "@/lib/api"
import { STORAGE_KEYS } from "@/lib/constants"
import { presetToDateRange } from "@/lib/date-utils"
import { agencyCallGroups, notCountedCallClients, overviewCountLine, windowCallSeries, windowCallTotals, windowLeadReach } from "@/lib/saleshub-totals"
import { Disclosure, Table, TableBody, TableHead, Td, Th, Tr } from "@/components/by"
import { Sparkline } from "@/components/ui/sparkline"
import { scopeHasCallCentre, groupsWithoutCallCentre } from "@/lib/call-centre-availability"
import { CallCentreUnavailable } from "@/components/callcenter/CallCentreUnavailable"
import { ghlIcon as GHL, hpIcon as HP } from "@/lib/icons"
import {
  CALLS_FETCH_MULTIPLIER,
  MIN_CALLS_TO_FETCH,
  MAX_LEADS_TO_FETCH,
  MIN_CALLS_LIMIT,
  MAX_CALLS_LIMIT,
  DEFAULT_CALLS_LIMIT,
} from "@/constants"
import {
  Users,
  Phone,
  PhoneIncoming,
  PhoneOutgoing,
  Clock,
  Play,
  Download,
  User,
  Mail,
  ChevronDown,
  LayoutGrid,
  Search,
  X,
  SlidersHorizontal,
  Loader2,
  Sparkles,
  Timer,
  CalendarCheck,
  AlertTriangle,
  Coins,
} from "lucide-react"
import { toast } from "sonner"
import { startJob, finishJob } from "@/lib/jobs-store"
import { plural } from "@/lib/plural"

// ── Shared dialog chrome ────────────────────────────────────────────────────
// The three dialogs in this file wear the same shell as the Alerts create
// dialog and the Billing hub: canvas-grey body, white sticky header and
// footer, white sections inside. Kept as strings so each dialog is one call.
const DIALOG_SHELL = "!max-w-none p-0 gap-0 flex flex-col overflow-hidden bg-pd-canvas sm:!max-w-none"
const DIALOG_HEADER = "bg-pd-surface px-7 py-5 border-b border-pd-border shrink-0"
const DIALOG_TITLE = "font-pd-display text-[22px] font-bold leading-none tracking-[-0.02em] text-pd-ink"
const DIALOG_SUBTITLE = "text-[13px] text-pd-subtle mt-1.5"
const DIALOG_BODY = "px-7 py-6 overflow-y-auto flex-1 min-h-0"
const DIALOG_FOOTER = "bg-pd-surface px-7 py-4 border-t border-pd-border shrink-0 flex flex-row justify-end gap-2"
const DIALOG_SECTION = "rounded-xl border border-pd-border bg-pd-surface p-6 shadow-sm"
const DIALOG_ROW = "rounded-xl border border-pd-border bg-pd-surface px-4 py-3"
const DIALOG_LABEL = "text-[12.5px] font-semibold text-pd-ink"
const DIALOG_HELP = "text-[12.5px] text-pd-subtle"
const EYEBROW = "text-[11px] font-bold uppercase tracking-[.04em] text-pd-faint"

// One KPI in a dialog strip — the StatTile shape (icon chip, value, label)
// without CountUp, since these values are often "3m 20s" rather than numbers.
function DialogStat({ icon: Icon, value, label }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-pd-border bg-pd-surface px-4 py-3 shadow-sm">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pd-primary-tint text-pd-primary">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <div className="font-pd-display text-[20px] font-bold leading-none tabular-nums text-pd-ink">{value}</div>
        <div className="mt-1 truncate text-[12px] text-pd-subtle">{label}</div>
      </div>
    </div>
  )
}

function DialogEmpty({ icon: Icon, title, hint }) {
  return (
    <div className="mx-auto flex max-w-xs flex-col items-center py-16 text-center">
      <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-pd-primary-tint text-pd-primary">
        <Icon className="size-5" />
      </span>
      <p className="font-pd-display text-[15px] font-semibold text-pd-ink">{title}</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-pd-subtle">{hint}</p>
    </div>
  )
}

// The header row of a Birdy answer: avatar, name, and whatever sits beside
// them (a status line while it thinks, a verdict badge once it's done).
function BirdyRow({ state, children }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {state ? <BirdyAvatar size={28} state={state} /> : <BirdyAvatar size={28} paused />}
      <span className="font-pd-display text-[14px] font-bold text-pd-ink">Birdy</span>
      {children}
    </div>
  )
}

// ── Call Logs dialog (opened from the Leads tab's "Call Logs" cell) ──────────
function CallLogsDialog({ lead }) {
  const formatDuration = (seconds) => {
    const mins = Math.floor((seconds || 0) / 60)
    const secs = (seconds || 0) % 60
    return `${mins}m ${secs}s`
  }

  const logs = lead.call_logs
  const outboundCount = logs.filter((l) => l.call_status === "outbound").length
  const inboundCount = logs.length - outboundCount
  const talkSeconds = logs.reduce((sum, l) => sum + (l.duration || 0), 0)

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Phone className="h-4 w-4" />
          {lead.call_logs_count} {lead.call_logs_count === 1 ? "call" : "calls"}
        </Button>
      </DialogTrigger>
      <DialogContent className={`w-[min(880px,94vw)] max-h-[85vh] ${DIALOG_SHELL}`} showCloseButton={false}>
        {/* Header */}
        <div className={DIALOG_HEADER}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <DialogTitle className={DIALOG_TITLE}>{lead.name}</DialogTitle>
              <div className={`${DIALOG_SUBTITLE} flex flex-wrap items-center gap-x-3 gap-y-1`}>
                <span className="flex items-center gap-1.5">
                  <Mail className="size-3.5 text-pd-primary" />
                  {lead.email}
                </span>
                <span className="size-1 rounded-full bg-pd-chevron" />
                <span className="flex items-center gap-1.5">
                  <Phone className="size-3.5 text-pd-primary" />
                  {lead.phone}
                </span>
              </div>
            </div>
            <Badge className="shrink-0 bg-pd-primary-tint text-pd-primary text-[11px] font-bold">
              {lead.call_logs_count} {lead.call_logs_count === 1 ? "call" : "calls"}
            </Badge>
          </div>
        </div>

        {/* Body */}
        <div className={DIALOG_BODY}>
          {logs.length === 0 ? (
            <DialogEmpty
              icon={Phone}
              title="No Call Logs"
              hint="No recorded calls for this lead in the selected period."
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row">
                <DialogStat icon={Phone} value={logs.length} label="Total calls" />
                <DialogStat icon={PhoneIncoming} value={inboundCount} label="Inbound" />
                <DialogStat icon={PhoneOutgoing} value={outboundCount} label="Outbound" />
                <DialogStat icon={Clock} value={formatDuration(talkSeconds)} label="Talk time" />
              </div>

              <Stagger gap={0.04} className="space-y-3">
                {logs.map((callLog, index) => (
                  <StaggerItem key={index} className={DIALOG_ROW}>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pd-primary-tint text-pd-primary">
                        <User className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold text-pd-ink">{callLog.caller_name}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[12px] text-pd-subtle">
                          <Clock className="size-3" />
                          {callLog.call_time}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge
                          className={`${callLog.call_status === "outbound"
                            ? "bg-pd-info-bg text-pd-info"
                            : "bg-pd-success-bg text-pd-success"
                            } text-[11px] font-bold`}
                        >
                          {callLog.call_status === "outbound" ? "📤 Outbound" : "📥 Inbound"}
                        </Badge>
                        {callLog.transfer && (
                          <Badge variant="warning" className="text-[11px] font-bold">
                            ↗ Transferred
                          </Badge>
                        )}
                      </div>
                      {callLog.recording_url && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button variant="outline" size="sm" asChild>
                            <a href={callLog.recording_url} target="_blank" rel="noopener noreferrer">
                              <Play className="h-3.5 w-3.5" />
                              Play
                            </a>
                          </Button>
                          <Button variant="outline" size="sm" asChild>
                            <a href={callLog.recording_url} download>
                              <Download className="h-3.5 w-3.5" />
                              Download
                            </a>
                          </Button>
                        </div>
                      )}
                    </div>

                    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 border-t border-pd-divider pt-3 sm:grid-cols-4">
                      <div>
                        <dt className={EYEBROW}>Duration</dt>
                        <dd className="mt-0.5 font-pd-display text-[14px] font-bold tabular-nums text-pd-ink">
                          {formatDuration(callLog.duration)}
                        </dd>
                      </div>
                      <div>
                        <dt className={EYEBROW}>Speed to Lead</dt>
                        <dd className="mt-0.5 font-pd-display text-[14px] font-bold tabular-nums text-pd-ink">
                          {formatDuration(callLog.speed_to_lead)}
                        </dd>
                      </div>
                      <div>
                        <dt className={EYEBROW}>Group</dt>
                        <dd className="mt-0.5 truncate text-[13px] font-semibold text-pd-ink">{callLog.group || "—"}</dd>
                      </div>
                      <div>
                        <dt className={EYEBROW}>From → To</dt>
                        <dd className="mt-0.5 truncate font-mono text-[12.5px] font-semibold tabular-nums text-pd-ink">
                          {callLog.from_number || "—"}
                          <span className="mx-1.5 text-pd-chevron">→</span>
                          {callLog.to_number || "—"}
                        </dd>
                      </div>
                    </dl>
                  </StaggerItem>
                ))}
              </Stagger>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={DIALOG_FOOTER}>
          <DialogClose asChild>
            <Button variant="outline">Close</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ── Member AI analysis (Members tab: "analyze this agent's last N calls") ────
// Runs live in a module-level store so closing the dialog does NOT cancel the
// analysis — the user is told they'll be notified, and a sonner toast fires on
// completion whether or not the dialog is still open. Reopening the dialog
// re-attaches to the same run/result.
const memberRuns = new Map() // member name -> { status, total, done, calls, failed, error }
const memberRunListeners = new Set()
const notifyMemberRuns = () => memberRunListeners.forEach((l) => l())

const MEMBER_ANALYSIS_MAX = 50
const MEMBER_ANALYSIS_BATCH = 15 // mirrors the backend per-request cap

async function startMemberAnalysis(name, total) {
  const run = { status: "running", total, done: 0, calls: [], failed: 0, error: null }
  memberRuns.set(name, run)
  notifyMemberRuns()
  // Sidebar "background tasks" indicator (lib/jobs-store.js).
  const jobId = startJob(`Analyzing ${name}'s calls`, {
    detail: `Up to ${plural(total, "recent call")} — results land in the Members tab.`,
  })
  try {
    let before = null
    while (run.done < total) {
      const res = await apiRequest("/api/call-analysis/member/analyze", {
        method: "POST",
        body: JSON.stringify({
          agent_name: name,
          limit: Math.min(MEMBER_ANALYSIS_BATCH, total - run.done),
          before,
        }),
      })
      if (res.status === 402) throw new Error("Out of Birdy Credits — top up to run analyses.")
      if (!res.ok) throw new Error("Analysis request failed.")
      const data = await res.json()
      run.calls.push(...(data.calls || []))
      run.failed += data.counts?.failed || 0
      run.done += data.counts?.selected || 0
      before = data.next_before
      notifyMemberRuns()
      // Fewer recorded calls exist than requested — stop cleanly.
      if (!before || !(data.counts?.selected > 0) || data.counts?.remaining === 0) break
    }
    run.status = "done"
    finishJob(jobId)
    toast.success(`Call analysis for ${name} is ready`, {
      description: `${plural(run.calls.filter((c) => c.summary).length, "call")} analyzed. Open their Analyze dialog in the Members tab to view.`,
    })
  } catch (e) {
    run.status = "error"
    run.error = e?.message || "Analysis failed."
    finishJob(jobId, { status: "error", detail: run.error })
    toast.error(`Call analysis for ${name} failed`, { description: run.error })
  }
  notifyMemberRuns()
}

const OUTCOME_STYLES = {
  connected: "bg-pd-success-bg text-pd-success",
  appointment_set: "bg-pd-success-bg text-pd-success",
  callback_promised: "bg-pd-info-bg text-pd-info",
  voicemail: "bg-pd-warning-bg text-pd-amber",
  no_answer: "bg-pd-divider text-pd-body",
  not_interested: "bg-pd-danger-bg text-pd-danger",
  wrong_number: "bg-pd-danger-bg text-pd-danger",
  other: "bg-pd-divider text-pd-body",
}

const parseOutcome = (summary) => {
  const m = /OUTCOME:\s*([a-z_]+)/i.exec(summary || "")
  return m ? m[1].toLowerCase() : null
}

function MemberAnalyzeDialog({ member }) {
  const [open, setOpen] = useState(false)
  const [countInput, setCountInput] = useState("10")
  const [estimate, setEstimate] = useState(null)
  const [estimating, setEstimating] = useState(false)
  const [, forceRerender] = useState(0)

  const name = member.name && member.name !== "—" ? member.name : null
  const run = name ? memberRuns.get(name) : null
  const count = Math.min(MEMBER_ANALYSIS_MAX, Math.max(1, Number(countInput) || 10))

  // Re-render on run-store updates (progress ticks, completion) while open.
  useEffect(() => {
    if (!open) return
    const listener = () => forceRerender((n) => n + 1)
    memberRunListeners.add(listener)
    return () => memberRunListeners.delete(listener)
  }, [open])

  // Debounced cost estimate — refetched when the dialog opens or N changes.
  useEffect(() => {
    if (!open || !name) return
    let cancelled = false
    setEstimating(true)
    const t = setTimeout(async () => {
      try {
        const res = await apiRequest(
          `/api/call-analysis/member/estimate?agent_name=${encodeURIComponent(name)}&limit=${count}`,
        )
        const data = res.ok ? await res.json() : null
        if (!cancelled) setEstimate(data)
      } catch {
        if (!cancelled) setEstimate(null)
      } finally {
        if (!cancelled) setEstimating(false)
      }
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [open, name, count])

  if (!name) return <span className="text-sm text-pd-subtle">—</span>

  const running = run?.status === "running"
  const analyzed = (run?.calls || []).filter((c) => c.summary)
  const outcomes = analyzed.reduce((acc, c) => {
    const o = parseOutcome(c.summary) || "other"
    acc[o] = (acc[o] || 0) + 1
    return acc
  }, {})

  const resetRun = () => { memberRuns.delete(name); notifyMemberRuns() }
  const subtitle = running
    ? `Transcribing and reviewing ${name}'s recordings.`
    : run?.status === "done"
      ? `${analyzed.length} of ${plural(run.total, "recent call")} analyzed.`
      : run?.status === "error"
        ? "The analysis didn't finish."
        : `Pick how many of ${name}'s recent calls to review.`

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          {running ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-pd-primary" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-pd-primary" />
          )}
          {running ? `${run.done}/${run.total}` : "Analyze"}
        </Button>
      </DialogTrigger>
      <DialogContent className={`w-[min(760px,94vw)] max-h-[85vh] ${DIALOG_SHELL}`} showCloseButton={false}>
        {/* Header */}
        <div className={DIALOG_HEADER}>
          <DialogTitle className={DIALOG_TITLE}>AI Call Analysis — {name}</DialogTitle>
          <p className={DIALOG_SUBTITLE}>{subtitle}</p>
        </div>

        {/* Body */}
        <div className={DIALOG_BODY}>
          {/* Setup: how many calls + cost estimate */}
          {!run && (
            <div className="space-y-4">
              <div className={`${DIALOG_SECTION} space-y-4`}>
                <div className="space-y-2">
                  <label htmlFor={`member-analysis-count-${member.id ?? name}`} className={DIALOG_LABEL}>
                    Last how many calls? (1–{MEMBER_ANALYSIS_MAX})
                  </label>
                  <Input
                    id={`member-analysis-count-${member.id ?? name}`}
                    type="number"
                    min={1}
                    max={MEMBER_ANALYSIS_MAX}
                    value={countInput}
                    onChange={(e) => setCountInput(e.target.value)}
                    className="w-32"
                  />
                </div>

                <div className="rounded-xl border border-pd-border bg-pd-canvas px-4 py-3">
                  {estimating ? (
                    <div className="space-y-2" aria-hidden="true">
                      <Skeleton className="h-5 w-40" />
                      <Skeleton className="h-3 w-64" />
                    </div>
                  ) : estimate ? (
                    estimate.calls_found === 0 ? (
                      <span className={DIALOG_HELP}>No recorded calls found for this member.</span>
                    ) : (
                      <div className="flex items-center gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pd-primary-tint text-pd-primary">
                          <Coins className="size-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-pd-display text-[18px] font-bold leading-none tabular-nums text-pd-ink">
                            ~{estimate.estimated_credits} credits
                            <span className="ml-2 font-sans text-[12px] font-normal text-pd-subtle">estimated</span>
                          </p>
                          <p className={`${DIALOG_HELP} mt-1`}>
                            {estimate.calls_found} recorded {estimate.calls_found === 1 ? "call" : "calls"}
                            {estimate.calls_found < estimate.requested && ` (only ${estimate.calls_found} of ${estimate.requested} requested exist)`}
                            {" · "}{estimate.total_minutes} min of audio
                            {estimate.already_transcribed > 0 && ` · ${estimate.already_transcribed} already transcribed (free)`}
                          </p>
                        </div>
                      </div>
                    )
                  ) : (
                    <span className={DIALOG_HELP}>Couldn&apos;t fetch a cost estimate.</span>
                  )}
                </div>

                <p className={DIALOG_HELP}>
                  Recordings are transcribed and reviewed by AI. You can close this window while it runs — you&apos;ll be
                  notified when the analysis is done.
                </p>
              </div>
            </div>
          )}

          {/* Progress */}
          {running && (
            <div className={`${DIALOG_SECTION} space-y-4`}>
              <BirdyRow state="loading">
                <span className="chat-shimmer text-[13px] font-semibold">
                  Analyzing calls… {run.done}/{run.total}
                </span>
              </BirdyRow>
              <div className="space-y-2 pl-9" aria-hidden="true">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-5/6" />
                <Skeleton className="h-3 w-2/3" />
              </div>
              <p className={`${DIALOG_HELP} pl-9`}>
                Transcribing and reviewing {name}&apos;s recordings. Feel free to close this window — you&apos;ll be
                notified when it&apos;s done.
              </p>
            </div>
          )}

          {/* Error */}
          {run?.status === "error" && (
            <div className={`${DIALOG_SECTION} flex items-start gap-3`}>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pd-danger-bg text-pd-danger">
                <AlertTriangle className="size-4" aria-hidden="true" />
              </span>
              <p className="text-[13.5px] text-pd-danger">{run.error}</p>
            </div>
          )}

          {/* Results */}
          {run?.status === "done" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row">
                <DialogStat icon={Phone} value={analyzed.length} label="Calls analyzed" />
                <DialogStat icon={CalendarCheck} value={outcomes.appointment_set || 0} label="Appointments set" />
                <DialogStat icon={Timer} value={outcomes.callback_promised || 0} label="Callbacks promised" />
              </div>

              <div className={`${DIALOG_SECTION} space-y-4`}>
                <BirdyRow>
                  {Object.entries(outcomes).map(([o, n]) => (
                    <Badge key={o} className={`${OUTCOME_STYLES[o] || OUTCOME_STYLES.other} text-[11px] font-bold`}>
                      {o.replace(/_/g, " ")}: {n}
                    </Badge>
                  ))}
                  {run.failed > 0 && (
                    <Badge variant="destructive" className="text-[11px] font-bold">
                      {run.failed} failed to transcribe
                    </Badge>
                  )}
                </BirdyRow>

                <Stagger gap={0.04} className="space-y-3">
                  {run.calls.map((c) => (
                    <StaggerItem key={c.call_id} className={`${DIALOG_ROW} border-pd-divider bg-pd-canvas`}>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className={EYEBROW}>
                          {c.started_at ? new Date(c.started_at).toLocaleString() : "—"}
                          {c.lead_name && ` · ${c.lead_name}`}
                          {c.duration_seconds != null && ` · ${Math.floor(c.duration_seconds / 60)}m ${c.duration_seconds % 60}s`}
                        </p>
                        {c.summary && parseOutcome(c.summary) && (
                          <Badge
                            className={`${OUTCOME_STYLES[parseOutcome(c.summary)] || OUTCOME_STYLES.other} text-[11px] font-bold shrink-0`}
                          >
                            {parseOutcome(c.summary).replace(/_/g, " ")}
                          </Badge>
                        )}
                      </div>
                      <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-pd-body">
                        {c.summary ? c.summary.replace(/\n?OUTCOME:.*$/i, "").trim() : (
                          <span className="text-pd-danger">{c.error}</span>
                        )}
                      </p>
                    </StaggerItem>
                  ))}
                </Stagger>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={DIALOG_FOOTER}>
          {!run && (
            <>
              <DialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </DialogClose>
              <Button
                onClick={() => startMemberAnalysis(name, Math.min(count, estimate?.calls_found ?? count))}
                disabled={estimating || !estimate || estimate.calls_found === 0}
                className="gap-2"
              >
                <Sparkles className="h-4 w-4" />
                Analyze
              </Button>
            </>
          )}
          {running && (
            <DialogClose asChild>
              <Button variant="outline">Close</Button>
            </DialogClose>
          )}
          {run?.status === "error" && (
            <>
              <DialogClose asChild>
                <Button variant="outline">Close</Button>
              </DialogClose>
              <Button onClick={resetRun}>Try again</Button>
            </>
          )}
          {run?.status === "done" && (
            <>
              <Button variant="outline" onClick={resetRun} className="gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-pd-primary" />
                New analysis
              </Button>
              <DialogClose asChild>
                <Button>Close</Button>
              </DialogClose>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

const MEMBER_AI_CELL = (_v, row) => <MemberAnalyzeDialog member={row} />

// ── Column definitions per tab ───────────────────────────────────────────────
// Under the client's name: how many of the window's new leads got a call.
// Both halves of that ratio already have a column, but the ratio is the fact
// a reader actually wants, and it does not earn a column of its own.
const REACH_SUB = (row) =>
  row.total_leads > 0
    ? `${row.leads.toLocaleString()} of ${row.total_leads.toLocaleString()} new leads called · ${Math.round(row.reach_rate * 100)}% reach`
    : null

/**
 * One Overview row. Total Leads and Leads Called are the window's new leads and those of them called, from the
 * CRM cohort funnel (windowLeadReach): the figures Sales Coach chat (get_lead_reach) and Bird's Eye give. They
 * used to be Hot Prospector's whole lead pool, all time, against the leads called in the window (QA5: Aura's
 * "53 of 610 called · 9% reach" for a week with 23 new leads, 18 of them called).
 */
export function toOverviewRow(g, datePreset) {
  const cs = g.hotprospector?.call_stats || {}
  const daily = windowCallTotals(g.hotprospector?.daily_calls, datePreset)
  const { newLeads, called, reach } = windowLeadReach(g)
  return {
    id: g.id,
    name: g.name || "Unnamed Client",
    ghl_location_id: g.ghl_location_id,
    total_leads: newLeads,
    leads: called,
    reach_rate: reach ?? 0,
    // Calls per day inside the window, for the row's sparkline — the
    // same days total_calls sums, so the curve and the figure agree.
    trend: windowCallSeries(g.hotprospector?.daily_calls, datePreset),
    total_calls: daily.calls,
    inbound: daily.inbound,
    outbound: daily.outbound,
    transfers: cs.transfers ?? 0,
    talk_time: daily.talk,
    original: g,
  }
}

const TREND_CELL = (_v, row) => <Sparkline values={row.trend} label={`${row.name} calls`} />

export const OVERVIEW_COLUMNS = [
  { id: "name", label: "Client", sortable: true, sub: REACH_SUB },
  // Not sortable: an array has no order, and the figures it summarises are
  // sortable in the columns beside it.
  { id: "trend", label: "Trend", sortable: false, align: "left", icons: HP, cell: TREND_CELL },
  // The window's new leads and those of them called, from the CRM cohort funnel (toOverviewRow), so GHL's icon.
  { id: "total_leads", label: "New leads", sortable: true, icons: GHL },
  { id: "leads", label: "New leads called", sortable: true, icons: GHL },
  { id: "total_calls", label: "Total Calls", sortable: true, icons: HP },
  { id: "inbound", label: "Inbound", sortable: true, icons: HP },
  { id: "outbound", label: "Outbound", sortable: true, icons: HP },
  { id: "transfers", label: "Transfers", sortable: true, icons: HP },
  { id: "talk_time", label: "Talk Time (min)", sortable: true, icons: HP },
]

const STATUS_CELL = (_v, row) => (
  <Badge
    variant={row.status === "Inactive" ? "destructive" : "success"}
    className="text-[11px] font-bold"
  >
    {row.status || "Active"}
  </Badge>
)

const CALLS_CELL = (_v, row) =>
  row.call_logs_count > 0 ? (
    <CallLogsDialog lead={row} />
  ) : (
    <span className="text-sm text-pd-subtle">No calls</span>
  )

const DATE_CELL = (v) => (v ? new Date(v).toLocaleDateString() : "—")

const LEAD_COLUMNS = [
  { id: "name", label: "Name", sortable: true },
  { id: "client", label: "Client", sortable: true, icons: HP },
  { id: "email", label: "Email", sortable: true, icons: HP },
  { id: "phone", label: "Phone", sortable: true, icons: HP },
  { id: "company", label: "Company", sortable: true, icons: HP },
  { id: "location", label: "Location", sortable: true, icons: HP },
  { id: "first_call", label: "First Call", sortable: true, icons: HP, cell: DATE_CELL },
  { id: "last_call", label: "Last Call", sortable: true, icons: HP, cell: DATE_CELL },
  { id: "calls", label: "Call Logs", sortable: true, icons: HP, align: "left", cell: CALLS_CELL },
  { id: "status", label: "Status", sortable: true, cell: STATUS_CELL },
]

const MEMBER_COLUMNS = [
  { id: "name", label: "Name", sortable: true },
  { id: "email", label: "Email", sortable: true, icons: HP },
  { id: "phone", label: "Phone", sortable: true, icons: HP },
  { id: "status", label: "Status", sortable: true, icons: HP, cell: STATUS_CELL },
  { id: "outbound", label: "Outbound", sortable: true, icons: HP },
  { id: "inbound", label: "Inbound", sortable: true, icons: HP },
  { id: "answered", label: "Answered", sortable: true, icons: HP },
  { id: "answer_rate", label: "Answer Rate", sortable: true, icons: HP },
  { id: "convos", label: "Convos", sortable: true, icons: HP },
  { id: "appts", label: "Appts", sortable: true, icons: HP },
  { id: "talk_min", label: "Talk (min)", sortable: true, icons: HP },
  { id: "ai", label: "AI Analysis", cell: MEMBER_AI_CELL },
]

const DIRECTION_CELL = (_v, row) => (
  <Badge
    className={`${row.direction === "outbound"
      ? "bg-pd-info-bg text-pd-info"
      : "bg-pd-success-bg text-pd-success"
      } text-[11px] font-bold`}
  >
    {row.direction === "outbound" ? "Outbound" : "Inbound"}
  </Badge>
)

const DURATION_CELL = (v) => {
  const mins = Math.floor((v || 0) / 60)
  const secs = (v || 0) % 60
  return `${mins}m ${secs}s`
}

const CALL_TIME_CELL = (v) => (v ? new Date(v).toLocaleString() : "—")

const RECORDING_CELL = (_v, row) =>
  row.recording_url ? (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon-sm" asChild>
        <a href={row.recording_url} target="_blank" rel="noopener noreferrer" title="Play recording">
          <Play className="h-3.5 w-3.5" />
        </a>
      </Button>
      <Button variant="outline" size="icon-sm" asChild>
        <a href={row.recording_url} download title="Download recording">
          <Download className="h-3.5 w-3.5" />
        </a>
      </Button>
    </div>
  ) : (
    <span className="text-sm text-pd-subtle">—</span>
  )

// ── Per-call AI analysis (Calls tab: sparkle button next to play/download) ──
// Rows here come from the HotProspector cache and carry no Mongo id, so the
// backend is addressed by recording_url (POST /api/call_logs/analyze matches
// it against call_logs, or analyzes ad-hoc if the cron hasn't synced it yet).
// The request registers in lib/jobs-store.js so the sidebar shows it, and the
// verdict is cached server-side — re-clicking an analyzed call is instant.

function parseAnalysisSections(text) {
  const grab = (label) => {
    const re = new RegExp(
      `${label}:\\s*([\\s\\S]*?)(?=\\n?\\s*(?:WHAT HAPPENED|WHAT WENT WRONG|COACHING|OUTCOME):|$)`,
      "i",
    )
    return re.exec(text || "")?.[1]?.trim() || null
  }
  return {
    happened: grab("WHAT HAPPENED"),
    wrong: grab("WHAT WENT WRONG"),
    coaching: grab("COACHING"),
    outcome: parseOutcome(text),
  }
}

function AnalyzeCell({ row }) {
  const [status, setStatus] = useState("idle") // idle | loading | done
  const [result, setResult] = useState(null)
  const [open, setOpen] = useState(false)

  if (!row.recording_url) return <span className="text-sm text-pd-subtle">—</span>

  const analyze = async () => {
    if (status === "loading") return
    if (result) {
      setOpen(true)
      return
    }
    setStatus("loading")
    const who = row.caller_name && row.caller_name !== "—" ? row.caller_name : row.to_number
    const jobId = startJob(`Analyzing call — ${who}`, {
      detail: "Transcribing and reviewing the recording.",
    })
    try {
      const res = await apiRequest("/api/call_logs/analyze", {
        method: "POST",
        body: JSON.stringify({
          recording_url: row.recording_url,
          agent_name: row.agent_name,
          lead_name: row.caller_name,
          direction: row.direction,
          duration_seconds: row.duration,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 402) throw new Error("Out of Birdy Credits — top up to run analyses.")
      if (!res.ok) throw new Error(data.detail || "Analysis failed.")
      finishJob(jobId)
      setResult(data)
      setStatus("done")
      setOpen(true)
      toast.success("Call analysis ready", {
        description: data.cached ? "Loaded from a previous analysis (free)." : undefined,
      })
    } catch (e) {
      const msg = e?.message || "Analysis failed."
      finishJob(jobId, { status: "error", detail: msg })
      toast.error("Couldn't analyze this call", { description: msg })
      setStatus("idle")
    }
  }

  const sections = result ? parseAnalysisSections(result.analysis) : null

  return (
    <>
      <Button
        variant="outline"
        size="icon-sm"
        onClick={analyze}
        disabled={status === "loading"}
        title={result ? "View AI analysis" : "AI analyze this call"}
      >
        {status === "loading" ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-pd-primary" />
        ) : (
          <Sparkles className={`h-3.5 w-3.5 ${result ? "text-pd-primary" : ""}`} />
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={`w-[min(640px,94vw)] max-h-[85vh] ${DIALOG_SHELL}`} showCloseButton={false}>
          {/* Header */}
          <div className={DIALOG_HEADER}>
            <DialogTitle className={DIALOG_TITLE}>
              Call analysis — {row.caller_name || row.to_number}
            </DialogTitle>
            <div className={`${DIALOG_SUBTITLE} flex flex-wrap items-center gap-x-3 gap-y-1`}>
              {row.agent_name && <span>Agent: <span className="font-semibold text-pd-ink">{row.agent_name}</span></span>}
              <span className="tabular-nums">{DURATION_CELL(row.duration)}</span>
              {row.call_time && <span>{new Date(row.call_time).toLocaleString()}</span>}
            </div>
          </div>

          {/* Body */}
          <div className={DIALOG_BODY}>
            {result && (
              <div className={`${DIALOG_SECTION} space-y-4`}>
                <BirdyRow>
                  {sections?.outcome && (
                    <Badge className={`${OUTCOME_STYLES[sections.outcome] || OUTCOME_STYLES.other} text-[11px] font-bold`}>
                      {sections.outcome.replace(/_/g, " ")}
                    </Badge>
                  )}
                </BirdyRow>
                {sections?.happened ? (
                  <Stagger gap={0.04} className="space-y-3">
                    <AnalysisSection label="What happened" text={sections.happened} />
                    <AnalysisSection label="What went wrong" text={sections.wrong} />
                    <AnalysisSection label="Coaching" text={sections.coaching} />
                  </Stagger>
                ) : (
                  <div className={`${DIALOG_ROW} border-pd-divider bg-pd-canvas`}>
                    <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-pd-body">{result.analysis}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className={DIALOG_FOOTER}>
            <DialogClose asChild>
              <Button variant="outline">Close</Button>
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

function AnalysisSection({ label, text }) {
  if (!text) return null
  return (
    <StaggerItem className={`${DIALOG_ROW} border-pd-divider bg-pd-canvas`}>
      <p className={EYEBROW}>{label}</p>
      <p className="mt-1 text-[13.5px] leading-relaxed text-pd-body">{text}</p>
    </StaggerItem>
  )
}

const ANALYZE_CELL = (_v, row) => <AnalyzeCell row={row} />

const CALL_COLUMNS = [
  { id: "caller_name", label: "Lead", sortable: true, icons: HP },
  { id: "client", label: "Client", sortable: true, icons: HP },
  { id: "direction", label: "Direction", sortable: true, icons: HP, cell: DIRECTION_CELL },
  { id: "duration", label: "Duration", sortable: true, icons: HP, cell: DURATION_CELL },
  { id: "from_number", label: "From", sortable: true, icons: HP },
  { id: "to_number", label: "To", sortable: true, icons: HP },
  { id: "call_time", label: "Call Time", sortable: true, icons: HP, cell: CALL_TIME_CELL },
  { id: "recording", label: "Recording", icons: HP, cell: RECORDING_CELL },
  { id: "analyze", label: "AI", icons: HP, cell: ANALYZE_CELL },
]

const TAB_COLUMNS = { overview: OVERVIEW_COLUMNS, leads: LEAD_COLUMNS, members: MEMBER_COLUMNS, calls: CALL_COLUMNS }

// The section tabs, with the design's 14px leading glyph. Overview and Members
// are hub-only: Overview lists one row per client, and Members is account-wide
// team data with no per-client filter upstream — neither means anything once
// the view is already scoped to a single client.
const SECTION_TABS = [
  { key: "overview", label: "Overview", icon: LayoutGrid, hubOnly: true },
  { key: "leads", label: "Leads", icon: User, hubOnly: false },
  { key: "members", label: "Members", icon: Users, hubOnly: true },
  { key: "calls", label: "Calls", icon: Phone, hubOnly: false },
]

// Ties the tablist to the panel it swaps, for anyone navigating by role.
const TABLE_PANEL_ID = "sales-hub-table-panel"

// Every control in the toolbar row wears the design's dropdown trigger: 38px
// tall, white, hairline border, pill radius, Inter 600 13px.
const TOOLBAR_CHIP =
  "flex h-[38px] cursor-pointer items-center gap-2 rounded-full border border-pd-border bg-pd-surface px-[13px] text-[13px] font-semibold text-pd-body hover:bg-pd-divider" 

const allVisible = (cols) => Object.fromEntries(cols.map((c) => [c.id, true]))

const clampCallsLimit = (n) => Math.min(MAX_CALLS_LIMIT, Math.max(MIN_CALLS_LIMIT, Number(n) || DEFAULT_CALLS_LIMIT))

// ── Calls tab filters: recent-calls count, direction, duration range ──
function CallsFilterDropdown({
  open,
  setOpen,
  recentLimitInput,
  onRecentLimitChange,
  onRecentLimitCommit,
  minLimit,
  maxLimit,
  direction,
  setDirection,
  durationMinMinutes,
  setDurationMinMinutes,
  durationMinSeconds,
  setDurationMinSeconds,
  durationMaxMinutes,
  setDurationMaxMinutes,
  durationMaxSeconds,
  setDurationMaxSeconds,
  onClear,
}) {
  const activeCount = [
    direction !== "all",
    durationMinMinutes !== "" || durationMinSeconds !== "",
    durationMaxMinutes !== "" || durationMaxSeconds !== "",
  ].filter(Boolean).length

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className={TOOLBAR_CHIP}>
          <SlidersHorizontal className="size-[14px]" />
          <span className="hidden lg:inline">Filters</span>
          {activeCount > 0 && (
            <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-pd-primary px-1 text-[11px] font-bold text-white">
              {activeCount}
            </span>
          )}
          <ChevronDown className="size-3" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="bg-pd-surface p-4 w-[340px] space-y-4"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <div className="space-y-1.5" onFocusCapture={(e) => e.stopPropagation()}>
          <label htmlFor="recent-calls-limit" className="text-xs font-medium text-pd-subtle">
            Show last
          </label>
          <div className="flex items-center gap-2">
            <Input
              id="recent-calls-limit"
              type="number"
              min={minLimit}
              max={maxLimit}
              value={recentLimitInput}
              onChange={(e) => onRecentLimitChange(e.target.value)}
              onBlur={onRecentLimitCommit}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === "Enter") e.currentTarget.blur()
              }}
              className="h-9 w-20 text-sm"
            />
            <span className="text-sm text-pd-subtle">calls</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-pd-subtle">Direction</span>
          <div className="flex gap-1">
            {[
              ["all", "All"],
              ["inbound", "Inbound"],
              ["outbound", "Outbound"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDirection(id)}
                className={`flex-1 h-8 rounded-full text-xs font-medium border transition-colors ${
                  direction === id
                    ? "bg-pd-primary text-white border-pd-primary"
                    : "bg-pd-surface text-pd-body border-pd-border hover:bg-pd-divider"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5" onFocusCapture={(e) => e.stopPropagation()}>
          <span className="text-xs font-medium text-pd-subtle">Duration</span>
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              min={0}
              placeholder="Min"
              value={durationMinMinutes}
              onChange={(e) => setDurationMinMinutes(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              className="h-9 text-sm w-14"
            />
            <span className="text-xs text-pd-subtle">m</span>
            <Input
              type="number"
              min={0}
              max={59}
              placeholder="Sec"
              value={durationMinSeconds}
              onChange={(e) => setDurationMinSeconds(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              className="h-9 text-sm w-14"
            />
            <span className="text-xs text-pd-subtle">s</span>
            <span className="text-xs text-pd-subtle">to</span>
            <Input
              type="number"
              min={0}
              placeholder="Max"
              value={durationMaxMinutes}
              onChange={(e) => setDurationMaxMinutes(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              className="h-9 text-sm w-14"
            />
            <span className="text-xs text-pd-subtle">m</span>
            <Input
              type="number"
              min={0}
              max={59}
              placeholder="Sec"
              value={durationMaxSeconds}
              onChange={(e) => setDurationMaxSeconds(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              className="h-9 text-sm w-14"
            />
            <span className="text-xs text-pd-subtle">s</span>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-3 border-t border-pd-divider">
          <Button variant="outline" size="sm" onClick={onClear}>
            Clear
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => setOpen(false)}
            className="flex-1"
          >
            Done
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// ── Leads tab filter: hide leads with no dialer activity ──
function LeadsFilterDropdown({ open, setOpen, hideNoDialerActivity, setHideNoDialerActivity }) {
  const activeCount = hideNoDialerActivity ? 1 : 0

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className={TOOLBAR_CHIP}>
          <SlidersHorizontal className="size-[14px]" />
          <span className="hidden lg:inline">Filters</span>
          {activeCount > 0 && (
            <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-pd-primary px-1 text-[11px] font-bold text-white">
              {activeCount}
            </span>
          )}
          <ChevronDown className="size-3" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="bg-pd-surface p-4 w-[300px] space-y-3">
        <label className="flex items-start gap-2.5 cursor-pointer">
          <Checkbox
            checked={hideNoDialerActivity}
            onCheckedChange={(checked) => setHideNoDialerActivity(!!checked)}
            className="mt-0.5"
          />
          <span className="text-sm">
            <span className="block font-medium text-pd-ink">Hide No-Dialer-Activity Leads</span>
            <span className="block text-xs text-pd-subtle mt-0.5">
              Only show leads the dialer has called in the selected period.
            </span>
          </span>
        </label>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const flattenCalls = (leadsData) =>
  (leadsData || []).flatMap((lead) => {
    const fullName = `${lead.first_name || ""} ${lead.last_name || ""}`.trim() || lead.phone || lead.email || "—"
    return (lead.call_logs || []).map((log, idx) => ({
      id: `${lead.id}-${idx}`,
      caller_name: fullName,
      client: lead.client_name || "—",
      direction: log.call_status === "outbound" ? "outbound" : "inbound",
      duration: log.duration || 0,
      from_number: log.from_number || "—",
      to_number: log.to_number || "—",
      call_time: log.call_time_iso || null,
      recording_url: log.recording_url || null,
      // The dialing agent (log-level caller_name — distinct from the lead
      // name above); labels the per-call AI analysis.
      agent_name: log.caller_name || null,
    }))
  })

// Leads still load the *entire* windowed dataset client-side, so the table
// can sort/paginate across all of it (not just one server page) — matching
// how Overview/Members already work. But pulling it in one shot before
// rendering anything meant a large client sat on a static skeleton for as
// long as its full dataset took (multi-second, worse on "All Clients").
// Split the fetch in two so something real paints almost immediately:
//   1. One small first page, rendered the moment it lands.
//   2. The remainder streamed in behind it at a larger batch size, appended
//      to the table as each concurrent chunk resolves — background loading,
//      visible progress, no second wait before the rest shows up.
const LEADS_FIRST_BATCH_SIZE = 40
const LEADS_BACKGROUND_BATCH_SIZE = 200
const LEADS_BACKGROUND_CONCURRENCY = 6

// showGroupFilter controls the two hub-only tabs (Overview lists one row per
// client; Members is account-wide HotProspector team data with no per-client
// filter available upstream) — neither makes sense once the view is already
// locked to a single client group.
//
// The client selection is controlled when `selectedClientGroup` is passed and
// internal otherwise. The Sales Hub renders the picker itself, in its own
// header row, and so owns the value; /clients/[id] is already scoped to one
// client and never moves it, so it passes nothing and this keeps its own.
/** The backend's count of leads with a call in the range, from the call-center response, or null (QA round 5, B6). */
export function calledLeadsTotalOf(data) {
  const n = data?.called_leads_total ?? data?.meta?.called_leads_total
  return Number.isFinite(n) ? n : null
}

/** The line over the Calls table: "1,234 called leads in this range · the latest 30 calls below". */
export function calledLeadsLine(total, shown) {
  const leads = `${total.toLocaleString("en-GB")} called ${total === 1 ? "lead" : "leads"} in this range`
  return shown > 0 ? `${leads} · the latest ${shown.toLocaleString("en-GB")} ${shown === 1 ? "call" : "calls"} below` : leads
}

/**
 * The clients the agency's call figures leave out, folded under the table in a muted group with the
 * reason for each, so a client set to "no call centre" or paused is accounted for rather than missing.
 */
export function NotCountedGroup({ rows }) {
  return (
    <Disclosure
      label="Not counted in these figures"
      count={rows.length}
      className="mt-3 shrink-0"
      data-testid="not-counted"
    >
      <div className="max-h-56 overflow-y-auto">
        <Table className="text-by-muted">
          <TableHead>
            <Tr>
              <Th>Client</Th>
              <Th>Why</Th>
              <Th>Calls in range</Th>
            </Tr>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <Tr key={r.id ?? r.name}>
                <Td className="text-by-text-2">{r.name}</Td>
                <Td>{r.reason}</Td>
                <Td className="tabular-nums">{r.calls == null ? "–" : r.calls.toLocaleString("en-GB")}</Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      </div>
    </Disclosure>
  )
}

export function CallCentreContent({
  clientGroups,
  groupsLoading,
  datePreset,
  showGroupFilter = true,
  showStatCards = true,
  selectedClientGroup: controlledClientGroup,
  onSelectClientGroup,
  // Called after a client is switched to a call centre from the "not
  // available" panel, so the page can refetch; reloads the page if omitted.
  onCallCentreChanged,
  // In a height-bounded column (Sales Coach's Dashboard tab): the tab row
  // stays put and each table scrolls inside its own card.
  fill = false,
  // The backend's `not_counted` for the range (saleshub-totals backendNotCounted), when it sends one.
  notCounted = null,
  // The backend's client counts for the range (saleshub-totals backendCallCounts), when it sends them (QA round 5, F1).
  callCounts = null,
}) {
  const [activeTab, setActiveTab] = useState(showGroupFilter ? "overview" : "leads")
  const [searchQuery, setSearchQuery] = useState("")

  // Column visibility (one map per tab) + the shared dropdown's open state.
  const [colVis, setColVis] = useState({
    overview: allVisible(OVERVIEW_COLUMNS),
    leads: allVisible(LEAD_COLUMNS),
    members: allVisible(MEMBER_COLUMNS),
    calls: allVisible(CALL_COLUMNS),
  })

  // Leads tab (fully loaded, windowed by the date preset — sorted/paginated client-side).
  const [leads, setLeads] = useState([])
  // True only until the first (small) batch has rendered — the table's own
  // skeleton reads this. Background loading of the remaining batches is
  // tracked separately so the table never re-shows a skeleton once rows exist.
  const [leadsLoading, setLeadsLoading] = useState(false)
  const [leadsBackgroundLoading, setLeadsBackgroundLoading] = useState(false)
  const [leadsTotal, setLeadsTotal] = useState(0)
  // Client filter: "all" or a client_group id. Controlled by the page on the
  // Sales Hub, internal on /clients/[id].
  const [uncontrolledClientGroup, setUncontrolledClientGroup] = useState("all")
  const selectedClientGroup = controlledClientGroup ?? uncontrolledClientGroup
  const setSelectedClientGroup = onSelectClientGroup ?? setUncontrolledClientGroup
  // Whether the client in view has a call centre at all. Every table below is
  // Hot Prospector data; for a client whose `call_log_provider` is "none" they
  // are all correctly, uninformatively empty, and "No leads found" is the
  // wrong answer to why. See lib/call-centre-availability.js.
  const callCentreAvailable = useMemo(
    () => scopeHasCallCentre(clientGroups, selectedClientGroup),
    [clientGroups, selectedClientGroup],
  )
  // Leads tab filter: hide leads with no dialer activity. Sent to the backend
  // as has_calls=true so it's filtered against the whole dataset, not just
  // whatever page/batch has already been fetched.
  const [leadsFilterOpen, setLeadsFilterOpen] = useState(false)
  const [hideNoDialerActivity, setHideNoDialerActivity] = useState(false)

  // Members tab (account-wide HotProspector team).
  const [members, setMembers] = useState([])

  // Calls tab (most recent calls, flattened from the leads endpoint).
  const [calls, setCalls] = useState([])
  const [callsLoading, setCallsLoading] = useState(false)
  // How many leads had a call in the range, from the backend (`called_leads_total`, QA round 5, B6/F3). The table
  // lists the latest calls, a page or two, so without it the tab read as if that was all there was. Null when not sent.
  const [calledLeadsTotal, setCalledLeadsTotal] = useState(null)
  const [recentCallsLimit, setRecentCallsLimit] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.SALES_HUB_CALLS_LIMIT)
      return stored ? clampCallsLimit(stored) : DEFAULT_CALLS_LIMIT
    } catch {
      return DEFAULT_CALLS_LIMIT
    }
  })
  // Raw text of the limit input, kept separate from recentCallsLimit so the
  // field can be freely edited (including a transient empty string while the
  // user backspaces) without being clamped back to a value on every keystroke.
  const [callsLimitInput, setCallsLimitInput] = useState(String(recentCallsLimit))
  const commitCallsLimit = () => setRecentCallsLimit(clampCallsLimit(callsLimitInput))
  // Calls tab filters (client-side, applied on top of the fetched batch).
  const [callsFilterOpen, setCallsFilterOpen] = useState(false)
  const [callDirection, setCallDirection] = useState("all")
  const [callDurationMinMinutes, setCallDurationMinMinutes] = useState("")
  const [callDurationMinSeconds, setCallDurationMinSeconds] = useState("")
  const [callDurationMaxMinutes, setCallDurationMaxMinutes] = useState("")
  const [callDurationMaxSeconds, setCallDurationMaxSeconds] = useState("")
  const clearCallFilters = () => {
    setCallDirection("all")
    setCallDurationMinMinutes("")
    setCallDurationMinSeconds("")
    setCallDurationMaxMinutes("")
    setCallDurationMaxSeconds("")
  }

  // ── Overview rows: one per client, windowed call KPIs from /api/client-groups ──
  //
  // total_calls/inbound/outbound/talk_time come from hotprospector.daily_calls
  // (windowCallTotals), the same per-day series the Sales-Hub trend chart
  // sums, rather than hotprospector.call_stats: that preset cache only
  // refreshes once a day per location (hp-tick's cron cadence) so it can run
  // stale against current storage, and drifted from the chart's own totals
  // for exactly that reason. transfers stay on call_stats; total_leads and
  // leads are the window's new leads and those called (toOverviewRow).
  const overviewRows = useMemo(
    () => (clientGroups || []).map((g) => toOverviewRow(g, datePreset)),
    [clientGroups, datePreset],
  )

  // Apply the top-right client-filter selection, then hide 0-call clients from
  // this view only — clientGroups/overviewRows themselves are untouched, so the
  // Leads/Members tabs (which don't read overviewRows) are unaffected. This just
  // narrows what the Overview table (and its derived stat cards) renders.
  // The agency view rows the clients Bird's Eye counts: active, with a call centre (saleshub-totals).
  const agencyIds = useMemo(() => new Set(agencyCallGroups(clientGroups).map((g) => g.id)), [clientGroups])
  const filteredOverview = useMemo(
    () =>
      (selectedClientGroup === "all"
        ? overviewRows.filter((r) => agencyIds.has(r.id))
        : overviewRows.filter((r) => r.id === selectedClientGroup)
      ).filter((r) => r.total_calls > 0),
    [overviewRows, selectedClientGroup, agencyIds],
  )

  // The clients those rows leave out, and why: shown in their own muted group, never dropped (QA round 4, F2).
  const notCountedRows = useMemo(
    () => (selectedClientGroup === "all" ? notCountedCallClients(clientGroups, datePreset, notCounted) : []),
    [clientGroups, datePreset, notCounted, selectedClientGroup],
  )

  // The selected client's GHL location id (drives the Leads fetch); null for "all".
  const selectedLocationId = useMemo(() => {
    if (selectedClientGroup === "all") return null
    return (clientGroups || []).find((g) => g.id === selectedClientGroup)?.ghl_location_id || null
  }, [clientGroups, selectedClientGroup])

  // ── Stat cards: windowed totals across clients ──
  const totals = useMemo(
    () =>
      filteredOverview.reduce(
        (acc, r) => ({
          leads: acc.leads + (r.leads || 0),
          calls: acc.calls + (r.total_calls || 0),
          inbound: acc.inbound + (r.inbound || 0),
          outbound: acc.outbound + (r.outbound || 0),
        }),
        { leads: 0, calls: 0, inbound: 0, outbound: 0 },
      ),
    [filteredOverview],
  )

  // ── Fetch leads (Leads tab) whenever the window / drill changes ──
  //    Still ends up pulling every page (sorting/pagination in the table
  //    operates on the full windowed dataset, not just one server page), but
  //    renders the first small batch immediately and streams the rest in
  //    behind it — see the LEADS_FIRST_BATCH_SIZE comment above.
  useEffect(() => {
    if (activeTab !== "leads") return
    let cancelled = false
    const run = async () => {
      setLeadsLoading(true)
      setLeadsBackgroundLoading(false)
      setLeadsTotal(0)
      try {
        const { start_date, end_date } = presetToDateRange(datePreset)
        const baseParams = {}
        if (selectedLocationId) baseParams.location_id = selectedLocationId
        if (start_date) baseParams.start_date = start_date
        if (end_date) baseParams.end_date = end_date
        if (hideNoDialerActivity) baseParams.has_calls = "true"

        const fetchBatch = async (skip, limit) => {
          const qs = new URLSearchParams({
            ...baseParams,
            skip: String(skip),
            limit: String(limit),
          })
          const res = await apiRequest(`/api/hotprospector/call-center?${qs.toString()}`)
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return res.json()
        }

        // Small first page — get real rows on screen as fast as possible
        // instead of holding a skeleton for however long the full dataset takes.
        // Nothing has rendered yet at this point, so a failure here still
        // clears to empty (the outer catch below) — same as the old behavior.
        const first = await fetchBatch(0, LEADS_FIRST_BATCH_SIZE)
        if (cancelled) return
        const firstBatch = first.data || []
        const total = first.meta?.total ?? firstBatch.length
        setLeads(firstBatch.map(mapLead))
        setLeadsTotal(total)
        setLeadsLoading(false)

        // Remainder streams in behind it: larger batches, capped concurrency,
        // appended to the table as each concurrent chunk resolves rather than
        // waiting for the entire dataset before anything past the first page
        // is visible. Its own try/catch: the first batch is already on
        // screen by now, so a background-page failure (e.g. one request
        // times out) should leave those rows in place and just stop
        // background loading — not wipe out what the user is already
        // looking at the way a failure before any render would.
        const remainingSkips = []
        for (let skip = firstBatch.length; skip < total; skip += LEADS_BACKGROUND_BATCH_SIZE) {
          remainingSkips.push(skip)
        }

        if (remainingSkips.length > 0) {
          setLeadsBackgroundLoading(true)
          try {
            for (let i = 0; i < remainingSkips.length; i += LEADS_BACKGROUND_CONCURRENCY) {
              if (cancelled) return
              const chunk = remainingSkips.slice(i, i + LEADS_BACKGROUND_CONCURRENCY)
              const results = await Promise.all(chunk.map((skip) => fetchBatch(skip, LEADS_BACKGROUND_BATCH_SIZE)))
              if (cancelled) return
              const newLeads = results.flatMap((data) => (data.data || []).map(mapLead))
              setLeads((prev) => [...prev, ...newLeads])
            }
          } catch (err) {
            if (!cancelled) console.error("Error loading remaining call-center leads (keeping what's loaded so far):", err)
          } finally {
            if (!cancelled) setLeadsBackgroundLoading(false)
          }
        }
      } catch (err) {
        if (cancelled) return
        console.error("Error loading call-center leads:", err)
        setLeads([])
      } finally {
        if (!cancelled) {
          setLeadsLoading(false)
          setLeadsBackgroundLoading(false)
        }
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [activeTab, datePreset, selectedLocationId, hideNoDialerActivity])

  // ── Fetch members (team + per-day dashboard metrics) on preset change ──
  //    getMemberDashboardData is a per-day snapshot, so we pass the selected
  //    window's end date (today when "maximum"/no end date). Account-wide only
  //    (no per-client filter upstream) — skip entirely when scoped to one
  //    client group so a single-client page never fetches/shows other clients'
  //    agents.
  useEffect(() => {
    if (!showGroupFilter) return
    let cancelled = false
    const run = async () => {
      try {
        const { start_date, end_date } = presetToDateRange(datePreset)
        const params = new URLSearchParams()
        if (start_date) params.set("start_date", start_date)
        if (end_date) params.set("end_date", end_date)
        const q = params.toString()
        const res = await apiRequest(`/api/hotprospector/members/dashboard${q ? `?${q}` : ""}`)
        if (!res.ok) {
          if (!cancelled) setMembers([])
          return
        }
        const data = await res.json()
        if (cancelled) return
        setMembers(
          (data.data || []).map((m) => {
            const db = m.dashboard || {}
            return {
              id: m.memberId,
              name: `${m.first_name || ""} ${m.last_name || ""}`.trim() || m.email || "—",
              email: m.email || "—",
              phone: m.mobile || m.direct_number || m.inbound_phone || "—",
              status: m.member_status || "Active",
              outbound: Number(db.outboundCall) || 0,
              inbound: Number(db.inboundCall) || 0,
              answered: Number(db.answered_calls) || 0,
              answer_rate: db.answer_rate || "—",
              convos: Number(db.convos) || 0,
              appts: Number(db.Appts) || 0,
              talk_min: Number(db.talkMin) || 0,
            }
          }),
        )
      } catch {
        if (!cancelled) setMembers([])
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [datePreset, showGroupFilter])

  // Persist the user-configured "recent calls" count across sessions, and
  // keep the (freely-editable) input text in sync with the committed value.
  useEffect(() => {
    setCallsLimitInput(String(recentCallsLimit))
    try {
      localStorage.setItem(STORAGE_KEYS.SALES_HUB_CALLS_LIMIT, String(recentCallsLimit))
    } catch {
      // localStorage unavailable (e.g. private mode) — setting just won't persist.
    }
  }, [recentCallsLimit])

  // ── Fetch calls (Calls tab): pull enough leads' call logs, flatten, sort by
  //    recency, and keep only the user-configured number of most recent calls.
  // What the Calls table last finished loading. Until it matches what is asked for, the table shows
  // its skeleton: the first paint after switching tabs used to say "No data available" before the
  // fetch had even started.
  const callsKey = `${datePreset}|${selectedLocationId ?? "all"}|${recentCallsLimit}`
  const [callsLoadedFor, setCallsLoadedFor] = useState(null)
  useEffect(() => {
    if (activeTab !== "calls") return
    let cancelled = false
    const run = async () => {
      setCallsLoading(true)
      try {
        const { start_date, end_date } = presetToDateRange(datePreset)
        const qs = new URLSearchParams({
          skip: "0",
          limit: String(
            Math.min(MAX_LEADS_TO_FETCH, Math.max(recentCallsLimit * CALLS_FETCH_MULTIPLIER, MIN_CALLS_TO_FETCH)),
          ),
        })
        // Only leads with a call in the window. Without it the first page of the window's 30,000 leads
        // were almost all never dialled, so the tab said "No data available" beside 3,684 calls (QA round 4, F4).
        qs.set("has_calls", "true")
        if (selectedLocationId) qs.set("location_id", selectedLocationId)
        if (start_date) qs.set("start_date", start_date)
        if (end_date) qs.set("end_date", end_date)
        const res = await apiRequest(`/api/hotprospector/call-center?${qs.toString()}`)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (cancelled) return
        const sorted = flattenCalls(data.data).sort(
          (a, b) => new Date(b.call_time || 0) - new Date(a.call_time || 0),
        )
        setCalls(sorted.slice(0, recentCallsLimit))
        setCalledLeadsTotal(calledLeadsTotalOf(data))
      } catch (err) {
        if (cancelled) return
        console.error("Error loading recent calls:", err)
        setCalls([])
        setCalledLeadsTotal(null)
      } finally {
        if (!cancelled) {
          setCallsLoading(false)
          setCallsLoadedFor(callsKey)
        }
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [activeTab, datePreset, selectedLocationId, recentCallsLimit, callsKey])

  // Apply the Calls-tab filter dropdown (direction / duration) client-side.
  const filteredCalls = useMemo(() => {
    const hasMin = callDurationMinMinutes !== "" || callDurationMinSeconds !== ""
    const hasMax = callDurationMaxMinutes !== "" || callDurationMaxSeconds !== ""
    const minSecs = hasMin ? (Number(callDurationMinMinutes) || 0) * 60 + (Number(callDurationMinSeconds) || 0) : null
    const maxSecs = hasMax ? (Number(callDurationMaxMinutes) || 0) * 60 + (Number(callDurationMaxSeconds) || 0) : null
    return calls.filter((c) => {
      if (callDirection !== "all" && c.direction !== callDirection) return false
      const secs = c.duration || 0
      if (minSecs !== null && secs < minSecs) return false
      if (maxSecs !== null && secs > maxSecs) return false
      return true
    })
  }, [calls, callDirection, callDurationMinMinutes, callDurationMinSeconds, callDurationMaxMinutes, callDurationMaxSeconds])

  const mapLead = (lead) => {
    const fullName = `${lead.first_name || ""} ${lead.last_name || ""}`.trim()
    const logs = lead.call_logs || []
    // Only dates a HP lead carries are its call times; expose first/last (windowed).
    const isos = logs.map((l) => l.call_time_iso).filter(Boolean).sort()
    // Coerce to a real number — the API can send call_logs_count as a string,
    // which would make the table's comparator sort it lexicographically.
    const callsCount = Number(lead.call_logs_count ?? logs.length) || 0
    return {
      id: lead.id,
      name: fullName || lead.phone || lead.email || "—",
      client: lead.client_name || "—",
      email: lead.email || "—",
      phone: lead.phone || lead.mobile || "—",
      company: lead.company || "—",
      location: [lead.city, lead.state].filter(Boolean).join(", ") || "—",
      first_call: isos[0] || null,
      last_call: isos[isos.length - 1] || null,
      call_logs: logs,
      call_logs_count: callsCount,
      // "calls" is the sort key for the Call Logs column; the cell itself
      // renders from call_logs/call_logs_count above.
      calls: callsCount,
      status: "Active",
    }
  }

  // Names the current scope for the Leads tab's "showing this client only" chip.
  const selectedClientLabel = useMemo(() => {
    if (selectedClientGroup === "all") return "All Clients"
    return (clientGroups || []).find((g) => g.id === selectedClientGroup)?.name || "All Clients"
  }, [selectedClientGroup, clientGroups])

  // ── Drill from an Overview client row into the Leads tab ──
  const handleDrillIn = (group) => {
    if (!group?.id) return
    setSelectedClientGroup(group.id)
    setActiveTab("leads")
  }

  // ── Column-visibility dropdown wiring (operates on the active tab's columns) ──
  const sectionTabs = useMemo(
    () => SECTION_TABS.filter((t) => showGroupFilter || !t.hubOnly),
    [showGroupFilter],
  )

  const activeColumns = TAB_COLUMNS[activeTab]
  const activeVis = colVis[activeTab]

  // ── Saved column views ─────────────────────────────────────────────────
  // Scoped per tab, like Marketing: each of the four tables has its own column
  // set, so its own views. The key is shared between the Sales Hub and
  // /clients/[id], which draw the same tables.
  const applyColumnView = useCallback((s) => {
    if (!Array.isArray(s.visibleColumns)) return
    const on = new Set(s.visibleColumns)
    setColVis((prev) => ({
      ...prev,
      [activeTab]: Object.fromEntries(
        TAB_COLUMNS[activeTab].map((c, i) => [c.id, i === 0 || on.has(c.id)]),
      ),
    }))
  }, [activeTab])

  const pageViews = usePageViews(`cc_${activeTab}`, { onApply: applyColumnView })

  // Everything on these tables comes from Hot Prospector except the leading
  // identity column and the locally derived status, which carry no badge.
  const columnCatalogue = useMemo(
    () => activeColumns.map((c) => ({
      id: c.id,
      label: c.label,
      source: c.icons === HP ? "hotprospector" : undefined,
    })),
    [activeColumns],
  )

  useRememberViewCatalogue(`cc_${activeTab}`, {
    label: `Sales Hub · ${SECTION_TABS.find((t) => t.key === activeTab)?.label ?? activeTab}`,
    path: "/Sales-Hub",
    columns: columnCatalogue,
  })

  const columnSources = useMemo(
    () => (columnCatalogue.some((c) => c.source === "hotprospector")
      ? [{ id: "all", label: "All" }, { id: "hotprospector", label: "HP" }]
      : [{ id: "all", label: "All" }]),
    [columnCatalogue],
  )

  const visibleColumnIds = activeColumns.filter((c) => activeVis[c.id]).map((c) => c.id)

  const setVisibleColumnIds = (ids) => {
    const on = new Set(ids)
    setColVis((prev) => ({
      ...prev,
      [activeTab]: Object.fromEntries(
        activeColumns.map((c, i) => [c.id, i === 0 || on.has(c.id)]),
      ),
    }))
  }

  // "Default" restores this tab's baseline: every column on.
  const defaultColumnIds = activeColumns.map((c) => c.id)

  const StatCard = ({ label, value, desc, Icon }) => (
    <Card className="border border-pd-border rounded-xl shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm text-pd-muted font-medium">{label}</CardTitle>
        <div className="h-7 w-7 bg-pd-primary-tint rounded-xl text-center flex items-center justify-center">
          <Icon className="h-5 w-5 text-pd-primary" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="font-pd-display text-2xl font-bold text-pd-ink">{groupsLoading ? "—" : value.toLocaleString()}</div>
        <p className="text-xs text-pd-muted mt-1">{desc}</p>
      </CardContent>
    </Card>
  )

  // Placed after every hook, so the branch changes what is drawn and not what
  // is called. The tables, their toolbars and their saved column views all
  // describe Hot Prospector data; none of it means anything for a client who
  // has no dialler, and the loading spinners it would still run through would
  // promise rows that are never coming.
  if (!callCentreAvailable && !groupsLoading) {
    return (
      <div className="min-w-0">
        <CallCentreUnavailable
          title="No call centre connected"
          body="Call logs, leads and agent activity all come from a dialler. This client doesn't use one, so there's nothing to list here."
          groupIds={groupsWithoutCallCentre(clientGroups, selectedClientGroup)}
          onSwitched={onCallCentreChanged}
        />
      </div>
    )
  }

  return (
    // Width comes from the container now. This used to be sized off the
    // viewport minus the rail (100dvw-130px), which is the sort of measurement
    // that goes wrong the moment anything else changes width — and did, inside
    // the Sales Hub's own scroll region.
    <div className={fill ? "flex min-h-0 min-w-0 flex-1 flex-col" : "min-w-0"}>
      <Stagger className={fill ? "flex min-h-0 flex-1 flex-col gap-6" : "flex flex-col gap-6"}>
        {/* Stat cards (windowed). The Sales Hub draws its own six-tile KPI grid
            from the same figures and turns these off; /clients/[id] has no call
            KPIs of its own on this tab, so they stay its default. */}
        {showStatCards && (
          <Stagger gap={0.05} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StaggerItem><StatCard label="Leads Called" value={totals.leads} desc="Leads contacted in the period" Icon={Users} /></StaggerItem>
            <StaggerItem><StatCard label="Total Calls" value={totals.calls} desc="In the selected period" Icon={Phone} /></StaggerItem>
            <StaggerItem><StatCard label="Inbound" value={totals.inbound} desc="Inbound calls" Icon={PhoneIncoming} /></StaggerItem>
            <StaggerItem><StatCard label="Outbound" value={totals.outbound} desc="Outbound calls" Icon={PhoneOutgoing} /></StaggerItem>
          </Stagger>
        )}

        {/* Section tabs, and the controls that act on whichever table is under
            them. The design puts view switches above the content they filter
            and the window filter up in the header — see the shell. */}
        <StaggerItem className={fill ? "flex min-h-0 flex-1 flex-col" : undefined}>
          <div className="flex shrink-0 flex-col gap-3 md:flex-row md:items-center">
            <PageTabs
              label="Sales Hub section"
              panelId={TABLE_PANEL_ID}
              tabs={sectionTabs}
              value={activeTab}
              onChange={setActiveTab}
            />

            <div className="flex items-center gap-2.5 md:ml-auto">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-[13px] size-[15px] -translate-y-1/2 text-pd-faint"
                  aria-hidden="true"
                />
                <Input
                  placeholder="Search…"
                  aria-label="Search the table"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-[38px] w-full pl-9 text-[13px] md:w-[220px]"
                />
              </div>
              <ColumnsMenu
                columns={columnCatalogue}
                visibleColumns={visibleColumnIds}
                onChange={setVisibleColumnIds}
                defaultColumns={defaultColumnIds}
                views={pageViews}
                sources={columnSources}
              />
              {activeTab === "leads" && (
                <LeadsFilterDropdown
                  open={leadsFilterOpen}
                  setOpen={setLeadsFilterOpen}
                  hideNoDialerActivity={hideNoDialerActivity}
                  setHideNoDialerActivity={setHideNoDialerActivity}
                />
              )}
              {activeTab === "calls" && (
                <CallsFilterDropdown
                  open={callsFilterOpen}
                  setOpen={setCallsFilterOpen}
                  recentLimitInput={callsLimitInput}
                  onRecentLimitChange={setCallsLimitInput}
                  onRecentLimitCommit={commitCallsLimit}
                  minLimit={MIN_CALLS_LIMIT}
                  maxLimit={MAX_CALLS_LIMIT}
                  direction={callDirection}
                  setDirection={setCallDirection}
                  durationMinMinutes={callDurationMinMinutes}
                  setDurationMinMinutes={setCallDurationMinMinutes}
                  durationMinSeconds={callDurationMinSeconds}
                  setDurationMinSeconds={setCallDurationMinSeconds}
                  durationMaxMinutes={callDurationMaxMinutes}
                  setDurationMaxMinutes={setCallDurationMaxMinutes}
                  durationMaxSeconds={callDurationMaxSeconds}
                  setDurationMaxSeconds={setCallDurationMaxSeconds}
                  onClear={clearCallFilters}
                />
              )}
            </div>
          </div>

          {/* One panel, whichever section is selected. Radix's Tabs mounted all
              four and hid three; each of these carries its own fetch, so the
              hidden ones were work nobody asked for. */}
          <PageTabPanel id={TABLE_PANEL_ID} label="Sales Hub table" className={fill ? "mt-4 flex min-h-0 flex-1 flex-col" : "mt-4"}>
            {activeTab === "overview" && showGroupFilter && selectedClientGroup === "all" && !groupsLoading && (
              // Says what the rows count, in the words Bird's Eye uses for the same clients.
              <p className="mb-2 shrink-0 text-[12px] text-pd-muted">{overviewCountLine(filteredOverview.length, agencyIds.size, callCounts)}</p>
            )}
            {activeTab === "overview" && showGroupFilter && (
              // One row per client, windowed KPIs — click to drill into Leads.
              <StyledTable
                fill={fill}
                columns={OVERVIEW_COLUMNS}
                data={filteredOverview}
                columnVisibility={colVis.overview}
                searchQuery={searchQuery}
                isLoading={groupsLoading || !pageViews.loaded}
                onRowClick={handleDrillIn}
              />
            )}
            {activeTab === "overview" && showGroupFilter && selectedClientGroup === "all" && !groupsLoading && notCountedRows.length > 0 && (
              <NotCountedGroup rows={notCountedRows} />
            )}

            {activeTab === "leads" && (
              <>
                {selectedClientGroup !== "all" && (
                  <div className="mb-3 flex shrink-0 items-center gap-2">
                    <span className="flex items-center gap-2 rounded-full bg-pd-primary-tint px-2.5 py-1 text-[11.5px] font-semibold text-pd-primary">
                      Client: {selectedClientLabel}
                      <button
                        type="button"
                        onClick={() => setSelectedClientGroup("all")}
                        className="cursor-pointer hover:text-pd-ink"
                        aria-label="Show all clients"
                      >
                        <X className="size-3.5" />
                      </button>
                    </span>
                    <span className="text-[11.5px] text-pd-faint">Showing this client only</span>
                  </div>
                )}

                {leadsBackgroundLoading && (
                  <div className="mb-3 flex shrink-0 items-center gap-2 text-[11.5px] text-pd-faint">
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>
                      Loaded {leads.length} of {leadsTotal} leads — loading the rest in the
                      background…
                    </span>
                  </div>
                )}

                <StyledTable
                  fill={fill}
                  columns={LEAD_COLUMNS}
                  data={leads}
                  columnVisibility={colVis.leads}
                  searchQuery={searchQuery}
                  isLoading={leadsLoading || !pageViews.loaded}
                />
              </>
            )}

            {activeTab === "members" && showGroupFilter && (
              // Account-wide HotProspector team.
              <StyledTable
                fill={fill}
                columns={MEMBER_COLUMNS}
                data={members}
                columnVisibility={colVis.members}
                searchQuery={searchQuery}
                isLoading={!pageViews.loaded}
              />
            )}

            {activeTab === "calls" && callsLoadedFor === callsKey && !callsLoading && calledLeadsTotal != null && (
              <p className="mb-2 shrink-0 text-[12px] text-pd-muted" data-testid="called-leads">
                {calledLeadsLine(calledLeadsTotal, filteredCalls.length)}
              </p>
            )}
            {activeTab === "calls" && (
              // Most recent calls across leads; the count is user-configurable.
              <StyledTable
                fill={fill}
                columns={CALL_COLUMNS}
                data={filteredCalls}
                columnVisibility={colVis.calls}
                searchQuery={searchQuery}
                isLoading={callsLoading || callsLoadedFor !== callsKey || !pageViews.loaded}
              />
            )}
          </PageTabPanel>
        </StaggerItem>
      </Stagger>
    </div>
  )
}
