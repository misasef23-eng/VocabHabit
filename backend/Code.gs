const SHEET_NAME = 'Submissions';

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'getAll';
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) {
    return jsonResponse({ ok: false, error: 'Sheet not found' });
  }

  if (action === 'getAll') {
    const rows = sheet.getDataRange().getValues();
    if (rows.length <= 1) return jsonResponse({ ok: true, data: [] });

    const headers = rows[0];
    const data = rows.slice(1).map((row) => {
      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = row[i];
      });
      return obj;
    });
    return jsonResponse({ ok: true, data });
  }

  return jsonResponse({ ok: false, error: 'Invalid action' });
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!sheet) {
      return jsonResponse({ ok: false, error: 'Sheet not found' });
    }

    sheet.appendRow([
      body.timestamp || new Date().toISOString(),
      body.studentId || '',
      body.studentName || '',
      body.grade || '',
      body.subject || '',
      body.chapter || '',
      body.testId || '',
      body.testTitle || '',
      body.score ?? 0,
      body.total ?? 0,
      (body.wrongTags || []).join(', '),
      JSON.stringify(body.answers || {})
    ]);

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
