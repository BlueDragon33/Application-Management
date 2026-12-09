import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const scope = [
  "device-media.ts", "entertainment-model.ts", "entertainment.css", "entertainment.tsx",
  "icons.tsx", "labels.ts", "library-model.ts", "presentation-model.ts",
  "presentation.css", "presentation.tsx", "use-youtube-player.ts",
].map(name => "app/tools/vietnam-music/" + name).concat("public/tools/vietnam-music/landscape.webp");

function blobSha(bytes) {
  return createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
}

test("App-Management stages exactly the Relax-owned files at the pinned revision", () => {
  const lock = JSON.parse(readFileSync(new URL(".blueprint/relax-source-lock.json", root), "utf8"));
  assert.equal(lock.schemaVersion, 1);
  assert.equal(lock.sourceRepository, "BlueDragon33/Relax");
  assert.match(lock.sourceRevision, /^[a-f0-9]{40}$/);
  assert.deepEqual(Object.keys(lock.files).sort(), [...scope].sort());
  for (const file of scope) {
    const expected = lock.files[file];
    assert.match(expected, /^[a-f0-9]{40}$/, file);
    const bytes = readFileSync(new URL(file, root));
    if (blobSha(bytes) === expected) continue;
    // Git on Windows can materialize CRLF for tracked text. Only tolerate a byte-exact Git-normalized match.
    const normalized = process.platform === "win32" && !file.endsWith(".webp")
      ? Buffer.from(bytes.toString("utf8").replace(/\r\n/g, "\n"), "utf8")
      : bytes;
    assert.equal(blobSha(normalized), expected, file + " differs from the pinned Relax source");
  }
});
