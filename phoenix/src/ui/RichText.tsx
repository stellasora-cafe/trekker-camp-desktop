// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Clipboard, computed, platform, signal, Text, View, type Accessor, type JSX, type TextStyle, type ViewStyle } from "nsh";
import { reduceMotion } from "./preferences";
import type { DriveFile, User } from "../camp/types";
import { Icon, MenuAction, Tip } from "./control";
import { Popup } from "./Popup";
import { EmojiMute, type EmojiMuteStore } from "./emojiMute";
import { ManagedImage } from "./ManagedImage";
import { STATIC_IMAGE_WINDOW } from "./media";
import {
  arg, asText, blurLabel, borderShade, colorArg, copyText, emojiSource, flag, fontArg, imageIndex, inlineDecoration, mentionTarget, mutedEmojiLabel,
  numberArg, paragraphLabel, previewNodes, ruby, rubyLabel, safeTarget, visibleMfm, zoom,
  unixTimeLabel, unixTimeValue, type MfmFunction, type MfmNode,
} from "./mfm";
import { MfmCode, MfmImage, MfmSearch, MfmTable } from "./MfmBlocks";
import { MfmMotion } from "./MfmMotion";
import { asset, center, colors, fill, focus, row, textWeight, type } from "./theme";
import { UnicodeEmoji } from "./UnicodeEmoji";

// NSH can paint a cached inline bitmap without another onLoad. Keep just
// non-square aspect ratios, keyed by the resolved (revisioned) source.
const emojiRatios = new Map<string, number>();

export function Emoji(p: {
  name: string; origin: string; url?: string; host?: string | null; size: number; normal?: boolean; ignoreMuted?: boolean; inline?: boolean;
}) {
  const mute = EmojiMute();
  const muted = () => !p.ignoreMuted && mute?.has(p.name, p.host);
  const failed = signal("");
  const src = computed(() => asset(muted() ? p.origin + "/client-assets/unknown.png" :
    emojiSource(p.name, p.origin, p.url, p.host, reduceMotion())));
  const shape = signal({ src: "", ratio: 1 });
  const width = () => p.size * (shape().src === src() ? shape().ratio : emojiRatios.get(src()) ?? 1);
  return (
    <If when={!!src() && failed() !== src()} else={
      <If when={muted()} else={<Text accessibilityElementsHidden={p.inline}>{p.name}</Text>}>
        <View copyText={p.name} accessibilityLabel={p.name} accessibilityElementsHidden={p.inline}
          style={[center, { width: p.size, height: p.size, verticalAlign: "middle", userSelect: "none" }]}>
          <Text style={type(p.size * 0.65)}>?</Text>
        </View>
      </If>
    }>
      <ManagedImage src={src()} copyText={p.name} accessibilityLabel={p.name} accessibilityElementsHidden={p.inline} tooltip={<Tip text={p.name} />}
        onError={() => failed.set(src())} onLoad={({ size }) => {
          if (size.width <= 0 || size.height <= 0) return;
          const key = src();
          const ratio = size.width / size.height;
          emojiRatios.delete(key);
          if (ratio !== 1) emojiRatios.set(key, ratio);
          if (emojiRatios.size > STATIC_IMAGE_WINDOW) emojiRatios.delete(emojiRatios.keys().next().value!);
          shape.set({ src: key, ratio });
        }}
        style={{ width: width(), maxWidth: "100%", height: p.size, objectFit: "contain", verticalAlign: "middle",
          transitionProperty: "scale", transitionDuration: reduceMotion() ? 0 : 200 }}
        hoverStyle={p.normal || reduceMotion() ? undefined : { scale: 1.2 }} />
    </If>
  );
}

export interface RichTextProps {
  text: string;
  color?: string;
  origin: string;
  open(url: string): void;
  emojis?: Record<string, string>;
  size?: number;
  align?: TextStyle["textAlign"];
  bold?: boolean;
  lines?: number;
  files?: DriveFile[] | null;
  plain?: boolean;
  author?: Pick<User, "host" | "isCat">;
  viewer?: string;
  parsed?: Accessor<MfmNode[]>;
  emojiMenu?: boolean;
  /** A pressable parent on Windows aggregates the paragraph into its name. */
  grouped?: boolean;
  onEmoji?(code: string): void;
  onClickEvent?(event: string): void;
}

interface Format {
  props: RichTextProps;
  size: number;
  style: TextStyle;
  cat: boolean;
  zoomDepth: number;
  muted?: EmojiMuteStore["has"];
}

