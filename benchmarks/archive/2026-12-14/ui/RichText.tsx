// SPDX-License-Identifier: Apache-2.0

import { computed, Image, reduceMotion, signal, Text } from "nsh";
import { asset, colors, type } from "./theme";
import { mfm, type Fragment } from "./mfm";

export function Emoji(p: { name: string; origin: string; url?: string; size: number }) {
  const failed = signal("");
  const src = () => asset(p.url || p.origin + "/emoji/" + encodeURIComponent(p.name.replace(/^:|:$/g, "")) + ".webp");
  return (
    <If when={failed() !== src()} else={<Text>{p.name}</Text>}>
      <Image src={src()} copyText={p.name} accessibilityLabel={p.name}
        onError={() => failed.set(src())} style={{ width: p.size, height: p.size, objectFit: "contain", verticalAlign: "middle" }} />
    </If>
  );
}

function tint(run: Fragment) {
  if (run.color) return run.color;
  if (run.kind === "mention") return colors().mention;
  if (run.kind === "tag") return colors().hashtag;
  if (run.kind === "link") return colors().link;
  if (run.kind === "quote") return colors().navText;
  return colors().fg;
}

export function RichText(p: {
  text: string;
  origin: string;
  open(url: string): void;
  emojis?: Record<string, string>;
  size?: number;
  bold?: boolean;
  lines?: number;
}) {
  const runs = computed(() => mfm(p.text));
  const size = () => p.size ?? 14;
  const href = (value: string) => value.startsWith("/") ? p.origin + value : value;
  return (
    <Text style={[type(size(), colors().fg, p.bold ? 700 : 400), { lineHeight: Math.round(size() * 1.4),
      numberOfLines: p.lines, textOverflow: "ellipsis" }]}>
      <Each of={runs()}>
        {part => (
          <If when={part().kind === "emoji"} else={
            <Text style={{
              color: tint(part()), fontSize: size() * (part().scale ?? 1),
              fontWeight: p.bold || part().bold ? 700 : 400,
              fontStyle: part().italic ? "italic" : "normal",
              textDecorationLine: part().strike ? "line-through" : "none",
              backgroundColor: part().kind === "code" ? colors().button : "transparent",
              animationName: reduceMotion() ? "none" : part().effect,
              animationDuration: 1500, animationIterationCount: "infinite",
              cursor: part().href ? "pointer" : "text",
            }} onPress={part().href ? () => p.open(href(part().href!)) : undefined}>{part().text}</Text>
          }>
            <Emoji name={part().text} origin={p.origin} url={p.emojis?.[part().text.slice(1, -1)]} size={size() * 2} />
          </If>
        )}
      </Each>
    </Text>
  );
}
