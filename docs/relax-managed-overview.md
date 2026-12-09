# Relax control-plane integration (candidate)
- Management route: /apps/relax. No public media URL until verified.
- Existing approved central proof and Owner check protect POST /api/apps/relax/snapshot. No signature bypass. No direct browser call to Relax.
- On **isolated preview only**, configure a service binding named RELAX_CONTROL with service set to the exact approved Relax preview Worker and entrypoint RelaxControl. Do not copy credentials, configure a public HTTP admin route or bind production.
- Relax returns relax-control.v1, aggregate counts and bounded account/device/session/audit metadata. No library, video URLs, private bookmarks, history, keys or tokens. Contract remains pending until service-binding and Owner readback proven.
- Manager UI presents unknown counts as —, not zero. Mutation controls are absent until device enrollment, signed proof and session/revocation are implemented. No fake buttons or approval authority.
- Preserve embedded /tools/vietnam-music and existing data until the exact standalone candidate passes integration, migration and rollback checks.
- Review dependencies: Relax PR #3 (stacked on PR #2). No RDM changes, no Cloudflare configuration/deploy in this PR.
