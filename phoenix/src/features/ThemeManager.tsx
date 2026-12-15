// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, computed, Scroll, signal, Text, View, windowSize } from "nsh";
import { Dialog, Input } from "nsh/base";
import type { AppModel } from "../app/model";
import { builtins, installTheme, parseTheme, themePreview, uninstallTheme, type Theme } from "../app/themes";
import { Button, Icon, MenuAction } from "../ui/control";
import { Popup } from "../ui/Popup";
import { blurEffect, reduceMotion } from "../ui/preferences";
import { center, colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { copyTheme } from "./ThemeGallery";

const codeStyle = () => ({ ...type(13), height: 330, lineHeight: 20, borderRadius: 7, padding: 12,
  borderWidth: 1, borderColor: colors().border, backgroundColor: colors().bg, caretColor: colors().accent });

export function ThemeInstall(p: { app: AppModel }) {
  const app = p.app;
  const code = signal("");
  const result = signal<{ success: boolean; text: string }>();
  const clear = () => themePreview.set(undefined);
  cleanup(clear);
  function handle(preview: boolean) {
    const theme = parseTheme(code());
    if (!theme) { result.set({ success: false, text: "主题格式错误" }); return; }
    if (preview) { themePreview.set(theme); return; }
    try {
      app.setUi({ themes: installTheme(app.ui().themes, theme) });
      clear();
      code.set("");
      result.set({ success: true, text: theme.name + " 已安装" });
    } catch {
      result.set({ success: false, text: "此主题已经安装" });
    }
  }
  function done() {
    const installed = result()?.success;
    result.set(undefined);
    if (installed) app.openPage("/settings/theme");
  }
  return (
    <View style={{ gap: 16 }}>
      <If when={themePreview()}>
        <View testID="theme-previewing" style={[row, { gap: 8, backgroundColor: colors().accent, paddingHorizontal: 10, minHeight: 26 }]}>
          <Icon name="info-circle" color={colors().onAccent} size={15} />
          <Text style={[type(12.75, colors().onAccent), { flex: 1 }]}>正在预览主题</Text>
          <Button label="还原" flat testID="theme-restore" onPress={clear}
            style={{ height: 30, paddingHorizontal: 4 }} textStyle={type(12.75, colors().onAccent)} />
          <Text style={type(12.75, colors().onAccent)}>|</Text>
          <Button label="设置" flat onPress={() => app.openPage("/settings/theme")}
            style={{ height: 30, paddingHorizontal: 4 }} textStyle={type(12.75, colors().onAccent)} />
        </View>
      </If>
      <View style={[sheet(), { padding: 16, gap: 8 }]}>
        <Text style={type(14, colors().title, 600)}>主题代码</Text>
        <Input testID="theme-code" multiline submitBehavior="newline" accessibilityLabel="主题代码"
          value={code()} onChange={e => code.set(e.value)} style={codeStyle()} />
      </View>
      <View style={[row, { gap: 10 }]}>
        <Button label="预览" icon="eye" testID="theme-preview" disabled={!code().trim()} onPress={() => handle(true)} />
        <Button label="安装" icon="check" primary testID="theme-save" disabled={!code().trim()} onPress={() => handle(false)} />
      </View>
      <If when={result()}>{info => (
        <Dialog role="alertdialog" accessibilityLabel={info().text} testID="theme-result" onCancel={done}
          animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }}
          style={{ ...sheet(), ...center, margin: "auto", width: 350, maxWidth: "90%", padding: 28, gap: 15 }}>
          <Icon name={info().success ? "circle-check" : "alert-circle"} size={44} color={info().success ? colors().success : colors().error} />
          <Text style={[type(14), { textAlign: "center" }]}>{info().text}</Text>
          <Button label="OK" testID="theme-result-close" primary round onPress={done} style={{ minWidth: 92 }} />
        </Dialog>
      )}</If>
    </View>
  );
}

function MenuGroup(p: { title: string; themes: Theme[]; selected?: Theme; pick(theme: Theme): void }) {
  return (
    <If when={p.themes.length}>
      <Text style={[type(12, colors().navText), { padding: 10 }]}>{p.title}</Text>
      <Each of={p.themes} key={theme => theme.id}>{theme =>
        <MenuAction testID={"manage-theme-" + theme().id} label={theme().name} active={p.selected === theme()} onPress={() => p.pick(theme())} />
      }</Each>
    </If>
  );
}

export function ThemeManage(p: { app: AppModel }) {
  const app = p.app;
  const selected = signal<Theme>();
  const installed = () => app.ui().themes.installed;
  const code = computed(() => JSON.stringify(selected(), null, "\t"));
  function remove(theme: Theme) {
    app.setUi({ themes: uninstallTheme(app.ui().themes, theme) });
    selected.set(undefined);
    void app.withDialog(Promise.resolve());
  }
  return (
    <View style={[sheet(), { padding: 16, gap: 12 }]}>
      <Text style={type(13, colors().navText)}>主题</Text>
      <Popup width={Math.min(340, windowSize().width - 40)} trigger={toggle => (
        <View role="combobox" accessibilityLabel={"主题 " + (selected()?.name ?? "")} testID="theme-options"
          onPress={toggle} style={[row, fade(), { height: 42, borderRadius: 7, borderWidth: 1, borderColor: colors().border,
            paddingHorizontal: 12, cursor: "pointer" }]} hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
          <Text style={[type(), { flex: 1, numberOfLines: 1 }]}>{selected()?.name ?? ""}</Text>
          <Icon name="chevron-down" size={17} />
        </View>
      )}>
        {close => {
          function pick(theme: Theme) { selected.set(theme); close(); }
          return (
            <Scroll scrollbar={scrollbar()} style={{ maxHeight: Math.min(430, windowSize().height - 145) }}>
              <MenuGroup title="已安装的主题" themes={installed()} selected={selected()} pick={pick} />
              <MenuGroup title="标准主题" themes={builtins} selected={selected()} pick={pick} />
            </Scroll>
          );
        }}
      </Popup>
      <If when={selected()}>{theme => (
        <View style={{ gap: 9 }}>
          <Text style={type(13, colors().navText)}>作者</Text>
          <Input readonly value={theme().author ?? ""} testID="theme-author" accessibilityLabel="作者" style={{ ...codeStyle(), height: 42 }} />
          <If when={theme().desc}>
            <Text style={type(13, colors().navText)}>描述</Text>
            <Input readonly multiline value={theme().desc!} accessibilityLabel="描述" style={{ ...codeStyle(), height: 86 }} />
          </If>
          <Text style={type(13, colors().navText)}>主题代码</Text>
          <Input readonly multiline testID="theme-source" value={code()} accessibilityLabel="主题代码" style={codeStyle()} />
          <Button label="复制" flat style={{ alignSelf: "flex-start" }} textStyle={{ color: colors().accent }}
            testID="theme-copy" onPress={() => copyTheme(app, theme())} />
          <If when={installed().includes(theme())}>
            <Button label="卸载" icon="trash" danger testID="theme-remove" style={{ alignSelf: "flex-start" }} onPress={() => remove(theme())} />
          </If>
        </View>
      )}</If>
    </View>
  );
}