function label(nodes: MfmNode[], ctx: Format) {
  return paragraphLabel(nodes, ctx.cat, {
    origin: ctx.props.origin, host: ctx.props.author?.host, plain: ctx.props.plain, muted: ctx.muted,
  });
}

// A paragraph names its decorations. Keep interactive descendants reachable
// when an animation or an annotation wraps a link, emoji menu or disclosure.
function hasControls(nodes: MfmNode[], ctx: Format): boolean {
  return nodes.some(node => {
    switch (node.kind) {
      case "mention": case "link": case "url": case "hashtag": case "search": return true;
      case "emojiCode": case "unicodeEmoji": return !!(ctx.props.emojiMenu || ctx.props.onEmoji);
      case "fn":
        if (node.name === "clickable" || node.name === "blur" || node.name === "img" || node.name === "table") return true;
    }
    return "children" in node && hasControls(node.children, ctx);
  });
}

function resize(ctx: Format, scale: number): Format {
  const size = Math.min(320, Math.max(4, ctx.size * scale));
  return { ...ctx, size, style: { ...ctx.style, fontSize: size, lineHeight: Math.round(size * 1.35) } };
}

function genericFont(ctx: Format, fontFamily: string): TextStyle {
  const bold = ctx.style.fontWeight === textWeight(ctx.style.fontFamily, 700);
  return { fontFamily, fontWeight: bold ? 700 : 400 };
}

function styleSpan(nodes: MfmNode[], ctx: Format, style: TextStyle): JSX.Element {
  return <Text style={style}>{inline(nodes, { ...ctx, style: { ...ctx.style, ...style } })}</Text>;
}

function box(node: MfmFunction, ctx: Format, style: ViewStyle): JSX.Element {
  return (
    <View copyText={copyText(node.children, ctx.cat)} accessibilityElementsHidden={!hasControls(node.children, ctx)}
      style={[{ userSelect: "none", verticalAlign: "text-bottom", maxWidth: "100%" }, style]}>
      <Text {...inlineDecoration} style={ctx.style}>{inline(node.children, ctx)}</Text>
    </View>
  );
}

function border(node: MfmFunction, ctx: Format) {
  const variant = arg(node, "style");
  const width = numberArg(node, "width", 1, 0, 96);
  const radius = numberArg(node, "radius", 0, 0, 256);
  const color = colorArg(node, colors().accent);
  const style: ViewStyle = {
    borderWidth: width, borderRadius: radius, borderColor: color, overflow: flag(node, "noclip") ? "visible" : "hidden",
    borderStyle: variant === "hidden" || variant === "dotted" || variant === "dashed" ? variant : "solid",
  };
  if (variant === "double" && width >= 3) {
    style.borderWidth = width / 3;
    style.outlineWidth = width / 3;
    style.outlineOffset = width / 3;
    style.outlineColor = color;
    style.margin = 2 * width / 3;
  }
  if (variant === "inset" || variant === "outset" || variant === "groove" || variant === "ridge") {
    const dark = variant === "inset" || variant === "groove";
    const shade = borderShade(color);
    style.borderTopColor = style.borderLeftColor = dark ? shade : color;
    style.borderRightColor = style.borderBottomColor = dark ? color : shade;
    if (variant === "groove" || variant === "ridge") {
      style.borderWidth = width / 2;
      style.padding = width / 2;
      style.boxShadow = "inset 0 0 0 " + width / 2 + "px " + (dark ? color : shade);
    }
  }
  return box(node, ctx, style);
}

function textOnly(nodes: MfmNode[]): boolean {
  return nodes.length > 0 && nodes.every(node => node.kind === "text" ||
    ((node.kind === "bold" || node.kind === "italic" || node.kind === "small" || node.kind === "strike") &&
      textOnly(node.children)));
}

// GTK gives a cell containing an inline view the object-replacement character
// as its name. Merge just a lone, noninteractive ruby into its cell.
function rubyCellLabel(cell: MfmNode[], cat: boolean) {
  const node = cell[0];
  if (cell.length !== 1 || node.kind !== "fn" || node.name !== "ruby") return undefined;
  const { base, reading } = ruby(node.children);
  return reading && textOnly(base) ? rubyLabel(copyText(base, cat), asText(reading, cat)) : undefined;
}

