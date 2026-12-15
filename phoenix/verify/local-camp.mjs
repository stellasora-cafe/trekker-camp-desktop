// SPDX-License-Identifier: Apache-2.0
// Both the native test host and the extracted client use the same isolated Camp database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export async function localCamp(lab) {
  const base = "http://localhost:3000";
  const config = readFileSync(join(lab, "site/.config/default.yml"), "utf8");
  assert(config.includes("db: camp_phoenix") && config.includes(base));
  const { camp_azusa: first, camp_rita: second } = JSON.parse(readFileSync(join(lab, "test-users.json"), "utf8"));
  async function api(account, path, args = {}) {
    const response = await fetch(base + "/api/" + path, {
      method: "POST", redirect: "error", headers: {
        "X-Camp-Client": "web-v1", "Content-Type": "application/json", Authorization: "Bearer " + account.token,
      }, body: JSON.stringify(args),
    });
    if (!response.ok) throw Error(path + " returned " + response.status);
    return response.status === 204 ? null : response.json();
  }
  const profile = await api(first, "i");
  assert.equal(profile.id, first.id);
  const partner = await api(second, "i");
  assert.equal(partner.id, second.id);
  assert.equal(partner.username, "camp_rita");
  assert.equal(profile.username, "camp_azusa");
  return { base, api, first, second, profile };
}
