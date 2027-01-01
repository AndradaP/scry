// Generates one real teardown against production and fails if it is broken.
// Run by .github/workflows/health-check.yml, or by hand:
//   SCRY_SERVICE_KEY=... node scripts/health-check.mjs
const BASE_URL = process.env.SUPABASE_URL ?? "https://nksjukpbwgotwoyowvxn.supabase.co";
const PRODUCT = process.env.HEALTH_CHECK_PRODUCT ?? "Notion";
// Same value as the SCRY_SERVICE_KEY secret in Supabase.
const SERVICE_KEY = process.env.SCRY_SERVICE_KEY;
const TIMEOUT_MS = 240_000;

// Every section the Generate page renders. Each normally runs to several
// sentences, so anything this short means the section did not generate.
const SECTIONS = [
  "product_overview",
  "strategy_and_positioning",
  "feature_breakdown",
  "growth_model",
  "design_analysis",
  "key_insights",
  "lennys_lens",
];
const MIN_CHARS = 100;

function fail(message) {
  // ::error:: shows the message on the GitHub Actions run summary.
  console.log(`${process.env.GITHUB_ACTIONS ? "::error::" : ""}Scry health check failed: ${message}`);
  process.exit(1);
}

if (!SERVICE_KEY) fail("SCRY_SERVICE_KEY is not set");

const started = Date.now();
let status, raw;
try {
  const res = await fetch(`${BASE_URL}/functions/v1/generate-teardown`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-scry-service-key": SERVICE_KEY },
    body: JSON.stringify({ mode: "generate", productName: PRODUCT, timezone: "UTC" }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  status = res.status;
  raw = await res.text();
} catch (e) {
  fail(`no response (${e.name}: ${e.message})`);
}
const seconds = Math.round((Date.now() - started) / 1000);

if (status !== 200) fail(`HTTP ${status} after ${seconds}s: ${raw.slice(0, 300).replace(/\s+/g, " ")}`);

let teardown;
try {
  teardown = JSON.parse(raw);
} catch {
  fail("the response was not valid JSON");
}

const length = (key) => {
  const value = teardown?.[key];
  if (value == null) return 0;
  return (typeof value === "string" ? value : JSON.stringify(value)).trim().length;
};
for (const key of SECTIONS) console.log(`${key}: ${length(key)} characters`);

const broken = SECTIONS.filter((key) => length(key) < MIN_CHARS);
if (broken.length > 0) fail(`missing or nearly empty sections: ${broken.join(", ")}`);

console.log(`Scry is healthy: full ${PRODUCT} teardown in ${seconds}s.`);
