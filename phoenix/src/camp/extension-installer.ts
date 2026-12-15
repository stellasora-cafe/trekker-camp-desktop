// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from "crypto";
import { CampError } from "./errors";

type Call = <T>(endpoint: string, body?: object) => Promise<T>;
type Resource = { type: string; data: string };

export function createExtensionInstaller(call: Call) {
  return {
    async fetch(url: string, hash: string): Promise<Resource> {
      const resource = await call<Resource>("fetch-external-resources", { url, hash });
      if (!resource) throw new CampError("BAD_RESPONSE");
      if (typeof resource.type !== "string" || !resource.type || typeof resource.data !== "string" || !resource.data) {
        throw new CampError("EXT_RESOURCE_RETURNED_INVALID_SCHEMA");
      }
      // Match the server's UTF-8 digest, preserving the original source for inspection.
      const actual = createHash("sha512").update(resource.data.replace(/\r\n/g, "\n")).digest("hex");
      if (actual !== hash) throw new CampError("EXT_RESOURCE_HASH_DIDNT_MATCH");
      return resource;
    },
  };
}
