/**
 * Custom metrics management for campaign analytics with DYNAMIC TAG SUPPORT
 * Handles loading, evaluating, and formatting custom metric formulas
 * Now includes auto-discovered tags from client groups
 */

import { extractUniqueTags } from './enhanced-columns-config';
import { defaultMetricFormat } from './default-metrics';
import { formatMetric } from './format-metric';

// Base metric ID to data key mapping
const BASE_METRIC_MAPPING = {
  // Clients dashboard (GoHighLevel & Meta Ads)
  leads: "leads",
  bookings: "bookings",
  "total-revenue": "total_revenue",
  "upsell-revenue": "upsell_revenue",
  "ad-spend": "meta_spend",
  cpl: "meta_cpl",
  "ghl_contacts": "ghl_contacts",
  "total_tags": "total_tags",
  "meta_spend": "meta_spend",
  "meta_ctr": "meta_ctr",
  "meta_cpc": "meta_cpc",
  "meta_leads": "meta_leads",
  "meta_impressions": "meta_impressions",
  "meta_clicks": "meta_clicks",
  "meta_reach": "meta_reach",
  "meta_cpm": "meta_cpm",
  "meta_campaigns": "meta_campaigns",
  "hp_leads": "hp_leads",
  "hp_total_calls": "hp_total_calls",
  "hp_inbound": "hp_inbound",
  "hp_outbound": "hp_outbound",
  "hp_transfers": "hp_transfers",
  "hp_leads_with_calls": "hp_leads_with_calls",
  "hp_answered_calls": "hp_answered_calls",
  "hp_talk_time": "hp_talk_time",
  "hp_connect_rate": "hp_connect_rate",
  "hp_answer_rate": "hp_answer_rate",
  "conversion_rate": "conversion_rate",
  "cost_per_lead": "cost_per_lead",
  "engagement_rate": "engagement_rate",
  "roas": "roas",

  // Campaigns dashboard (Facebook/Meta - Campaigns, Ad Sets, Ads)
  spend: "spend",
  impressions: "impressions",
  clicks: "clicks",
  cpc: "cpc",
  reach: "reach",
  ctr: "ctr",
  frequency: "frequency",
  cpm: "cpm",
  results: "results",
  "campaign-results": "results",
  "campaign-leads": "leads",
  cpl: "cpl",
  cost_per_result: "cost_per_result",
  // GHL metrics (available on campaign rows via groupMeta)
  ghl_revenue: "ghl_revenue",
  ghl_won_opps: "ghl_won_opps",
  ghl_lost_opps: "ghl_lost_opps",
  ghl_open_opps: "ghl_open_opps",
  ghl_abandoned_opps: "ghl_abandoned_opps",
  ghl_total_opps: "ghl_total_opps",
  meta_results: "meta_results",
  
  // Contacts page
  "lead-value": "leadValue",
};

/**
 * Build dynamic metric mapping including discovered tags
 * @param {Array} clientGroups - Optional client groups data for tag discovery
 * @returns {Object} Complete metric ID to data key mapping
 */
export function buildMetricMapping(clientGroups = []) {
  const mapping = { ...BASE_METRIC_MAPPING };
  
  // Add dynamic tag mappings if client groups data is available
  if (clientGroups && clientGroups.length > 0) {
    const uniqueTags = extractUniqueTags(clientGroups);
    uniqueTags.forEach(tag => {
      const columnId = `tag_${tag.replace(/[^a-z0-9]/g, '_')}`;
      mapping[columnId] = columnId;
    });
  }
  
  return mapping;
}

// Singleton instance of metric mapping
let CACHED_METRIC_MAPPING = BASE_METRIC_MAPPING;

/**
 * Update the cached metric mapping with client groups data
 * Call this when client groups data changes
 */
export function updateMetricMapping(clientGroups) {
  CACHED_METRIC_MAPPING = buildMetricMapping(clientGroups);
  console.log("📊 Updated metric mapping with", Object.keys(CACHED_METRIC_MAPPING).length, "metrics");
}

/**
 * Get the current metric mapping
 */
export function getMetricMapping() {
  return CACHED_METRIC_MAPPING;
}

// Export for backwards compatibility
export const METRIC_ID_TO_DATA_KEY = BASE_METRIC_MAPPING;

