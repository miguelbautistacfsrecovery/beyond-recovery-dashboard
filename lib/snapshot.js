  // Fallback copy of the sheet, read 20 August 2026. The dashboard uses this only
// when the live Google Sheet read fails, so the page is never blank. Delete
// nothing here: it doubles as the record of what the sheet said on that date.
export const SNAPSHOT_DATE = '2026-08-20';

const raw = [
  // [month, paidClients, revenue, freePlatinum, total, runningYtd]
  ['2024-10', 0, 0, 0, 0, null],
  ['2024-11', 0, 0, 0, 0, null],
  ['2024-12', 8, 1576, 0, 8, null],
  ['2025-01', 12, 2364, 0, 12, null],
  ['2025-02', 11, 2167, 0, 11, null],
  ['2025-03', 12, 2364, 0, 12, null],
  ['2025-04', 12, 2364, 0, 12, null],
  ['2025-05', 15, 2955, 0, 15, null],
  ['2025-06', 16, 3152, 3, 19, null],
  ['2025-07', 14, 2758, 5, 19, null],
  ['2025-08', 12, 2364, 5, 18, null],
  ['2025-09', 14, 2758, 5, 19, null],
  ['2025-10', 16, 3152, 5, 21, null],
  ['2025-11', 17, 3349, 5, 24, null],
  ['2025-12', 18, 3546, 7, 25, null],
  ['2026-01', 18, 3546, 8, 27, 1182],
  ['2026-02', 18, 3546, 4, 22, 4728],
  ['2026-03', 18, 3546, 5, 23, 8274],
  ['2026-04', 16, 3152, 5, 23, 10244],
  ['2026-05', 19, 3743, 5, 23, 13987],
  ['2026-06', 16, 4043, 0, 16, 18030],
  ['2026-07', null, null, null, null, null],
  ['2026-08', null, null, null, null, null],
  ['2026-09', null, null, null, null, null],
  ['2026-10', null, null, null, null, null],
  ['2026-11', null, null, null, null, null],
  ['2026-12', null, null, null, null, null],
];

const LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const SNAPSHOT_MONTHS = raw.map(([key, paidClients, revenue, freePlatinum, total, ytd]) => {
  const [y, m] = key.split('-').map(Number);
  return {
    key,
    label: `${LABELS[m - 1]} ${String(y).slice(2)}`,
    paidClients,
    revenue,
    freePlatinum,
    total,
    ytd,
    filled: revenue !== null || paidClients !== null,
  };
});

// Counts only. The roster's names and email addresses stay out of this app.
export const SNAPSHOT_ROSTER = {
  counts: { active: 25, activePaid: 16, activeTrial: 9, cancelled: 5, other: 0 },
  tiers: { Legacy: 5, Momentum: 15, Growth: 4, Ascend: 1 },
  lastJoin: '2026-08',
};

export const SNAPSHOT_SUMMARY = { collectionToDate: 18030, currentMonthlyRevenue: 4043, goal: null };
