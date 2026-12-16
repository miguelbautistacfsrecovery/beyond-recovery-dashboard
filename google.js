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

