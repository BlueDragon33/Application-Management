# Relax integration in App-Management

Relax is the source repository for the Giải trí / Golden Cinema client and artwork. App-Management continues to own the authenticated route `/tools/vietnam-music`, account checks, server actions, D1 and the release process. The vendored files stay in the existing layout so production builds need no network access to the private Relax repo and no new secret. This is not a second application.

1. Select the reviewed full Relax commit, and obtain its Git tree from the private repo.
2. Copy only the paths enumerated in `.blueprint/relax-source-lock.json` from that exact tree, and update the lock revision and Git blob IDs in the same commit. If module ownership changes, revise the explicit list in the test as part of the same review. Never copy page/server actions, database adapters, schema or credentials.
3. Run `node --test tests/relax-source-lock.test.mjs`, then the normal host checks (`npm test`). Compare the pinned revision and blob IDs to the remote Relax tree before approving; the offline build test checks that worktree bytes match the lock, not whether a remote revision exists.
4. For a runtime delta, verify sign-in → open Giải trí → play → save a moment and position → reopen using an authorized test account. Also verify the guest/owner boundary, existing playlists and rollback. Use the existing protected release only after approval; no new website, database, or automatic release.

The 1.6 record in Relax is preparatory. This integration does not register adoption or modify the applicable 1.5 policy.
