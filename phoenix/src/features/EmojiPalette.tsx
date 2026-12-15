// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Clipboard, createAnimatedValue, network, Scroll, signal, Text, View, windowSize,
  type PanEvent, type ViewRef } from "nsh";
import { Dialog, Input } from "nsh/base";
import { mergePalettes, moveEmoji, newPalette, refreshPalettes, setPalette } from "../app/emojiPalette";
import { samePalettes, type Palette } from "../camp/emojiPalette";
import type { AppModel } from "../app/model";
import { Button, Icon, MenuAction, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { Emoji } from "../ui/RichText";
import { UnicodeEmoji } from "../ui/UnicodeEmoji";
import { center, colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { reduceMotion } from "../ui/preferences";
import { EmojiPopup } from "./EmojiPicker";

const paletteName = (palette: Palette) => palette.name || "(未命名)";
const cell = 40;
type Conflict = { local: Palette[]; remote: Palette[]; merged: Palette[] | null };

function editor(app: AppModel) {
  const error = signal("");
  const busy = signal(false);
  const conflict = signal<Conflict | null>(null);
  const registry = app.paletteRegistry();
  const server = new URL(app.origin()).host;
  const account = app.account()!.id;
  const settings = () => app.ui().emojiPalette;
  const rows = () => settings().palettes;
  const grids = new Map<string, ViewRef>();
  const cards = new Map<string, ViewRef>();
  let alive = true;
  cleanup(() => { alive = false; });
  const current = () => alive && app.account()?.id === account && app.paletteRegistry() === registry;
  const fail = (e: unknown) => { if (current()) error.set(e instanceof Error ? e.message : "出错了"); };
  async function perform(work: () => Promise<void>) {
    if (!current() || busy()) return;
    busy.set(true);
    error.set("");
    try { await work(); } catch (e) { fail(e); }
    finally { if (current()) busy.set(false); }
  }
  if (settings().sync && network().online) void perform(() => refreshPalettes(app));

  const resolve = (local: Palette[], remote: Palette[]) => {
    conflict.set({ local, remote, merged: mergePalettes(local, remote) });
  };
  async function save(next: Palette[], expected: Palette[] | null, enable: boolean) {
    const result = await registry.save(server, account, expected, next, enable ? app.withDialog : undefined);
    if (!current()) return;
    if (!result.saved) {
      if (result.remote) resolve(next, result.remote);
      else error.set("服务器上的设定值已更改，请重试。");
      return;
    }
    setPalette(app, { palettes: next, sync: true });
  }
  function toggleSync() {
    if (settings().sync) { setPalette(app, { sync: false }); error.set(""); return; }
    void perform(async () => {
      const remote = await registry.get(server, account);
      if (!current()) return;
      if (remote && !samePalettes(remote, rows())) resolve(rows(), remote);
      else await save(rows(), remote, true);
    });
  }
  function choose(next?: Palette[]) {
    const value = conflict();
    conflict.set(null);
    if (next && value) void perform(() => save(next, value.remote, !settings().sync));
  }
  function change(next: Palette[]) {
    if (!current() || busy() || rows() === next) return;
    if (!settings().sync) setPalette(app, { palettes: next });
    else void perform(() => save(next, rows(), false));
  }
  function edit(id: string, patch: Partial<Palette>) {
    change(rows().map(item => item.id === id ? { ...item, ...patch } : item));
  }
  function remove(id: string) {
    const others = rows().filter(item => item.id !== id);
    change(others.length ? others : [newPalette()]);
  }
  async function drop(event: PanEvent, from: string, index?: number) {
    if (event.cancelled || busy()) return;
    const x = event.origin.x + event.translation.x;
    const y = event.origin.y + event.translation.y;
    const before = rows();
    const targets = index == null ? cards : grids;
    const rects = await Promise.all(before.map(item => targets.get(item.id)?.measure()));
    if (!current() || before !== rows()) return;
    for (const [i, frame] of rects.entries()) {
      if (!frame) continue;
      const { pagePosition, bounds: { size } } = frame;
      const left = x - pagePosition.x;
      const top = y - pagePosition.y;
      if (left < 0 || left >= size.width || top < 0 || top >= size.height) continue;
      if (index == null) {
        const source = before.findIndex(item => item.id === from);
        if (source < 0 || source === i) return;
        const reordered = [...before];
        reordered.splice(i, 0, ...reordered.splice(source, 1));
        change(reordered);
      } else {
        const columns = Math.max(1, Math.floor(size.width / cell));
        const destination = Math.floor(top / cell) * columns + Math.min(columns - 1, Math.floor(left / cell));
        change(moveEmoji(before, from, index, before[i].id, destination));
      }
      return;
    }
  }
  return { app, settings, busy, error, conflict, choose, toggleSync, change, edit, remove, drop, grids, cards, fail };
}

type Editor = ReturnType<typeof editor>;

function PaletteCard(p: { editor: Editor; item: Palette; index: number }) {
  const state = p.editor;
  const id = p.item.id;
  const expanded = signal(true);
  const rename = signal(false);
  const name = signal("");
  const test = (suffix: string) => "palette-" + p.index + "-" + suffix;
  const offset = createAnimatedValue(0);
  const moving = signal(false);
  const values = () => p.item.emojis;
  const add = (code: string) => {
    if (!values().includes(code)) state.edit(id, { emojis: [...values(), code] });
  };
  function commitName() {
    rename.set(false);
    state.edit(id, { name: name() });
  }
  function copy() {
    void Clipboard.writeText(values().join(" ")).then(status => {
      if (status === "written") state.app.inform("已复制到剪贴板");
      if (status === "failed") state.error.set("复制失败");
    }, state.fail);
  }
  function paste() {
    void Clipboard.readText().then(text => {
      if (text.trim()) state.edit(id, { emojis: text.trim().split(/\s+/) });
    }, state.fail);
  }
  cleanup(() => { state.grids.delete(id); state.cards.delete(id); });
  return (
    <View ref={node => state.cards.set(id, node)} style={[sheet(), { zIndex: moving() ? 2 : 0, translate: [0, offset] }]}>
      <View role="button" testID={test("header")} accessibilityLabel={paletteName(p.item)}
        accessibilityState={{ expanded: expanded() }} onPress={() => expanded.update(x => !x)}
        pan={{ y: offset }} onPanStart={() => moving.set(true)}
        onPanEnd={event => { offset.set(0); moving.set(false); void state.drop(event, id); }}
        style={[row, fade(), { paddingHorizontal: 18, height: 54, gap: 9, cursor: "move" }]}
        hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
        <Icon name="palette" color={colors().navText} />
        <Text style={[type(14, colors().title, 600), { flex: 1, numberOfLines: 1 }]}>{paletteName(p.item)}</Text>
        <Icon name={expanded() ? "chevron-down" : "chevron-right"} size={16} />
      </View>
      <If when={expanded()}>
        <View style={{ gap: 10, paddingHorizontal: 18, paddingBottom: 16 }}>
          <View style={{ borderRadius: 6, padding: 12, backgroundColor: colors().bg }}>
            <View style={[row, { flexWrap: "wrap" }]} ref={node => state.grids.set(id, node)}>
              <Each of={values()} key="index">
                {(value, index) => {
                  const x = createAnimatedValue(0);
                  const y = createAnimatedValue(0);
                  const dragging = signal(false);
                  return (
                    <View style={{ translate: [x, y], zIndex: dragging() ? 3 : 0 }}>
                      <Popup width={144} trigger={toggle =>
                        <View role="button" testID={test("emoji-" + index())} accessibilityLabel={value()}
                          onPress={toggle} pan={{ x, y }} disabled={state.busy()} onPanStart={() => dragging.set(true)}
                          onPanEnd={event => {
                            x.set(0); y.set(0); dragging.set(false);
                            void state.drop(event, id, index());
                          }}
                          style={[center, fade(), { width: cell, height: cell, borderRadius: 6, cursor: "move" }]}
                          hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
                          <View style={{ pointerEvents: "none", maxWidth: cell, overflow: "hidden" }}>
                            <If when={value().startsWith(":")} else={<UnicodeEmoji origin={state.app.origin()} code={value()} size={18} />}>
                              <Emoji origin={state.app.origin()} name={value()} size={24} normal />
                            </If>
                          </View>
                        </View>}>
                        {close => <MenuAction label="删除" testID={test("remove-" + index())} onPress={() => {
                          const code = value();
                          close();
                          state.edit(id, { emojis: values().filter(item => item !== code) });
                        }} />}
                      </Popup>
                    </View>
                  );
                }}
              </Each>
              <EmojiPopup app={state.app} hidePinned select={add} prefix="palette-pick"
                trigger={toggle => <Tool testID={test("add")} icon="plus" label="添加" onPress={toggle} size={cell} disabled={state.busy()} />} />
            </View>
          </View>
          <Text style={type(12, colors().navText)}>拖动重新排序，单击删除，点击 + 添加。</Text>
        </View>
        <View style={[row, { gap: 8, flexWrap: "wrap", padding: 14, borderTopWidth: 1, borderTopColor: colors().divider }]}>
          <Button icon="pencil" label="重命名" testID={test("rename")} disabled={state.busy()}
            onPress={() => { name.set(p.item.name); rename.set(true); }} />
          <Button icon="copy" label="复制" testID={test("copy")} onPress={copy} />
          <Button icon="clipboard" label="粘贴" danger testID={test("paste")} disabled={state.busy()} onPress={paste} />
          <View style={{ flex: 1 }} />
          <Popup width={144} trigger={toggle => <Tool testID={test("delete")} icon="trash" label="删除" disabled={state.busy()}
            color={colors().error} onPress={toggle} />}>
            {close => <MenuAction label="删除" testID={test("delete-action")} onPress={() => { close(); state.remove(id); }} />}
          </Popup>
        </View>
      </If>
      <If when={rename()}>
        <Dialog testID="palette-rename" accessibilityLabel="重命名" onCancel={() => rename.set(false)}
          animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal }}
          style={{ ...sheet(), margin: "auto", width: 360, maxWidth: "95%", padding: 24, gap: 18 }}>
          <Text style={type(16, colors().title, 700)}>重命名</Text>
          <Input autoFocus testID="palette-name" value={name()} onChange={e => name.set(e.value)} onSubmit={commitName}
            style={{ ...type(), backgroundColor: colors().bg, height: 42, paddingHorizontal: 10, borderRadius: 8, caretColor: colors().accent }} />
          <View style={[row, center, { gap: 8 }]}>
            <Button primary round label="OK" testID="palette-name-ok" onPress={commitName} />
            <Button round label="取消" onPress={() => rename.set(false)} />
          </View>
        </Dialog>
      </If>
    </View>
  );
}

