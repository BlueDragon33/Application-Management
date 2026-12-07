#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${SITES_ENV_READY:-}" != "1" ]]; then
  exec "${script_dir}/sites-env.sh" -- "$0" "$@"
fi

worker="${SITES_PROJECT_ROOT}/dist/server/index.js"
hosting="${SITES_PROJECT_ROOT}/dist/.openai/hosting.json"

[[ -f "${worker}" ]] || {
  echo "Missing Sites Worker entry: dist/server/index.js" >&2
  exit 66
}
[[ -f "${hosting}" ]] || {
  echo "Missing packaged Sites manifest: dist/.openai/hosting.json" >&2
  exit 66
}

timeout --signal=TERM --kill-after=5s 45s node --input-type=module - "${worker}" "${hosting}" <<'NODE'
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const [workerPath, hostingPath] = process.argv.slice(2);
JSON.parse(await readFile(hostingPath, "utf8"));

// Ordinary Sites/Node and Production artifacts must still import in Node.
// Only the explicit, generated AM Preview artifact requires Workerd semantics.
if (process.env.CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH?.trim()) {
  const { dirname, join, relative, resolve } = await import("node:path");
  const { readdirSync } = await import("node:fs");
  const dir = dirname(workerPath);
  const config = JSON.parse(await readFile(join(dir, "wrangler.json"), "utf8"));
  if (config.name === "application-management-preview" &&
      config.vars?.APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL === "cloudflare-preview") {
    const { Miniflare } = await import("miniflare");
    const entry = resolve(dir, config.main);
    if (entry !== workerPath) throw new Error("Unexpected Preview artifact entry");
    const extras = readdirSync(dir, { recursive: true })
      .filter(path => /\.(m?js)$/.test(path) && resolve(dir, path) !== entry);
    const compiled = [relative(dir, entry), ...extras]
      .map(path => ({ type: "ESModule", path: resolve(dir, path) }));
    const probe = new Miniflare({ workers: [
      { name: "proof-probe", modules: true, script: 'export default { fetch(request, env) { return new URL(request.url).pathname === "/default" ? env.AM_DEFAULT.fetch("https://application-management.invalid/") : env.PROOF.fetch("https://coursework-proof.internal/context", { method:"POST" }); } }',
        serviceBindings: { AM_DEFAULT: "am-preview-verifier", PROOF: { name: "am-preview-verifier", entrypoint: "CourseworkPreviewProof" } } },
      { name: "am-preview-verifier", modulesRoot: dir, modules: compiled,
        // This smoke runs on the lockfile's Workerd; its date is independent
        // of the deployed Preview date. The generated deploy config is not changed.
        compatibilityDate: "2026-05-15", compatibilityFlags: config.compatibility_flags,
        bindings: { APPLICATION_MANAGEMENT_DEPLOYMENT_CHANNEL: "cloudflare-preview" } },
    ], host: "127.0.0.1", port: 0 });
    try {
      // The named entrypoint must exist and fail closed with no credentials.
      if ((await probe.dispatchFetch("http://127.0.0.1/")).status !== 404) {
        throw new Error("Preview proof entrypoint did not fail closed");
      }
      const response = await probe.dispatchFetch("http://127.0.0.1/default");
      if (response.status !== 503) throw new Error("Preview default HTTP failed closed incorrectly");
      console.log("Validated explicit Preview artifact in Workerd: private proof 404 and default HTTP 503 without configuration.");
    } finally { await probe.dispose(); }
    process.exit(0);
  }
}

const workerUrl = pathToFileURL(workerPath);
workerUrl.searchParams.set("sites-validation", `${process.pid}-${Date.now()}`);
const worker = await import(workerUrl.href);
if (!worker.default || typeof worker.default.fetch !== "function") {
  throw new Error("dist/server/index.js must have an ESM default export with fetch(request, env, ctx)");
}
NODE

echo "Validated Sites artifact and hosting manifest for the selected runtime."
