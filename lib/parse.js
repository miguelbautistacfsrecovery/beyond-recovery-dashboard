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

