// Turns the raw Beyond Recovery sheet into the shape the dashboard renders.
// Everything is matched on header text, not tab names or cell addresses, so the
// dashboard survives Preston renaming tabs or inserting columns.

export function parseNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return value;
  const cleaned = String(value).replace(/[^0-9.\-]/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

const norm = (v) => String(v ?? '').trim().toLowerCase();

function findHeaderRow(rows, required) {
  for (let i = 0; i < rows.length; i++) {
    const cells = (rows[i] || []).map(norm);
    if (required.every((label) => cells.some((c) => c.includes(label)))) return i;
  }
  return -1;
}

const columnOf = (headerCells, label) => headerCells.findIndex((c) => norm(c).includes(label));

// "10-2024" / "2024-10" / "Oct 2024" -> { key: "2024-10", label: "Oct 2024" }
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function parseMonth(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  let m = text.match(/^(\d{1,2})[-/](\d{4})$/);
  if (m) return monthKey(Number(m[2]), Number(m[1]));
  m = text.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m) return monthKey(Number(m[1]), Number(m[2]));
  m = text.match(/^([A-Za-z]{3,})[a-z]*\s+(\d{4})$/);
  if (m) {
    const idx = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (idx >= 0) return monthKey(Number(m[2]), idx + 1);
  }
  const d = new Date(text);
  if (!Number.isNaN(d.getTime())) return monthKey(d.getFullYear(), d.getMonth() + 1);
  return null;
}

function monthKey(year, month) {
  if (!year || !month || month < 1 || month > 12) return null;
  return {
    key: `${year}-${String(month).padStart(2, '0')}`,
    label: `${LABELS[month - 1]} ${String(year).slice(2)}`,
    year,
    month,
  };
}

// A Recovery Academy free trial runs 7 days.
export const TRIAL_DAYS = 7;

// The Joined column mixes "2026-06-25" with "07/24/26 6:25 AM". Both resolve to
// UTC midnight so an age in days is stable wherever this runs.
export function parseDay(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return utcDay(Number(m[1]), Number(m[2]), Number(m[3]));
  m = text.match(/^(\d{1,2})[/](\d{1,2})[/](\d{2,4})/);
  if (m) {
    const year = Number(m[3]);
    return utcDay(year < 100 ? 2000 + year : year, Number(m[1]), Number(m[2]));
  }
  const d = new Date(text);
  if (!Number.isNaN(d.getTime())) return utcDay(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return null;
}

function utcDay(year, month, day) {
  if (!year || !month || month < 1 || month > 12 || !day || day > 31) return null;
  const t = Date.UTC(year, month - 1, day);
  return Number.isNaN(t) ? null : t;
}

export function daysSince(dayMs, now = Date.now()) {
  if (dayMs === null) return null;
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  return Math.round((today - dayMs) / 86400000);
}

// The monthly time series: Date | ... | Paid Clients | Total Revenue | Free Platinum | Total | Running YTD Rev
export function parseMonthly(rows) {
  const headerIndex = findHeaderRow(rows, ['paid clients', 'total revenue']);
  if (headerIndex < 0) return null;
  const header = rows[headerIndex] || [];
  const col = {
    date: 0,
    paid: columnOf(header, 'paid clients'),
    revenue: columnOf(header, 'total revenue'),
    free: columnOf(header, 'free'),
    total: header.findIndex((c) => norm(c) === 'total'),
    ytd: columnOf(header, 'ytd'),
  };
  const dateCol = header.findIndex((c) => norm(c) === 'date');
  if (dateCol >= 0) col.date = dateCol;

  const months = [];
  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const month = parseMonth(row[col.date]);
    if (!month) continue;
    const revenue = parseNumber(row[col.revenue]);
    const paid = parseNumber(row[col.paid]);
    months.push({
      key: month.key,
      label: month.label,
      paidClients: paid,
      revenue,
      freePlatinum: col.free >= 0 ? parseNumber(row[col.free]) : null,
      total: col.total >= 0 ? parseNumber(row[col.total]) : null,
      ytd: col.ytd >= 0 ? parseNumber(row[col.ytd]) : null,
      // A month with no revenue AND no client count has not been filled in yet.
      filled: revenue !== null || paid !== null,
    });
  }
  months.sort((a, b) => a.key.localeCompare(b.key));
  return months;
}

