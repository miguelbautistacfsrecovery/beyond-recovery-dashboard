// POST /api/cancellations  { period: '3' | '6' | '12' | 'all' }
// Reads the "Beyond Recovery Cancellation" tab of the Financial Dashboard and returns
// the cancellation summary. Names and emails never leave the server.
//
// Needs (Vercel → Environment Variables):
//   FINANCE_SHEET_ID              the Financial Dashboard spreadsheet ID (new)
//   GOOGLE_SERVICE_ACCOUNT_JSON   already set for this project
//   DASH_PASSWORD                 already set for this project
// The Financial Dashboard must be shared (Viewer) with the service account's client_email.

import crypto from 'node:crypto';
import { parseRows, summarise } from '../lib/cancellations.js';

const TAB = 'Beyond Recovery Cancellation';

let tokenCache = { token: null, exp: 0 };

async function googleToken() {
  if (tokenCache.token && Date.now() < tokenCache.exp - 60_000) return tokenCache.token;
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not set.');
  const sa = JSON.parse(raw);
  const key = String(sa.private_key).replace(/\\n/g, '\n');
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Google sign-in failed: ${json.error_description || json.error || res.status}`);
  tokenCache = { token: json.access_token, exp: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

async function readTab(sheetId) {
  const token = await googleToken();
  const range = encodeURIComponent(`'${TAB}'!A1:Z5000`);
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?valueRenderOption=FORMATTED_VALUE`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const json = await res.json();
  if (res.status === 403) throw new Error('The Financial Dashboard is not shared with the service account yet.');
  if (res.status === 400 && /parse range/i.test(json?.error?.message || '')) throw new Error(`No "${TAB}" tab found in the Financial Dashboard.`);
  if (!res.ok) throw new Error(json?.error?.message || `Sheets read failed (${res.status}).`);
  return json.values || [];
}

function passwordOk(given) {
  const expected = process.env.DASH_PASSWORD || '';
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(expected);
  return expected && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ message: 'Use POST.' });
  if (!passwordOk(req.headers['x-dash-password'])) return res.status(401).json({ message: 'Wrong password.' });

  const sheetId = process.env.FINANCE_SHEET_ID;
  if (!sheetId) return res.status(500).json({ message: 'FINANCE_SHEET_ID is not set in Vercel.' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const period = ['3', '6', '12', 'all'].includes(String(body.period)) ? String(body.period) : '12';

  try {
    const rows = await readTab(sheetId);
    const summary = summarise(parseRows(rows), { period });
    res.setHeader('cache-control', 'no-store');
    return res.status(200).json({
      ...summary,
      fetchedAt: new Date().toISOString(),
      sheetUrl: `https://docs.google.com/spreadsheets/d/${sheetId}/edit`,
    });
  } catch (error) {
    return res.status(502).json({ message: error.message || 'Could not read the cancellation tab.' });
  }
}
