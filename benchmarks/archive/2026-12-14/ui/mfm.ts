// SPDX-License-Identifier: Apache-2.0

export interface Fragment {
  text: string;
  kind?: "mention" | "tag" | "link" | "emoji" | "code" | "quote" | "line";
  href?: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  scale?: number;
  effect?: "spin" | "bounce" | "pulse";
  color?: string;
}

const pattern = /```[^\n`]*\n([\s\S]*?)```|`([^`\n]+)`|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|<(b|i|s|small|plain|center)>([\s\S]*?)<\/\5>|\$\[([a-zA-Z]+)(?:\.([^\s\]]+))? ([^\]]+)\]|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s<>"。！？、，]+|:[a-zA-Z0-9_+-]+:|@[a-zA-Z0-9_-]+(?:@[a-zA-Z0-9._-]+)?|#[^\s.,，。、:：;；!?！？」』"'()[\]<>#@]+|^> ?([^\n]+)|\n/gm;

/** Turn the readable subset of Misskey-flavored Markdown into native inline runs.
 * Unrecognized syntax stays text. No HTML or evaluated expressions enter the view. */
export function mfm(source: string, inherited: Omit<Fragment, "text"> = {}, depth = 0): Fragment[] {
  if (depth > 5) return [{ ...inherited, text: source }];
  const runs: Fragment[] = [];
  const add = (text: string, extra?: Omit<Fragment, "text">) => {
    if (text) runs.push({ ...inherited, ...extra, text });
  };
  const styled = (text: string, extra: Omit<Fragment, "text">) =>
    runs.push(...mfm(text, { ...inherited, ...extra }, depth + 1));
  let position = 0;
  for (const match of source.matchAll(pattern)) {
    const [raw, block, inline, bold, strike, tag, body, fn, args, value, label, href, quote] = match;
    add(source.slice(position, match.index));
    position = match.index + raw.length;
    if (block !== undefined || inline !== undefined) add((block ?? inline).trimEnd(), { kind: "code" });
    else if (bold) styled(bold, { bold: true });
    else if (strike) styled(strike, { strike: true });
    else if (tag === "plain") add(body);
    else if (tag) styled(body, tag === "b" ? { bold: true } : tag === "s" ? { strike: true }
      : tag === "i" ? { italic: true } : tag === "small" ? { scale: 0.75 } : {});
    else if (fn) {
      if (fn === "x2" || fn === "x3" || fn === "x4") styled(value, { scale: Number(fn[1]) });
      else if (fn === "spin" || fn === "bounce") styled(value, { effect: fn });
      else if (fn === "tada" || fn === "jelly" || fn === "shake") styled(value, { effect: "pulse" });
      else if (fn === "fg" && /^color=[a-fA-F0-9]{6}$/.test(args ?? "")) styled(value, { color: "#" + args.slice(6) });
      else add(raw);
    } else if (label) add(label, { kind: "link", href });
    else if (raw.startsWith("http")) add(raw, { kind: "link", href: raw });
    else if (raw.startsWith("@")) add(raw, { kind: "mention", href: "/" + raw });
    else if (raw.startsWith("#")) add(raw, { kind: "tag", href: "/tags/" + encodeURIComponent(raw.slice(1)) });
    else if (raw.startsWith(":")) add(raw, { kind: "emoji" });
    else if (quote) add("┃ " + quote, { kind: "quote" });
    else add(raw, { kind: "line" });
  }
  add(source.slice(position));
  return runs;
}
