        tab = { title: NOTES_TAB };
      } else if (forWriting) {
        // Confirm we can actually write before reporting this sheet as the home.
        await writeValues(id, `${tab.title}!A1:H1`, [NOTES_HEADER]);
      }
      return { id, title: tab.title, isPrimary: id === PRIMARY_ID };
    } catch (error) {
      lastError = error;
      if (id === PRIMARY_ID && isPermission(error)) {
        primaryBlockedUntil = Date.now() + 5 * 60 * 1000;
        continue;
      }
      if (!isPermission(error)) throw error;
    }
  }
  throw lastError || new Error('No notes sheet is reachable');
}

export async function loadNotes() {
  const target = await resolveTarget({ forWriting: false });
  const [range] = await readValues(target.id, [`${target.title}!A1:H200`]);
  return { notes: parseNotes(range?.values || []), target };
}

export async function saveNote(note) {
  const month = parseMonth(note.month);
  if (!month) throw new Error('A valid month is required');
  const target = await resolveTarget({ forWriting: true });
  const [range] = await readValues(target.id, [`${target.title}!A1:H200`]);
  const rows = range?.values || [];

  const row = [
    month.key,
    String(note.levers?.[0] ?? '').trim(),
    String(note.levers?.[1] ?? '').trim(),
    String(note.levers?.[2] ?? '').trim(),
    String(note.worked ?? '').trim(),
    String(note.didNotWork ?? '').trim(),
    String(note.focus ?? '').trim(),
    new Date().toISOString().slice(0, 10),
  ];

  // One row per month: overwrite if that month is already there.
  const existingIndex = rows.findIndex((r, i) => i > 0 && parseMonth(r?.[0])?.key === month.key);
  if (existingIndex > 0) {
    await writeValues(target.id, `${target.title}!A${existingIndex + 1}:H${existingIndex + 1}`, [row]);
  } else {
    await appendValues(target.id, `${target.title}!A1:H1`, [row]);
  }
  return loadNotes();
}

export const NOTES_SHEET_URL = (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

