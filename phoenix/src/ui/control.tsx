// SPDX-License-Identifier: Apache-2.0

import { ManagedImage as Image } from "./ManagedImage";
import {
  Canvas, context, createMotion, Path2D, signal, Text, View,
  type JSX, type TextStyle, type ViewRef, type ViewStyle,
} from "nsh";
import { reduceMotion } from "./preferences";
import { paths, type IconName } from "./tabler";
import { accent, asset, center, colors, fade, fill, focus, font, row, textWeight, type } from "./theme";

// A card may be visible in the timeline, an inbox and a widget at once.
export const ControlPrefix = context<() => string>(() => "");

export type { IconName } from "./tabler";
const cache = new Map<IconName, Path2D>();

export function Icon(p: { name: IconName; size?: number; color?: string; stroke?: number; spin?: boolean }) {
  return (
    <Canvas accessibilityElementsHidden style={{
      width: p.size ?? 18, height: p.size ?? 18, flexShrink: 0, pointerEvents: "none",
      animationName: p.spin && !reduceMotion() ? "spin" : "none",
      animationTimingFunction: "linear", animationDuration: 1000, animationIterationCount: "infinite",
    }} draw={(cx, size) => {
      let path = cache.get(p.name);
      if (!path) {
        path = new Path2D(paths[p.name]);
        cache.set(p.name, path);
      }
      cx.scale(size.width / 24, size.height / 24);
      cx.strokeStyle = p.color ?? colors().fg;
      cx.lineWidth = p.stroke ?? 2;
      cx.lineCap = "round";
      cx.lineJoin = "round";
      cx.stroke(path);
    }} />
  );
}

export function Tip(p: { text: string }) {
  return (
    <View style={{ backgroundColor: colors().popup, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 5,
      boxShadow: "0 2px 12px " + colors().shadow, borderWidth: 1, borderColor: colors().divider }}>
      <Text style={type(12)}>{p.text}</Text>
    </View>
  );
}

type Action = {
  label: string;
  testID?: string;
  onPress(): void;
  disabled?: boolean;
  active?: boolean;
  style?: ViewStyle;
};

export function Tool(p: Action & {
  buttonRef?: (ref: ViewRef) => void;
  icon: IconName;
  color?: string;
  size?: number;
  glyph?: number;
  count?: number;
  spin?: boolean;
}) {
  const over = signal(false);
  const tint = () => p.active || over() ? colors().accent : p.color ?? colors().fg;
  return (
    <View ref={p.buttonRef} testID={p.testID} role="button" accessibilityLabel={p.label}
      tooltip={<Tip text={p.label} />} disabled={p.disabled} onPress={p.onPress}
      onMouseEnter={() => over.set(true)} onMouseLeave={() => over.set(false)}
      style={[row, center, fade(), { height: p.size ?? 36, minWidth: p.size ?? 36, gap: 3,
        borderRadius: (p.size ?? 36) / 2, cursor: "pointer" }, p.style]}
      hoverStyle={{ backgroundColor: colors().tinted }} activeStyle={{ scale: 0.9 }}
      focusVisibleStyle={focus()} disabledStyle={{ opacity: 0.45, cursor: "default" }}>
      <Icon name={p.icon} size={p.glyph} color={tint()} spin={p.spin} />
      <If when={(p.count ?? 0) > 0}>
        <Text style={type(13, tint())}>{p.count}</Text>
      </If>
    </View>
  );
}

export function Button(p: Action & {
  primary?: boolean;
  danger?: boolean;
  flat?: boolean;
  round?: boolean;
  busy?: boolean;
  icon?: IconName;
  textStyle?: TextStyle;
  suffix?: string;
}) {
  const fg = () => p.danger ? colors().error : p.primary ? colors().onAccent : colors().fg;
  return (
    <View testID={p.testID} role="button" accessibilityLabel={p.label + (p.suffix ?? "")} disabled={p.disabled || p.busy} onPress={p.onPress}
      style={[row, center, fade(), { borderRadius: p.round ? 100 : 6, height: 40, paddingHorizontal: 16, gap: 7,
        cursor: "pointer", backgroundColor: p.flat ? "transparent" : colors().button }, p.primary && accent(), p.style]}
      hoverStyle={p.primary ? { opacity: 0.87 } : { backgroundColor: p.flat ? colors().tinted : colors().buttonHover }}
      activeStyle={{ scale: 0.97 }} focusVisibleStyle={focus()} disabledStyle={{ opacity: 0.5, cursor: "default" }}>
      <If when={p.icon || p.busy}>
        <Icon name={p.busy ? "loader-2" : p.icon!} spin={p.busy} size={17} color={fg()} />
      </If>
      <Text style={[type(14, fg(), p.primary ? 700 : 500), { flexShrink: 1, numberOfLines: 1 }, p.textStyle]}>
        {p.label}{p.suffix ? <Text style={{ fontWeight: textWeight(font(), 400) }}>{p.suffix}</Text> : null}
      </Text>
    </View>
  );
}

