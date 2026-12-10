const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const CSV_PATH = path.join(ROOT, "responses.csv");
const PORT = Number(process.env.PORT || 4173);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

function csvValue(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function parseCsv(csv) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < csv.length; i += 1) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && csv[i + 1] === "\n") i += 1;
      row.push(field);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function normalizeName(value) {
  return String(value || "")
    .trim()
    .replace(/^(mr\.?|mrs\.?|ms\.?)\s+/i, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function normalizePhone(value) {
  const digits = String(value || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("91") && digits.length === 12) return digits.slice(2);
  return digits;
}

function ensureCsv() {
  if (!fs.existsSync(CSV_PATH)) {
    fs.writeFileSync(CSV_PATH, "Name,Number,Availability,Members,Family Members Names,Submitted At\n", "utf8");
  }
}

function isDuplicate(name, number) {
  ensureCsv();
  const rows = parseCsv(fs.readFileSync(CSV_PATH, "utf8")).slice(1);
  const wantedName = normalizeName(name);
  const wantedNumber = normalizePhone(number);
  return rows.some((row) =>
    normalizeName(row[0] || "") === wantedName && normalizePhone(row[1] || "") === wantedNumber
  );
}

function appendRow(details) {
  ensureCsv();
  const csv = fs.readFileSync(CSV_PATH, "utf8");
  const row = [
    details.name,
    details.number,
    details.availability,
    details.members || "",
    details.familyNames || "",
    details.submittedAt || new Date().toISOString()
  ].map(csvValue).join(",") + "\n";

  if (csv.length && !csv.endsWith("\n")) fs.appendFileSync(CSV_PATH, "\n", "utf8");
  fs.appendFileSync(CSV_PATH, row, "utf8");
}

async function sendWhatsApp(details) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) return;

  const recipient = process.env.WHATSAPP_RECIPIENT || "917014915743";
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME || "wedding_rsvp";
  const templateLanguage = process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en";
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

  await fetch(`https://graph.facebook.com/v22.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 100_000) {
        reject(new Error("Request too large."));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (_) {
        reject(new Error("Invalid JSON."));
      }
    });
  });
}

async function handleApi(request, response) {
  try {
    const payload = await readJson(request);

    if (payload.action === "check") {
      sendJson(response, 200, {
        ok: true,
        duplicate: isDuplicate(payload.name, payload.number)
      });
      return;
    }

    if (payload.action !== "submit") {
      sendJson(response, 400, { ok: false, error: "Unknown action." });
      return;
    }

    if (isDuplicate(payload.name, payload.number)) {
      sendJson(response, 200, { ok: false, duplicate: true });
      return;
    }

    const phoneDigits = String(payload.number || "").replace(/[^0-9]/g, "");
    if (!/^[0-9]{10}$/.test(phoneDigits.replace(/^91/, ""))) {
      sendJson(response, 400, { ok: false, error: "Invalid phone number." });
      return;
    }

    appendRow(payload);
    await sendWhatsApp(payload).catch(() => {});
    sendJson(response, 200, { ok: true, duplicate: false });
  } catch (error) {
    sendJson(response, 400, { ok: false, error: error.message });
  }
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (requestUrl.pathname === "/api/rsvp" && request.method === "POST") {
    await handleApi(request, response);
    return;
  }

  if (!["GET", "HEAD"].includes(request.method)) {
    sendJson(response, 405, { ok: false, error: "Method not allowed." });
    return;
  }

  const pathname = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
  const filePath = path.resolve(ROOT, `.${decodeURIComponent(pathname)}`);
  if (!filePath.startsWith(ROOT + path.sep)) {
    sendJson(response, 403, { ok: false, error: "Forbidden." });
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500);
      response.end(error.code === "ENOENT" ? "Not found" : "Server error");
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(request.method === "HEAD" ? undefined : content);
  });
});

ensureCsv();
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Wedding RSVP running at http://localhost:${PORT}`);
});
