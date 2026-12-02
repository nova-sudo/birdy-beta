"use client"
import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { loadCustomMetrics, evaluateFormula, formatMetricValue, setCustomMetricsCache } from "@/lib/metrics"
import { useCustomMetricDefs } from "@/lib/useCustomMetricDefs"
import { apiRequest } from "@/lib/api"
import { useColumnViews } from "@/lib/useColumnViews"
import {
  LayoutGrid,
  Grid3X3,
  FileBarChart,
  Users,
  Sparkles,
  X,
  Info,
} from "lucide-react"
import { useSearchParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { metaIcon as metaa, flaskIcon as Flask, ghlIcon as ghlIco } from "@/lib/icons"
import { getMetricDisplayName, getCustomMetricById } from "@/lib/metrics"
import StyledTable from "@/components/ui/table-container"
import ColumnsMenu from "@/components/views/ColumnsMenu"
import { usePageViews } from "@/lib/usePageViews"
import { useRememberViewCatalogue } from "@/lib/view-catalogues"
import getSymbolFromCurrency from "currency-symbol-map"
import { Stagger, StaggerItem } from "@/components/motion"
import { toast } from "sonner"

import { presetToStartEnd as getDateRangeFromPreset } from "@/lib/date-utils"
import { DrillDownBreadcrumb } from "@/components/campaigns/DrillDownBreadcrumb"
import AdsGallery, { AdsViewSwitch } from "@/components/campaigns/AdsGallery"
import { ClientGroupPicker } from "@/components/campaigns/ClientGroupPicker"
import { useCurrency } from "@/hooks/useCurrency"
import { DateRangeSelect } from "@/components/DateRangeSelect"
import { GranularitySelect } from "@/components/GranularitySelect"
import { useGranularity } from "@/lib/useGranularity"
import { usePageHeader } from "@/components/page-header"

// The Marketing Hub is drawn on the design system in
// design_handoff_hubs/Birdy Style Guide.md, on the --pd-* tokens in
// globals.css. Fonts (Bricolage Grotesque display, Inter body) come from the
// root layout; pdFontClass only sets Inter as the base.
import { pdFontClass } from "@/lib/pd-fonts"
import { BirdyBriefing, CHART_LOADING, LoadError, MetricTabsChart, PageTabPanel, PageTabs } from "@/components/portfolio"
import { CreativesHero } from "@/components/creatives/CreativesHero"
import { CreativesTab } from "@/components/creatives/CreativesTab"
import { useMarketingHubData } from "@/components/campaigns/useMarketingHubData"
import { LandingFunnel } from "@/components/attribution/LandingFunnel"
import { useLandingFunnel } from "@/lib/useLandingFunnel"
import { isOverCplCeiling, marketingInsightPrompt, scopeGroups } from "@/lib/marketing-aggregate"
import { DATE_PRESETS } from "@/lib/constants"
import { staleMetaMessage } from "@/lib/stale-meta"

// The colour family each hero figure wears, from the handoff's tile table. It
// is the dot before the label in the metric tab row; the same words tones.js
// uses, so the figure keeps its colour wherever else it is drawn.
const MARKETING_KPI_PRESENTATION = {
  activeCampaigns: { tone: "primary" },
  spend: { tone: "success" },
  leads: { tone: "info" },
  cpl: { tone: "amber" },
  impressions: { tone: "info" },
  ctr: { tone: "primary" },
}

// What the plot says when the selected metric has no series for the window.
// Each is specific to why that metric's line can be missing while its figure
// above is not.
const CHART_EMPTY = {
  spend: "No measured daily spend cached for this window yet.",
  leads: "No dated leads in this window yet.",
  cpl: "No day in this window has both spend and leads recorded.",
  // Impressions falls back to the shape of daily spend, so reaching here
  // means there is no spend curve either.
  impressions:
    "No measured daily spend cached for this window yet, so there is nothing to shape delivery against — the total is still in the figure above.",
}

// The card's copy before there is anything to read: no spend in the window.
const BRIEFING_WAITING = [
  {
    text: "Once campaigns in this window have spend against them, Birdy reads the movement and names what to act on.",
  },
]

/** A campaign, ad set or ad that is switched on. Module-level so the table's sort is not redone every render. */
const isOn = (row) => String(row?.status ?? "").toLowerCase() === "active"

// The page's sections, with the tab bar's 14px leading glyph.
const SECTION_TABS = [
  { key: "campaigns", label: "Campaigns", icon: LayoutGrid },
  { key: "adsets", label: "Ad Sets", icon: Grid3X3 },
  { key: "ads", label: "Ads", icon: FileBarChart },
  { key: "leads", label: "Leads", icon: Users },
  { key: "creatives", label: "Creatives", icon: Sparkles },
]

// Ties the tablist to the panel it swaps, for anyone navigating by role.
const TABLE_PANEL_ID = "marketing-hub-table-panel"

// FIX: non-empty defaults so skeletons always have columns
export const DEFAULT_VISIBLE_COLUMNS = {
  campaigns: ["name", "spend", "results", "cpl", "impressions", "reach", "clicks", "ctr"],
  adsets: ["name", "spend", "results", "cpl", "impressions", "reach", "clicks", "ctr"],
  ads: ["name", "spend", "results", "cpl", "impressions", "reach", "clicks", "ctr"],
  // lead_source takes platform's slot by default: now that a lead can come from
  // GoHighLevel's own attribution rather than a Meta form, where it came from
  // matters more than whether it was Facebook or Instagram. platform is still
  // one click away in the Columns menu.
  // The Creatives tab has its own table (CreativesTab); this keeps the shared lookups total.
  creatives: [],
  leads: ["full_name", "email", "phone_number", "ad_name", "campaign_name", "lead_source", "created_time", "group_name", "ghl_matched", "ghl_opportunity_status"],
}

// ── Main component ────────────────────────────────────────────────────────────
/**
 * The Marketing Hub: the hero row (metric tabs over the chart, Birdy's read)
 * and the Campaigns / Ad Sets / Ads / Leads / Creatives table under it.
 *
 * `/campaigns` draws all of it and owns its own client pick. The agent
 * sections draw it in two halves, one per tab, with the pick, the chart
 * granularity and "Ask Birdy about this" coming from the section:
 *
 * @param {"all"|"hero"|"table"} [part] which half to draw: "hero" is the hero
 *   row (with the client notices and the landing-page funnel) and fetches
 *   nothing the table alone needs; "table" is the tabs and the table
 * @param {string|null} [selectedClientGroup] controls the client pick when
 *   passed (null is every client); left out, the page keeps its own
 * @param {string} [granularity] controls the chart's buckets when passed
 * @param {(prompt: string) => void} [onAskBirdy] where Birdy's read's link
 *   goes; left out, the global Ask Birdy modal
 * @param {boolean} [fill] the table half in a height-bounded column: the
 *   table scrolls inside its card under the fixed tab row
 */
export function MarketingContent({
  clientGroups,
  groupsLoading,
  groupsError,
  datePreset,
  setDatePreset,
  showGroupFilter = true,
  showHeader = true,
  onCacheInvalidate,
  part = "all",
  selectedClientGroup: controlledClientGroup,
  granularity: controlledGranularity,
  onAskBirdy,
  fill = false,
  // Hides the Creatives tab (and ignores links to it). Marketing Guru's Dashboard hides it for now.
  hideCreatives = false,
}) {
  const { currency: userCurrency, currencySymbol } = useCurrency()
  const showHero = part !== "table"
  const showTable = part !== "hero"

  // Kept between visits (lib/useCustomMetricDefs), so the custom columns are
  // there when the table first draws rather than popping in after.
  const { metrics: allCustomMetrics, loaded: metricsLoaded } = useCustomMetricDefs()
  const customMetrics = useMemo(
    () => allCustomMetrics.filter(m =>
      m.dashboards?.some(d => ["campaigns", "adsets", "ads", "marketing_leads"].includes(d)) ||
      m.dashboard === "Campaigns"
    ),
    [allCustomMetrics]
  )
  const [ownClientGroup, setSelectedClientGroup] = useState(null)
  const selectedClientGroup = controlledClientGroup !== undefined ? controlledClientGroup : ownClientGroup
  const [campaigns, setCampaigns] = useState([])
  const [allAdSets, setAllAdSets] = useState([])
  const [allAds, setAllAds] = useState([])
  const [leads, setLeads] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [activeTab, setActiveTab] = useState("campaigns")
  // ?tab=creatives (or a ?creative= deep link) lands on the Creatives section.
  const urlParams = useSearchParams()
  useEffect(() => {
    if (!showTable) return
    if (!hideCreatives && (urlParams?.get("tab") === "creatives" || urlParams?.get("creative"))) setActiveTab("creatives")
    // A lead's "Back to Leads" link (lib/leads-hub LEADS_HREF, ?view=leads) lands on the Leads tab.
    else if (urlParams?.get("view") === "leads") setActiveTab("leads")
  }, [urlParams, showTable, hideCreatives])
  // Ads-tab-only layout switch: the same rows and column order drawn either as
  // the table or as a card grid of the ad creatives (handoff: Marketing Hub v2).
  const [adsView, setAdsView] = useState("table")
  const [searchTerm, setSearchTerm] = useState("")
  const [filterConditions, setFilterConditions] = useState([])

  // ── Drill-down state: each holds the full row object for name display ──────
  const [selectedCampaign, setSelectedCampaign] = useState(null)
  const [selectedAdSet, setSelectedAdSet] = useState(null)
  const [selectedAd, setSelectedAd] = useState(null)

  // ── Multi-row checkbox selection (per-tab) ────────────────────────────────
  const [selectedCampaignIds, setSelectedCampaignIds] = useState(new Set())
  const [selectedAdSetIds, setSelectedAdSetIds] = useState(new Set())
  const [selectedAdIds, setSelectedAdIds] = useState(new Set())

  // ── Status toggle (Active ↔ Paused) ──────────────────────────────────────
  const [togglingRows, setTogglingRows] = useState(new Set())

  const handleStatusToggle = async (objectId, currentStatus) => {
    const newStatus = String(currentStatus).toLowerCase() === "active" ? "PAUSED" : "ACTIVE"
    const objectType = activeTab === "campaigns" ? "campaign" : activeTab === "adsets" ? "adset" : "ad"

    // Optimistic UI update
    setTogglingRows(prev => new Set(prev).add(objectId))
    const updateState = (setter) => setter(prev => prev.map(item =>
      item.id === objectId ? { ...item, status: newStatus.toLowerCase() } : item
    ))
    if (activeTab === "campaigns") updateState(setCampaigns)
    else if (activeTab === "adsets") updateState(setAllAdSets)
    else if (activeTab === "ads") updateState(setAllAds)

    try {
      const res = await apiRequest("/api/facebook/update-status", {
        method: "POST",
        body: JSON.stringify({ object_id: objectId, object_type: objectType, status: newStatus }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.detail || "Failed to update status")
      }
      toast.success(`${objectType.charAt(0).toUpperCase() + objectType.slice(1)} ${newStatus === "ACTIVE" ? "activated" : "paused"}`)
      onCacheInvalidate?.()
    } catch (err) {
      // Revert on error
      const revertStatus = newStatus === "ACTIVE" ? "paused" : "active"
      const revertState = (setter) => setter(prev => prev.map(item =>
        item.id === objectId ? { ...item, status: revertStatus } : item
      ))
      if (activeTab === "campaigns") revertState(setCampaigns)
      else if (activeTab === "adsets") revertState(setAllAdSets)
      else if (activeTab === "ads") revertState(setAllAds)
      toast.error(err.message || "Failed to update status")
    } finally {
      setTogglingRows(prev => {
        const next = new Set(prev)
        next.delete(objectId)
        return next
      })
    }
  }

  // One stable hook instance per tab — page keys never change between renders,
  // so hook call order is always the same (Rules of Hooks satisfied).
  const { savedColumns: savedCampaigns, saveView: saveCampaigns, saveViewDebounced: saveCampaignsDebounced, viewsLoaded: loadedCampaigns } = useColumnViews("mktg_campaigns")
  const { savedColumns: savedAdsets,    saveView: saveAdsets,    saveViewDebounced: saveAdsetsDebounced,    viewsLoaded: loadedAdsets    } = useColumnViews("mktg_adsets")
  const { savedColumns: savedAds,       saveView: saveAds,       saveViewDebounced: saveAdsDebounced,       viewsLoaded: loadedAds       } = useColumnViews("mktg_ads")
  const { savedColumns: savedLeads,     saveView: saveLeads,     saveViewDebounced: saveLeadsDebounced,     viewsLoaded: loadedLeads     } = useColumnViews("mktg_leads")

  // Explicit-save lookup for the Columns menu's "Save" actions.
  const saveByTab = {
    campaigns: saveCampaigns,
    adsets:    saveAdsets,
    ads:       saveAds,
    leads:     saveLeads,
  }

  // Per-tab debounced-save lookup, used by onColumnOrderChange to auto-persist
  // drag-reorder events without needing a manual "Save View". This was
  // referenced but never defined, so reordering a column threw a
  // ReferenceError after the optimistic state update.
  const saveDebouncedByTab = {
    campaigns: saveCampaignsDebounced,
    adsets:    saveAdsetsDebounced,
    ads:       saveAdsDebounced,
    leads:     saveLeadsDebounced,
  }

  const [visibleColumns, setVisibleColumns] = useState(DEFAULT_VISIBLE_COLUMNS)

  // ── Track which tabs have been hydrated from the server ───────────────────
  // This prevents the custom-metrics append effect from stomping over a saved
  // view that was just loaded from the DB.
  const [hydratedTabs, setHydratedTabs] = useState(new Set())

  // Hydrate each tab independently — stable deps, no dynamic array size.
  // Layout effects, so a table never paints its default columns first.
  useLayoutEffect(() => {
    if (!loadedCampaigns) return
    if (savedCampaigns) {
      setVisibleColumns(prev => ({ ...prev, campaigns: savedCampaigns }))
    }
    // Mark as hydrated regardless — even if savedCampaigns is null (no saved
    // view), we still don't want the auto-append to run after the fact.
    setHydratedTabs(prev => new Set(prev).add("campaigns"))
  }, [loadedCampaigns, savedCampaigns])

  useLayoutEffect(() => {
    if (!loadedAdsets) return
    if (savedAdsets) {
      setVisibleColumns(prev => ({ ...prev, adsets: savedAdsets }))
    }
    setHydratedTabs(prev => new Set(prev).add("adsets"))
  }, [loadedAdsets, savedAdsets])

  useLayoutEffect(() => {
    if (!loadedAds) return
    if (savedAds) {
      setVisibleColumns(prev => ({ ...prev, ads: savedAds }))
    }
    setHydratedTabs(prev => new Set(prev).add("ads"))
  }, [loadedAds, savedAds])

  useLayoutEffect(() => {
    if (!loadedLeads || !savedLeads) return
    setVisibleColumns(prev => ({ ...prev, leads: savedLeads }))
  }, [loadedLeads, savedLeads])

  const [gridOpen, setGridOpen] = useState(false)
  const [groupSearch, setGroupSearch] = useState("")
  const gridRef = useRef(null)

  // ── Custom metrics: shared with the formula helpers in lib/metrics ───────
  useEffect(() => {
    if (metricsLoaded) setCustomMetricsCache(allCustomMetrics)
  }, [allCustomMetrics, metricsLoaded])

  // ── Tag rollup data for campaign/adset/ad level ──────────────────────────
  const [tagRollup, setTagRollup] = useState({ by_campaign: {}, by_adset: {}, by_ad: {} })
  const [availableTags, setAvailableTags] = useState([])

  useEffect(() => {
    if (!showTable || !clientGroups?.length) return
    const groupIds = clientGroups.map(g => g.id).join(",")
    apiRequest(`/api/campaigns/tag-rollup?groups=${groupIds}`).then(async res => {
      if (!res.ok) return
      const data = await res.json()
      setTagRollup(data)
      // Discover all unique tags from the rollup data
      const allTags = new Set()
      for (const tags of Object.values(data.by_campaign || {})) for (const t of Object.keys(tags)) allTags.add(t)
      for (const tags of Object.values(data.by_adset || {})) for (const t of Object.keys(tags)) allTags.add(t)
      for (const tags of Object.values(data.by_ad || {})) for (const t of Object.keys(tags)) allTags.add(t)
      setAvailableTags([...allTags].sort())
    }).catch(() => {})
  }, [clientGroups, showTable])

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (gridRef.current && !gridRef.current.contains(e.target)) {
        setGridOpen(false)
        setGroupSearch("")
      }
    }
    if (gridOpen) document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [gridOpen])

  // ── GHL opportunity attribution per campaign/adset/ad ────────────────────
  // Drives the GHL columns (won/lost/open/abandoned/total/revenue/contacts)
  // by walking each lead's GHL match in the selected date range. Recomputes
  // whenever the date preset changes so the columns track the leads tab.
  const [oppRollup, setOppRollup] = useState({ by_campaign: {}, by_adset: {}, by_ad: {} })

  useEffect(() => {
    if (!showTable || !clientGroups?.length) {
      setOppRollup({ by_campaign: {}, by_adset: {}, by_ad: {} })
      return
    }
    const groupIds = clientGroups.map(g => g.id).join(",")
    const { start, end } = getDateRangeFromPreset(datePreset)
    apiRequest(
      `/api/campaigns/opp-rollup?groups=${groupIds}&start_date=${start}&end_date=${end}`
    ).then(async res => {
      if (!res.ok) return
      const data = await res.json()
      setOppRollup({
        by_campaign: data.by_campaign || {},
        by_adset: data.by_adset || {},
        by_ad: data.by_ad || {},
      })
    }).catch(() => {})
  }, [clientGroups, datePreset, showTable])

  // ── Append custom metric IDs only for tabs that have NOT been hydrated ────
  // If a tab was loaded from the DB, the user's saved columns already include
  // whichever custom metrics they want — don't append anything.
  // If a tab has no saved view, auto-append so new custom metrics are visible.
  // Before paint, so an appended column is there from the first frame.
  useLayoutEffect(() => {
    const ids = customMetrics.map(m => m.id)
    if (!ids.length) return
    setVisibleColumns(prev => {
      const updated = { ...prev }
      ;["campaigns", "adsets", "ads"].forEach(tab => {
        // Skip tabs already hydrated from the server — their columns are
        // exactly what the user saved and must not be modified.
        if (hydratedTabs.has(tab)) return
        const existing = new Set(updated[tab] || [])
        ids.forEach(id => { if (!existing.has(id)) updated[tab] = [...(updated[tab] || []), id] })
      })
      return updated
    })
  }, [customMetrics, hydratedTabs])

  // ── Process client groups from props into campaigns/adsets/ads ─────────────
  // NOTE: This processes BASE data only. Custom metrics are applied separately
  // via useMemo below to avoid race conditions with the async metrics API.
  useEffect(() => {
    if (groupsLoading) return

    if (!clientGroups.length) {
      setCampaigns([]); setAllAdSets([]); setAllAds([])
      return
    }

    const processedCampaigns = []
    const processedAdsets = []
    const processedAds = []

    // GHL columns come from oppRollup — per-row, attributed via Meta leads →
    // GHL contacts → opportunities. Group-level totals would duplicate the
    // sub-account total onto every row (which was the old bug).
    const ghlFor = (rollup, id) => {
      const b = rollup?.[id] || {}
      return {
        ghl_contacts: b.contacts || 0,
        ghl_revenue: b.revenue || 0,
        ghl_won_opps: b.won || 0,
        ghl_lost_opps: b.lost || 0,
        ghl_open_opps: b.open || 0,
        ghl_abandoned_opps: b.abandoned || 0,
        ghl_total_opps: b.total || 0,
      }
    }

    // Rows are built for every group and scoped at render time instead — see
    // the picker filter below. Scoping here would need selectedClientGroup in
    // this effect's deps, and rebuilding every row on each picker change to
    // get the same answer.
    for (const group of clientGroups) {
      const fb = group.facebook || {}
      const groupMeta = {
        _groupId: group.id,
        clientGroup: group.name,
        adAccount: fb.ad_account_id || "",
        account_currency: fb.currency || "USD",
        meta_spend: fb.metrics?.insights?.spend || 0,
        meta_impressions: fb.metrics?.insights?.impressions || 0,
        meta_clicks: fb.metrics?.insights?.clicks || 0,
        meta_reach: fb.metrics?.insights?.reach || 0,
        meta_results: fb.metrics?.insights?.results || 0,
        meta_leads: fb.metrics?.insights?.results || fb.metrics?.insights?.total_leads || 0,
      }

      for (const c of (fb.campaigns || [])) {
        const cResults = c.results || 0
        const cSpend = c.spend || 0
        const cClicks = c.clicks || 0
        processedCampaigns.push({
          ...groupMeta,
          ...ghlFor(oppRollup.by_campaign, c.id),
          id: c.id, name: c.name,
          status: (c.status || "inactive").toLowerCase(),
          spend: cSpend, impressions: c.impressions || 0, clicks: cClicks,
          reach: c.reach || 0, leads: cResults, results: cResults,
          cpl: cResults > 0 ? cSpend / cResults : 0,
          cost_per_result: cResults > 0 ? cSpend / cResults : 0,
          conversion_rate: cClicks > 0 ? (cResults / cClicks * 100) : 0,
          ctr: c.ctr || 0, cpc: c.cpc || 0, cpm: c.cpm || 0,
          cpp: c.reach > 0 ? cSpend / c.reach : 0,
          frequency: c.reach > 0 ? c.impressions / c.reach : 0,
        })
      }

      for (const a of (fb.adsets || [])) {
        const aResults = a.results || 0
        const aSpend = a.spend || 0
        const aClicks = a.clicks || 0
        processedAdsets.push({
          ...groupMeta,
          ...ghlFor(oppRollup.by_adset, a.id),
          id: a.id, name: a.name,
          status: (a.status || "inactive").toLowerCase(),
          _campaignId: a.campaign_id || "", campaign_name: a.campaign_id || "",
          spend: aSpend, impressions: a.impressions || 0, clicks: aClicks,
          reach: a.reach || 0, leads: aResults, results: aResults,
          cpl: aResults > 0 ? aSpend / aResults : 0,
          cost_per_result: aResults > 0 ? aSpend / aResults : 0,
          conversion_rate: aClicks > 0 ? (aResults / aClicks * 100) : 0,
          ctr: a.ctr || 0, cpc: a.cpc || 0, cpm: a.cpm || 0,
          cpp: a.reach > 0 ? aSpend / a.reach : 0,
          frequency: a.reach > 0 ? a.impressions / a.reach : 0,
        })
      }

      for (const ad of (fb.ads || [])) {
        const adResults = ad.results || 0
        const adSpend = ad.spend || 0
        const adClicks = ad.clicks || 0
        processedAds.push({
          ...groupMeta,
          ...ghlFor(oppRollup.by_ad, ad.id),
          id: ad.id, name: ad.name,
          status: (ad.status || "inactive").toLowerCase(),
          // Creative identity for the gallery view's thumbnail. image_url is
          // only set for image creatives; creative_thumbnail is the video
          // poster (or Meta's small thumb). Both are signed Meta CDN links
          // that can expire between cache refreshes — AdsGallery falls back
          // to a placeholder when they 404.
          creative_image: ad.creative_image || "",
          creative_thumbnail: ad.creative_thumbnail || "",
          creative_video_id: ad.creative_video_id || "",
          creative_title: ad.creative_title || "",
          _campaignId: ad.campaign_id || "", _adsetId: ad.adset_id || "",
          campaign_name: ad.campaign_id || "",
          spend: adSpend, impressions: ad.impressions || 0, clicks: adClicks,
          reach: ad.reach || 0, leads: adResults, results: adResults,
          cpl: adResults > 0 ? adSpend / adResults : 0,
          cost_per_result: adResults > 0 ? adSpend / adResults : 0,
          conversion_rate: adClicks > 0 ? (adResults / adClicks * 100) : 0,
          ctr: ad.ctr || 0, cpc: ad.cpc || 0, cpm: ad.cpm || 0,
          cpp: ad.reach > 0 ? adSpend / ad.reach : 0,
          frequency: ad.reach > 0 ? ad.impressions / ad.reach : 0,
        })
      }
    }

    setCampaigns(processedCampaigns)
    setAllAdSets(processedAdsets)
    setAllAds(processedAds)
  }, [clientGroups, groupsLoading, oppRollup])

  // ── Apply custom metrics as a SEPARATE reactive layer ─────────────────────
  // This useMemo recomputes whenever campaigns or customMetrics change,
  // so custom metric values appear as soon as the API responds — no race condition.
  const enhancedCampaigns = useMemo(() => {
    const source = campaigns
    return source.map(item => {
      const row = { ...item }
      if (customMetrics.length) {
        customMetrics.forEach(m => { if (m.formulaParts) row[m.id] = evaluateFormula(m.formulaParts, row) })
      }
      // Sanitize all Infinity/NaN values
      Object.keys(row).forEach(key => {
        const val = row[key]
        if (typeof val === "number" && (!isFinite(val) || isNaN(val))) {
          row[key] = null
        }
      })
      return row
    })
  }, [campaigns, customMetrics])

  const enhancedAdSets = useMemo(() => {
    return allAdSets.map(item => {
      const row = { ...item }
      if (customMetrics.length) {
        customMetrics.forEach(m => { if (m.formulaParts) row[m.id] = evaluateFormula(m.formulaParts, row) })
      }
      Object.keys(row).forEach(key => {
        const val = row[key]
        if (typeof val === "number" && (!isFinite(val) || isNaN(val))) {
          row[key] = null
        }
      })
      return row
    })
  }, [allAdSets, customMetrics])

  const enhancedAds = useMemo(() => {
    return allAds.map(item => {
      const row = { ...item }
      if (customMetrics.length) {
        customMetrics.forEach(m => { if (m.formulaParts) row[m.id] = evaluateFormula(m.formulaParts, row) })
      }
      Object.keys(row).forEach(key => {
        const val = row[key]
        if (typeof val === "number" && (!isFinite(val) || isNaN(val))) {
          row[key] = null
        }
      })
      return row
    })
  }, [allAds, customMetrics])

  // ── Hero row: metric tabs over the chart, and Birdy's read ───────────────
  // These read the campaign rows for the selected client group — the same rows
  // the table draws — rather than a parallel total of their own, so the figures
  // and the table can never disagree and the group picker filters both at once.
  // Deliberately not narrowed by the drill-down: the hero describes the account
  // for this period, while the table below is what you have drilled into.
  //
  // Declared above the table's column definitions because formatCellValue reads
  // the blended CPL to decide which cells turn red, and tableColumns memoises
  // the closures that call it.
  // Scoped by the same rule as the tiles and the chart above (scopeGroups):
  // inactive clients are out on "All Groups", but a specifically picked client
  // is shown whatever its status. Rows used to be unscoped here, so the table
  // totalled ~11% more than the Clients page and than its own hero figures.
  const heroRows = useMemo(() => {
    const inScope = new Set(scopeGroups(clientGroups, selectedClientGroup).map(g => g.id))
    return campaigns.filter(i => inScope.has(i._groupId))
  }, [campaigns, clientGroups, selectedClientGroup])

  // Whether a table row needs to say which client it belongs to. Only when the
  // rows span more than one group — on a single client every row would repeat
  // the name the picker already shows.
  const rowsSpanClients = useMemo(
    () => scopeGroups(clientGroups, selectedClientGroup).length > 1,
    [clientGroups, selectedClientGroup]
  )

  const [chartMetric, setChartMetric] = useState("spend")
  // How finely the trend chart buckets — the window's own choice until the
  // header's chip is used. See useGranularity.
  const ownGranularity = useGranularity(datePreset)
  const granularity = controlledGranularity ?? ownGranularity.granularity
  const setGranularity = ownGranularity.setGranularity

  const dateRangeLabel = useMemo(
    () => DATE_PRESETS.find(p => p.value === datePreset)?.label ?? datePreset,
    [datePreset]
  )

  // A single-group page (/clients/[id]) has no picker, so its one group scopes the tests.
  const creativesGroup = selectedClientGroup ?? (clientGroups.length === 1 ? clientGroups[0].id : undefined)

  // ── Saved column views ─────────────────────────────────────────────────
  // Scoped per tab: each of the four tables has its own column catalogue, so
  // its own set of views. Switching tabs reloads the hook against that key.
  // The Creatives tab keeps its own views and catalogue (CreativesTab), so none here.
  const tabViewKey = activeTab === "creatives" ? null : `mktg_${activeTab}`
  const tabViewsLoaded = {
    campaigns: loadedCampaigns,
    adsets: loadedAdsets,
    ads: loadedAds,
    leads: loadedLeads,
  }[activeTab]

  const applyColumnView = useCallback((s) => {
    if (!Array.isArray(s.visibleColumns)) return
    // Same rule as setTabColumns: "name" stays outside the Leads tab, so a
    // view Birdy saved without it can't hide the row labels.
    const ids = activeTab === "leads" || s.visibleColumns.includes("name")
      ? s.visibleColumns
      : ["name", ...s.visibleColumns]
    setVisibleColumns(prev => ({ ...prev, [activeTab]: ids }))
  }, [activeTab])

  const pageViews = usePageViews(tabViewKey, {
    onApply: applyColumnView,
    ready: !!tabViewsLoaded,
  })
  // The tab's columns are final: its saved layout and default view are in.
  const columnsReady = (activeTab === "creatives" || !!tabViewsLoaded) && pageViews.loaded && metricsLoaded

  const {
    current: heroTotals,
    kpis,
    insight,
    findings,
    chartMetrics,
    seriesLoading,
    unlistedSpend,
  } = useMarketingHubData({
    clientGroups,
    rows: heroRows,
    datePreset,
    selectedClientGroup,
    granularity,
    currencySymbol: getSymbolFromCurrency(userCurrency) || "£",
    withSeries: showHero,
  })

  // ── Leads fetch ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!showTable || groupsLoading || !clientGroups.length) {
      setLeads([])
      if (!groupsLoading || !showTable) setIsLoading(false)
      return
    }

    const ctrl = new AbortController()
    setIsLoading(true)
    setError(null)

    const fetchLeads = async () => {
      try {
        const groupIds = clientGroups.map(g => g.id).join(",")
        const { start, end } = getDateRangeFromPreset(datePreset)
        const leadsRes = await apiRequest(
          `/api/facebook-leads/filtered?groups=${groupIds}&limit=5000&start_date=${start}&end_date=${end}`,
          { signal: ctrl.signal }
        )
        const leadsData = leadsRes.ok ? await leadsRes.json() : { leads: [] }
        setLeads(leadsData.leads || [])
      } catch (err) {
        if (err.name === "AbortError") return
        console.error("fetchLeads error:", err)
        setError(err.message || "Failed to load leads data")
      } finally {
        if (!ctrl.signal.aborted) setIsLoading(false)
      }
    }

    fetchLeads()
    return () => ctrl.abort()
  }, [clientGroups, groupsLoading, datePreset, showTable])

  // ── Drill-down row-click handler ──────────────────────────────────────────
  // Clicking a campaign row selects it, clears downstream, and advances the tab.
  // Same pattern for adsets and ads.
  const handleRowClick = (row) => {
    if (activeTab === "campaigns") {
      setSelectedCampaign(row)
      setSelectedAdSet(null)
      setSelectedAd(null)
      setActiveTab("adsets")
    } else if (activeTab === "adsets") {
      setSelectedAdSet(row)
      setSelectedAd(null)
      setActiveTab("ads")
    } else if (activeTab === "ads") {
      setSelectedAd(row)
      setActiveTab("leads")
    }
    // leads tab: no further drill-down
  }

  // Clear handlers — each clears from that level downward
  const clearCampaign = () => { setSelectedCampaign(null); setSelectedAdSet(null); setSelectedAd(null); setSelectedCampaignIds(new Set()); setSelectedAdSetIds(new Set()); setSelectedAdIds(new Set()) }
  const clearAdSet = () => { setSelectedAdSet(null); setSelectedAd(null); setSelectedAdSetIds(new Set()); setSelectedAdIds(new Set()) }
  const clearAd = () => { setSelectedAd(null); setSelectedAdIds(new Set()) }

  // ── Filtering ─────────────────────────────────────────────────────────────
  // const isAllZerosRow = (item) => {
  //   if (activeTab === "leads") return false
  //   const fields = ["spend", "impressions", "clicks", "reach", "leads", "ctr", "cpc", "cpm", "cpp", "frequency"]
  //   return !fields.some(f => { const v = item[f]; return v !== undefined && v !== null && Number(v) !== 0 })
  // }

  const applyFilters = (data) => {
    let filtered = [...data]

    // Client group
    if (selectedClientGroup && selectedClientGroup !== "all") {
      if (activeTab === "leads") {
        filtered = filtered.filter(i => i.client_group_id === selectedClientGroup)
      } else {
        filtered = filtered.filter(i => i._groupId === selectedClientGroup)
      }
    }

    // ── Drill-down filters ─────────────────────────────────────────────────
    // Multi-select (checkboxes) takes priority over single drill-down click
    if (activeTab === "adsets") {
      if (selectedCampaignIds.size > 0) {
        filtered = filtered.filter(i => selectedCampaignIds.has(i._campaignId))
      } else if (selectedCampaign) {
        filtered = filtered.filter(i => i._campaignId === selectedCampaign.id)
      }
    }

    if (activeTab === "ads") {
      if (selectedAdSetIds.size > 0) {
        filtered = filtered.filter(i => selectedAdSetIds.has(i._adsetId))
      } else if (selectedAdSet) {
        filtered = filtered.filter(i => i._adsetId === selectedAdSet.id)
      } else if (selectedCampaignIds.size > 0) {
        filtered = filtered.filter(i => selectedCampaignIds.has(i._campaignId))
      } else if (selectedCampaign) {
        filtered = filtered.filter(i => i._campaignId === selectedCampaign.id)
      }
    }

    if (activeTab === "leads") {
      if (selectedAdIds.size > 0) {
        const adObjs = allAds.filter(a => selectedAdIds.has(a.id))
        filtered = filtered.filter(i =>
          adObjs.some(ad => i.ad_id === ad.id || i.ad_name === ad.name)
        )
      } else if (selectedAd) {
        filtered = filtered.filter(i =>
          i.ad_id === selectedAd.id || i.ad_name === selectedAd.name
        )
      } else if (selectedAdSetIds.size > 0) {
        const adsetObjs = allAdSets.filter(a => selectedAdSetIds.has(a.id))
        filtered = filtered.filter(i =>
          adsetObjs.some(as => i.adset_id === as.id || i.adset_name === as.name)
        )
      } else if (selectedAdSet) {
        filtered = filtered.filter(i =>
          i.adset_id === selectedAdSet.id || i.adset_name === selectedAdSet.name
        )
      } else if (selectedCampaignIds.size > 0) {
        const campObjs = campaigns.filter(c => selectedCampaignIds.has(c.id))
        filtered = filtered.filter(i =>
          campObjs.some(c => i.campaign_id === c.id || i.campaign_name === c.name)
        )
      } else if (selectedCampaign) {
        filtered = filtered.filter(i =>
          i.campaign_id === selectedCampaign.id || i.campaign_name === selectedCampaign.name
        )
      }
    }

    // Search term
    const lower = searchTerm.toLowerCase()
    if (searchTerm) {
      filtered = filtered.filter(i => {
        const leadName = i.full_name || i.field_data?.["full name"] || i.field_data?.full_name ||
          i.fullName || i.name || `${i.first_name || ""} ${i.last_name || ""}`.trim() || ""
        return i.name?.toLowerCase().includes(lower) ||
          i.clientGroup?.toLowerCase().includes(lower) ||
          i.adAccount?.toLowerCase().includes(lower) ||
          (activeTab === "leads" && (
            leadName.toLowerCase().includes(lower) ||
            i.email?.toLowerCase().includes(lower) ||
            i.phone_number?.toLowerCase().includes(lower) ||
            i.ad_name?.toLowerCase().includes(lower) ||
            i.adset_name?.toLowerCase().includes(lower) ||
            i.campaign_name?.toLowerCase().includes(lower) ||
            i.group_name?.toLowerCase().includes(lower) ||
            i.platform?.toLowerCase().includes(lower)
          ))
      })
    }

    // Advanced filter conditions
    filterConditions.forEach(c => {
      filtered = filtered.filter(i => {
        let val = i[c.field]
        if (c.field === "full_name") {
          val = i.full_name || i.field_data?.["full name"] || i.field_data?.full_name ||
            i.fullName || i.name || `${i.first_name || ""} ${i.last_name || ""}`.trim() || ""
        }
        if (typeof val === "string") {
          if (c.operator === "equals") return val.toLowerCase() === String(c.value).toLowerCase()
          if (c.operator === "contains") return val.toLowerCase().includes(String(c.value).toLowerCase())
        } else if (typeof val === "number") {
          const n = Number(c.value)
          if (isNaN(n)) return true
          if (c.operator === "equals") return val === n
          if (c.operator === "greaterThan") return val > n
          if (c.operator === "lessThan") return val < n
        }
        return true
      })
    })

    return filtered
  }

  const getFilteredDataForTab = () => {
    if (activeTab === "campaigns") return applyFilters(enhancedCampaigns)
    if (activeTab === "adsets") return applyFilters(enhancedAdSets)
    if (activeTab === "ads") return applyFilters(enhancedAds)
    if (activeTab === "leads") return applyFilters(leads)
    return []
  }

  // ── Column definitions ────────────────────────────────────────────────────
  const metaColumns = [
    "adAccount", "spend", "results", "cpl", "cost_per_result", "conversion_rate",
    "social_spend", "impressions", "clicks",
    "cpc", "cpp", "reach", "ctr", "cpm", "frequency",
    "conversion_rate_ranking", "account_currency",
  ]
  const ghlColumns = [
    "ghl_contacts", "ghl_revenue", "ghl_won_opps", "ghl_lost_opps",
    "ghl_open_opps", "ghl_abandoned_opps", "ghl_total_opps",
  ]
  const baseColumns = [...metaColumns, ...ghlColumns]

  // Map Marketing Hub tab → dashboard key for filtering custom metrics
  const TAB_TO_DASHBOARD = { campaigns: "campaigns", adsets: "adsets", ads: "ads", leads: "marketing_leads" }
  const tabDashboardKey = TAB_TO_DASHBOARD[activeTab] || "campaigns"
  const activeTabMetrics = customMetrics.filter(m =>
    m.dashboards?.includes(tabDashboardKey) || m.dashboard === "Campaigns"
  )

  // ── Deduplicated tag columns ───────────────────────────────────────────────
  const { tagColumnIds, dedupedTags } = useMemo(() => {
    const seen = new Set()
    const ids = []
    const tags = []
    for (const t of availableTags) {
      const id = `tag_${t.replace(/[^a-z0-9]/gi, "_").toLowerCase()}`
      if (!seen.has(id)) {
        seen.add(id)
        ids.push(id)
        tags.push(t)
      }
    }
    return { tagColumnIds: ids, dedupedTags: tags }
  }, [availableTags])

  const getAvailableColumns = () =>
    activeTab === "leads"
      ? ["full_name", "email", "phone_number", "ad_name", "campaign_name", "platform", "lead_source", "created_time", "group_name",
         "ghl_matched", "ghl_opportunity_status", "ghl_opportunity_value", "ghl_tags"]
      : ["name", "clientGroup", ...baseColumns, ...tagColumnIds, ...activeTabMetrics.map(m => m.id)]

  const toggleableColumns = getAvailableColumns().filter(col => col !== "name")

  const getColType = (col) => {
    if (metaColumns.includes(col)) return "meta"
    if (ghlColumns.includes(col) || col.startsWith("ghl_")) return "ghl"
    if (tagColumnIds.includes(col)) return "tags"
    // Leads tab: Meta-sourced columns
    if (["ad_name", "adset_name", "campaign_name", "platform", "created_time"].includes(col)) return "meta"
    if (customMetrics.some(m => m.id === col)) return "custom"
    return "meta"
  }

  const allColumnsForDropdown = toggleableColumns.map(col => {
    const customMatch = customMetrics.find(m => m.id === col)
    return {
      id: col,
      label: tagColumnIds.includes(col)
        ? `Tag: ${dedupedTags[tagColumnIds.indexOf(col)] || col}`
        : customMatch ? customMatch.name : getMetricDisplayName(col),
      visible: (visibleColumns[activeTab] || []).includes(col),
      type: getColType(col),
    }
  })

  const getCurrentVisibleColumns = () => visibleColumns[activeTab] || DEFAULT_VISIBLE_COLUMNS[activeTab]
  const columnVisibility = Object.fromEntries(getCurrentVisibleColumns().map(col => [col, true]))

  // ── Columns menu plumbing ──────────────────────────────────────────────
  // `type` is already meta/ghl/tags/custom, which is exactly the menu's source.
  const columnCatalogue = allColumnsForDropdown.map(c => ({
    id: c.id,
    label: c.label,
    source: c.type,
  }))

  useRememberViewCatalogue(tabViewKey, {
    label: `Marketing Hub · ${SECTION_TABS.find(t => t.key === activeTab)?.label ?? activeTab}`,
    path: "/campaigns",
    columns: columnCatalogue,
  })

  // "name" is not user-toggleable outside the Leads tab, so it survives every
  // write — matching what clearAll has always done.
  const setTabColumns = (ids) => {
    const next = activeTab === "leads" || ids.includes("name") ? ids : ["name", ...ids]
    setVisibleColumns(prev => ({ ...prev, [activeTab]: next }))
  }

  // One shared order for the Ads tab's two layouts: a drag in either the
  // table's headers or a gallery card's metric rows writes the same
  // visibleColumns slot and persists the same debounced way, so the other
  // layout reorders with it instantly.
  const handleColumnOrderChange = (newOrder) => {
    setVisibleColumns(prev => ({ ...prev, [activeTab]: newOrder }))
    saveDebouncedByTab[activeTab]?.(newOrder)
  }

  // Explicit save only — see ColumnsMenu. Writes this tab's own layout.
  const saveDefaultColumns = async (ids) => {
    const next = activeTab === "leads" || ids.includes("name") ? ids : ["name", ...ids]
    await saveByTab[activeTab]?.(next)
    return true
  }

  const formatCellValue = (value, col, row) => {
    // Tag rollup columns — look up count from tagRollup data
    if (typeof value === "number" && (!isFinite(value) || isNaN(value))) return "-"

    if (tagColumnIds.includes(col)) {
      const tagIdx = tagColumnIds.indexOf(col)
      const tagName = dedupedTags[tagIdx]
      if (!tagName) return "-"
      let rollupMap = {}
      if (activeTab === "campaigns") rollupMap = tagRollup.by_campaign?.[row?.id] || {}
      else if (activeTab === "adsets") rollupMap = tagRollup.by_adset?.[row?.name] || {}
      else if (activeTab === "ads") rollupMap = tagRollup.by_ad?.[row?.id] || {}

      const count = rollupMap[tagName]
      return count ? count.toLocaleString() : "-"
    }
    // GHL enrichment columns on Meta leads tab
    if (col === "ghl_matched") return value ? "✅" : "–"
    if (col === "ghl_opportunity_status") {
      if (!value) return "–"
      const colors = { won: "bg-pd-success-bg text-pd-success", lost: "bg-pd-danger-bg text-pd-danger", open: "bg-pd-info-bg text-pd-info", abandoned: "bg-pd-divider text-pd-body" }
      return <span className={`${colors[value] || "bg-pd-divider text-pd-body"} px-2 py-0.5 rounded-full text-[11px] font-bold capitalize`}>{value}</span>
    }
    if (col === "lead_source") {
      const label = { instant_form: "Meta form", ghl_attribution: "GHL attribution" }[value]
      if (!label) return "–"
      const tone = value === "instant_form"
        ? "bg-pd-info-bg text-pd-info"
        : "bg-pd-primary-tint text-pd-primary"
      return <span className={`${tone} px-2 py-0.5 rounded-full text-[11px] font-bold`}>{label}</span>
    }
    if (col === "ghl_opportunity_value") return value ? `${getSymbolFromCurrency(userCurrency)}${Number(value).toFixed(0)}` : "–"
    if (col === "ghl_tags") {
      if (!value || !Array.isArray(value) || value.length === 0) return "–"
      return value.slice(0, 2).join(", ") + (value.length > 2 ? ` +${value.length - 2}` : "")
    }
    if (col === "full_name") {
      value = value || row?.field_data?.["full name"] || row?.field_data?.full_name ||
        row?.full_name || row?.fullName || row?.name ||
        (row?.first_name || row?.last_name ? `${row?.first_name || ""} ${row?.last_name || ""}`.trim() : null)
    }
    if (value === null || value === undefined || value === "") return "-"
    const customMatch = customMetrics.find(m => m.id === col)
    if (customMatch) {
      const fmt = customMatch.formatType || customMatch.format_type || "integer"
      if (fmt === "currency") return `${getSymbolFromCurrency(userCurrency)}${Number(value).toFixed(2)}`
      if (fmt === "percentage") return `${(Number(value) * 100).toFixed(2)}%`
      if (fmt === "decimal") return Number(value).toFixed(2)
      return Number(value).toLocaleString()
    }
    // CPL turns red when a row costs more than twice what the rest of the
    // account pays for the same lead. There is no per-campaign CPL target
    // anywhere in the data, so the ceiling is relative to this selection's own
    // blended CPL — see CPL_CEILING_MULTIPLE.
    if (col === "cpl" || col === "cost_per_result") {
      const money = `${getSymbolFromCurrency(userCurrency)}${Number(value).toFixed(2)}`
      return isOverCplCeiling(row, heroTotals.cpl)
        ? <span className="font-medium text-pd-danger">{money}</span>
        : money
    }
    if (["spend", "cpc", "cpm", "cpp", "social_spend"].includes(col))
      return `${getSymbolFromCurrency(userCurrency)}${Number(value).toFixed(2)}`
    if (col === "ctr" || col === "conversion_rate") return `${Number(value).toFixed(2)}%`
    if (col === "account_currency") return value.toUpperCase()
    if (col === "conversion_rate_ranking") return value.replace(/_/g, " ")
    if (col === "created_time" && value) {
      try { return new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) }
      catch { return value }
    }
    if (col === "platform") return value === "fb" ? "Facebook" : value === "ig" ? "Instagram" : value
    if (col === "full_name" || col === "name")
      return String(value).split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ")
    if (typeof value === "number") return value.toLocaleString()
    return value
  }

  // FIX: useMemo with non-empty fallback so StyledTable always has columns for skeletons
  const tableColumns = useMemo(() => {
    const cols = getCurrentVisibleColumns()
    const effectiveCols = cols.length > 0 ? cols : DEFAULT_VISIBLE_COLUMNS[activeTab]
    return effectiveCols.map(col => {
      // Resolve custom metric names from local state (not global cache)
      const customMatch = customMetrics.find(m => m.id === col)
      const displayName = customMatch ? customMatch.name : getMetricDisplayName(col)
      // Determine source icon for table header
      // Use global cache so metrics filtered from local state (different dashboard) still get Flask icon
      const isCustomMetric = customMatch || !!getCustomMetricById(col)
      let colIcon = metaa
      if (col === "clientGroup" || col === "name" || col === "full_name") colIcon = null
      else if (col.startsWith("ghl_") || col.startsWith("tag_")) colIcon = ghlIco
      else if (isCustomMetric) colIcon = Flask

      return {
        id: col, key: col,
        header: displayName,
        label: displayName,
        icons: colIcon,
        sortable: true,
        render: (value, row) => formatCellValue(value, col, row),
        // Under the campaign/ad set/ad name, the client it belongs to — the
        // fact that explains a row on "All Groups" without earning a column.
        ...(col === "name" && activeTab !== "leads"
          ? { sub: (row) => (rowsSpanClients ? row.clientGroup || null : null) }
          : {}),
      }
    })
    // heroTotals.cpl is in here because formatCellValue closes over it to
    // decide which CPL cells render red; without it the columns keep the
    // closure from the render where the threshold was last different.
  }, [visibleColumns, activeTab, customMetrics, userCurrency, heroTotals.cpl, rowsSpanClients])

  // The six figures are the chart's tabs. Only the four with a daily series
  // are selectable; active campaigns and CTR are figures in the row and
  // nothing more.
  // Only figures with a curve sit over the chart: a tab that does nothing
  // when clicked reads as broken. Active campaigns and CTR have no daily
  // series, so they are left to the table and the briefing.
  const heroTabs = useMemo(
    () => kpis
      .filter(k => Boolean(chartMetrics[k.key]))
      .map(k => ({ ...k, tone: MARKETING_KPI_PRESENTATION[k.key]?.tone })),
    [kpis, chartMetrics]
  )

  // Guards against a selection that has no series to show — spend always has
  // one, so it is the tab the chart falls back to.
  const activeChartMetric = chartMetrics[chartMetric] ? chartMetric : "spend"

  const chart = useMemo(() => {
    const metric = chartMetrics[activeChartMetric]
    if (!metric?.values?.length) return null

    // The chart's headline delta is the same period-over-period figure the
    // tab for that metric shows — one number, computed once.
    const kpi = kpis.find(k => k.key === activeChartMetric)
    const decimals = metric.decimals ?? 0

    return {
      ...metric,
      subtitle: `${dateRangeLabel} · ${metric.subtitle}`,
      pointValues: metric.values.map(v =>
        `${metric.valuePrefix ?? ""}${Number(v).toLocaleString(undefined, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })}`
      ),
      // Where the line covers less than the figure, or is shaped rather than
      // counted, the plot header says so — the note would otherwise be lost
      // now that the headline lives in the tab above.
      plottedNote: metric.coverage ?? metric.estimateNote ?? undefined,
      direction: kpi?.direction,
      delta: kpi?.delta,
      polarity: kpi?.polarity,
    }
  }, [chartMetrics, activeChartMetric, kpis, dateRangeLabel])

  const briefingPrompt = useMemo(
    () => (insight ? marketingInsightPrompt(insight.segments) : undefined),
    [insight]
  )

  // ── Filter condition helpers ──────────────────────────────────────────────
  const addFilterCondition = () => setFilterConditions(prev => [...prev, { field: activeTab === "leads" ? "full_name" : "name", operator: "contains", value: "" }])
  const updateFilterCondition = (idx, field, val) => setFilterConditions(prev => prev.map((c, i) => i === idx ? { ...c, [field]: val } : c))
  const removeFilterCondition = (idx) => setFilterConditions(prev => prev.filter((_, i) => i !== idx))
  const handleClearFilters = () => { setFilterConditions([]); setSearchTerm("") }

  // ── Tab count badges ──────────────────────────────────────────────────────
  const tabBadge = (tab) => {
    if (tab === "adsets" && selectedCampaign)
      return allAdSets.filter(a => a._campaignId === selectedCampaign.id).length
    if (tab === "ads" && selectedAdSet)
      return allAds.filter(a => a._adsetId === selectedAdSet.id).length
    if (tab === "ads" && selectedCampaign)
      return allAds.filter(a => a._campaignId === selectedCampaign.id).length
    return null
  }

  const ghlClientGroups = clientGroups // Marketing uses all groups (not filtered by ghl_location_id)

  const gridItems = useMemo(() => [
    { id: "all", name: "All Groups" },
    ...clientGroups.slice(0, 49),
  ], [clientGroups])

  // ── Landing-page funnel ───────────────────────────────────────────────────
  // Only ever for one client. The funnel's stages are a single page's visits,
  // starts and opt-ins; summing them across an agency's whole portfolio would
  // average a client whose page converts at 14% with one who has no page at
  // all, and the result describes neither. Null means the card draws nothing.
  const funnelGroupId = useMemo(() => {
    if (selectedClientGroup && selectedClientGroup !== "all") return selectedClientGroup
    // The embedded case — the client workspace's Marketing tab passes one
    // group and hides the picker, so there is nothing to select.
    if (clientGroups?.length === 1) return clientGroups[0]?.id ?? null
    return null
  }, [selectedClientGroup, clientGroups])

  // The one client in scope (picked, or the only one embedded), for its stale-Meta empty state.
  const scopedGroup = useMemo(
    () => (funnelGroupId ? clientGroups.find(g => g.id === funnelGroupId) : null),
    [funnelGroupId, clientGroups]
  )

  const {
    funnel: landingFunnel,
    loading: landingFunnelLoading,
    error: landingFunnelError,
  } = useLandingFunnel(funnelGroupId, datePreset)

  const selectedGroupLabel = useMemo(() => {
    if (!selectedClientGroup || selectedClientGroup === "all") return "All Groups"
    return clientGroups.find(g => g.id === selectedClientGroup)?.name ?? "All Groups"
  }, [selectedClientGroup, clientGroups])

  const filteredGridItems = useMemo(() =>
    gridItems.filter(item =>
      item.name.toLowerCase().includes(groupSearch.toLowerCase())
    ),
    [gridItems, groupSearch]
  )

  // ── Top-bar slot ──────────────────────────────────────────────────────────
  // The title and the date/group filters sit in the global header next to the
  // notifications bell and the profile menu, in place of the Birdy wordmark —
  // published through page-header's context, since the header is rendered
  // above this page in the tree. See usePageHeader.
  //
  // `showHeader` is false where MarketingContent is embedded inside the client
  // detail page; that copy must not claim the top bar out from under the route
  // that owns it.
  const header = useMemo(() => {
    if (!showHeader) return null

    return {
      title: (
        <div className={`${pdFontClass} min-w-0`}>
          <h1 className="truncate font-pd-display text-[19px] font-bold leading-none tracking-[-0.02em] text-pd-ink">
            Marketing Hub
          </h1>
          <p className="mt-1 truncate text-[12px] leading-none text-pd-faint">
            Campaign performance across all connected ad accounts
          </p>
        </div>
      ),
      controls: (
        <div className="flex items-center gap-2">
          <GranularitySelect value={granularity} onChange={setGranularity} />
          {setDatePreset && <DateRangeSelect value={datePreset} onChange={setDatePreset} />}
          {showGroupFilter && clientGroups.length > 0 && (
            <ClientGroupPicker
              gridRef={gridRef}
              open={gridOpen}
              setOpen={setGridOpen}
              label={selectedGroupLabel}
              search={groupSearch}
              setSearch={setGroupSearch}
              items={filteredGridItems}
              selectedId={selectedClientGroup}
              onSelect={setSelectedClientGroup}
            />
          )}
        </div>
      ),
    }
    // filteredGridItems and selectedGroupLabel are themselves memoised, so this
    // node is stable between renders that don't change a control's own state —
    // which it has to be, since usePageHeader holds it in state.
  }, [
    showHeader, setDatePreset, datePreset, granularity, setGranularity,
    showGroupFilter, clientGroups.length,
    gridOpen, selectedGroupLabel, groupSearch, filteredGridItems, selectedClientGroup,
  ])

  usePageHeader(header)

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    // Width comes from the container, the way every other hub screen takes it
    // (SalesHubShell — Sales, Leads, Clients, Dashboard). This used to size
    // itself off the viewport minus 130px, but the collapsed rail is only 48px
    // and the layout has already inset this screen by its own p-6: the sum was
    // ~82px of width thrown away and, being mx-auto, split into gutters far
    // wider than the neighbouring hubs'. It went wrong in the embedded case
    // too — /clients/[id]'s Marketing tab measures a viewport it doesn't own.
    <div className={fill ? "flex min-h-0 min-w-0 flex-1 flex-col" : "min-w-0"}>
      <Stagger className={fill ? "flex min-h-0 flex-1 flex-col gap-6" : "flex flex-col gap-6"}>

        {/* The title block and the date/group filters now live in the global
            top bar beside the bell and the profile menu — published by
            usePageHeader above. The handoff puts filters in the header, so the
            page starts straight at its content. */}

        {/* The prop was accepted and then dropped, so a failed client-groups
            fetch rendered as an empty account list and zeroed totals — a
            silent failure that looked like a quiet month. */}
        {groupsError && <LoadError error={groupsError} onRetry={onCacheInvalidate} />}

        {/* Meta reconnect banner — only for a single selected client group with a connection problem, never on "All Groups" */}
        {(() => {
          if (!selectedClientGroup || selectedClientGroup === "all") return null

          const group = clientGroups.find(g => g.id === selectedClientGroup)
          if (!group) return null

          // Inactive clients aren't being actively managed, so a lapsed Meta
          // token there isn't worth surfacing — only check the token for
          // clients that are currently active.
          const isActive = String(group.client_status || "").toLowerCase() === "active"
          if (!isActive) return null
          if (!group.meta_token_error) return null

          return (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-pd-amber/30 bg-pd-amber-bg px-4 py-3">
              <div className="flex items-center gap-2 text-sm text-pd-amber">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                <span>
                  Your Meta connection has expired or lost permissions. Please reconnect to continue seeing campaign data.
                </span>
              </div>
              <Button asChild size="xs" className="shrink-0">
                <a href="/settings?tab=integrations">
                  Reconnect Meta
                </a>
              </Button>
            </div>
          )
        })()}

        {/* No lead source at all — spend with nothing to show for it.
            Gated the same way as the reconnect banner above: one selected
            client, active only, never on "All Groups".

            This exists because a zero in the leads column is ambiguous. It can
            mean the ads genuinely produced nothing, or it can mean the client
            runs their own landing page and nothing on it reports a lead back —
            which is a setup gap, not a performance one. Those two need
            opposite reactions from a media buyer, so the number alone is worse
            than useless. */}
        {(() => {
          if (!selectedClientGroup || selectedClientGroup === "all") return null

          const group = clientGroups.find(g => g.id === selectedClientGroup)
          if (!group) return null
          if (String(group.client_status || "").toLowerCase() !== "active") return null
          // A reconnect banner is already showing, and it is the more urgent
          // of the two — don't stack them.
          if (group.meta_token_error) return null

          const spend = Number(group.facebook?.metrics?.insights?.spend || 0)
          if (spend <= 0) return null

          const leadSource = group.facebook?.lead_source || "none"
          if (leadSource !== "none" && leadSource !== "pixel") return null

          // Two different situations, and they need opposite reactions.
          const message = leadSource === "pixel" ? (
            <>
              <span className="font-medium text-pd-ink">These lead counts come from this client&apos;s Meta pixel.</span>{" "}
              Meta reports how many conversions each ad produced, but never who they were —
              so the counts and CPL above are real, and the Leads tab has no rows behind them.
              Contact details would need the lead to reach GoHighLevel.
            </>
          ) : (
            <>
              <span className="font-medium text-pd-ink">No leads are reaching Birdy for this client.</span>{" "}
              Their ads are spending, but nothing is reporting a lead back — not a Meta
              instant form, not GoHighLevel&apos;s own ad attribution, not even a pixel
              conversion. If their ads point at a landing page, that page needs to pass the
              ad through before leads and CPL can be counted here.
            </>
          )

          return (
            <div className="flex items-start gap-2 rounded-xl border border-pd-border bg-pd-canvas px-4 py-3">
              <Info className="mt-0.5 size-4 shrink-0 text-pd-subtle" aria-hidden="true" />
              <p className="text-[12.5px] leading-[1.5] text-pd-body">{message}</p>
            </div>
          )
        })()}

        {/* ── Hero row: metric tabs over the chart · Birdy's read ───────────
            The six figures are the chart's tabs, so each number appears once
            and is one click from its own curve; there is no separate tile grid
            and no separate metric picker. Beside it, Birdy's read of the period
            in a white card like every other section.

            A metric with no comparable previous period renders without a pill
            rather than with a zero: an unknown delta is not a flat one. */}
        {/* The agent sections draw the two halves on separate tabs: the hero
            row on Bird's Eye, the tabs and table (and the Creatives tab's own
            hero) on Dashboard. */}
        {(activeTab === "creatives" ? showTable : showHero) && (
        <StaggerItem className={`${pdFontClass} min-w-0 ${fill ? "shrink-0 " : ""}${activeTab === "creatives" ? "" : "grid gap-[14px] lg:grid-cols-[minmax(0,1fr)_320px]"}`}>
          {activeTab === "creatives" ? (
            <CreativesHero clientGroupId={creativesGroup} />
          ) : (<>
          <MetricTabsChart
            tabs={heroTabs}
            activeKey={activeChartMetric}
            onChange={setChartMetric}
            chart={chart}
            loading={groupsLoading}
            plotLoading={groupsLoading || seriesLoading}
            loadingStatements={CHART_LOADING}
            emptyMessage={CHART_EMPTY[activeChartMetric]}
            redrawKey={`${activeChartMetric}-${datePreset}-${granularity}-${selectedClientGroup ?? "all"}`}
            layoutId="marketing-hub-hero"
          />

          {/* Copy is generated per period from the rows below it — the
              headline movement, the single campaign worth acting on, then the
              bullets the rows support beyond that. Until there is spend in the
              window the card says what it is waiting for, with no link. */}
          {insight ? (
            <BirdyBriefing
              parts={insight.segments}
              findings={findings}
              prompt={briefingPrompt}
              onAsk={onAskBirdy}
            />
          ) : (
            <BirdyBriefing parts={BRIEFING_WAITING} />
          )}
          </>)}
        </StaggerItem>
        )}

        {/* ── Landing page funnel ──────────────────────────────────────────
            Between the hero and the tables on purpose: it is the step the
            tables cannot show. Spend, clicks and CPL above describe getting
            people to the page; the campaign rows below describe what each ad
            produced. What happened on the page in between has never been on
            this screen, and for a client running their own landing page it is
            usually where the money goes. */}
        {showHero && activeTab !== "creatives" && (
        <StaggerItem>
          <LandingFunnel
            funnel={landingFunnel}
            loading={landingFunnelLoading}
            error={landingFunnelError}
            groupId={funnelGroupId}
          />
        </StaggerItem>
        )}

        {/* Tabs */}
        {showTable && (
        <StaggerItem className={fill ? "flex min-h-0 w-full flex-1 flex-col" : "flex w-full flex-col"}>
          {/* The app's page tab bar, same component the Sales, Lead and Client
              hubs use — this page brings only its four sections. It replaced a
              hand-skinned Radix TabsList that had drifted a pixel off the
              others on radii and badge tint. */}
          <div className={`${pdFontClass} flex flex-col md:flex-row md:items-center gap-3`}>
            <PageTabs
              label="Marketing Hub section"
              panelId={TABLE_PANEL_ID}
              tabs={SECTION_TABS.filter(tab => !(hideCreatives && tab.key === "creatives")).map(tab => ({ ...tab, badge: tabBadge(tab.key) ?? undefined }))}
              value={activeTab}
              onChange={setActiveTab}
            />

            {/* Search and Columns as the handoff's 38px controls, sitting
                together at the right end of the tab row. */}
            <div className="ml-auto flex w-fit shrink-0 items-center gap-[10px]">
              {/* Table/gallery switch — Ads tab only, per the handoff. */}
              {activeTab === "ads" && (
                <AdsViewSwitch value={adsView} onChange={setAdsView} />
              )}
              {activeTab !== "creatives" && (<>
              <Input
                type="search"
                placeholder={`Search ${activeTab}…`}
                className="h-[38px] w-fit text-[13px] md:w-[220px]"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
              <ColumnsMenu
                columns={columnCatalogue}
                visibleColumns={getCurrentVisibleColumns()}
                onChange={setTabColumns}
                defaultColumns={DEFAULT_VISIBLE_COLUMNS[activeTab]}
                views={pageViews}
                onSaveDefault={saveDefaultColumns}
              />
              </>)}
            </div>
          </div>

          <PageTabPanel
            id={TABLE_PANEL_ID}
            label="Marketing Hub table"
            // Filled, the panel takes what the column has left: the table
            // shrinks into it and scrolls inside its card, and a taller tab
            // (Creatives) scrolls the panel instead.
            className={fill ? "mt-4 flex min-h-0 flex-1 flex-col overflow-y-auto" : "mt-4"}
            key={activeTab}
          >

            {/* Drill-down breadcrumb */}
            {activeTab !== "creatives" && (
            <DrillDownBreadcrumb
              selectedCampaign={selectedCampaign}
              selectedAdSet={selectedAdSet}
              selectedAd={selectedAd}
              onClearCampaign={clearCampaign}
              onClearAdSet={clearAdSet}
              onClearAd={clearAd}
              onTabChange={setActiveTab}
            />
            )}

            {/* Advanced filter conditions */}
            {activeTab !== "creatives" && filterConditions.length > 0 && (
              <div className="border border-pd-border rounded-xl my-3 text-left">
                <div className="flex items-center justify-between">
                  <h3 className="font-pd-display text-sm px-4 mt-2 font-semibold text-pd-ink">Active Filters</h3>
                  <Button variant="ghost" size="sm" onClick={() => setFilterConditions([])} className="h-8 px-4 mt-2 text-xs">Clear all</Button>
                </div>
                <div className="space-y-2">
                  {filterConditions.map((c, idx) => (
                    <div key={idx} className="flex items-center gap-2 p-3 bg-pd-divider/60 border-t border-pd-divider">
                      <Select value={c.field} onValueChange={v => updateFilterCondition(idx, "field", v)}>
                        <SelectTrigger className="w-[160px] h-9"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {activeTab === "leads" ? (
                            <>
                              <SelectItem value="full_name">Full Name</SelectItem>
                              <SelectItem value="email">Email</SelectItem>
                              <SelectItem value="phone_number">Phone Number</SelectItem>
                              <SelectItem value="ad_name">Ad Name</SelectItem>
                              <SelectItem value="adset_name">Ad Set Name</SelectItem>
                              <SelectItem value="campaign_name">Campaign Name</SelectItem>
                              <SelectItem value="platform">Platform</SelectItem>
                              <SelectItem value="group_name">Client Group</SelectItem>
                            </>
                          ) : (
                            <>
                              <SelectItem value="name">Name</SelectItem>
                              <SelectItem value="clientGroup">Client Group</SelectItem>
                              <SelectItem value="adAccount">Ad Account</SelectItem>
                              <SelectItem value="spend">Spend</SelectItem>
                              <SelectItem value="leads">Leads</SelectItem>
                              <SelectItem value="clicks">Clicks</SelectItem>
                              {customMetrics.map(m => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                            </>
                          )}
                        </SelectContent>
                      </Select>
                      <Select value={c.operator} onValueChange={v => updateFilterCondition(idx, "operator", v)}>
                        <SelectTrigger className="w-[140px] h-9"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="equals">Equals</SelectItem>
                          <SelectItem value="contains">Contains</SelectItem>
                          <SelectItem value="greaterThan">Greater Than</SelectItem>
                          <SelectItem value="lessThan">Less Than</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input type="text" placeholder="Value" value={c.value} onChange={e => updateFilterCondition(idx, "value", e.target.value)} className="flex-1 h-9" />
                      <Button variant="ghost" size="sm" onClick={() => removeFilterCondition(idx)} className="h-9 w-9 p-0">
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={`flex justify-end items-center gap-3 ${fill ? "" : "flex-1"}`}>
              {activeTab !== "creatives" && (filterConditions.length > 0 || searchTerm) && (
                <Button variant="outline" size="sm" onClick={handleClearFilters} className="gap-2">
                  <X className="h-4 w-4" /> Clear
                </Button>
              )}
            </div>

            {/* Table */}
            {activeTab === "creatives" ? (
              <CreativesTab clientGroupId={creativesGroup} />
            ) : error ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-pd-border bg-pd-surface p-16">
                <div className="rounded-full bg-pd-danger-bg p-3 mb-4">
                  <X className="h-6 w-6 text-pd-danger" />
                </div>
                <h3 className="font-pd-display text-lg font-semibold text-pd-ink mb-2">Error loading data</h3>
                <p className="text-sm text-pd-subtle text-center max-w-md">{error}</p>
              </div>
            ) : activeTab === "ads" && adsView === "gallery" ? (
              <AdsGallery
                rows={getFilteredDataForTab()}
                columns={tableColumns}
                onOrderChange={handleColumnOrderChange}
                onStatusToggle={handleStatusToggle}
                togglingRows={togglingRows}
                isLoading={isLoading || groupsLoading || !columnsReady}
              />
            ) : (
              <StyledTable
                columns={tableColumns}
                data={getFilteredDataForTab()}
                // What is switched on comes first, for the whole agency as inside one client.
                pinFirst={activeTab === "leads" ? null : isOn}
                columnVisibility={columnVisibility}
                // Held until the tab's saved columns are in, so it opens on them.
                isLoading={isLoading || !columnsReady}
                emptyMessage={
                  activeTab === "leads" && datePreset === "last_year"
                    ? { title: "We currently don't hold your last year lead data", subtitle: "Last year lead data is not available at this time" }
                    : activeTab !== "leads" ? staleMetaMessage(scopedGroup?.facebook?.stale) : undefined
                }
                  // Drill-down: campaigns/adsets/ads rows are clickable; leads are not
                onRowClick={activeTab !== "leads" ? handleRowClick : undefined}
                  // Multi-row checkbox selection (not on leads tab)
                enableSelection={activeTab !== "leads"}
                selectedRows={
                  activeTab === "campaigns" ? selectedCampaignIds :
                  activeTab === "adsets" ? selectedAdSetIds :
                        activeTab === "ads" ? selectedAdIds :
                          new Set()
                }
                onSelectionChange={
                  activeTab === "campaigns" ? setSelectedCampaignIds :
                  activeTab === "adsets" ? setSelectedAdSetIds :
                        activeTab === "ads" ? setSelectedAdIds :
                          undefined
                }
                enableStatusToggle={activeTab !== "leads"}
                onStatusToggle={handleStatusToggle}
                togglingRows={togglingRows}
                  // Persist column order per-tab. visibleColumns[activeTab] is
                  // already an ordered array of visible IDs — feed it as the
                  // initial order, and any drag updates the same slot.
                initialColumnOrder={visibleColumns[activeTab] || []}
                onColumnOrderChange={handleColumnOrderChange}
                fill={fill}
              />
            )}

            {/* The campaigns tab is the only one whose rows are meant to
                reconcile against the spend tile, and Meta's campaigns edge
                drops deleted and archived campaigns — so the rows can sum to
                less than the account did without either being wrong. Say so
                once, under the rows, rather than leaving the two figures to
                look like a lost total. */}
            {activeTab === "campaigns" && unlistedSpend && !isLoading && (
              <p className="mt-3 text-[11.5px] text-pd-faint">
                {unlistedSpend.formatted} of this period&apos;s spend sits on campaigns Meta
                no longer lists — deleted or archived — so it counts towards the
                {part === "table" ? " account's total" : " total above"} but has no row here.
              </p>
            )}
          </PageTabPanel>
        </StaggerItem>
        )}
      </Stagger>
    </div>
  )
}