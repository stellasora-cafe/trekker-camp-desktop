// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, computed } from "nsh";
import { PhoenixMfm, type MfmNode } from "phoenix-native";
import { absoluteTime, relativeTime } from "./time";

export type { MfmNode };
export type MfmFunction = Extract<MfmNode, { kind: "fn" }>;

type Entry = { readers: number; nodes: MfmNode[] };
const posts = new Map<string, Entry>();
const names = new Map<string, Entry>();
let hits = 0;
let callUs = 0;
let activeAnimations = 0;

export function trackAnimation() {
  activeAnimations++;
  cleanup(() => { activeAnimations--; });
}

/** Only mounted readers own a tree. List slot reuse releases the previous
 * source before looking up the new one; a card and its detail share a tree. */
export function visibleMfm(props: { text: string; plain?: boolean }) {
  let current: { source: string; cache: Map<string, Entry>; entry: Entry } | undefined;
  function release() {
    if (!current) return;
    if (--current.entry.readers === 0) current.cache.delete(current.source);
    current = undefined;
  }
  cleanup(release);
  return computed(() => {
    const source = props.text || "";
    const cache = props.plain ? names : posts;
    if (current && current.source === source && current.cache === cache) return current.entry.nodes;
    release();
    let entry = cache.get(source);
    if (!entry) {
      const start = performance.now();
      const nodes = source ? PhoenixMfm.parse(source, cache === names) : [];
      if (source) callUs += (performance.now() - start) * 1000;
      entry = { readers: 0, nodes };
      cache.set(source, entry);
    } else {
      hits++;
    }
    entry.readers++;
    current = { source, cache, entry };
    return entry.nodes;
  });
}

/** Aggregate counters only; collecting them never walks or serializes a tree. */
export function mfmStats() {
  return { ...PhoenixMfm.stats(), liveTrees: posts.size + names.size, hits, callUs, activeAnimations };
}

export function arg(node: MfmFunction, key: string): string | undefined {
  return node.args?.find(item => item.key === key)?.value;
}

export function flag(node: MfmFunction, key: string): boolean {
  return !!node.args?.some(item => item.key === key && item.value !== "");
}

export function numberArg(node: MfmFunction, key: string, fallback: number, min: number, max: number) {
  const raw = Number.parseFloat(arg(node, key) ?? "");
  return Number.isFinite(raw) ? Math.max(min, Math.min(max, raw)) : fallback;
}

export function seconds(node: MfmFunction, key: string, fallback: number) {
  const value = arg(node, key);
  if (!value || !/^-?(?:\d+\.?\d*|\.\d+)s$/.test(value)) return fallback;
  const ms = Number.parseFloat(value) * 1000;
  return Number.isFinite(ms) && (key === "delay" || ms >= 0) ? ms : fallback;
}

export function colorArg(node: MfmFunction, fallback = "#ff0000") {
  const value = arg(node, "color");
  if (!value || !/^(?:[0-9a-f]{3,4}|[0-9a-f]{6})$/i.test(value)) return fallback;
  return "#" + (value.length < 6 ? value.split("").map(c => c + c).join("") : value);
}

// colorArg expands #rgba to #rrggbbaa. Shade only the RGB components.
export function borderShade(color: string) {
  return "#" + [1, 3, 5].map(i =>
    Math.round(Number.parseInt(color.slice(i, i + 2), 16) * 0.56).toString(16).padStart(2, "0")
  ).join("") + color.slice(7);
}

export function fontArg(node: MfmFunction) {
  return ["serif", "monospace", "cursive", "fantasy", "emoji", "math"].find(key => flag(node, key));
}

export function zoom(name: string, depth: number) {
  const scale = name === "x2" ? 2 : name === "x3" ? 4 : 6;
  return depth === 0 ? scale : depth === 1 ? (scale + 1) / 2 : 1;
}

export function ruby(nodes: MfmNode[]) {
  const last = nodes[nodes.length - 1];
  if (last?.kind !== "text") return { base: nodes, reading: "" };
  if (nodes.length === 1) {
    const [base, reading = ""] = last.text.split(" ", 2);
    return { base: [{ kind: "text", text: base }] as MfmNode[], reading };
  }
  return { base: nodes.slice(0, -1), reading: last.text.trim() };
}

/** Only separators in direct text nodes split a table. A nested link, code
 * span or function containing a vertical bar occupies one whole cell. */
export function tableRows(children: MfmNode[]) {
  const rows: MfmNode[][][] = [];
  let cells: MfmNode[][] = [];
  let cell: MfmNode[] = [];
  const endRow = () => {
    cells.push(cell);
    if (cells.length > 1 || cell.length) rows.push(cells);
    cells = [];
    cell = [];
  };
  for (const child of children) {
    if (child.kind !== "text") {
      cell.push(child);
      continue;
    }
    for (const part of child.text.split(/([|\n])/)) {
      if (part === "|") {
        cells.push(cell);
        cell = [];
      } else if (part === "\n") endRow();
      else if (part) cell.push({ kind: "text", text: part });
    }
  }
  endRow();
  return rows;
}

