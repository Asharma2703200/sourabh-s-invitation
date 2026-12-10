# Sourabh & Yashi Wedding RSVP

## Run locally and save into the CSV

No separate deployed endpoint is required for local use:

```bash
npm start
```

Open `http://localhost:4173`. Submitted responses are appended to `responses.csv`, and duplicate submissions are checked against that file.

## Publish to GitHub Pages

GitHub Pages is static and cannot run `server.js` or write `responses.csv`. Host this project on a Node host (for example, a VPS or Render) when permanent CSV writes are required.

## Optional server storage integration

The built-in Node server writes directly to `responses.csv`. `apps-script.gs` remains optional for Google Sheets or a hosted server deployment:

1. Create a Google Sheet with columns: Name, Number, Availability, Members, Family Members Names, Submitted At.
2. Open **Extensions > Apps Script**, paste `apps-script.gs`, and set the script properties `SPREADSHEET_ID` and `SHEET_NAME`.
3. Deploy as a **Web app**, allow access to **Anyone**, and copy the deployed URL.
4. Set `SUBMISSION_ENDPOINT` in `script.js` to that URL.
5. Redeploy GitHub Pages.

The endpoint performs duplicate checks and appends accepted submissions. A browser is no longer treated as permanent storage.

## WhatsApp

The page does not open or ask to send WhatsApp manually. Automatic delivery requires Meta WhatsApp Cloud API:

1. Create a Meta WhatsApp app and approved message template.
2. Add script properties `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_RECIPIENT`, `WHATSAPP_TEMPLATE_NAME`, and `WHATSAPP_TEMPLATE_LANGUAGE`.
3. Ensure the template has five body parameters in this order: name, number, availability, members, family names.

Without those credentials, the server stores the RSVP but cannot send an automatic WhatsApp notification.

## GitHub CSV updates

To append responses directly to this repository's `responses.csv`, add these Apps Script properties: `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`, `GITHUB_PATH`, and a fine-grained `GITHUB_TOKEN` with Contents write permission for the repository.

The endpoint appends to Google Sheets for reliable duplicate checking and commits each response to the repository CSV.

## Duplicate rule

Duplicates are checked by normalized name and phone number on the server, plus the static CSV and browser-local submissions. The phone number is stored with the `+91` country code and limited to 10 digits.
