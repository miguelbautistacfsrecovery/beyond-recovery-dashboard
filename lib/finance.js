// Primary source of Beyond Recovery revenue and client counts: the same Apps
// Script endpoint the CFS Financial Dashboard reads, which is the company's
// internal financial record. It is fresher and better reconciled than the
// Growth Tracking sheet, which lags by a month or two.
// The dashboard humans cross-check against. Same data, rendered differently.
export const FINANCE_DASHBOARD_URL = 'https://cfs-recovery-dashboard-finance.vercel.app/';

export const FINANCE_ENDPOINT = process.env.FINANCE_ENDPOINT
  || 'https://script.google.com/macros/s/AKfycbz2X7r0NbCdnD17i5GW2kJqdi5WuSshDaZNydL6LsJErd4KOHcgEZHzgJwc0b2XUBKjJA/exec';

const LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const TIERS = [
  ['Legacy', 'brLegacyMRR'],
  ['Momentum', 'brMomentumMRR'],
  ['Growth', 'brGrowthMRR'],
  ['Ascend', 'brAscendMRR'],
];

// The Apps Script endpoint takes a couple of seconds, and the numbers only
// change when the finance sheet is updated, so hold the result briefly.
let cache = null;

export async function loadFinance() {
  if (cache && cache.expiresAt > Date.now()) return cache.value;
  const res = await fetch(FINANCE_ENDPOINT, { redirect: 'follow' });
  if (!res.ok) throw new Error(`Financial endpoint returned ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body?.data)) throw new Error('Financial endpoint returned an unexpected shape');

  const months = body.data.map((row) => {
    const sortKey = String(row.sortKey ?? '');
    const year = Number(sortKey.slice(0, 4));
    const month = Number(sortKey.slice(4, 6));
    const revenue = Number(row.totalBRMRR ?? 0);
    const paidClients = Number(row.totalBRClients ?? 0);
    const tiers = {};
    TIERS.forEach(([name, field]) => { if (row[field]) tiers[name] = Number(row[field]); });
    return {
      key: `${year}-${String(month).padStart(2, '0')}`,
      label: `${LABELS[month - 1]} ${String(year).slice(2)}`,
      revenue,
      paidClients,
      tiers,
      // A future or not-yet-closed month arrives as zero across the board.
      filled: revenue > 0,
      freePlatinum: null,
      total: paidClients || null,
      ytd: null,
    };
  }).filter((m) => m.key && !Number.isNaN(Number(m.key.slice(0, 4))));

  months.sort((a, b) => a.key.localeCompare(b.key));
  const value = { months, lastUpdated: body.lastUpdated || null };
  cache = { value, expiresAt: Date.now() + 60_000 };
  return value;
}
