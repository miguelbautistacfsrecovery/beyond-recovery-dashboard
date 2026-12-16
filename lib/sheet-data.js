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