// The roster tab. Returns counts only. Names and emails never leave the server.
//
// Trials need care. Nothing in this sheet records a trial ending or converting,
// so a row keeps its trial tier and its Active status indefinitely and the naive
// count grows without bound. activeTrial is that raw count, kept for continuity.
// trialOpen is the one worth showing: trial rows still inside the 7 day window.
// trialStale is the backlog nobody closed out, which is a data-entry problem
// rather than a pipeline of live trials.
export function parseRoster(rows) {
  const headerIndex = findHeaderRow(rows, ['email', 'tier', 'status']);
  if (headerIndex < 0) return null;
  const header = rows[headerIndex] || [];
  const tierCol = columnOf(header, 'tier');
  const statusCol = columnOf(header, 'status');
  const joinedCol = columnOf(header, 'joined');
  const emailCol = columnOf(header, 'email');

  const counts = { active: 0, activePaid: 0, activeTrial: 0, trialOpen: 0, trialStale: 0, oldestTrialDays: null, cancelled: 0, other: 0 };
  const tiers = {};
  let lastJoin = null;

  for (let i = headerIndex + 1; i < rows.length; i++) {
    let row = rows[i] || [];
    if (!row.some((c) => String(c ?? '').trim())) continue;
    // Some rows in this sheet are shifted one column right (a blank leading cell
    // where the name should be). Realign on the cell that actually holds an email.
    if (!String(row[emailCol] ?? '').includes('@')) {
      const shift = row.findIndex((c) => String(c ?? '').includes('@'));
      if (shift > 0) row = row.slice(shift - emailCol);
    }
    const tier = String(row[tierCol] ?? '').trim();
    const status = norm(row[statusCol]);
    if (!tier && !status) continue;

    const isTrial = /trial/i.test(tier) || status === 'trial';
    // A few rows carry "CANCELLED" one column over from Status; scan the row.
    const isCancelled = row.slice(statusCol).some((c) => norm(c) === 'cancelled');

    if (isCancelled) counts.cancelled++;
    else if (status === 'active' || status === 'trial') {
      counts.active++;
      if (isTrial) {
        counts.activeTrial++;
        // No joined date means no way to show the trial is still running, so it
        // counts as stale rather than open.
        const age = daysSince(parseDay(row[joinedCol]));
        if (age !== null && age <= TRIAL_DAYS) counts.trialOpen++;
        else {
          counts.trialStale++;
          if (age !== null && (counts.oldestTrialDays === null || age > counts.oldestTrialDays)) {
            counts.oldestTrialDays = age;
          }
        }
      } else counts.activePaid++;
      const base = tier.replace(/\s*-\s*free trial/i, '').trim() || 'Unknown';
      tiers[base] = (tiers[base] || 0) + 1;
    } else counts.other++;

    const joined = parseMonth(row[joinedCol]);
    if (joined && (!lastJoin || joined.key > lastJoin)) lastJoin = joined.key;
  }
  return { counts, tiers, lastJoin, trialDays: TRIAL_DAYS };
}

// The small merged summary block: Collection To Date | Current Monthly Revenue | Goal
export function parseSummary(rows) {
  const out = {};
  const wanted = [
    ['collection to date', 'collectionToDate'],
    ['current monthly revenue', 'currentMonthlyRevenue'],
    ['goal', 'goal'],
  ];
  for (let i = 0; i < rows.length; i++) {
    const cells = (rows[i] || []).map(norm);
    for (const [label, field] of wanted) {
      const at = cells.findIndex((c) => c === label);
      if (at < 0) continue;
      // Value sits directly below the label, possibly across merged cells.
      for (let j = i + 1; j < Math.min(i + 3, rows.length); j++) {
        const value = parseNumber((rows[j] || [])[at]);
        if (value !== null) { out[field] = value; break; }
      }
    }
  }
  return out;
}

export const NOTES_TAB = 'Dashboard Notes';
export const NOTES_HEADER = [
  'Month', 'Lever 1', 'Lever 2', 'Lever 3', 'What worked', 'What did not work', 'Focus next month', 'Updated',
];

export function parseNotes(rows) {
  if (!rows || !rows.length) return [];
  const headerIndex = findHeaderRow(rows, ['month', 'lever 1']);
  const start = headerIndex < 0 ? 1 : headerIndex + 1;
  const notes = [];
  for (let i = start; i < rows.length; i++) {
    const row = rows[i] || [];
    const month = parseMonth(row[0]);
    if (!month) continue;
    notes.push({
      month: month.key,
      label: month.label,
      levers: [row[1] ?? '', row[2] ?? '', row[3] ?? ''].map((v) => String(v).trim()),
      worked: String(row[4] ?? '').trim(),
      didNotWork: String(row[5] ?? '').trim(),
      focus: String(row[6] ?? '').trim(),
      updated: String(row[7] ?? '').trim(),
      row: i + 1,
    });
  }
  notes.sort((a, b) => b.month.localeCompare(a.month));
  return notes;
}
