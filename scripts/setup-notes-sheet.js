// Creates the notes spreadsheet the dashboard writes to and shares it with the
// team. Run once: node scripts/setup-notes-sheet.js
// Prints the id to put in the NOTES_SHEET_ID env var.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON =
    fs.readFileSync(path.resolve(here, '../../thriver-dashboard-2-bfaf80f04026.json'), 'utf8');
}

const { createSpreadsheet, shareFile, writeValues } = await import('../lib/google.js');
const { NOTES_TAB, NOTES_HEADER } = await import('../lib/parse.js');

const SHARE_WITH = ['miguel@cfsrecovery.co'];

const sheet = await createSpreadsheet('Beyond Recovery Dashboard Notes', NOTES_TAB);
const id = sheet.spreadsheetId;
console.log('Created:', id);
console.log('URL:', `https://docs.google.com/spreadsheets/d/${id}/edit`);

await writeValues(id, `${NOTES_TAB}!A1:H1`, [NOTES_HEADER]);

for (const email of SHARE_WITH) {
  try {
    await shareFile(id, email, 'writer');
    console.log('Shared with', email);
  } catch (error) {
    console.log('Could not share with', email, '-', error.message);
  }
}

console.log('\nSet this on Vercel:  NOTES_SHEET_ID=' + id);
