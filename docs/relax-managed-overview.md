# Relax control-plane integration (candidate)
- Management route: /apps/relax. No public media URL until verified.
- Existing approved central proof and Owner check protect POST /api/apps/relax/snapshot. No signature bypass. No direct browser call to Relax.
- On **isolated preview only**, configure a service binding named RELAX_CONTROL with service set to the exact approved Relax preview Worker and entrypoint RelaxControl. Do not copy credentials, configure a public HTTP admin route or bind production.
- Relax returns relax-control.v1, aggregate counts and bounded account/device/session/audit metadata. No library, video URLs, private bookmarks, history, keys or tokens. Contract remains pending until service-binding and Owner readback proven.
- Manager UI presents unknown counts as —, not zero. Registry command controls now depend on explicit per-action capability flags; device enrollment and actual runtime authorization are still blocked. Confirm, require explicit expiry for grant, submit via approved Owner proof, then refresh. No general writeRegistry or fake controls.
- Preserve embedded /tools/vietnam-music and existing data until the exact standalone candidate passes integration, migration and rollback checks.
- Review dependencies: Relax PR #3 (stacked on PR #2). No RDM changes, no Cloudflare configuration/deploy in this PR.

P2 adds a private RPC command path (same endpoint, action=command), forwards only action/target/revision/expiry and derives actor from central proof. Local SQLite command tests are in Relax; 8/8 source checks for host owner, proof, actor derivation, allowlist, confirmation, flags, refresh and expiry input. No full host build, live binding or browser acceptance. The old route and Production remain untouched.
