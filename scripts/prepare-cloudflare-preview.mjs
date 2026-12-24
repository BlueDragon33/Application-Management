import fs from "node:fs";

const TEMPLATE = "wrangler.cloudflare.example.jsonc";
const OUTPUT = "wrangler.cloudflare.jsonc";
const LOCAL_D1_ID = "00000000-0000-0000-0000-000000000003";
const LEGACY_SITES_D1_ID = "1cf8f6b4-6c23-4479-8751-47703ecac92b";
// Owner-approved shared Preview database. Never use this pin in Production.
const RDM_SHARED_AM_PREVIEW_D1_ID = "00f8a685-452f-472c-81c5-4d0b1c4037c9";

function text(name) {
  return String(process.env[name] ?? "").trim();
}

function required(name) {
  const value = text(name);
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function d1Id() {
  const value = required("APPLICATION_MANAGEMENT_PREVIEW_D1_DATABASE_ID").toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)) {
    throw new Error("APPLICATION_MANAGEMENT_PREVIEW_D1_DATABASE_ID must be a real D1 UUID.");
  }
  if (value === LOCAL_D1_ID) throw new Error("Preview must never use the Application Management local D1 placeholder.");
  if (value === LEGACY_SITES_D1_ID) throw new Error("Preview must never reuse the legacy ChatGPT Sites D1 database.");
  const production = required("APPLICATION_MANAGEMENT_PRODUCTION_D1_DATABASE_ID").toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(production)) {
    throw new Error("APPLICATION_MANAGEMENT_PRODUCTION_D1_DATABASE_ID must be a real D1 UUID.");
  }
  if (value === production) throw new Error("Preview must never reuse the Application Management production D1 database.");
  return value;
}

function exactHttpsOrigin(name, optional = true) {
  const raw = text(name).replace(/\/$/, "");
  if (!raw && optional) return "";
  if (!raw) throw new Error(`${name} is required.`);
  let url;
  try { url = new URL(raw); } catch { throw new Error(`${name} must be a valid URL.`); }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`${name} must be an exact HTTPS origin without path, query, credentials or fragment.`);
  }
  if (url.hostname.endsWith(".chatgpt.site")) throw new Error(`${name} must not point to ChatGPT Sites.`);
  return url.origin;
}

function ownerEmails() {
  const values = required("CONTROL_OWNER_EMAILS")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (!values.length || values.some((value) => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(value))) {
    throw new Error("CONTROL_OWNER_EMAILS must contain one or more comma-separated valid email addresses.");
  }
  return [...new Set(values)].join(",");
}

function revision() {
  const value = text("GITHUB_SHA") || text("APPLICATION_MANAGEMENT_BUILD_REVISION");
  if (!/^[0-9a-f]{7,64}$/i.test(value)) throw new Error("A Git revision is required for the preview deployment.");
  return value;
}

function accessMode() {
  return text("APPLICATION_MANAGEMENT_ACCESS_MODE").toLowerCase() === "managed" ? "managed" : "standalone";
}