/** Local emotes can have a signed resource URL or a name only. The camp
 * endpoint also serves the still frame used with reduced motion. */
export function emojiSource(name: string, origin: string, url?: string, host?: string | null, still = false) {
  const local = name.replace(/^:|:$/g, "").replace(/@\.$/, "");
  const id = host && !local.includes("@") ? local + "@" + host : local;
  if (url && (!still || /\.png(?:[?#]|$)/i.test(url))) {
    const direct = safeTarget(url, origin);
    if (direct) return direct;
  }
  return origin + "/emoji/" + encodeURIComponent(id) + ".webp" + (still ? "?static=1" : "");
}

export function imageIndex(node: MfmFunction) {
  const first = node.children[0];
  if (first?.kind !== "text" || node.children.length !== 1) return 0;
  const index = Number.parseInt(first.text, 10);
  return Number.isSafeInteger(index) && index > 0 ? index : 0;
}

/** Feed folding and gallery membership use the same tree that the card
 * renders. A literal $[img N] in plain text or code never hides a file. */
export function notePresentation(nodes: MfmNode[], source: string) {
  const used = new Set<number>();
  const links = new Map<string, string>();
  let scaled = false;
  let chars = source.length;
  let lines = 1;
  for (let i = source.indexOf("\n"); i >= 0; i = source.indexOf("\n", i + 1)) lines++;
  function visit(list: MfmNode[]) {
    for (let i = 0; i < list.length; i++) {
      const node = list[i];
      if (node.kind === "url" || (node.kind === "link" && !node.silent)) {
        const key = node.url.split("#", 1)[0];
        if (!links.has(key)) links.set(key, node.url);
      }
      if (node.kind === "fn") {
        if (node.name === "img") {
          const index = imageIndex(node);
          if (index) {
            used.add(index);
            chars -= 7 + String(index).length;
            const previous = list[i - 1];
            if (previous?.kind === "text" && previous.text.endsWith("\n")) {
              lines--;
              chars--;
            }
          }
        }
        if (node.name === "scale" || node.name === "x2" || node.name === "x3" || node.name === "x4") scaled = true;
      }
      if ("children" in node) visit(node.children);
    }
  }
  visit(nodes);
  return { used, links: Array.from(links.values()), long: scaled || chars > 500 || lines > 9 || links.size >= 4 };
}

/** Show at most a preview's worth of text. Unchanged nodes are shared;
 * only the branch crossing the budget needs a shortened container. */
export function previewNodes(nodes: MfmNode[], budget = 1000, lines = Infinity): MfmNode[] {
  function take(list: MfmNode[]): MfmNode[] {
    for (let i = 0; i < list.length; i++) {
      if (budget <= 0) return list.slice(0, i);
      const node = list[i];
      if ("children" in node) {
        const children = take(node.children);
        if (children !== node.children) return [...list.slice(0, i), { ...node, children }];
        continue;
      }
      const text = node.kind === "url" ? node.url : node.text;
      for (let n = text.indexOf("\n"); n !== -1 && n < budget; n = text.indexOf("\n", n + 1)) {
        if (--lines === 0) { budget = n; break; }
      }
      if (text.length > budget) {
        const out = list.slice(0, i);
        if (node.kind === "text" || node.kind === "blockCode" || node.kind === "inlineCode" ||
            node.kind === "mathInline" || node.kind === "mathBlock") {
          const split = text.charCodeAt(budget);
          const end = split >= 0xdc00 && split <= 0xdfff ? budget - 1 : budget;
          if (end > 0) out.push({ ...node, text: text.slice(0, end) });
        } else if (budget > 0) out.push(node);
        budget = 0;
        return out;
      }
      budget -= Math.max(1, text.length);
    }
    return list;
  }
  return take(nodes);
}

/** The author preference follows misskey-js nyaize. Code, quotes, plain and
 * link labels keep their spelling. */
export function asText(text: string, cat: boolean, plain = false) {
  const normalized = text.replace(/\r\n?|\n/g, plain ? " " : "\n");
  if (!cat) return normalized;
  return normalized
    .replaceAll("な", "にゃ").replaceAll("ナ", "ニャ").replaceAll("ﾅ", "ﾆｬ")
    .replace(/(?<=n)a/gi, s => s === "A" ? "YA" : "ya")
    .replace(/(?<=morn)ing/gi, s => s === "ING" ? "YAN" : "yan")
    .replace(/(?<=every)one/gi, s => s === "ONE" ? "NYAN" : "nyan")
    .replace(/[나-낳]/g, s => String.fromCharCode(s.charCodeAt(0) + "냐".charCodeAt(0) - "나".charCodeAt(0)))
    .replace(/다(?=$|[. !?])/gm, "다냥")
    .replace(/야(?=$|[? ])/gm, "냥");
}

export function unixTimeValue(node: MfmFunction) {
  const child = node.children[0];
  const time = child?.kind === "text" ? Number.parseInt(child.text, 10) * 1000 : NaN;
  return Number.isFinite(new Date(time).getTime()) ? time : undefined;
}

export function unixTimeLabel(time: number) {
  return absoluteTime(time) + " (" + relativeTime(time) + ")";
}

/** Native inline boxes expose copyText. Copy the base, including custom
 * emoji codes, once; ruby readings remain accessible via their label. */
export function copyText(children: MfmNode[], cat: boolean): string {
  return contentText(children, cat);
}

export const mutedEmojiLabel = "已屏蔽的表情符号";
export const blurLabel = "模糊内容";

// Flatten inner text on UIA while keeping actions reachable. NSH 0.9.0
// on GTK falls back to U+FFFC for an empty label, but respects a blank.
export const inlineDecoration = { accessible: false, accessibilityLabel: " " } as const;

type Reading = {
  origin: string;
  host?: string | null;
  plain?: boolean;
  muted?(code: string, host?: string | null): boolean;
};

// The host flattens inline views into U+FFFC. Let ordinary text keep its
// native name and label only paragraphs which can contain an attachment.
function hasInlineView(nodes: MfmNode[]): boolean {
  return nodes.some(node => {
    switch (node.kind) {
      case "emojiCode": case "unicodeEmoji": case "mention": case "url": case "link": return true;
      case "fn":
        if (node.name !== "fg" && node.name !== "bg" && node.name !== "font" &&
            node.name !== "x2" && node.name !== "x3" && node.name !== "x4") return true;
    }
    return "children" in node && hasInlineView(node.children);
  });
}

export function paragraphLabel(nodes: MfmNode[], cat: boolean, reading: Reading) {
  return hasInlineView(nodes) ? contentText(nodes, cat, reading) : undefined;
}

export function rubyLabel(base: string, reading: string) {
  return reading ? base + "（" + reading + "）" : base;
}

function contentText(children: MfmNode[], cat: boolean, reading?: Reading): string {
  return children.map((node): string => {
    switch (node.kind) {
      case "text": return asText(node.text, cat, reading?.plain);
      case "url": return node.url;
      case "mention": return reading ?
        mentionTarget(reading.origin, node.username, node.host || reading.host).account : node.text;
      case "emojiCode": case "unicodeEmoji": {
        const custom = node.kind === "emojiCode";
        const code = custom ? ":" + node.text + ":" : node.text;
        return reading?.muted?.(code, custom ? reading.host : undefined) ? mutedEmojiLabel : code;
      }
      case "hashtag": return "#" + node.text;
      case "plain": case "quote": case "link": return contentText(node.children, false, reading);
      case "fn":
        switch (node.name) {
          case "ruby": {
            const parts = ruby(node.children);
            const base = contentText(parts.base, cat, reading);
            return reading ? rubyLabel(base, asText(parts.reading, cat)) : base;
          }
          case "unixtime": {
            const time = unixTimeValue(node);
            if (time !== undefined) return unixTimeLabel(time);
            break;
          }
          case "img": {
            const index = imageIndex(node);
            if (index) return reading ? "插图 " + index : contentText(node.children, cat);
            break;
          }
          case "font":
            if (fontArg(node)) return contentText(node.children, cat, reading);
            break;
          case "blur": return reading ? blurLabel : contentText(node.children, cat);
          case "tada": case "jelly": case "twitch": case "shake": case "spin": case "jump":
          case "bounce": case "rainbow": case "sparkle": case "flip": case "rotate":
          case "position": case "scale": case "x2": case "x3": case "x4": case "fg":
          case "bg": case "border": case "table": case "clickable":
            return contentText(node.children, cat, reading);
        }
        // Match the literal fallback in RichText, also inside an inline
        // copyText owner such as a border, an animation or ruby.
        return "$[" + node.name + " " + contentText(node.children, cat, reading) + "]";
      default: return "children" in node ? contentText(node.children, cat, reading) : node.text;
    }
  }).join("");
}

/** Account links and avatars always go via the current camp site. */
export function mentionTarget(origin: string, username: string, host?: string | null) {
  const local = new URL(origin).host;
  const domain = host || local;
  const suffix = domain.toLowerCase() === local.toLowerCase() ? "" : "@" + domain;
  const account = "@" + username + suffix;
  const avatar = origin + "/avatar/@" + username + "@" + domain;
  return { account, suffix, avatar, href: origin + "/" + account };
}

export function safeTarget(target: string, origin: string) {
  if (!target.trim()) return undefined;
  try {
    const url = new URL(target, origin);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href;
  } catch {
    // Invalid links stay readable but have no click target.
  }
  return undefined;
}
