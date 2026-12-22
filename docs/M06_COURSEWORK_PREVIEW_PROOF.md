# M06 Coursework: private Preview proof source for one case

Only the explicitly selected Cloudflare Preview entry exports
**CourseworkPreviewProof**. The common AM entry, ordinary Node CI build and
Production do not import the Cloudflare-only module. The default HTTP
handler remains unchanged. Connect only the verified BP-00 Preview caller, using
a Cloudflare Service Binding to that named entrypoint. The entrypoint does not
inherit caller login; the Hub must authenticate the real caller and authorize
the user before it sets principalId, never copy principalId from a browser
request. There is deliberately no Internet endpoint, DB migration, generic
backup intake, active deployment, approval change or secret/binding provisioning in this patch.
The ordinary artifact still validates by direct Node import. The explicit
Preview artifact validates in an isolated Workerd probe; missing proof
configuration must return 404 on the named service, never a public success.

This serves exactly one scoped proof snapshot. It serves neither a user's
IndexedDB data nor a browser-provided PASS. It is off without the Preview
channel, exact build revision, trusted public key and fresh signed snapshot.
The issuer key is dedicated to this test, must be pinned out of band and its
private half must not be in the Worker, GitHub or browser. Do not bind a
general-purpose intermediary or reuse AM Preview owner/login secrets as proof.

## Operational contract

Before creating a signed snapshot, the authorized issuer confirms that the
existing AM profile, a real Hub WorkPackage/version, the authorized sender,
the distinct BP-11 recipient and current Coursework grant all match. It must
record actual dispatch, actual receive, then actual return. The signature
identifies this issuer; it does not replace checking those facts. The
approved browser case uses only the existing synthetic fixture (AM #383,
receipt 7394086408). Recovery sends only the v1 digest evidence, with original
and one precisely changed baseline pinned; no names, notes or project files.
The signing envelope is preview-only (maximum 15 minutes). If a grant is
revoked mid-window, stop the test and disable the binding or signed snapshot
immediately. This is not a continuous production grant/revocation mechanism.

The proof source reads from deployment-owned configuration:
- `COURSEWORK_PREVIEW_ISSUER_PUBLIC_KEY`: base64url raw Ed25519 public key.
- `COURSEWORK_PREVIEW_PROOF_SNAPSHOT`: base64url UTF-8 envelope, dot,
  base64url Ed25519 signature. Input to signature:
  ASCII `application-management/coursework-preview-proof/v1` plus a newline
  plus the exact UTF-8 envelope bytes.
- Build channel and exact SHA use the existing AM deployment variables.

The envelope contains exactly issuedAt/expiresAt (integer UNIX seconds),
assignment (Hub's exact Coursework binding including sender/recipient/grant),
receipts (zero to three in order, same binding), outcome (null before return),
and recovery (base64url of digest-only report bytes for PASS; null otherwise).
Use the same canonical ID at every step. Previously issued receipts must
remain byte-for-byte unchanged on refresh. No real private key, snapshot,
canonical grant, binding or deployed version is created here.

The Hub should continue to verify the canonical WorkPackage readback, grant
and receipt proofs, and keep Start locked if any proof or current authority is
missing. Run the exact scoped browser case once after the actual route is
authorized; the local tests are not its acceptance.

References: [AM dossier](https://github.com/BlueDragon33/Application-Management/pull/383#issuecomment-7394086408)
and [Hub draft](https://github.com/BlueDragon33/Software-Blueprint-Hub/pull/197).
