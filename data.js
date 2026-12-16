  }
  if (!requireAuth(req, res)) return;

  const rawWindow = req.body?.window ?? req.query?.window ?? '6';
  const projectionWindow = rawWindow === 'all' ? null : Number(rawWindow) === 12 ? 12 : 6;

  try {
    const sheet = await loadSheetOrSnapshot();

    // A goal typed into the sheet overrides the Dec checkpoint amount.
    const milestones = DEFAULT_MILESTONES.map((m) =>
      m.id === 'checkpoint' && sheet.summary?.goal ? { ...m, amount: sheet.summary.goal } : m);

    const metrics = buildMetrics(sheet.months, { projectionWindow, milestones });

    let notes = [];
    let notesTarget = null;
    let notesError = null;
    try {
      const loaded = await loadNotes();
      notes = loaded.notes;
      notesTarget = loaded.target;
    } catch (error) {
      const permission = error?.status === 403 || /permission|not found/i.test(error?.message || '');
      notesError = permission
        ? 'Saving turns on once the sheet is shared with cfs-sheets-writer@thriver-dashboard-2.iam.gserviceaccount.com as Editor.'
        : error?.message || 'Notes are unavailable right now.';
    }

    res.setHeader('cache-control', 'no-store');
    return res.status(200).json({
      source: sheet.source,
      reason: sheet.reason ?? null,
      fetchedAt: sheet.fetchedAt,
      snapshotDate: sheet.snapshotDate ?? null,
      sheetUrl: SHEET_URL,
      spreadsheetTitle: sheet.spreadsheetTitle,
      months: sheet.months,
      roster: sheet.roster,
      summary: sheet.summary,
      rosterError: sheet.rosterError ?? null,
      financeUpdatedAt: sheet.financeUpdatedAt ?? null,
      metrics,
      notes,
      notesError,
      notesSheetUrl: notesTarget ? `https://docs.google.com/spreadsheets/d/${notesTarget.id}/edit` : null,
      notesInPrimarySheet: notesTarget ? notesTarget.isPrimary : null,
      notesWritable: !notesError,
    });
  } catch (error) {
    return res.status(500).json({ error: 'server_error', message: error?.message || 'Unknown error' });
  }
}