function DefaultPalette(p: { editor: Editor; role: "main" | "reaction"; label: string }) {
  const settings = p.editor.settings;
  const value = () => settings()[p.role];
  const selected = () => settings().palettes.find(item => item.id === value());
  const id = "palette-" + p.role;
  const update = (next: string | null) => setPalette(p.editor.app, { [p.role]: next });
  return <View style={{ gap: 7 }}>
    <Text style={type()}>{p.label}</Text>
    <Popup trigger={toggle => <Button testID={id} label={selected() ? paletteName(selected()!) : "(自动)"}
      icon="chevron-down" onPress={toggle} style={{ justifyContent: "flex-start" }} />}>
      {close => <Scroll scrollbar={scrollbar()} smoothWheel style={{ maxHeight: Math.min(windowSize().height / 2, 340) }}>
        <MenuAction label="(自动)" active={!value()} testID={id + "-auto"} onPress={() => { close(); update(null); }} />
        <Each of={settings().palettes} key={item => item.id}>
          {(item, index) => <MenuAction testID={id + "-" + index()} label={paletteName(item())} active={value() === item().id}
            onPress={() => { const next = item().id; close(); update(next); }} />}
        </Each>
      </Scroll>}
    </Popup>
  </View>;
}

function Sizes(p: { editor: Editor; label: string; option: "scale" | "width" | "height"; choices: string[] }) {
  return <View style={{ gap: 9 }}>
    <Text style={type()}>{p.label}</Text>
    <View style={[row, { gap: 20, flexWrap: "wrap" }]}>
      <Each of={p.choices} key={item => item}>
        {(name, index) => {
          const selected = () => p.editor.settings()[p.option] === index() + 1;
          return <View role="button" accessibilityLabel={name()} accessibilityState={{ selected: selected() }}
            testID={"palette-" + p.option + "-" + (index() + 1)} style={[row, { cursor: "pointer", paddingVertical: 4, gap: 6 }]}
            focusVisibleStyle={focus()} onPress={() => setPalette(p.editor.app, { [p.option]: index() + 1 })}>
            <Icon name={selected() ? "circle-check" : "circle"} color={selected() ? colors().accent : colors().navText} />
            <Text style={type()}>{name()}</Text>
          </View>;
        }}
      </Each>
    </View>
  </View>;
}

