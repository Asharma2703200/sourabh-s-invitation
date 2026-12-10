const HEADERS = [
  "Name",
  "Number",
  "Availability",
  "Members",
  "Family Members Names",
  "Submitted At"
];

function normalizeName(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizePhone(value) {
  const digits = String(value || "").replace(/[^0-9]/g, "");
  return digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSheet() {
  const properties = PropertiesService.getScriptProperties();
  const spreadsheetId = properties.getProperty("SPREADSHEET_ID");
  const sheetName = properties.getProperty("SHEET_NAME") || "Responses";
  if (!spreadsheetId) throw new Error("SPREADSHEET_ID is not configured.");
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  let sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) sheet = spreadsheet.insertSheet(sheetName);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  }
  return sheet;
}

function findDuplicate(sheet, name, number) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;

  const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  const wantedName = normalizeName(name);
  const wantedNumber = normalizePhone(number);

  return values.some((row) =>
    normalizeName(row[0]) === wantedName && normalizePhone(row[1]) === wantedNumber
  );
}

function escapeCsv(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function updateGitHubCsv(details) {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty("GITHUB_TOKEN");
  const owner = properties.getProperty("GITHUB_OWNER");
  const repo = properties.getProperty("GITHUB_REPO");
  if (!token || !owner || !repo) return;

  const branch = properties.getProperty("GITHUB_BRANCH") || "main";
  const path = properties.getProperty("GITHUB_PATH") || "responses.csv";
  const baseUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`;
  const headers = {
    "Authorization": `Bearer ${token}`,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };

  let existing = "Name,Number,Availability,Members,Family Members Names,Submitted At\n";
  let sha = null;
  const getResponse = UrlFetchApp.fetch(`${baseUrl}?ref=${encodeURIComponent(branch)}`, {
    headers,
    muteHttpExceptions: true
  });

  if (getResponse.getResponseCode() === 200) {
    const file = JSON.parse(getResponse.getContentText());
    sha = file.sha;
    existing = Utilities.newBlob(Utilities.base64Decode(file.content)).getDataAsString();
  }

  const row = [
    details.name,
    details.number,
    details.availability,
    details.members || "",
    details.familyNames || "",
    details.submittedAt
  ].map(escapeCsv).join(",") + "\n";

  if (!existing.endsWith("\n") && existing.length) existing += "\n";
  const newCsv = existing + row;
  const payload = {
    message: `Add wedding RSVP for ${details.name}`,
    content: Utilities.base64Encode(newCsv, Utilities.Charset.UTF_8),
    branch
  };
  if (sha) payload.sha = sha;

  const updateResponse = UrlFetchApp.fetch(baseUrl, {
    method: "put",
    headers,
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  if (updateResponse.getResponseCode() >= 300) {
    throw new Error(`GitHub CSV update failed: ${updateResponse.getContentText()}`);
  }
}

function sendWhatsApp(details) {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty("WHATSAPP_ACCESS_TOKEN");
  const phoneNumberId = properties.getProperty("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneNumberId) return;

  const recipient = properties.getProperty("WHATSAPP_RECIPIENT") || "917014915743";
  const templateName = properties.getProperty("WHATSAPP_TEMPLATE_NAME") || "wedding_rsvp";
  const templateLanguage = properties.getProperty("WHATSAPP_TEMPLATE_LANGUAGE") || "en";
  const payload = {
    messaging_product: "whatsapp",
    to: recipient,
    type: "template",
    template: {
      name: templateName,
      language: { code: templateLanguage },
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: details.name },
          { type: "text", text: details.number },
          { type: "text", text: details.availability },
          { type: "text", text: details.members || "N/A" },
          { type: "text", text: details.familyNames || "N/A" }
        ]
      }]
    }
  };

  UrlFetchApp.fetch(`https://graph.facebook.com/v22.0/${phoneNumberId}/messages`, {
    method: "post",
    headers: { Authorization: `Bearer ${token}` },
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
}

function doPost(event) {
  try {
    const payload = JSON.parse(event.postData.contents);
    const sheet = getSheet();

    if (payload.action === "check") {
      return jsonResponse({ ok: true, duplicate: findDuplicate(sheet, payload.name, payload.number) });
    }

    if (payload.action === "submit") {
      if (findDuplicate(sheet, payload.name, payload.number)) {
        return jsonResponse({ ok: false, duplicate: true });
      }

      sheet.appendRow([
        payload.name,
        payload.number,
        payload.availability,
        payload.members || "",
        payload.familyNames || "",
        payload.submittedAt
      ]);

      updateGitHubCsv(payload);
      sendWhatsApp(payload);
      return jsonResponse({ ok: true, duplicate: false });
    }

    return jsonResponse({ ok: false, error: "Unknown action." });
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message });
  }
}