// The Web's default ruby-align is space-around. For a short CJK word,
// align each reading to a base glyph without splitting either accessible
// name or selection. Keep longer runs and Latin readings in one text run.
const cjkWord = /^[\u3041-\u3096\u30a1-\u30fa\u30fc\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7a3]{2,8}$/u;
function evenRuby(base: string, reading: string) {
  return base.length === reading.length && cjkWord.test(base) && cjkWord.test(reading);
}

function annotation(node: MfmFunction, ctx: Format): JSX.Element {
  const parts = ruby(node.children);
  const base = () => copyText(parts.base, ctx.cat);
  const reading = asText(parts.reading, ctx.cat);
  if (!reading) return inline(parts.base, ctx);
  const syllableStyle = { ...ctx.style, fontSize: ctx.size / 2, lineHeight: Math.round(ctx.size * 0.6) };
  const slots = textOnly(parts.base) && evenRuby(base(), reading);
  return (
    <View style={{ userSelect: "none", verticalAlign: "text-bottom", alignItems: "center", maxWidth: "100%" }}
      copyText={base()} accessibilityElementsHidden={!hasControls(parts.base, ctx)}>
      {slots ? (
        <View accessibilityElementsHidden style={{ alignSelf: "stretch", flexDirection: "row", justifyContent: "space-around" }}>
          {reading.split("").map(syllable => <Text style={syllableStyle}>{syllable}</Text>)}
        </View>
      ) : <Text accessibilityElementsHidden style={syllableStyle}>{reading}</Text>}
      <Text {...inlineDecoration} style={[ctx.style, { lineHeight: Math.round(ctx.size * 1.16) }]}>{inline(parts.base, ctx)}</Text>
    </View>
  );
}

function unixTime(node: MfmFunction, ctx: Format) {
  const time = unixTimeValue(node);
  if (time === undefined) return unknown(node, ctx);
  const text = computed(() => unixTimeLabel(time));
  return (
    <View copyText={text()} accessibilityElementsHidden style={[row, { userSelect: "none", maxWidth: "100%", verticalAlign: "middle", borderWidth: 1, borderColor: colors().divider,
      borderRadius: 999, paddingVertical: 4, paddingLeft: 6, paddingRight: 10, gap: ctx.size * 0.25 }]}>
      <Icon name="clock" size={ctx.size * 0.9} />
      <Text style={[resize(ctx, 0.9).style, { flexShrink: 1 }]}>{text()}</Text>
    </View>
  );
}

function unknown(node: MfmFunction, ctx: Format): JSX.Element {
  return <Text>{"$[" + node.name + " "}{inline(node.children, ctx)}{"]"}</Text>;
}

function Blur(p: { nodes: MfmNode[]; ctx: Format }) {
  const over = signal(false);
  const focused = signal(false);
  const revealed = () => over() || focused();
  return (
    <View copyText={copyText(p.nodes, p.ctx.cat)} focusable accessibilityLabel={revealed() ? undefined : blurLabel}
      onMouseEnter={() => over.set(true)} onMouseLeave={() => over.set(false)}
      onFocus={() => focused.set(true)} onBlur={() => focused.set(false)}
      style={{ userSelect: "none", verticalAlign: "text-bottom", filter: "blur(6px)",
        transitionProperty: "filter", transitionDuration: reduceMotion() ? 0 : 300 }}
      hoverStyle={{ filter: "blur(0px)" }} focusVisibleStyle={{ filter: "blur(0px)" }}>
      <Text style={p.ctx.style} accessibilityElementsHidden={!revealed()}
        accessibilityLabel={revealed() ? label(p.nodes, p.ctx) : undefined}>{inline(p.nodes, p.ctx)}</Text>
    </View>
  );
}

