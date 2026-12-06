// The Affiliate Hub's words and shapes, shared by the affiliate's page and the admin's.

/** The sign-up link an affiliate shares; lib/referral.js reads the `ref` back. */
export const referralLink = (username, origin) => `${origin}/register?ref=${encodeURIComponent(username)}`;

export const money = (n) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Birdy's one line about an affiliate's figures. */
export function briefing({ referrals, still_paying: paying, monthly }) {
  if (!referrals) return "No sales yet. Share your link: you earn as soon as someone who used it pays.";
  if (!paying) return "None of the agencies you referred is paying right now.";
  if (referrals === 1) return `The agency you referred is still paying, ${money(monthly)} a month to you.`;
  return `${paying} of the ${referrals} agencies you referred ${paying === 1 ? "is" : "are"} still paying, ${money(monthly)} a month to you.`;
}

const CSV_COLUMNS = ["username", "email", "referrals", "still_paying", "earned", "monthly", "revenue"];

// A leading = + - @ would be run as a formula by a spreadsheet.
const cell = (v) => {
  const text = String(v ?? "");
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

export const toCsv = (rows) => [CSV_COLUMNS.join(","), ...rows.map((r) => CSV_COLUMNS.map((c) => cell(r[c])).join(","))].join("\n");
