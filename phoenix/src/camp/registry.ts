// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";

export interface RegistryGroup { domain: string | null; scopes: string[][] }
export interface RegistryScope { domain: string | null; scope: string[] }
export interface RegistryItem extends RegistryScope { key: string }
export type RegistryRoute = { page: "index" } | ({ page: "keys" } & RegistryScope) | ({ page: "value" } & RegistryItem);
const scopePart = /^[A-Za-z0-9_]+$/;

export function registryRoute(path: string): RegistryRoute | undefined {
  if (path === "/registry" || path === "/registry/") return { page: "index" };
  const match = /^\/registry\/(keys|value)\/([^/?#]+)(?:\/([^?#]*))?$/.exec(path);
  if (!match) return;
  try {
    const domain = match[2] === "@" ? null : decodeURIComponent(match[2]);
    const parts = (match[3] || "").split("/");
    const key = match[1] === "value" ? decodeURIComponent(parts.pop()!) : "";
    const scope = parts.length === 1 && !parts[0] ? [] : parts;
    if (!scope.every(part => scopePart.test(part))) return;
    if (match[1] === "keys") return { page: "keys", domain, scope };
    if (key) return { page: "value", domain, scope, key };
  } catch { return; }
}

export function registryPath({ domain, scope }: RegistryScope, key?: string) {
  const segments = [domain === null ? "@" : encodeURIComponent(domain), ...scope];
  if (key !== undefined) segments.push(encodeURIComponent(key));
  return "/registry/" + (key === undefined ? "keys" : "value") + "/" + segments.join("/");
}

export function createRegistry(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  return {
    async groups() {
      const groups = await call<RegistryGroup[]>("i/registry/scopes-with-domain");
      if (!Array.isArray(groups) || !groups.every(g => g && (g.domain === null || typeof g.domain === "string") &&
        Array.isArray(g.scopes) && g.scopes.every((scope: unknown) =>
          Array.isArray(scope) && scope.every(part => typeof part === "string" && scopePart.test(part))))) {
        throw new CampError("BAD_RESPONSE");
      }
      return groups;
    },
    async keys({ domain, scope }: RegistryScope) {
      const result = await call<Record<string, string>>("i/registry/keys-with-type", { domain, scope });
      if (!result || typeof result !== "object" || Array.isArray(result) ||
          Object.values(result).some(value => typeof value !== "string")) throw new CampError("BAD_RESPONSE");
      return Object.entries(result).sort(([a], [b]) => a.localeCompare(b));
    },
    async detail({ domain, scope, key }: RegistryItem) {
      const result = await call<{ updatedAt: string; value: unknown }>("i/registry/get-detail", { domain, scope, key });
      if (typeof result?.updatedAt !== "string" || !Object.hasOwn(result, "value")) throw new CampError("BAD_RESPONSE");
      return result;
    },
    save: ({ domain, scope, key }: RegistryItem, value: unknown) =>
      call<void>("i/registry/set", { domain, scope, key, value }),
    remove: ({ domain, scope, key }: RegistryItem) => call<void>("i/registry/remove", { domain, scope, key }),
  };
}

// Web's editor accepts JSON5. Read data only, without evaluating expressions.
// Convert the JSON5 lexical forms to JSON, preserving all token boundaries.
function invalid(): never { throw new Error("无效值。"); }
const escapes: Record<string, string> = {
  b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "0": "\0",
};
function quoted(token: string) {
  const text = token.slice(1, -1);
  return JSON.stringify(text.replace(/\\(?:\r\n|x[\da-fA-F]{2}|u[\da-fA-F]{4}|[\s\S])/g,
    (match: string, start: number) => {
      const code = match[1];
      if (/[\r\n\u2028\u2029]/.test(code)) return "";
      if (code === "u" || code === "x") {
        if (match.length < 4) return invalid();
        return String.fromCharCode(parseInt(match.slice(2), 16));
      }
      if (/[1-9]/.test(code) || (code === "0" && /\d/.test(text[start + 2]))) return invalid();
      return escapes[code] ?? code;
    }));
}

export function parseRegistryValue(source: string): unknown {
  const lexer = /\s+|\/\/[^\r\n\u2028\u2029]*|\/\*[\s\S]*?\*\/|[{}\[\]:,]|"(?:[^"\\\r\n]|\\(?:\r\n|[\s\S]))*"|'(?:[^'\\\r\n]|\\(?:\r\n|[\s\S]))*'|[+-]?(?:0[xX][0-9a-fA-F]+|(?:(?:0|[1-9]\d*)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)|(?:[$_\p{ID_Start}]|\\u[\da-fA-F]{4})(?:[$\u200c\u200d\p{ID_Continue}]|\\u[\da-fA-F]{4})*/uy;
  const tokens: string[] = [];
  while (lexer.lastIndex < source.length) {
    const match = lexer.exec(source);
    if (!match) return invalid();
    const token = match[0];
    const head = token[0];
    if (head === "/" || /^\s/.test(head)) continue;
    if (head === "'" || head === '"') tokens.push(quoted(token));
    else if (/^[+\-.\d]/.test(head)) {
      const value = (head === "-" ? -1 : 1) * Number(token.replace(/^[+-]/, ""));
      if (!Number.isFinite(value)) return invalid();
      tokens.push(String(value));
    } else if ("{}[]:,".includes(token)) {
      if ((head === "}" || head === "]") && tokens.at(-1) === ",") {
        if (!tokens.at(-2) || ["[", "{", ",", ":"].includes(tokens.at(-2)!)) return invalid();
        tokens.pop();
      }
      if (head === ":" && /^[$_\p{ID_Start}]/u.test(tokens.at(-1) ?? "")) {
        tokens[tokens.length - 1] = JSON.stringify(tokens.at(-1));
      }
      tokens.push(token);
    } else {
      const id = token.replace(/\\u([\da-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      if (!/^[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u.test(id)) return invalid();
      tokens.push(id);
    }
  }
  try { return JSON.parse(tokens.join(" ")); } catch { return invalid(); }
}

export function formatRegistryValue(value: unknown) {
  // Use the same tab indentation, plain identifier keys and trailing commas
  // as the Web code editor. Keep JSON's lossless escaping of string contents.
  return JSON.stringify(value, null, "\t")
    .replace(/^(\t+)"([$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*)": /gmu, "$1$2: ")
    .replace(/([^{}\[\],\n]|\]|\})\n(?=\t*[\]}])/g, "$1,\n");
}
