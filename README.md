# Sourabh & Yashi Wedding RSVP

Static wedding RSVP page for GitHub Pages.

## Publish

1. Push these files to the repository.
2. In GitHub, open **Settings > Pages**.
3. Set **Source** to **Deploy from a branch** and select the main branch with `/ (root)`.
4. Open the generated GitHub Pages URL.

## Store submissions in a real CSV

GitHub Pages is static and cannot append rows to `responses.csv` from the browser. To save submissions permanently, connect a server endpoint:

1. Create a Google Apps Script web app that reads JSON POST requests and appends rows to a Google Sheet or CSV-backed storage.
2. Set `SUBMISSION_ENDPOINT` in `script.js` to the deployed HTTPS web app URL.
3. Redeploy the GitHub Pages site.

Without an endpoint, submissions are still prevented from duplicate entry in that browser using `localStorage`, and the deployed `responses.csv` can be maintained manually or by adding the Google Apps Script integration.

## WhatsApp

Update `WHATSAPP_NUMBER` in `script.js` if needed. The current value is `917014915743` (India country code +91 plus the provided number).

## Duplicate rule

Duplicates are checked using a normalized combination of name and phone number. The CSV and browser-local submissions are both checked.
