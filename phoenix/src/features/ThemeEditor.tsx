// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Scroll, signal, Text, View, windowSize } from "nsh";
import { Dialog, Editor, Input, type EditorRef } from "nsh/base";
import type { AppModel } from "../app/model";
import {
  accents, backgrounds, changeAccent, changeBackground, changeForeground, editorCode, foregrounds,
  namedTheme, newEditorTheme, readEditorTheme,
} from "../app/themeEditor";
import { installTheme, selectTheme, themeColors, themePreview, type Theme } from "../app/themes";
import { Button, Icon, MenuAction, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { blurEffect, reduceMotion } from "../ui/preferences";
import { RichText } from "../ui/RichText";
import { center, colors, contentWidth, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { Entry, Folder } from "./AccountSettingsControls";
import { DrivePicker } from "./ComposerDialogs";

const createPanel = () => signal<"preview" | "name" | null>(null);
const panels = new WeakMap<AppModel, ReturnType<typeof createPanel>>();
function panelFor(app: AppModel) {
  let panel = panels.get(app);
  if (!panel) { panel = createPanel(); panels.set(app, panel); }
  return panel;
}

export function ThemeEditorActions(p: { app: AppModel }) {
  return <View style={[row, { gap: 4 }]}>
    <Button testID="theme-editor-preview" flat icon="eye" label="预览" onPress={() => panelFor(p.app).set("preview")}
      style={{ height: 36, paddingHorizontal: 10 }} />
    <Button testID="theme-editor-save" flat icon="check" label="另存为" onPress={() => panelFor(p.app).set("name")}
      style={{ height: 36, paddingHorizontal: 10 }} />
  </View>;
}

function Swatch(p: {
  id: string; active: boolean; color: string; label: string; shape?: "circle" | "text"; pick(): void;
}) {
  const over = signal(false);
  return <View role="radio" testID={p.id} accessibilityLabel={p.label} accessibilityState={{ checked: p.active }}
    onPress={p.pick} onMouseEnter={() => over.set(true)} onMouseLeave={() => over.set(false)} focusVisibleStyle={focus()}
    style={[center, { width: 64, height: 64, borderRadius: p.shape === "circle" ? 32 : 8, cursor: "pointer",
      borderWidth: 2, borderColor: p.active ? colors().divider : "transparent" }]}>
    <View style={[center, { width: 42, height: 42, borderRadius: p.shape === "circle" ? 21 : 4,
      backgroundColor: p.shape === "text" ? colors().panel : p.color, boxShadow: "0 2px 4px rgba(0,0,0,0.3)",
      scale: over() ? 1.1 : 1, transitionProperty: "transform", transitionDuration: reduceMotion() ? 0 : 150,
      transitionTimingFunction: "ease" }]}>
      <If when={p.shape === "text"}><Text style={type(16, p.color)}>A</Text></If>
    </View>
  </View>;
}

const colorRow = { ...row, justifyContent: "center" as const, flexWrap: "wrap" as const };
const animation = () => reduceMotion() ? "none" as const : "fade" as const;
const backdrop = () => ({ backgroundColor: colors().modal, backdropFilter: blurEffect(4) });

function Sample(p: { app: AppModel; close(): void }) {
  const text = signal("");
  const flag = signal(true);
  const nested = signal<"alert" | "form" | "drive" | null>(null);
  const close = () => nested.set(null);
  const foo = signal(true), bar = signal("300"), baz = signal("Misskey makes you happy.");
  const url = p.app.origin();
  const sample = "Hello world! This is an @example mention. BTW you are @" + (p.app.account()?.username ?? "guest") +
    ".\nAlso, here is " + url + " and [example link](" + url + "). for more details, see https://example.com." +
    "\nAs you know #misskey is open-source software.";
  return <Dialog testID="theme-sample" accessibilityLabel="预览" animation={animation()} onCancel={p.close}
    backdropStyle={backdrop()} style={{ ...sheet(), maxWidth: "96%", width: 630, maxHeight: "95%", margin: "auto" }}>
    <View style={[row, { height: 50, paddingHorizontal: 12, borderBottomColor: colors().divider, borderBottomWidth: 1 }]}>
      <Icon name="eye" /><Text style={[type(15, colors().title, 700), { flex: 1, marginLeft: 8 }]}>预览</Text>
      <Tool testID="theme-sample-close" label="关闭" icon="x" onPress={p.close} />
    </View>
    <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: windowSize().height * 0.9 - 50 }}>
      <View style={{ padding: 16, gap: 12 }}>
        <Text style={type(13)}>Text</Text>
        <Entry id="theme-sample-text" label="Text" value={text()} set={v => text.set(v)} />
        <Switch testID="theme-sample-switch" label={"Switch is now " + (flag() ? "on" : "off")}
          enabled={flag()} onPress={() => flag.update(v => !v)} />
        <View style={[row, { gap: 8 }]}>
          <Button label="This is" onPress={() => {}} />
          <Button primary label="the button" onPress={() => {}} />
        </View>
        <View style={{ pointerEvents: "none", paddingVertical: 8 }}>
          <RichText text={sample} origin={url} open={() => {}} />
        </View>
        <View style={[row, { flexWrap: "wrap", gap: 8 }]}>
          <Popup trigger={toggle => <Button primary label="Open menu" testID="theme-sample-menu" onPress={toggle} />}>
            {hide => <View>
              <Text style={[type(12, colors().navText), { padding: 10 }]}>Fruits</Text>
              <MenuAction label="Create some apples" onPress={hide} />
              <MenuAction label="Read some oranges" onPress={hide} />
              <MenuAction label="Update some melons" onPress={hide} />
              <MenuAction label="Delete some bananas" danger onPress={hide} />
            </View>}
          </Popup>
          <Button primary label="Open dialog" testID="theme-sample-alert" onPress={() => nested.set("alert")} />
          <Button primary label="Open form" testID="theme-sample-form" onPress={() => {
            foo.set(true); bar.set("300"); baz.set("Misskey makes you happy."); nested.set("form");
          }} />
          <Button primary label="Open drive" testID="theme-sample-drive" onPress={() => nested.set("drive")} />
        </View>
      </View>
    </Scroll>
    <If when={nested() === "drive"}><DrivePicker app={p.app} single={close} close={close} /></If>
    <If when={nested() === "alert"}>
      <Dialog accessibilityLabel="Oh my Aichan" animation={animation()} backdropStyle={backdrop()} onCancel={close}
        style={{ ...sheet(), ...center, width: 350, maxWidth: "95%", margin: "auto", padding: 28, gap: 14 }}>
        <Icon name="alert-triangle" size={44} color={colors().warn} />
        <Text style={type(16, colors().title, 700)}>Oh my Aichan</Text>
        <Text style={[type(), { textAlign: "center" }]}>Lorem ipsum dolor sit amet, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</Text>
        <Button primary round label="OK" onPress={close} />
      </Dialog>
    </If>
    <If when={nested() === "form"}>
      <Dialog accessibilityLabel="Example form" animation={animation()} backdropStyle={backdrop()} onCancel={close}
        style={{ ...sheet(), width: 450, maxWidth: "95%", margin: "auto", padding: 20, gap: 12 }}>
        <View style={row}>
          <Tool icon="x" label="取消" onPress={close} />
          <Text style={[type(16, colors().title, 700), { flex: 1, textAlign: "center" }]}>Example form</Text>
          <Tool icon="check" label="OK" onPress={close} disabled={!bar().trim() || !Number.isFinite(Number(bar()))} />
        </View>
        <Switch label="This is a boolean property" enabled={foo()} onPress={() => foo.update(v => !v)} />
        <Text style={type(13)}>This is a number property</Text>
        <Entry id="theme-form-number" label="This is a number property" value={bar()} set={v => bar.set(v)} />
        <Text style={type(13)}>This is a string property</Text>
        <Entry id="theme-form-string" label="This is a string property" value={baz()} set={v => baz.set(v)} />
      </Dialog>
    </If>
  </Dialog>;
}