function fn(node: MfmFunction, ctx: Format): JSX.Element {
  const children = node.children;
  switch (node.name) {
    case "tada": case "jelly": case "twitch": case "shake": case "spin": case "jump":
    case "bounce": case "rainbow": case "sparkle": {
      const inner = node.name === "tada" ? resize(ctx, 1.5) : ctx;
      return (
        <MfmMotion fn={node} style={inner.style} copy={copyText(children, ctx.cat)} decorative={!hasControls(children, inner)}>
          {inline(children, inner)}
        </MfmMotion>
      );
    }
    case "x2": case "x3": case "x4": {
      const next = resize(ctx, zoom(node.name, ctx.zoomDepth));
      next.zoomDepth++;
      return <Text style={{ fontSize: next.size, lineHeight: next.style.lineHeight }}>{inline(children, next)}</Text>;
    }
    case "flip": {
      const vertical = flag(node, "v");
      return box(node, ctx, { scale: [!vertical || flag(node, "h") ? -1 : 1, vertical ? -1 : 1] });
    }
    case "font": {
      const family = fontArg(node);
      return family ? styleSpan(children, ctx, genericFont(ctx, family)) : unknown(node, ctx);
    }
    case "blur": return <Blur nodes={children} ctx={ctx} />;
    case "rotate": return box(node, ctx, { rotate: numberArg(node, "deg", 90, -36000, 36000) });
    case "position":
      return box(node, ctx, { translate: [
        numberArg(node, "x", 0, -256, 256) * ctx.size, numberArg(node, "y", 0, -256, 256) * ctx.size,
      ] });
    case "scale":
      return box(node, ctx, { scale: [numberArg(node, "x", 1, -5, 5), numberArg(node, "y", 1, -5, 5)] });
    case "fg": return styleSpan(children, ctx, { color: colorArg(node) });
    case "bg": return styleSpan(children, ctx, { backgroundColor: colorArg(node) });
    case "border": return border(node, ctx);
    case "ruby": return annotation(node, ctx);
    case "unixtime": return unixTime(node, ctx);
    case "clickable":
      return (
        <Text role="button" onPress={() => ctx.props.onClickEvent?.(arg(node, "ev") ?? "")}
          style={{ userSelect: "none", cursor: ctx.props.onClickEvent ? "pointer" : "default" }}>{inline(children, ctx)}</Text>
      );
    case "img": {
      const index = imageIndex(node);
      return index ? <MfmImage index={index} file={ctx.props.files?.[index - 1]} origin={ctx.props.origin} open={ctx.props.open} />
        : unknown(node, ctx);
    }
    case "table":
      return (
        <MfmTable nodes={children} size={ctx.size * 0.95} label={cell => rubyCellLabel(cell, ctx.cat)}
          render={(cell, header, labelled) => {
            const inner = resize(ctx, 0.95);
            if (header) inner.style.fontWeight = textWeight(inner.style.fontFamily, 700);
            return labelled ? <Text style={inner.style} accessibilityElementsHidden>{inline(cell, inner)}</Text> :
              paragraph(cell, inner);
          }} />
      );
    default: return unknown(node, ctx);
  }
}

function displayPart(value: string) {
  try { return decodeURIComponent(value); }
  catch { return value; }
}

function displayUrl(url: URL, external: boolean, ctx: Format, color: string) {
  const path = displayPart(url.pathname);
  const dim = color + "80";
  return (
    <Text>
      {external ? <Text style={{ color: dim }}>{url.protocol + "//"}</Text> : null}
      {external || path === "/" ?
        <Text style={{ fontWeight: textWeight(ctx.style.fontFamily, 700) }}>{url.hostname}</Text> : null}
      {external && url.port ? ":" + url.port : null}
      <Text style={{ color: color + "cc" }}>{external ? path : path.slice(1)}</Text>
      {url.search ? <Text style={{ color: dim }}>{displayPart(url.search)}</Text> : null}
      {url.hash ? <Text style={{ fontStyle: "italic" }}>{displayPart(url.hash)}</Text> : null}
    </Text>
  );
}

function link(target: string, content: JSX.Element | undefined, ctx: Format, color = colors().link): JSX.Element {
  const href = safeTarget(target, ctx.props.origin);
  if (!href) return content ?? target;
  const external = !href.startsWith(ctx.props.origin + "/");
  const open = () => ctx.props.open(href);
  const label = (
    <Text role="link" accessibilityHint={href} onPress={open} tooltip={<Tip text={href} />}
      style={{ color, cursor: "pointer" }} hoverStyle={{ textDecorationLine: "underline" }}
      focusVisibleStyle={focus()}>{content ?? displayUrl(new URL(href), external, ctx, color)}</Text>
  );
  return external ? [
    label,
    <View accessibilityElementsHidden focusable={false} onPress={open}
      style={{ paddingLeft: 2, verticalAlign: "middle", cursor: "pointer" }}>
      <Icon name="external-link" size={ctx.size * 0.9} color={color} />
    </View>,
  ] : label;
}

