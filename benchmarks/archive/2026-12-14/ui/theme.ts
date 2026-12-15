// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { colorScheme, context, reduceMotion, windowSize, type Accessor, type TextStyle, type ViewStyle } from "nsh";

// packages/frontend-shared/themes/{l,d}-trekker.json5
const day = {
  accent: "#09a6ad", accentEnd: "#12bcc3", tinted: "rgba(9,166,173,0.12)", focus: "rgba(9,166,173,0.35)",
  bg: "#eef2f8", fg: "#4b5082", title: "#2e3366", onAccent: "#ffffff", love: "#e0556f",
  divider: "rgba(75,80,130,0.12)", indicator: "#f2b300", panel: "#ffffff", highlight: "#f5f8fc",
  popup: "#ffffff", shadow: "rgba(75,80,130,0.12)", modal: "rgba(43,48,92,0.35)",
  nav: "#ffffff", navText: "#606597", link: "#087f85", hashtag: "#a86f00", mention: "#087f85",
  renote: "#3f7fd0", info: "#2f6a70", infoBg: "#e3f6f7", warning: "#86640c", warningBg: "#fff6d6",
  button: "#e9eef6", buttonHover: "#dfe6f1", border: "rgba(75,80,130,0.18)",
  success: "#1fa774", error: "#e0485a", grid: "rgba(75,80,130,0.045)", glow: "rgba(10,190,197,0.10)",
};
const night: typeof day = {
  accent: "#3cc6cb", accentEnd: "#4fc9b8", tinted: "rgba(60,198,203,0.14)", focus: "rgba(60,198,203,0.4)",
  bg: "#181b2b", fg: "#c9cee0", title: "#e8ebf5", onAccent: "#14172a", love: "#f08a9c",
  divider: "rgba(200,210,235,0.08)", indicator: "#e6c977", panel: "#1f2336", highlight: "#262b40",
  popup: "#252a3e", shadow: "rgba(0,0,0,0.35)", modal: "rgba(6,8,18,0.6)",
  nav: "#1c2031", navText: "#a9afc8", link: "#6fd0d4", hashtag: "#e6c977", mention: "#3cc6cb",
  renote: "#8fa9e8", info: "#cfe0ea", infoBg: "#1e3040", warning: "#e6c977", warningBg: "#3a3322",
  button: "#2a2f45", buttonHover: "#32384f", border: "rgba(200,210,235,0.12)",
  success: "#5fcf9c", error: "#f07b88", grid: "rgba(200,210,235,0.018)", glow: "rgba(60,198,203,0.05)",
};

export const colors = () => colorScheme() === "dark" ? night : day;
export const Font = context<Accessor<string>>(() => "");
export const font = () => Font()() || undefined;
export const Assets = context<(source: string) => string>(source => source);
export const asset = (source: string) => source && Assets()(source);
export const type = (size = 14, color = colors().fg, weight = 400): TextStyle => ({
  fontFamily: font(), fontSize: size, fontWeight: weight, color, lineHeight: Math.round(size * 1.5),
});
export const fill: ViewStyle = { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 };
export const row: ViewStyle = { flexDirection: "row", alignItems: "center" };
export const center: ViewStyle = { alignItems: "center", justifyContent: "center" };
export const sheet = (): ViewStyle => ({ backgroundColor: colors().panel, borderRadius: 12 });
export const accent = (): ViewStyle => ({
  backgroundColor: colors().accent,
  backgroundImage: "linear-gradient(90deg, " + colors().accent + ", " + colors().accentEnd + ")",
});
export const focus = (): ViewStyle => ({ outlineWidth: 3, outlineOffset: 1, outlineColor: colors().focus });
export const fade = (duration = 150): ViewStyle => ({
  transitionProperty: "background-color,opacity,transform", transitionDuration: reduceMotion() ? 0 : duration,
  transitionTimingFunction: "ease-out",
});
export const Collapsed = context<Accessor<boolean>>(() => false);
export const narrowNav = () => windowSize().width < 1280 || Collapsed()();
export const navWidth = () => narrowNav() ? 80 : 250;
export const hasWidgets = () => windowSize().width >= 1100;
export const contentWidth = () => windowSize().width - navWidth() - (hasWidgets() ? 350 : 0);

export function scrollbar() {
  const tint = colorScheme() === "dark" ? "rgba(200,210,235,0.30)" : "rgba(75,80,130,0.30)";
  return {
    mode: "scrolling" as const,
    motion: { idle: 800, enter: 100, exit: 180 },
    vertical: { style: { width: 8 }, thumbStyle: { width: 6, borderRadius: 4, backgroundColor: tint } },
    horizontal: { style: { height: 8 }, thumbStyle: { height: 6, borderRadius: 4, backgroundColor: tint } },
  };
}