export function MenuAction(p: Action & { icon?: IconName; danger?: boolean; hint?: string }) {
  const tint = () => p.danger ? colors().error : p.active ? colors().accent : colors().fg;
  return (
    <View testID={p.testID} role="button" accessibilityLabel={p.label} onPress={p.onPress} disabled={p.disabled}
      style={[row, fade(), { cursor: "pointer", gap: 12, minHeight: 38, paddingHorizontal: 12, paddingVertical: 7,
        borderRadius: 6, backgroundColor: p.active ? colors().tinted : "transparent" }, p.style]}
      hoverStyle={{ backgroundColor: colors().tinted }} activeStyle={{ opacity: 0.65 }} focusVisibleStyle={focus()}
      disabledStyle={{ opacity: 0.45, cursor: "default" }}>
      <If when={p.icon}><Icon name={p.icon!} color={tint()} /></If>
      <View style={{ flex: 1 }}>
        <Text style={type(14, tint())}>{p.label}</Text>
        <If when={p.hint}><Text style={[type(12), { opacity: 0.65 }]}>{p.hint}</Text></If>
      </View>
      <If when={p.active}><Icon name="check" color={colors().accent} size={15} /></If>
    </View>
  );
}

export function Switch(p: Action & { enabled: boolean; note?: string }) {
  return (
    <View testID={p.testID} role="switch" accessibilityLabel={p.label} accessibilityState={{ checked: p.enabled }}
      disabled={p.disabled} onPress={p.onPress} style={[row, { paddingVertical: 9, gap: 12, cursor: "pointer" }, p.style]}
      focusVisibleStyle={focus()} disabledStyle={{ opacity: 0.55, cursor: "default" }}>
      <View style={[fade(200), { width: 36, height: 20, padding: 3, borderRadius: 10,
        backgroundColor: p.enabled ? colors().accent : colors().divider }]}>
        <View style={[fade(200), { width: 14, height: 14, borderRadius: 7,
          backgroundColor: p.enabled ? colors().onAccent : colors().panel, translate: [p.enabled ? 16 : 0, 0] }]} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={type()}>{p.label}</Text>
        <If when={p.note}><Text style={[type(12), { opacity: 0.65 }]}>{p.note}</Text></If>
      </View>
    </View>
  );
}

export function Loading(p: { label?: string }) {
  return (
    <View accessibilityLiveRegion="polite" style={[center, { gap: 10, padding: 24 }]}>
      <Icon name="loader-2" size={26} color={colors().accent} spin />
      <If when={p.label}><Text style={[type(13), { opacity: 0.7 }]}>{p.label}</Text></If>
    </View>
  );
}

export function Empty(p: { icon: IconName; label: string; action?: string; onPress?(): void }) {
  return (
    <View style={[center, { padding: 36, gap: 12, opacity: 0.8 }]}>
      <Icon name={p.icon} color={colors().navText} size={36} stroke={1.5} />
      <Text style={type()}>{p.label}</Text>
      <If when={p.action && p.onPress}><Button label={p.action!} onPress={p.onPress!} round /></If>
    </View>
  );
}

export function FadeIn(p: { children?: JSX.Element; style?: ViewStyle; popup?: boolean; offset?: number; testID?: string }) {
  const motion = createMotion({ enter: p.popup
    ? { duration: 200, keyframes: { opacity: [0, 1], scale: [0.9, 1] } }
    : { duration: 250, keyframes: { opacity: [0, 1], translateY: [p.offset ?? 6, 0] } } });
  return <View testID={p.testID} style={[p.style, motion.style]}>{p.children}</View>;
}

export function RemoteImage(p: { url: string; alt: string; mode?: "contain" | "cover"; style?: ViewStyle }) {
  const failed = signal("");
  return (
    <View style={[center, { backgroundColor: colors().highlight, overflow: "hidden" }, p.style]}>
      <If when={p.url && asset(p.url) !== failed()} else={<Icon name="photo" color={colors().navText} size={22} />}>
        <Image src={asset(p.url)} accessibilityLabel={p.alt} onError={() => failed.set(asset(p.url))}
          style={[fill, { objectFit: p.mode ?? "cover" }]} fadeDuration={reduceMotion() ? 0 : 175} />
      </If>
    </View>
  );
}