const styles = { auto: "自动", popup: "弹窗", drawer: "抽屉" };

export function EmojiPalette(p: { app: AppModel }) {
  const state = editor(p.app);
  const prefs = state.settings;
  return (
    <View testID="emoji-palette" style={{ gap: 18 }}>
      <View style={[row, sheet(), { gap: 18, padding: 22 }]}>
        <UnicodeEmoji origin={p.app.origin()} code="🎨" size={42} />
        <Text style={[type(), { flex: 1 }]}>可以将固定显示在表情符号选择器中的预设注册为调色板，也可以自定义表情符号选择器的显示方式。</Text>
      </View>
      <Text style={type(15, colors().title, 600)}>表情符号托盘</Text>
      <View style={{ gap: 10 }}>
        <Each of={prefs().palettes} key={item => item.id}>{(item, index) => <PaletteCard editor={state} item={item()} index={index()} />}</Each>
        <Tool label="添加" icon="plus" color={colors().onAccent} testID="palette-add" disabled={state.busy()}
          style={{ alignSelf: "center", paddingHorizontal: 28, height: 40, borderRadius: 20, backgroundColor: colors().accent }}
          onPress={() => state.change([...prefs().palettes, newPalette()])} />
      </View>
      <If when={state.error()}><Text testID="palette-error" accessibilityLiveRegion="polite" style={type(13, colors().error)}>{state.error()}</Text></If>
      <View style={[sheet(), { padding: 18 }]}>
        <Switch testID="palette-sync" label="在设备间同步表情符号托盘" enabled={prefs().sync} disabled={state.busy()} onPress={state.toggleSync} />
      </View>
      <View style={[sheet(), { padding: 18, gap: 18 }]}>
        <DefaultPalette editor={state} role="main" label="主表情符号托盘" />
        <DefaultPalette editor={state} role="reaction" label="回应时的表情符号托盘" />
      </View>
      <Text style={type(15, colors().title, 600)}>选择器显示设置</Text>
      <View style={[sheet(), { padding: 18, gap: 16 }]}>
        <Sizes editor={state} label="大小" option="scale" choices={["小", "中", "大", "大+", "大++"]} />
        <Sizes editor={state} label="列数" option="width" choices={["5", "6", "7", "8", "9"]} />
        <Sizes editor={state} label="高度" option="height" choices={["小", "中", "大", "大+"]} />
        <Text style={type()}>样式</Text>
        <Popup trigger={toggle => <Button testID="palette-style" label={styles[prefs().style]} icon="chevron-down"
          onPress={toggle} style={{ justifyContent: "flex-start" }} />}>
          {close => <Each of={["auto", "popup", "drawer"] as const} key={key => key}>{key =>
            <MenuAction testID={"palette-style-" + key()} label={styles[key()]} active={key() === prefs().style}
              onPress={() => { const style = key(); close(); setPalette(p.app, { style }); }} />}</Each>}
        </Popup>
        <View style={{ alignSelf: "flex-start" }}>
          <EmojiPopup app={p.app} composing prefix="palette-preview" select={() => {}}
            trigger={toggle => <Button testID="palette-preview" icon="eye" label="预览" onPress={toggle} />} />
        </View>
      </View>
      <If when={state.conflict()}>
        {pending => <Dialog accessibilityLabel="服务器上已存在设定值" testID="palette-conflict" onCancel={() => state.choose()}
          animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal }}
          style={{ ...sheet(), margin: "auto", padding: 24, gap: 10, width: 390, maxWidth: "95%" }}>
          <Text style={type(16, colors().title, 700)}>服务器上已存在设定值</Text>
          <Text style={type()}>即将保存设定值到服务器，但检测到服务器上已有此设置的设定值。要使用哪个设定值？</Text>
          <If when={pending().merged}>
            <Button label="合并" primary testID="palette-merge" onPress={() => state.choose(pending().merged!)} />
          </If>
          <Button label="服务器上的设定值" testID="palette-remote" onPress={() => state.choose(pending().remote)} />
          <Button label="设备上的设定值" testID="palette-local" onPress={() => state.choose(pending().local)} />
          <Button label="取消同步" testID="palette-cancel" onPress={() => state.choose()} />
        </Dialog>}
      </If>
    </View>
  );
}