export function ThemeEditor(p: { app: AppModel }) {
  const app = p.app;
  const panel = panelFor(app);
  const theme = signal(newEditorTheme(app.account()!.username, app.origin()));
  const description = signal("");
  const code = signal(editorCode(theme()));
  const name = signal("");
  const result = signal<{ text: string; success: boolean } | null>(null);
  const clear = () => { if (themePreview() === theme()) themePreview.set(undefined); };
  const close = () => { name.set(""); panel.set(null); };
  cleanup(() => { clear(); panels.delete(app); });
  let editor: EditorRef | undefined;
  const invalid = () => result.set({ text: "主题格式错误", success: false });
  function preview(next: Theme) {
    try { themeColors(next); } catch { invalid(); return; }
    theme.set(next);
    code.set(editorCode(next));
    themePreview.set(next);
  }
  function apply() {
    const next = readEditorTheme(code());
    if (!next) { invalid(); return; }
    preview(next);
  }
  function save() {
    if (!name().trim()) return;
    const next = namedTheme(theme(), name(), description());
    try {
      const themes = installTheme(app.ui().themes, next);
      app.setUi({ themes: selectTheme(themes, next) });
      clear();
      theme.set(next);
      code.set(editorCode(next));
      close();
      result.set({ text: next.name + " 已安装", success: true });
    } catch (e) {
      close();
      result.set({ text: e instanceof Error ? e.message : "主题格式错误", success: false });
    }
  }
  return <View style={{ flex: 1, flexDirection: "column" }}>
    <If when={themePreview() === theme()}>
      <View testID="theme-editor-previewing" style={[row, { gap: 8, backgroundColor: colors().accent, paddingHorizontal: 10, minHeight: 26 }]}>
        <Icon name="info-circle" color={colors().onAccent} size={15} />
        <Text style={[type(12.75, colors().onAccent, 700), { flex: 1 }]}>正在预览主题</Text>
        <Button label="还原" flat testID="theme-editor-restore" onPress={clear}
          style={{ height: 30, paddingHorizontal: 4 }} textStyle={type(12.75, colors().onAccent)} />
        <Text style={type(12.75, colors().onAccent)}>|</Text>
        <Button label="设置" flat onPress={() => app.openPage("/settings/theme")}
          style={{ height: 30, paddingHorizontal: 4 }} textStyle={type(12.75, colors().onAccent)} />
      </View>
    </If>
    <Scroll testID="theme-editor-page" style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel>
      <View style={{ alignSelf: "center", width: Math.min(800, contentWidth() - 32), maxWidth: "95%", paddingVertical: 24, gap: 18 }}>
        <Folder id="theme-editor-backgrounds" label="背景" open>{() => <View>
          <Each of={[0, 8]} key={start => start}>{start => <View style={colorRow}>
            <Each of={backgrounds.slice(start(), start() + 8)} key={item => item[0]}>{(item, index) =>
              <Swatch id={"theme-bg-" + (start() + index())} label={"背景 " + item()[0]} color={item()[1]}
                active={theme().props.bg === item()[0]} pick={() => preview(changeBackground(theme(), start() + index()))} />}
            </Each>
          </View>}</Each>
        </View>}</Folder>
        <Folder id="theme-editor-accents" label="强调色" open>{() => <View style={colorRow}>
          <Each of={accents} key={value => value}>{(value, index) =>
            <Swatch id={"theme-accent-" + index()} label={"强调色 " + value()} color={value()} shape="circle"
              active={theme().props.accent === value()} pick={() => preview(changeAccent(theme(), index()))} />}
          </Each>
        </View>}</Folder>
        <Folder id="theme-editor-foregrounds" label="文本" open>{() => <View style={colorRow}>
          <Each of={foregrounds} key={item => item.light}>{(item, index) =>
            <Swatch id={"theme-fg-" + index()} label={"文本 " + item()[theme().base]} shape="text"
              color={item().preview ?? item()[theme().base]} active={theme().props.fg === item().light || theme().props.fg === item().dark}
              pick={() => preview(changeForeground(theme(), index()))} />}
          </Each>
        </View>}</Folder>
        <Folder id="theme-editor-code" icon="code" label="编辑代码">{() => <View style={{ gap: 12 }}>
          <View role="button" accessibilityLabel="主题代码" testID="theme-editor-focus"
            onPress={() => editor?.focus()} style={{ cursor: "text" }}><Text style={type(13)}>主题代码</Text></View>
          <Editor ref={node => { editor = node; }} testID="theme-editor-input" accessibilityLabel="主题代码"
            value={code()} onChange={e => code.set(e.value)} language="json5" hardTabs lineNumbers={false} folding={false}
            autoClose={false} softWrap={false} indentGuides={false} activeLine={false} scrollBeyondLastLine={false}
            style={{ height: 330, backgroundColor: colors().bg, borderRadius: 7, borderWidth: 1,
              borderColor: colors().border, overflow: "hidden" }}
            styles={{ content: { padding: 12, color: colors().fg, backgroundColor: colors().bg } }} />
          <Button testID="theme-editor-apply" label="应用" primary onPress={apply} style={{ alignSelf: "flex-start" }} />
        </View>}</Folder>
        <Folder id="theme-editor-description" label="添加描述">{() => <View style={{ gap: 6 }}>
          <Text style={type(13)}>描述</Text>
          <Entry id="theme-editor-desc" multiline label="描述" value={description()} set={v => description.set(v)} />
        </View>}</Folder>
      </View>
    </Scroll>
    <If when={panel() === "preview"}><Sample app={app} close={close} /></If>
    <If when={panel() === "name"}>
      <Dialog testID="theme-editor-name-dialog" accessibilityLabel="名称" onCancel={close} animation={animation()} backdropStyle={backdrop()}
        style={{ ...sheet(), margin: "auto", width: 360, maxWidth: "95%", padding: 24, gap: 18 }}>
        <Text style={[type(16, colors().title, 700), { textAlign: "center" }]}>名称</Text>
        <Input autoFocus testID="theme-editor-name" accessibilityLabel="名称" value={name()}
          onChange={e => name.set(e.value)} onSubmit={save} style={{ ...type(), backgroundColor: colors().bg, height: 42,
            paddingHorizontal: 10, borderRadius: 8, caretColor: colors().accent }} />
        <View style={[row, center, { gap: 8 }]}>
          <Button primary round label="OK" testID="theme-editor-ok" onPress={save} disabled={!name().trim()} />
          <Button round label="取消" testID="theme-editor-cancel" onPress={close} />
        </View>
      </Dialog>
    </If>
    <If when={result()}>{info =>
      <Dialog role="alertdialog" accessibilityLabel={info().text} testID="theme-editor-result" animation={animation()}
        onCancel={() => result.set(null)} backdropStyle={backdrop()}
        style={{ ...sheet(), ...center, margin: "auto", width: 350, maxWidth: "90%", padding: 28, gap: 15 }}>
        <Icon name={info().success ? "circle-check" : "alert-circle"} size={44} color={info().success ? colors().success : colors().error} />
        <Text style={[type(14), { textAlign: "center" }]}>{info().text}</Text>
        <Button label="OK" testID="theme-editor-result-close" primary round onPress={() => result.set(null)} style={{ minWidth: 92 }} />
      </Dialog>}
    </If>
  </View>;
}
