# Relax control-plane integration (candidate)
- Management route: /apps/relax. No public media URL until verified.
- Existing approved central proof and Owner check protect POST /api/apps/relax/snapshot. No signature bypass. No direct browser call to Relax.
- On **isolated preview only**, configure a service binding named RELAX_CONTROL with service set to the exact approved Relax preview Worker and entrypoint RelaxControl. Do not copy credentials, configure a public HTTP admin route or bind production.
- Relax returns relax-control.v1, aggregate counts and bounded account/device/session/audit metadata. No library, video URLs, private bookmarks, history, keys or tokens. Contract remains pending until service-binding and Owner readback proven.
- Manager UI presents unknown counts as —, not zero. Registry command controls now depend on explicit per-action capability flags; device enrollment and actual runtime authorization are still blocked. Confirm, require explicit expiry for grant, submit via approved Owner proof, then refresh. No general writeRegistry or fake controls.
- Preserve embedded /tools/vietnam-music and existing data until the exact standalone candidate passes integration, migration and rollback checks.
- Review dependencies: Relax PR #3 (stacked on PR #2). No RDM changes, no Cloudflare configuration/deploy in this PR.

P2 adds a private RPC command path (same endpoint, action=command), forwards only action/target/revision/expiry and derives actor from central proof. Local SQLite command tests are in Relax; 8/8 source checks for host owner, proof, actor derivation, allowlist, confirmation, flags, refresh and expiry input. No full host build, live binding or browser acceptance. The old route and Production remain untouched.

P3–P5 peer checkpoint: Relax now has source-implemented P-256 enrollment, guarded session/API runtime and standalone Worker build tooling. Node WebCrypto/SQLite 17/17 managed groups passed; real Cloudflare Access, actual browser and full frontend build remain unverified. Account renewal intentionally requires fresh device session. No host configuration or binding has been changed. Keep Relax catalog planned/pending and old media route unchanged. Preview service binding must point only to the independently reviewed isolated Relax Worker and named entrypoint RelaxControl; no real user data migration until authorized mapping, backup/readback and rollback. See Relax PR #3.

### Preview binding staging

The existing Preview config generator accepts `RELAX_CONTROL_PREVIEW_ENABLED=true` to emit exactly one private binding: `RELAX_CONTROL` → `relax-managed-preview` / `RelaxControl`. It is absent by default; neither a URL nor another Worker name is accepted. This generates local configuration only. Keep the existing Preview deployment workflow dormant until there is an isolated Relax D1, a protected Access hostname, explicit device limits and an approved deploy path. Do not bind or change Production. `node --test tests/relax-preview-binding.test.mjs` verifies the three generator cases without Cloudflare access.
