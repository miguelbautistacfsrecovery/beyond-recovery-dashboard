import { requireAuth } from '../lib/auth.js';
import { applyCors } from '../lib/cors.js';
import { loadNotes, saveNote } from '../lib/notes.js';

export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (!requireAuth(req, res)) return;
  try {
    if (req.method === 'GET') {
      const loaded = await loadNotes();
      return res.status(200).json(loaded);
    }
    if (req.method === 'POST') {
      const saved = await saveNote(req.body || {});
      return res.status(200).json({ ...saved, saved: true });
    }
    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (error) {
    const permission = error?.status === 403 || /permission/i.test(error?.message || '');
    return res.status(permission ? 403 : 500).json({
      error: permission ? 'sheet_not_shared' : 'server_error',
      message: permission
        ? 'Notes save to the Google Sheet, which is not shared with cfs-sheets-writer@thriver-dashboard-2.iam.gserviceaccount.com yet.'
        : error?.message || 'Unknown error',
    });
  }
}