// ── Custom metrics cache (populated from API by consumer components) ──
let _customMetricsCache = []

export function setCustomMetricsCache(metrics) {
  _customMetricsCache = Array.isArray(metrics) ? metrics : []
}

export function loadCustomMetrics() {
  return _customMetricsCache
}

// Get custom metric by ID
export function getCustomMetricById(metricId) {
  return _customMetricsCache.find(m => m.id === metricId)
}

// Get display name for a metric (handles both standard and custom metrics)
const METRIC_DISPLAY_NAMES = {
  results: "Results",
  cpl: "CPL",
  cost_per_result: "Cost Per Result",
  conversion_rate: "Conv. Rate",
  // Without this the id-formatting fallback would title-case it to "Roas".
  roas: "ROAS",
  spend: "Spend",
  impressions: "Impressions",
  clicks: "Clicks",
  reach: "Reach",
  ctr: "CTR",
  cpc: "CPC",
  cpm: "CPM",
  cpp: "CPP",
  frequency: "Frequency",
  social_spend: "Social Spend",
  adAccount: "Ad Account",
  clientGroup: "Client Group",
  account_currency: "Currency",
  conversion_rate_ranking: "Conv. Rate Ranking",
  lead_source: "Lead Source",
  ghl_matched: "GHL Match",
  ghl_opportunity_status: "Opp. Status",
  ghl_opportunity_value: "Opp. Value",
  ghl_tags: "GHL Tags",
  ghl_date_added: "GHL Date Added",
}

export function getMetricDisplayName(metricId) {
  // Check explicit display names first
  if (METRIC_DISPLAY_NAMES[metricId]) {
    return METRIC_DISPLAY_NAMES[metricId]
  }

  const customMetric = getCustomMetricById(metricId)
  if (customMetric) {
    return customMetric.name
  }

  // Check if it's a tag metric
  if (metricId.startsWith('tag_')) {
    const tagName = metricId
      .replace('tag_', '')
      .replace(/_/g, ' ')
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
    return `Tag: ${tagName}`;
  }

  // Fallback to formatting the ID
  return metricId
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}

/**
 * Evaluate a formula with dynamic tag support and custom-metric recursion.
 *
 * @param {Array}    formulaParts - Array of {type: "metric"|"operator", value}
 * @param {Object}   rowData      - Row of base metric values
 * @param {Function} getTagCount  - Optional fn(rowData, tagName) for tag metrics
 * @param {Set}      _evaluating  - INTERNAL — tracks custom metric ids currently
 *                                   on the eval stack to break cycles
 * @returns {number} Evaluated result, 0 on error
 */
export function evaluateFormula(formulaParts, rowData, getTagCount = null, _evaluating = null) {
  if (!formulaParts?.length) {
    return 0
  }

  // Track in-flight custom metric ids to detect cycles
  if (_evaluating === null) _evaluating = new Set();

  // Formulas are saved through the API, so every part is untrusted. Each part
  // becomes a typed token (a number or an allowlisted operator) and the tokens
  // are evaluated by a small arithmetic parser. Nothing is ever turned into
  // code, so a formula cannot run script.
  const tokens = []

  for (const part of formulaParts) {
    if (!part || typeof part !== "object") return 0
    if (part.type === "metric") {
      let value;

      // A metric slot not filled in yet counts as 0, as it always has
      if (typeof part.value !== "string" || part.value === "") {
        tokens.push({ kind: "num", value: 0 })
        continue
      }
      // Custom metric reference — recurse
      if (part.value.startsWith('custom_')) {
        if (_evaluating.has(part.value)) {
          // Cycle: bail out
          value = 0;
        } else {
          const cm = (_customMetricsCache || []).find(m => m.id === part.value);
          if (cm && cm.formulaParts && cm.formulaParts.length) {
            const next = new Set(_evaluating);
            next.add(part.value);
            value = evaluateFormula(cm.formulaParts, rowData, getTagCount, next);
          } else {
            // Cached row may already hold the result; otherwise 0
            value = rowData[part.value] ?? 0;
          }
        }
      }
      // Tag metric
      else if (part.value.startsWith('tag_') && getTagCount) {
        const tagName = part.value
          .replace('tag_', '')
          .replace(/_/g, ' ');
        value = getTagCount(rowData, tagName);
      }
      // Built-in / direct
      else {
        value = rowData[part.value];

        // If not found, try the mapped data key
        if (value === undefined || value === null) {
          const dataKey = CACHED_METRIC_MAPPING[part.value];
          if (dataKey) {
            value = rowData[dataKey];
          }
        }
      }

      // Default to 0 if still not found
      const num = toFormulaNumber(value ?? 0)
      if (num === null) return 0
      tokens.push({ kind: "num", value: num })
    } else if (part.type === "number") {
      const literal = String(part.value ?? "").trim()
      if (!NUMBER_LITERAL.test(literal)) return 0
      tokens.push({ kind: "num", value: Number(literal) })
    } else if (part.type === "operator") {
      const op = FORMULA_OPERATORS[String(part.value ?? "").trim()]
      if (!op) return 0
      tokens.push({ kind: "op", value: op })
    } else {
      return 0
    }
  }

  try {
    const result = evaluateTokens(tokens)
    return Number.isNaN(result) ? 0 : result
  } catch {
    return 0
  }
}

