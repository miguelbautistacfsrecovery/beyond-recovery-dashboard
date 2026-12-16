// Zero-dependency Google Sheets access using a service-account JWT.
// The key lives in the GOOGLE_SERVICE_ACCOUNT_JSON env var (full JSON, one line).
import crypto from 'node:crypto';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive';
const API = 'https://sheets.googleapis.com/v4/spreadsheets';

let cachedToken = null; // { token, expiresAt }

function credentials() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not set');
  const key = JSON.parse(raw);
  if (!key.client_email || !key.private_key) throw new Error('Service account key is missing client_email or private_key');
  // Vercel env vars often carry literal \n rather than real newlines.
  key.private_key = key.private_key.replace(/\\n/g, '\n');
  return key;
}

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function accessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  const key = credentials();
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: key.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(key.private_key, 'base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Token request failed (${res.status}): ${body.error_description || body.error || 'unknown'}`);
  cachedToken = { token: body.access_token, expiresAt: Date.now() + (body.expires_in - 60) * 1000 };
  return cachedToken.token;
}

async function call(path, options = {}) {
  const token = await accessToken();
  const res = await fetch(`${API}/${path}`, {
    ...options,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(options.headers || {}) },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const message = body?.error?.message || `HTTP ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return body;
}

export async function listTabs(spreadsheetId) {
  const meta = await call(`${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title)`);
  return {
    title: meta.properties?.title || '',
    tabs: (meta.sheets || []).map((s) => ({ id: s.properties.sheetId, title: s.properties.title })),
  };
}

// FORMATTED_VALUE keeps "10-2024" as text rather than a date serial, and gives
// currency as "$3,546" which parseNumber() handles.
export async function readValues(spreadsheetId, ranges, renderOption = 'FORMATTED_VALUE') {
  const qs = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const body = await call(`${spreadsheetId}/values:batchGet?${qs}&majorDimension=ROWS&valueRenderOption=${renderOption}`);
  return body.valueRanges || [];
}

export async function writeValues(spreadsheetId, range, values) {
  return call(`${spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`, {
    method: 'PUT',
    body: JSON.stringify({ range, majorDimension: 'ROWS', values }),
  });
}

export async function appendValues(spreadsheetId, range, values) {
  return call(`${spreadsheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ range, majorDimension: 'ROWS', values }),
  });
}

export async function createSpreadsheet(title, sheetTitle) {
  return call('', {
    method: 'POST',
    body: JSON.stringify({ properties: { title }, sheets: [{ properties: { title: sheetTitle } }] }),
  });
}

// Drive lives on a different host, so this one does not go through call().
export async function shareFile(fileId, emailAddress, role = 'writer') {
  const token = await accessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}/permissions?sendNotificationEmail=false`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'user', role, emailAddress }),
    });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message || `Share failed (${res.status})`);
  return body;
}

export async function createTab(spreadsheetId, title) {
  return call(`${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }),
  });
}