function Mention(p: { node: Extract<MfmNode, { kind: "mention" }>; ctx: Format }) {
  const { node, ctx } = p;
  const origin = ctx.props.origin;
  const target = mentionTarget(origin, node.username, node.host || ctx.props.author?.host);
  const me = () => !target.suffix && node.username.toLowerCase() === ctx.props.viewer?.toLowerCase();
  const tint = () => me() ? colors().mentionMe : colors().mention;
  const avatar = computed(() => asset(reduceMotion() ?
    origin + "/proxy/static.webp?url=" + encodeURIComponent(target.avatar) + "&static=1" : target.avatar));
  const size = ctx.size * 1.5;
  const failed = signal("");
  return (
    <View role="link" testID={"mfm-mention-" + target.account} accessibilityLabel={target.account}
      accessibilityHint={target.href} copyText={target.account} focusVisibleStyle={focus()}
      onPress={() => ctx.props.open(target.href)} tooltip={<Tip text={target.account} />}
      style={[row, { userSelect: "none", cursor: "pointer", verticalAlign: "middle", maxWidth: "100%",
        padding: 4, paddingRight: 8, borderRadius: 999, gap: ctx.size * 0.2, backgroundColor: tint() + "1a" }]}>
      <View accessibilityElementsHidden style={[center, { width: size, height: size, borderRadius: size / 2,
        overflow: "hidden", flexShrink: 0, backgroundColor: colors().button }]}>
        <If when={!!avatar() && avatar() !== failed()}
          else={<Text style={type(size * 0.48, colors().navText, 600)}>{node.username[0]?.toUpperCase()}</Text>}>
          <ManagedImage src={avatar()} onError={() => failed.set(avatar())} fadeDuration={0}
            style={[fill, { objectFit: "cover" }]} />
        </If>
      </View>
      <Text accessibilityElementsHidden style={[ctx.style, { color: tint(), flexShrink: 1 }]}>{"@" + node.username}
        <If when={!!target.suffix}><Text style={{ opacity: 0.5 }}>{target.suffix}</Text></If>
      </Text>
    </View>
  );
}

function EmojiMenu(p: { code: string; host?: string | null; react?(code: string): void; children?: JSX.Element }) {
  const mute = EmojiMute();
  if (p.host && !mute) return p.children;
  const muted = () => mute?.has(p.code, p.host);
  return (
    <View copyText={p.code} style={{ verticalAlign: "middle", userSelect: "none" }}>
      <Popup width={mute ? 204 : 180} trigger={toggle => (
        <View role="button" testID={"mfm-emoji-" + p.code} accessibilityLabel={muted() ? mutedEmojiLabel : p.code}
          onPress={toggle} style={{ cursor: "pointer" }} focusVisibleStyle={focus()}>
          {p.children}
        </View>
      )}>
        {close => (
          <View>
            <Text style={[type(12), { margin: 8, opacity: 0.7, numberOfLines: 1 }]}>{p.code}</Text>
            <If when={!p.host}>
              <MenuAction label="复制表情" icon="copy" testID="mfm-emoji-copy" onPress={() => { close(); void Clipboard.writeText(p.code); }} />
            </If>
            <If when={!p.host && !!p.react}>
              <MenuAction label="添加回应" testID="mfm-emoji-react" icon="plus" onPress={() => { close(); p.react?.(p.code); }} />
            </If>
            <If when={!!mute}>
              <MenuAction label={muted() ? "取消屏蔽表情符号" : "屏蔽表情符号"}
                testID={muted() ? "mfm-emoji-unmute" : "mfm-emoji-mute"} icon={muted() ? "mood-smile" : "mood-off"}
                onPress={() => { close(); mute?.toggle(p.code, p.host); }} />
            </If>
          </View>
        )}
      </Popup>
    </View>
  );
}

