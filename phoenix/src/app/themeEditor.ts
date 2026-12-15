// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { formatRegistryValue, parseRegistryValue } from "../camp/registry";
import { baseProps, parseTheme, themeColors, type Theme } from "./themes";

// Web pages/theme-editor.vue uses a more saturated swatch for each subtle surface.
export const backgrounds = [
  ["#f5f5f5", "#f5f5f5"], ["#f0eee9", "#f3e2b9"], ["#e9eff0", "#bfe3e8"], ["#f0e9ee", "#f1d1e8"],
  ["#dce2e0", "#a4dccc"], ["#e2e0dc", "#d8c7a5"], ["#d5dbe0", "#b0cae0"], ["#dad5d5", "#d6afaf"],
  ["#2b2b2b", "#444444"], ["#362e29", "#735c4d"], ["#303629", "#506d2f"], ["#293436", "#258192"],
  ["#2e2936", "#504069"], ["#252722", "#3c462f"], ["#212525", "#303e3e"], ["#191919", "#272727"],
] as const;
export const accents = ["#e36749", "#f29924", "#98c934", "#34c9a9", "#34a1c9", "#606df7", "#8d34c9", "#e84d83"];
export const foregrounds = [
  { light: "#5f5f5f", dark: "#dadada", preview: null },
  { light: "#7f6666", dark: "#e4d1d1", preview: "#ca4343" },
  { light: "#736955", dark: "#e0d5c0", preview: "#d49923" },
  { light: "#586d5b", dark: "#d1e4d4", preview: "#4cbd5c" },
  { light: "#5d7475", dark: "#d1e3e4", preview: "#2abdc3" },
  { light: "#676880", dark: "#d1d2e4", preview: "#7275d8" },
  { light: "#84667d", dark: "#e4d1e0", preview: "#b12390" },
];

let counter = Math.floor(Math.random() * 10000);
function genId() {
  return Math.max(0, Date.now() - 946684800000).toString(36).padStart(8, "0") +
    (++counter).toString(36).padStart(2, "0").slice(-2);
}

export function newEditorTheme(username: string, origin: string): Theme {
  return { id: genId(), name: "untitled", author: "@" + username + "@" + new URL(origin).host,
    base: "light", props: { ...baseProps.light } };
}

export function changeBackground(theme: Theme, index: number): Theme {
  const base = index < 8 ? "light" : "dark";
  const props = { ...theme.props };
  if (base !== theme.base) {
    for (const [key, value] of Object.entries(baseProps[base])) {
      if (key !== "accent" && key !== "fg") props[key] = value;
    }
  }
  props.bg = backgrounds[index][0];
  const old = themeColors(theme).fg;
  const match = foregrounds.find(item => item.light === old || item.dark === old);
  if (match && props.fg) props.fg = match[base];
  return { ...theme, base, props };
}

export function changeAccent(theme: Theme, index: number): Theme {
  return { ...theme, props: { ...theme.props, accent: accents[index] } };
}
export function changeForeground(theme: Theme, index: number): Theme {
  return { ...theme, props: { ...theme.props, fg: foregrounds[index][theme.base] } };
}

export function editorCode(theme: Theme) {
  return formatRegistryValue(theme);
}

export function readEditorTheme(source: string) {
  if (source.length > 262144) return;
  try { return parseTheme(JSON.stringify(parseRegistryValue(source))); }
  catch { return; }
}

export function namedTheme(theme: Theme, name: string, description: string): Theme {
  return { ...theme, id: genId(), name, ...(description ? { desc: description } : {}) };
}
