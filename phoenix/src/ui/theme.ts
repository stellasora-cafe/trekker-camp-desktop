// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { colorScheme, context, windowSize, type Accessor, type TextStyle, type ViewStyle } from "nsh";
import { Preferences, reduceMotion } from "./preferences";
import { selectedTheme, themeColors, themePreview } from "../app/themes";

export const colors = () => themeColors(themePreview() ?? selectedTheme(Preferences()?.().themes, colorScheme()));
export const Font = context<Accessor<string>>(() => "");
export const font = () => Font()() || undefined;
export const Assets = context<(source: string) => string>(source => source);
export const asset = (source: string) => source && Assets()(source);
// The web stylesheet assigns CSS ranges to MiSans' four OS/2 weights.
export function textWeight(family: string | undefined, weight: number) {
  if (family !== "MiSans") return weight;
  return weight < 355 ? 330 : weight < 450 ? 380 : weight < 575 ? 520 : 630;
}
export function type(size = 14, color = colors().fg, weight = 400): TextStyle {
  const family = font();
  return {
    fontFamily: family, fontSize: size, fontWeight: textWeight(family, weight),
    color, lineHeight: Math.round(size * 1.5),
  };
}
export const fill: ViewStyle = { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 };
export const row: ViewStyle = { flexDirection: "row", alignItems: "center" };
export const center: ViewStyle = { alignItems: "center", justifyContent: "center" };
export const sheet = (): ViewStyle => ({ backgroundColor: colors().panel, borderRadius: 12 });
export const accent = (): ViewStyle => ({
  backgroundColor: colors().accent,
  backgroundImage: "linear-gradient(90deg, " + colors().accentStart + ", " + colors().accentEnd + ")",
});
export const focus = (): ViewStyle => ({ outlineWidth: 3, outlineOffset: 1, outlineColor: colors().focus });
export const fade = (duration = 150): ViewStyle => ({
  transitionProperty: "background-color,opacity,transform", transitionDuration: reduceMotion() ? 0 : duration,
  transitionTimingFunction: "ease-out",
});
export const Collapsed = context<Accessor<boolean>>(() => false);
export const narrowNav = () => windowSize().width < 1280 || Collapsed()();
export const navWidth = () => narrowNav() ? 80 : 250;
export const ColumnWidth = context<Accessor<number> | undefined>(undefined);
export const hasWidgets = () => windowSize().width >= 1100 && Preferences()?.().ui !== "deck";
export const contentWidth = () => ColumnWidth()?.() ?? (windowSize().width - navWidth() - (hasWidgets() ? 350 : 0));

export function scrollbar() {
  const tint = colors().scrollbar;
  return {
    mode: "scrolling" as const,
    motion: { idle: 800, enter: 100, exit: 180 },
    vertical: { style: { width: 8 }, thumbStyle: { width: 6, borderRadius: 4, backgroundColor: tint } },
    horizontal: { style: { height: 8 }, thumbStyle: { height: 6, borderRadius: 4, backgroundColor: tint } },
  };
}
