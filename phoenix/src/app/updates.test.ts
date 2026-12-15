// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "nsh/test";
import { createUpdates, packageFeed } from "./updates";
import { CAMP, LOCAL, staticUrl } from "./resources";

test("revision affects only same-site public resources and keeps URL arguments intact", () => {
  expect(staticUrl(LOCAL, "/client-assets/a.png?size=2", "41")).toBe(LOCAL + "/client-assets/a.png?size=2&camp-revision=41");
  expect(staticUrl(LOCAL, "/files/a.png", "41")).toBe(LOCAL + "/files/a.png");
  expect(staticUrl(LOCAL, CAMP + "/static-assets/other.png", "41")).toBe(CAMP + "/static-assets/other.png");
  expect(staticUrl(LOCAL, "file:///a", "41")).toBe("");
  expect(staticUrl(LOCAL, "https://name:secret@test.invalid/", "41")).toBe("");
  expect(packageFeed(LOCAL)).toBe("http://127.0.0.1:30281/latest.json");
  expect(packageFeed(CAMP)).toBe(CAMP + "/_desktop/phoenix/latest.json");
});

test("rejected update keeps the current package and cannot restart with an unsaved draft", async () => {
  let allow = false;
  let reject = true;
  let restarted = 0;
  const updates = createUpdates(async () => allow, {
    shellInfo: () => ({ packages: true }),
    checkForPackage: async () => ({ version: "0.1.1", build: 2 }),
    downloadPackage: async () => { if (reject) throw Error("invalid signature"); },
    restartToPackage: async () => { restarted++; },
  } as unknown as Parameters<typeof createUpdates>[1]);
  await updates.check(LOCAL, true);
  expect(updates.update().stage).toBe("error");
  await updates.applyUpdate();
  expect(restarted).toBe(0);
  reject = false;
  await updates.check(LOCAL);
  expect(updates.update().stage).toBe("available");
  await updates.applyUpdate();
  expect(updates.update().stage).toBe("ready");
  await updates.applyUpdate();
  expect(restarted).toBe(0);
  allow = true;
  await updates.applyUpdate();
  expect(restarted).toBe(1);
});