function safeReplacement(value, name) {
  if (/["\\\r\n]/.test(value)) throw new Error(`${name} contains characters that are unsafe for the JSONC template.`);
  return value;
}

const rdmPreview = {
  RDM_CONTROL_BASE_URL: exactHttpsOrigin("RDM_CONTROL_BASE_URL"),
  RDM_EXPECTED_RELEASE: text("RDM_EXPECTED_RELEASE"),
  RDM_EXPECTED_SOURCE_HEAD: text("RDM_EXPECTED_SOURCE_HEAD"),
  RDM_EXPECTED_SOURCE_TREE: text("RDM_EXPECTED_SOURCE_TREE"),
  RDM_EXPECTED_SOURCE_TRACK: text("RDM_EXPECTED_SOURCE_TRACK"),
};
const rdmPreviewEnabled = Object.values(rdmPreview).some(Boolean);
const rdmSharedD1Id = text("RDM_SHARED_PREVIEW_D1_DATABASE_ID").toLowerCase();
if (!rdmPreviewEnabled && rdmSharedD1Id) throw new Error("Shared RDM Preview D1 requires the complete RDM Preview configuration.");
if (rdmPreviewEnabled) {
  // The RDM candidate binding must be independently read back before enabling this bridge.
  // This guard verifies deployment intent only; it is not proof of the live binding or schema.
  if (d1Id() !== RDM_SHARED_AM_PREVIEW_D1_ID || rdmSharedD1Id !== RDM_SHARED_AM_PREVIEW_D1_ID)
    throw new Error("RDM Preview must reuse the exact existing application-management-preview-db. No new or Production D1.");
  if (rdmPreview.RDM_CONTROL_BASE_URL !== "https://rdm-account-share-r12-preview.boiech-ai.workers.dev"
      || !/^[a-zA-Z0-9._-]{1,100}$/.test(rdmPreview.RDM_EXPECTED_RELEASE)
      || !/^[a-f0-9]{40}$/.test(rdmPreview.RDM_EXPECTED_SOURCE_HEAD)
      || !/^[a-f0-9]{40}$/.test(rdmPreview.RDM_EXPECTED_SOURCE_TREE)
      || rdmPreview.RDM_EXPECTED_SOURCE_TRACK !== "preview")
    throw new Error("RDM Preview requires its exact separate origin, full release/head/tree pin and preview source track.");
}
const clients = {
  BOI_ECH_BASE_URL: exactHttpsOrigin("BOI_ECH_BASE_URL"),
  HEALTH_CARE_BASE_URL: exactHttpsOrigin("HEALTH_CARE_BASE_URL"),
  RU_LIFE_BASE_URL: exactHttpsOrigin("RU_LIFE_BASE_URL"),
  BAUMAN_CONTROL_BASE_URL: exactHttpsOrigin("BAUMAN_CONTROL_BASE_URL"),
  BAUMAN_APP_ORIGIN: exactHttpsOrigin("BAUMAN_APP_ORIGIN"),
  GROWUP_BASE_URL: exactHttpsOrigin("GROWUP_BASE_URL"),
  GROWUP_CONTROL_BASE_URL: exactHttpsOrigin("GROWUP_CONTROL_BASE_URL"),
  PRICE_REPORT_CONTROL_BASE_URL: exactHttpsOrigin("PRICE_REPORT_CONTROL_BASE_URL"),
};

if (Boolean(clients.BAUMAN_CONTROL_BASE_URL) !== Boolean(clients.BAUMAN_APP_ORIGIN)) {
  throw new Error("Bauman preview must configure BAUMAN_CONTROL_BASE_URL and BAUMAN_APP_ORIGIN together.");
}
if (clients.BAUMAN_CONTROL_BASE_URL && clients.BAUMAN_CONTROL_BASE_URL === clients.BAUMAN_APP_ORIGIN) {
  throw new Error("Bauman Control and Bauman Learning Runtime must use separate origins.");
}

let source = fs.readFileSync(TEMPLATE, "utf8");
const replacements = {
  __APPLICATION_MANAGEMENT_PREVIEW_D1_DATABASE_ID__: d1Id(),
  __CONTROL_OWNER_EMAILS__: ownerEmails(),
  __APPLICATION_MANAGEMENT_BUILD_REVISION__: revision(),
  __APPLICATION_MANAGEMENT_ACCESS_MODE__: accessMode(),
  ...Object.fromEntries(Object.entries({...clients,...rdmPreview}).map(([key, value]) => [`__${key}__`, value])),
};

for (const [token, rawValue] of Object.entries(replacements)) {
  if (!source.includes(token)) throw new Error(`${TEMPLATE} is missing placeholder ${token}.`);
  source = source.replaceAll(token, safeReplacement(rawValue, token));
}
if (/__[A-Z0-9_]+__/.test(source)) throw new Error("Cloudflare preview config still contains unresolved placeholders.");
if (/"LOCAL_DEV_AUTH"\s*:/.test(source)) throw new Error("LOCAL_DEV_AUTH must never be materialized into Cloudflare preview.");
if (source.includes("APPLICATION_MANAGEMENT_PREVIEW_ACCESS_SECRET")) throw new Error("Preview access secret must remain a Worker secret and never enter Wrangler vars.");
for (const secretName of ["RDM_CONTROL_BRIDGE_SECRET", "GROWUP_CONTROL_SERVICE_SECRET", "PRICE_REPORT_CONTROL_SERVICE_SECRET", "VERCEL_TOKEN", "NEON_API_KEY"]) {
  if (source.includes(secretName)) throw new Error(`${secretName} must remain a Worker secret and never enter Wrangler vars.`);
}
if (source.includes(LEGACY_SITES_D1_ID) || source.includes(LOCAL_D1_ID)) throw new Error("Generated preview config references a forbidden D1 identity.");
if (source.includes(".chatgpt.site")) throw new Error("Generated preview config contains a ChatGPT Sites fallback.");

fs.writeFileSync(OUTPUT, source);
console.log("Application Management Cloudflare preview config materialized safely.");
console.log("Worker: application-management-preview");
console.log("D1: application-management-preview-db (isolated preview database)");
if (rdmPreviewEnabled) console.log("RDM: shared AM Preview D1 intent validated; runtime binding and namespace must still be verified.");
console.log("Access: application-level preview secret installed separately as a Worker secret");
console.log(`Configured client origins: ${Object.entries(clients).filter(([, value]) => value).map(([key]) => key).join(", ") || "none"}`);