function inline(nodes: MfmNode[], ctx: Format): JSX.Element {
  const p = ctx.props;
  return nodes.map((node): JSX.Element => {
    switch (node.kind) {
      case "text": return asText(node.text, ctx.cat, p.plain);
      case "unicodeEmoji": {
        const image = <UnicodeEmoji inline code={node.text} origin={p.origin} size={ctx.size} style={ctx.style} />;
        return p.emojiMenu || p.onEmoji ? <EmojiMenu code={node.text} react={p.onEmoji}>{image}</EmojiMenu> : image;
      }
      case "emojiCode": {
        const name = ":" + node.text + ":";
        const supplied = p.emojis?.[node.text];
        const url = typeof supplied === "string" ? supplied : undefined;
        if (p.author?.host && p.emojis && !url) return name;
        const image = <Emoji inline name={name} origin={p.origin} url={url} host={p.author?.host}
          normal={p.plain} size={ctx.size * (p.plain ? 1.25 : 2)} />;
        return p.emojiMenu || p.onEmoji ?
          <EmojiMenu code={name} host={p.author?.host} react={p.onEmoji}>{image}</EmojiMenu> : image;
      }
      case "bold": return styleSpan(node.children, ctx, { fontWeight: textWeight(ctx.style.fontFamily, 700) });
      case "italic": return styleSpan(node.children, ctx, { fontStyle: "italic" });
      case "strike": return styleSpan(node.children, ctx, { textDecorationLine: "line-through" });
      case "small": {
        const next = resize(ctx, 0.83);
        return <Text style={{ fontSize: next.size, opacity: 0.7 }}>{inline(node.children, next)}</Text>;
      }
      case "plain": return inline(node.children, { ...ctx, cat: false });
      case "inlineCode": case "mathInline":
        return <Text style={{ ...genericFont(ctx, "monospace"), backgroundColor: colors().button }}>{node.text}</Text>;
      case "mention": return <Mention node={node} ctx={ctx} />;
      case "hashtag": return link("/tags/" + encodeURIComponent(node.text), "#" + node.text, ctx, colors().hashtag);
      case "url": return link(node.url, undefined, ctx);
      case "link": return link(node.url, inline(node.children, { ...ctx, cat: false }), ctx);
      case "fn": return fn(node, ctx);
      default: return block(node, ctx);
    }
  });
}

function paragraph(nodes: MfmNode[], ctx: Format, lines?: number) {
  // UIA skips a grouped button's Text element, including its children.
  // Flat text still contributes its name without swallowing the controls.
  const flat = platform.os === "windows" && ctx.props.grouped && hasControls(nodes, ctx);
  return (
    <Text accessible={flat ? false : undefined} accessibilityLabel={label(nodes, ctx)}
      style={[ctx.style, { numberOfLines: lines, textOverflow: "ellipsis" }]}>
      {inline(nodes, ctx)}
    </Text>
  );
}

function block(node: MfmNode, ctx: Format): JSX.Element {
  switch (node.kind) {
    case "quote":
      return (
        <View style={{ margin: 8, paddingVertical: 6, paddingLeft: 12, opacity: 0.7,
          borderLeftWidth: 3, borderLeftColor: colors().fg }}>
          {flow(node.children, { ...ctx, cat: false })}
        </View>
      );
    case "center":
      return paragraph(node.children, { ...ctx, style: { ...ctx.style, textAlign: "center" } });
    case "search": return <MfmSearch query={node.query} open={ctx.props.open} />;
    case "blockCode": return <MfmCode text={node.text} lang={node.lang} style={ctx.style} />;
    case "mathBlock": return <MfmCode text={node.text} style={ctx.style} />;
    case "fn": return fn(node, ctx);
    default: return null;
  }
}

function flow(nodes: MfmNode[], ctx: Format, lines?: number): JSX.Element {
  const elements: JSX.Element[] = [];
  let start = 0;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.kind !== "quote" && node.kind !== "center" && node.kind !== "blockCode" && node.kind !== "mathBlock" &&
        node.kind !== "search" && !(node.kind === "fn" && (node.name === "table" || node.name === "img"))) continue;
    if (start < i) elements.push(paragraph(nodes.slice(start, i), ctx));
    elements.push(block(node, ctx));
    start = i + 1;
  }
  if (!elements.length) return paragraph(nodes, ctx, lines);
  if (start < nodes.length) elements.push(paragraph(nodes.slice(start), ctx));
  return lines ? (
    <View style={{ maxHeight: lines * Math.round(ctx.size * 1.4), overflow: "hidden" }}>{elements}</View>
  ) : elements;
}

export function RichText(p: RichTextProps): JSX.Element {
  const nodes = p.parsed ?? visibleMfm(p);
  const muted = EmojiMute()?.has;
  return () => {
    const size = p.size ?? 14;
    const style = { ...type(size, p.color ?? colors().fg, p.bold ? 700 : 400), textAlign: p.align, lineHeight: Math.round(size * 1.35) };
    const content = p.lines && (p.text.length > 1000 || p.text.includes("\n")) ?
      previewNodes(nodes(), 1000, p.lines) : nodes();
    return flow(content, { size, style, props: p, cat: !p.plain && !!p.author?.isCat, zoomDepth: 0, muted }, p.lines);
  };
}