// Operators a formula may contain, mapped to their canonical form. The
// builder only emits + - * /; the display glyphs and parentheses are
// accepted so older saved formulas keep working.
const FORMULA_OPERATORS = {
  "+": "+", "-": "-", "*": "*", "/": "/",
  "×": "*", "÷": "/", "(": "(", ")": ")",
}

const NUMBER_LITERAL = /^[0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]+)?$/

// Turn a row value into a number the way the old string-built expression did
// for plain numbers and booleans. Anything else (text, objects) makes the
// formula invalid, which evaluates to 0 as before.
function toFormulaNumber(value) {
  if (typeof value === "number") return value
  if (typeof value === "boolean") return value ? 1 : 0
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value)
    return Number.isNaN(n) ? null : n
  }
  return null
}

// Recursive-descent evaluator over number/operator tokens with the usual
// precedence: unary +/- binds tightest, then * /, then + -.
// Throws on any malformed sequence.
function evaluateTokens(tokens) {
  let i = 0
  const peek = () => tokens[i]
  const isOp = (t, ...ops) => t?.kind === "op" && ops.includes(t.value)

  function expr() {
    let left = term()
    while (isOp(peek(), "+", "-")) {
      const op = tokens[i++].value
      const right = term()
      left = op === "+" ? left + right : left - right
    }
    return left
  }

  function term() {
    let left = unary()
    while (isOp(peek(), "*", "/")) {
      const op = tokens[i++].value
      const right = unary()
      left = op === "*" ? left * right : left / right
    }
    return left
  }

  function unary() {
    if (isOp(peek(), "+", "-")) {
      const op = tokens[i++].value
      const v = unary()
      return op === "-" ? -v : v
    }
    return primary()
  }

  function primary() {
    const t = tokens[i++]
    if (t?.kind === "num") return t.value
    if (isOp(t, "(")) {
      const v = expr()
      if (!isOp(tokens[i++], ")")) throw new Error("Unclosed parenthesis")
      return v
    }
    throw new Error("Unexpected token in formula")
  }

  const result = expr()
  if (i !== tokens.length) throw new Error("Unexpected token in formula")
  return result
}

// Format a metric value for display
export function formatMetricValue(value, metricId) {
  if (value === null || value === undefined) return "-"
  if (typeof value !== "number") {
    const parsed = parseFloat(value)
    if (isNaN(parsed)) return "-"
    value = parsed
  }

  // Birdy's own metrics carry their format with the definition, so ROAS reads
  // "15.4x" wherever it lands rather than falling through to the substring
  // rules below, which would round it to a bare "15".
  const defaultFormat = defaultMetricFormat(metricId)
  if (defaultFormat) {
    return formatMetric(value, defaultFormat)
  }

  // Check if it's a currency metric
  if (
    metricId.includes("revenue") ||
    metricId.includes("spend") ||
    metricId.includes("cpl") ||
    metricId.includes("cpc") ||
    metricId.includes("cpm") ||
    metricId.includes("value")
  ) {
    return `$${value.toFixed(2)}`
  }
  
  // Check if it's a percentage metric
  if (metricId.includes("ratio") || metricId.includes("ctr")) {
    return `${value.toFixed(2)}%`
  }
  
  // Tag metrics and counts - show as whole numbers
  if (metricId.startsWith('tag_') || metricId.includes('contacts') || metricId.includes('leads')) {
    return value.toLocaleString();
  }
  
  // Check if it's a custom metric and get its formatting preference
  const customMetric = getCustomMetricById(metricId)
  if (customMetric) {
    // You could add a format field to custom metrics in the future
    // For now, format based on the value's magnitude
    if (value % 1 === 0) {
      return value.toLocaleString()
    }
    return value.toFixed(2)
  }
  
  return value.toLocaleString()
}

