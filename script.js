const CSV_URL = "responses.csv";
const SUBMISSION_ENDPOINT = "/api/rsvp";

const form = document.querySelector("#rsvp-form");
const nameInput = document.querySelector("#name");
const numberInput = document.querySelector("#number");
const membersInput = document.querySelector("#members");
const salutationInput = document.querySelector("#salutation");
const memberNameFields = document.querySelector("#member-name-fields");
const availabilityInput = document.querySelector("#availability");
const attendingFields = document.querySelector("#attending-fields");
const message = document.querySelector("#form-message");
const submitButton = document.querySelector("#submit-button");
const successView = document.querySelector("#success-view");
const successCopy = document.querySelector("#success-copy");

let csvRows = [];

function normalizePhone(value) {
  const digits = value.replace(/[^0-9]/g, "");
  if (digits.startsWith("91") && digits.length === 12) return digits.slice(2);
  return digits;
}

function normalizeIdentity(value) {
  return value.trim()
    .replace(/^(mr\.?|mrs\.?|ms\.?)\s+/i, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

async function loadCsvRows() {
  try {
    const response = await fetch(CSV_URL, { cache: "no-store" });
    if (!response.ok) return;
    const csv = await response.text();
    csvRows = parseCsv(csv).slice(1).filter((row) => row.length > 1);
  } catch (_) {
    csvRows = [];
  }
}

function parseCsv(csv) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csv.length; i += 1) {
    const char = csv[i];
    if (char === '"') {
      if (inQuotes && csv[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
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

function getLocalSubmissions() {
  try {
    return JSON.parse(localStorage.getItem("wedding-rsvp-submissions") || "[]");
  } catch (_) {
    return [];
  }
}

function saveLocalSubmission(details) {
  const submissions = getLocalSubmissions();
  submissions.push(details);
  localStorage.setItem("wedding-rsvp-submissions", JSON.stringify(submissions));
}

function isDuplicate(name, number) {
  const identityName = normalizeIdentity(name);
  const identityNumber = normalizePhone(number);

  const inCsv = csvRows.some((row) => {
    const csvName = normalizeIdentity(row[0] || "");
    const csvNumber = normalizePhone(row[1] || "");
    return csvName === identityName && csvNumber === identityNumber;
  });

  const inLocal = getLocalSubmissions().some((item) =>
    normalizeIdentity(item.name) === identityName && normalizePhone(item.number) === identityNumber
  );

  return inCsv || inLocal;
}

function setAvailability(value) {
  availabilityInput.value = value;
  document.querySelectorAll(".availability-choice").forEach((button) => {
    const selected = button.dataset.value === value;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-checked", String(selected));
  });

  const attending = value === "Yes";
  attendingFields.hidden = !attending;
  membersInput.required = attending;
  if (!attending) {
    membersInput.value = "";
    memberNameFields.innerHTML = "";
  } else if (membersInput.value) {
    renderMemberNameFields();
  }
}

function renderMemberNameFields() {
  const count = Math.max(0, Math.min(20, Number.parseInt(membersInput.value, 10) || 0));
  memberNameFields.innerHTML = "";

  for (let index = 1; index <= count; index += 1) {
    const row = document.createElement("div");
    row.className = "member-name-row";

    const salutation = document.createElement("select");
    salutation.className = "member-salutation";
    salutation.setAttribute("aria-label", `Salutation for member ${index}`);
    salutation.innerHTML = "<option value=''>-</option><option value='Mr.'>Mr.</option><option value='Mrs.'>Mrs.</option><option value='Ms.'>Ms.</option>";

    const nameInputField = document.createElement("input");
    nameInputField.type = "text";
    nameInputField.className = "member-name";
    nameInputField.maxLength = 80;
    nameInputField.required = true;
    nameInputField.placeholder = `Member ${index} full name`;
    nameInputField.setAttribute("aria-label", `Full name for member ${index}`);

    row.append(salutation, nameInputField);
    memberNameFields.append(row);
  }
}

function getMemberNames() {
  return Array.from(memberNameFields.querySelectorAll(".member-name-row")).map((row) => {
    const salutation = row.querySelector(".member-salutation").value;
    const name = row.querySelector(".member-name").value.trim();
    return salutation ? `${salutation} ${name}` : name;
  });
}

function validateForm() {
  const fields = [nameInput, numberInput];
  fields.forEach((field) => field.classList.remove("invalid"));
  document.querySelectorAll(".availability-choice").forEach((button) => button.classList.remove("invalid"));

  if (!nameInput.value.trim()) {
    nameInput.classList.add("invalid");
    nameInput.focus();
    return "Please enter your name.";
  }
  if (!/^[0-9]{10}$/.test(numberInput.value.trim())) {
    numberInput.classList.add("invalid");
    numberInput.focus();
    return "Please enter exactly 10 digits. The +91 country code is added automatically.";
  }
  if (!availabilityInput.value) {
    return "Please select whether you will attend.";
  }
  if (availabilityInput.value === "Yes") {
    if (!membersInput.value || Number(membersInput.value) < 1) {
      membersInput.classList.add("invalid");
      membersInput.focus();
      return "Please enter the number of attending members.";
    }
    const memberNames = getMemberNames();
    if (!memberNames.length || memberNames.some((name) => !name.replace(/^(Mr\. |Mrs\. |Ms\. )/i, "").trim())) {
      const missingInput = Array.from(memberNameFields.querySelectorAll(".member-name"))
        .find((input) => !input.value.trim());
      if (missingInput) {
        missingInput.classList.add("invalid");
        missingInput.focus();
      }
      return "Please enter a name for every attending member.";
    }
  }
  return "";
}

function escapeCsvValue(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function createFallbackCsv(details) {
  const header = "Name,Number,Availability,Members,Family Members Names,Submitted At";
  const row = [
    details.name,
    details.number,
    details.availability,
    details.members,
    details.familyNames,
    details.submittedAt
  ].map(escapeCsvValue).join(",");

  const localRows = getLocalSubmissions().map((item) => [
    item.name,
    item.number,
    item.availability,
    item.members,
    item.familyNames,
    item.submittedAt
  ].map(escapeCsvValue).join(","));

  return `${header}\n${localRows.join("\n")}\n${row}`;
}

function buildWhatsAppMessage(details) {
  return [
    "Hi Sourabh",
    `${details.name} filled the form.`,
    "",
    "Please find the details below:",
    `Name: ${details.name}`,
    `Number: ${details.number}`,
    `Availability: ${details.availability}`,
    `Members: ${details.availability === "Yes" ? details.members : "N/A"}`,
    `Family members names: ${details.availability === "Yes" ? details.familyNames : "N/A"}`,
    "",
    "Thanks"
  ].join("\n");
}

async function callEndpoint(payload) {
  const response = await fetch(SUBMISSION_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error("Submission endpoint returned an error.");
  return response.json();
}

async function submitToEndpoint(details) {
  const result = await callEndpoint({ action: "submit", ...details });
  if (!result.ok) {
    if (result.duplicate) throw new Error("DUPLICATE");
    throw new Error(result.error || "Submission endpoint returned an error.");
  }
  return result;
}

async function checkEndpointDuplicate(details) {
  const result = await callEndpoint({
    action: "check",
    name: details.name,
    number: details.number
  });
  return Boolean(result.duplicate);
}

numberInput.addEventListener("input", () => {
  numberInput.value = numberInput.value.replace(/[^0-9]/g, "").slice(0, 10);
});

membersInput.addEventListener("input", renderMemberNameFields);

document.querySelectorAll(".availability-choice").forEach((button) => {
  button.addEventListener("click", () => setAvailability(button.dataset.value));
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";

  const validationError = validateForm();
  if (validationError) {
    message.textContent = validationError;
    return;
  }

  const memberNames = availabilityInput.value === "Yes" ? getMemberNames() : [];
  const primaryName = salutationInput.value
    ? `${salutationInput.value} ${nameInput.value.trim()}`
    : nameInput.value.trim();

  const details = {
    name: primaryName,
    number: `+91${numberInput.value.trim()}`,
    availability: availabilityInput.value,
    members: availabilityInput.value === "Yes" ? membersInput.value.trim() : "",
    familyNames: memberNames.join(", "),
    submittedAt: new Date().toISOString()
  };

  if (isDuplicate(details.name, details.number)) {
    message.textContent = "This name and number combination has already filled the form.";
    nameInput.classList.add("invalid");
    numberInput.classList.add("invalid");
    return;
  }

  submitButton.disabled = true;
  submitButton.querySelector("span").textContent = "Sending...";

  try {
    const endpointDuplicate = await checkEndpointDuplicate(details);
    if (endpointDuplicate) {
      message.textContent = "This name and number combination has already filled the form.";
      nameInput.classList.add("invalid");
      numberInput.classList.add("invalid");
      submitButton.disabled = false;
      submitButton.querySelector("span").textContent = "Send RSVP";
      return;
    }

    await submitToEndpoint(details);
  } catch (error) {
    submitButton.disabled = false;
    submitButton.querySelector("span").textContent = "Send RSVP";
    if (error.message === "DUPLICATE") {
      message.textContent = "This name and number combination has already filled the form.";
    } else {
      message.textContent = "We could not save your response. Please try again.";
    }
    return;
  }

  saveLocalSubmission(details);
  csvRows.push([details.name, details.number, details.availability, details.members, details.familyNames, details.submittedAt]);

  successCopy.textContent = details.availability === "Yes"
    ? "We are delighted that you will join us. You are cordially invited to celebrate with us. More details on the event will be uploaded soon."
    : "Thank you for letting us know. We will miss you and send our warm wishes. More details on the event will be uploaded soon.";

  form.hidden = true;
  document.querySelector(".invitation-heading").hidden = true;
  successView.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });

  submitButton.disabled = false;
  submitButton.querySelector("span").textContent = "Send RSVP";
});

loadCsvRows();

const photoPanel = document.querySelector(".photo-panel");
const portraitFrame = document.querySelector(".portrait-frame");

if (photoPanel && portraitFrame && window.matchMedia("(pointer: fine)").matches) {
  photoPanel.addEventListener("pointermove", (event) => {
    const bounds = photoPanel.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;

    portraitFrame.style.transform = `translate3d(${x * 8}px, ${y * 8}px, 0) rotate(${-1 + x * 1.4}deg)`;
    document.documentElement.style.setProperty("--parallax-x", `${x * -8}px`);
    document.documentElement.style.setProperty("--parallax-y", `${y * -8}px`);
  });

  photoPanel.addEventListener("pointerleave", () => {
    portraitFrame.style.transform = "translate3d(0, 0, 0) rotate(-1deg)";
    document.documentElement.style.setProperty("--parallax-x", "0px");
    document.documentElement.style.setProperty("--parallax-y", "0px");
  });
}
