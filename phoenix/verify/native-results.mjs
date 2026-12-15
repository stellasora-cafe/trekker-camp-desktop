// SPDX-License-Identifier: Apache-2.0
// Validate the same loopback transaction and rendered views on every OS.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { icon } from "./layout-posts.mjs";

const [, , dir, platform] = process.argv;
assert(["windows", "macos", "linux"].includes(platform));
const read = file => readFileSync(join(dir, file), "utf8");
const json = file => JSON.parse(read(file));
const xml = read(platform + ".xml");
assert.equal(xml.match(/<testcase\b/g)?.length, platform === "macos" ? 4 : 2);
assert.doesNotMatch(xml, /<(failure|error|skipped)\b/);

const recovered = json("recovery.json");
assert.equal(recovered.length, 2);
for (const r of recovered) {
  assert.equal(r.startup, 503);
  assert.equal(r.creates, 1);
  assert.equal(r.burst, 36);
  assert.equal(r.reads, 1);
  assert(r.sockets >= 2);
  // A write receipt is newer than the gap and must not become the cursor.
  assert.equal(r.cursors[0], "n80");
}
assert.deepEqual(json("hot-requests.json"), [2, 3].map(revision => ({ revision, path: icon + "?camp-revision=" + revision })));
if (process.env.PHOENIX_TEST_FONTS || process.argv.includes("--fonts")) {
  const served = json("assets-served.json");
  const refreshed = json("hot-fonts.json");
  const log = read("ui.log");
  for (const version of [1, 2]) {
    assert(log.includes("PHOENIX-FONT-REFRESH " + version + ":MiSans -> " + (version + 1) + ":MiSans"),
      "Four MiSans weights did not finish registering for both revisions");
  }
  for (const name of ["Regular", "Medium", "Semibold", "Bold"]) {
    const path = "/client-assets/camp/fonts/misans-v1/MiSans-" + name + ".woff2";
    assert(served.includes(path), name);
    for (const revision of [2, 3]) assert(refreshed.includes(path + "?camp-revision=" + revision), path);
  }
}

for (const size of [1440, 900]) {
  const views = ["guest", "feed", "motion", "detail", "compose", "dark", "hot", "carousel", "photo", "zoom", "masked", "visitors", "new-notes", "search", "profile", "drive", "after-send", "notice"];
  views.push(size === 1440 ? "featured" : "widgets");
  for (const view of views) {
    const file = view + "-" + size + ".png";
    assert(statSync(join(dir, file)).size > 0, file);
  }
}
if (platform === "windows") {
  for (const name of ["emoji", "selection", "wrapped"]) {
    assert(statSync(join(dir, "compose-" + name + ".png")).size > 0);
  }
}
console.log(platform + " • 2 window sizes, session recovery, single delivery, resource refresh and screenshots passed");
