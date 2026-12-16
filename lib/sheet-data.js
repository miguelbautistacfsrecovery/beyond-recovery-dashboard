// One place that knows how to get Beyond Recovery numbers: live sheet first,
// committed snapshot second.
import { listTabs, readValues } from './google.js';
import { loadFinance, FINANCE_DASHBOARD_URL } from './finance.js';
import { parseMonthly, parseRoster, parseSummary } from './parse.js';
import { SNAPSHOT_DATE, SNAPSHOT_MONTHS, SNAPSHOT_ROSTER, SNAPSHOT_SUMMARY } from './snapshot.js';

export const SHEET_ID = process.env.SHEET_ID || '18arNutjSpKhL4xiWtJ5wKeVMK3Ovde5SHUFsu0yjEls';

export const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;

// Revenue and client counts come from the financial record; the Growth Tracking
// sheet supplies the roster (trials, cancellations, tier mix) that the financial
// record does not carry.
// The Growth Tracking sheet is not shared with the service account yet. Cache
// that failure for a few minutes so every page load does not pay for a round
// trip that is going to 403.
let rosterFailedUntil = 0;
let rosterFailureReason = null;

export async function loadData() {
  const finance = await loadFinance();
  let roster = null;
  let rosterError = null;
  if (Date.now() < rosterFailedUntil) {
    return {
      source: 'live',
      fetchedAt: new Date().toISOString(),
      financeUpdatedAt: finance.lastUpdated,
      spreadsheetTitle: 'Beyond Recovery',
      financeDashboardUrl: FINANCE_DASHBOARD_URL,
      months: finance.months,
      roster: SNAPSHOT_ROSTER,
      rosterError: rosterFailureReason,
      summary: {},
    };
  }
  try {
    const sheet = await loadSheet();
    roster = sheet.roster;
  } catch (error) {
    rosterError = error?.status === 403 || /permission|not found/i.test(error?.message || '')
      ? 'Roster counts need the Growth Tracking sheet shared with cfs-sheets-writer@thriver-dashboard-2.iam.gserviceaccount.com.'
      : error?.message || 'Roster unavailable';
    roster = SNAPSHOT_ROSTER;
    rosterFailedUntil = Date.now() + 5 * 60 * 1000;
    rosterFailureReason = rosterError;
  }
  return {
    source: 'live',
    fetchedAt: new Date().toISOString(),
    financeUpdatedAt: finance.lastUpdated,
    spreadsheetTitle: 'Beyond Recovery',
    financeDashboardUrl: FINANCE_DASHBOARD_URL,
    months: finance.months,
    roster,
    rosterError,
    summary: {},
  };
}

export async function loadSheet() {
  const { title, tabs } = await listTabs(SHEET_ID);
  // Pull every tab whole and let the parsers find what they need by header text.
  const ranges = tabs.map((t) => `${t.title}!A1:Z400`);
  const valueRanges = await readValues(SHEET_ID, ranges);

  let months = null;
  let roster = null;
  let summary = {};
  valueRanges.forEach((vr) => {
    const rows = vr.values || [];
    if (!months) {
      const parsed = parseMonthly(rows);
      if (parsed && parsed.length) months = parsed;
    }
    if (!roster) {
      const parsed = parseRoster(rows);
      if (parsed) roster = parsed;
    }
    summary = { ...parseSummary(rows), ...summary };
  });

  if (!months) throw new Error('Could not find the monthly tab (needs a header row with "Paid Clients" and "Total Revenue")');

  return {
    source: 'live',
    fetchedAt: new Date().toISOString(),
    spreadsheetTitle: title,
    tabs: tabs.map((t) => t.title),
    months,
    roster,
    summary,
  };
}

export function snapshotSheet(reason) {
  return {
    source: 'snapshot',
    reason,
    fetchedAt: `${SNAPSHOT_DATE}T00:00:00.000Z`,
    snapshotDate: SNAPSHOT_DATE,
    spreadsheetTitle: 'Beyond Recovery',
    tabs: [],
    months: SNAPSHOT_MONTHS,
    roster: SNAPSHOT_ROSTER,
    summary: SNAPSHOT_SUMMARY,
  };
}

export async function loadSheetOrSnapshot() {
  try {
    return await loadData();
  } catch (error) {
    return snapshotSheet(error?.message || 'Live read failed');
  }
}
