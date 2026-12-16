import { readValues, writeValues, appendValues, createTab, listTabs } from './google.js';
import { parseNotes, NOTES_TAB, NOTES_HEADER, parseMonth } from './parse.js';
import { SHEET_ID } from './sheet-data.js';

// Notes belong in a "Dashboard Notes" tab on the Growth Tracking sheet, which
// needs the service account to have Editor access there. Until that is granted,
// they go to a standalone sheet so the feature is never blocked. The moment
// access lands, the primary takes over with no code change.
const PRIMARY_ID = process.env.NOTES_SHEET_ID || SHEET_ID;
const FALLBACK_ID = process.env.NOTES_FALLBACK_SHEET_ID || '1vcgxvLWHkBYEY-JvQFrIO7G9YNKx0S0-xdtZPFkEOrQ';

const isPermission = (error) => error?.status === 403 || error?.status === 404
  || /permission|not found/i.test(error?.message || '');

let primaryBlockedUntil = 0;

// Resolves which spreadsheet to use and makes sure the tab exists there.
async function resolveTarget({ forWriting }) {
  const candidates = Date.now() < primaryBlockedUntil ? [FALLBACK_ID] : [PRIMARY_ID, FALLBACK_ID];
  let lastError = null;
  for (const id of candidates) {
    try {
      const { tabs } = await listTabs(id);
      let tab = tabs.find((t) => t.title.trim().toLowerCase() === NOTES_TAB.toLowerCase());
      if (!tab) {
        if (!forWriting) continue;
        await createTab(id, NOTES_TAB);
        await writeValues(id, `${NOTES_TAB}!A1:H1`, [NOTES_HEADER]);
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