/**
 * Get available metrics for formula builder including dynamic tags
 * @param {Array} clientGroups - Optional client groups data for tag discovery
 * @returns {Array} Array of metric objects grouped by category
 */
export function getAvailableMetrics(clientGroups = []) {
  const baseMetrics = [
    // Core
    { id: "name", label: "Business Name", category: "Core" },
    
    // GoHighLevel
    { id: "ghl_contacts", label: "GHL Leads", category: "GoHighLevel" },
    { id: "total_tags", label: "Total Tags", category: "GoHighLevel" },
    
    // Meta Ads
    { id: "meta_spend", label: "Ad Spend", category: "Meta Ads" },
    { id: "meta_impressions", label: "Impressions", category: "Meta Ads" },
    { id: "meta_clicks", label: "Clicks", category: "Meta Ads" },
    { id: "meta_reach", label: "Reach", category: "Meta Ads" },
    { id: "meta_ctr", label: "CTR", category: "Meta Ads" },
    { id: "meta_cpc", label: "CPC", category: "Meta Ads" },
    { id: "meta_cpm", label: "CPM", category: "Meta Ads" },
    { id: "meta_leads", label: "Meta Leads", category: "Meta Ads" },
    { id: "meta_campaigns", label: "Campaigns", category: "Meta Ads" },
    
    // HotProspector (Call Center)
    { id: "hp_leads", label: "HP Leads", category: "HotProspector" },
    { id: "hp_total_calls", label: "Total Calls", category: "HotProspector" },
    { id: "hp_inbound", label: "Inbound Calls", category: "HotProspector" },
    { id: "hp_outbound", label: "Outbound Calls", category: "HotProspector" },
    { id: "hp_transfers", label: "Transfers", category: "HotProspector" },
    { id: "hp_leads_with_calls", label: "Leads Called", category: "HotProspector" },
    { id: "hp_answered_calls", label: "Answered Calls", category: "HotProspector" },
    { id: "hp_talk_time", label: "Talk Time (min)", category: "HotProspector" },
    { id: "hp_connect_rate", label: "Connect Rate", category: "HotProspector" },
    { id: "hp_answer_rate", label: "Answer Rate", category: "HotProspector" },

    // Calculated
    { id: "conversion_rate", label: "Conversion Rate", category: "Calculated" },
    { id: "cost_per_lead", label: "Cost Per Lead", category: "Calculated" },
    { id: "engagement_rate", label: "Engagement Rate", category: "Calculated" },
    { id: "roas", label: "ROAS", category: "Calculated" },

    // Campaigns (for Campaigns dashboard)
    { id: "spend", label: "Spend", category: "Campaigns" },
    { id: "impressions", label: "Impressions", category: "Campaigns" },
    { id: "clicks", label: "Clicks", category: "Campaigns" },
    { id: "cpc", label: "CPC", category: "Campaigns" },
    { id: "reach", label: "Reach", category: "Campaigns" },
    { id: "ctr", label: "CTR", category: "Campaigns" },
    { id: "frequency", label: "Frequency", category: "Campaigns" },
    { id: "cpm", label: "CPM", category: "Campaigns" },
    { id: "campaign-results", label: "Results", category: "Campaigns" },
    { id: "campaign-leads", label: "Leads", category: "Campaigns" },
  ];
  
  // Add dynamic tag metrics if client groups data is available
  if (clientGroups && clientGroups.length > 0) {
    const uniqueTags = extractUniqueTags(clientGroups);
    const tagMetrics = uniqueTags.map(tag => {
      const columnId = `tag_${tag.replace(/[^a-z0-9]/g, '_')}`;
      const label = tag
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
      
      return {
        id: columnId,
        label: `Tag: ${label}`,
        category: "Lead Tags"
      };
    });
    
    return [...baseMetrics, ...tagMetrics];
  }
  
  return baseMetrics;
}