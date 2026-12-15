// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import { baseProps, themeColors, type ThemePreferences } from "../app/themes";
import {
  accents, backgrounds, changeAccent, changeBackground, changeForeground, editorCode, foregrounds,
  namedTheme, newEditorTheme, readEditorTheme,
} from "../app/themeEditor";

const key = JSON.stringify(["phoenix", LOCAL, "desktop", author.id]);
const settings = (app: App) => JSON.parse(app.storage()[key] ?? "{}").ui;
const themes = (app: App) => settings(app)?.themes as ThemePreferences | undefined;
async function openEditor(width = 1440) {
  const app = await open("../../App.tsx", { ...launch({ width, height: 1620 }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-settings");
  await app.press("settings-theme");
  await app.waitFor("theme-editor");
  await app.press("theme-editor");
  await app.waitFor("theme-bg-0");
  return app;
}

test("theme editor reproduces the Web palette, preserves constants and validates JSON5 before preview", () => {
  const original = newEditorTheme("alice", LOCAL);
  expect(original.author).toBe("@alice@localhost:3000");
  expect(original.props).toEqual(baseProps.light);
  expect(backgrounds).toHaveLength(16);
  expect(accents).toHaveLength(8);
  expect(foregrounds).toHaveLength(7);
  const custom = readEditorTheme("{id:'x', name:'base', base:'light', author:'雪', props:{ $tone:'#135', accent:'$tone', fg:'rgb(93,116,117)', },}")!;
  const dark = changeBackground(custom, 11);
  expect(dark.base).toBe("dark");
  expect(dark.props.bg).toBe("#293436");
  expect(dark.props.panel).toBe(baseProps.dark.panel);
  expect(dark.props.fg).toBe("#d1e3e4");
  expect(themeColors(dark).accent).toBe("#113355");
  expect(themeColors(changeBackground(changeForeground(changeAccent(dark, 0), 5), 7)).fg).toBe("#676880");
  const saved = namedTheme(dark, "夜色", "蓝绿");
  expect(saved.id === dark.id).toBe(false);
  expect(dark.name).toBe("base");
  expect(readEditorTheme(editorCode(saved))).toEqual(saved);
  expect(readEditorTheme("{name:'foo', props:")).toBeUndefined();
  expect(readEditorTheme("{id:'x',name:'broken',base:'dark',props:{fg:'@fg'}}")).toBeUndefined();
  expect(original.props).toEqual(baseProps.light);
});

test("live theme preview restores without persisting, then save as installs and selects a fresh named copy", async () => {
  const app = await openEditor();
  const initial = themes(app);
  await app.press("theme-fg-3");
  await app.press("theme-accent-1");
  await app.press("theme-bg-10");
  await app.waitFor("theme-editor-previewing");
  await app.press("theme-editor-restore");
  expect(app.shows("theme-editor-previewing")).toBe(false);
  expect(themes(app)).toEqual(initial);
  await app.press("theme-bg-2");
  await app.press("theme-editor-description");
  await app.type("theme-editor-desc", "山谷");
  await app.press("theme-editor-save");
  await app.type("theme-editor-name", "不保存");
  await app.press("theme-editor-cancel");
  expect(themes(app)).toEqual(initial);
  await app.press("theme-editor-save");
  await app.type("theme-editor-name", "晨曦");
  await app.press("theme-editor-ok");
  await app.waitFor("晨曦 已安装");
  await app.press("theme-editor-result-close");
  await app.waitUntil(() => themes(app)?.installed.length === 1);
  const saved = themes(app)!;
  const theme = saved.installed[0];
  expect(theme.name).toBe("晨曦");
  expect(theme.desc).toBe("山谷");
  expect(theme.props.bg).toBe("#e9eff0");
  expect(theme.props.accent).toBe("#f29924");
  expect(theme.props.fg).toBe("#586d5b");
  expect(saved.light).toBe(theme.id);
  expect(settings(app).scheme).toBe("system");
  expect(app.shows("theme-editor-previewing")).toBe(false);
  await app.press("back");
  await app.waitFor("theme-installed-" + theme.id);
});

test("code application, native editor undo and parse errors leave installed themes untouched", async () => {
  const app = await openEditor();
  const initial = themes(app);
  await app.press("theme-editor-code");
  await app.press("theme-editor-apply");
  await app.waitFor("theme-editor-previewing");
  await app.press("theme-editor-focus");
  await app.keyboard.press("Ctrl+A");
  await app.keyboard.press("Backspace");
  await app.press("theme-editor-apply");
  await app.waitFor("主题格式错误");
  await app.press("theme-editor-result-close");
  await app.press("theme-editor-focus");
  await app.keyboard.press("Ctrl+Z");
  await app.press("theme-editor-apply");
  expect(app.shows("theme-editor-result")).toBe(false);
  await app.press("back");
  await app.waitFor("theme-folder");
  expect(themes(app)).toEqual(initial);
});

test("preview window exercises the native sample controls at a narrow width", async () => {
  const app = await openEditor(900);
  await app.press("theme-editor-preview");
  await app.waitFor("theme-sample");
  await app.type("theme-sample-text", "营火");
  await app.press("theme-sample-switch");
  await app.waitFor("Switch is now off");
  await app.press("theme-sample-menu");
  await app.waitFor("Create some apples");
  await app.press("Create some apples");
  await app.press("theme-sample-alert");
  await app.waitFor("Oh my Aichan");
  await app.press("OK");
  await app.press("theme-sample-close");
  await app.waitFor("theme-bg-0");
  expect(app.shows("theme-editor-previewing")).toBe(false);
});
