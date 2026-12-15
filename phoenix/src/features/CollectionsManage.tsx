// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, createAnimatedValue, keymap, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import type { AppModel } from "../app/model";
import type { Channel } from "../camp/collections";
import type { DriveFile } from "../camp/types";
import { pickImages } from "../platform/files";
import { Button, FadeIn, Icon, MenuAction, RemoteImage, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { colors, fade, row, type } from "../ui/theme";
import { DrivePicker, Panel } from "./ComposerDialogs";

export function DialogField(p: {
  title: string; id: string; close(): void; accept(value: string): void;
}) {
  const value = signal("");
  let composing = false;
  const submit = () => {
    const text = value().trim();
    if (!text || composing) return;
    p.close();
    p.accept(text);
  };
  cleanup(keymap.bind("escape", p.close, { when: "always" }));
  return (
    <Panel title={p.title} width={400} testID={p.id + "-ok"} close={p.close} confirm={submit} disabled={!value().trim()}>
      <View style={{ padding: 18 }}>
        <Input autoFocus accessibilityLabel={p.title} testID={p.id} value={value()} onChange={e => value.set(e.value)}
          onCompositionChange={e => { composing = e.composing; }} onSubmit={submit}
          style={{ ...type(), borderRadius: 8, backgroundColor: colors().bg, paddingHorizontal: 12, height: 40, caretColor: colors().accent }} />
      </View>
    </Panel>
  );
}

export function channelFields(initial?: Channel) {
  const color = signal(initial?.color ?? "#000");
  let originalBanner = initial?.bannerId ?? null;
  const banner = signal<{ id: string; url: string } | null>(initial?.bannerId
    ? { id: initial.bannerId, url: initial.bannerUrl ?? "" } : null);
  const pins = signal(initial?.pinnedNoteIds ?? initial?.pinnedNotes?.map(note => note.id) ?? []);
  const valid = () => /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color());
  function payload() {
    const id = banner()?.id ?? null;
    // Moderators may edit another user's channel without owning its banner file.
    return { ...(!initial || id !== originalBanner ? { bannerId: id } : {}), color: color(),
      ...(initial ? { pinnedNoteIds: pins() } : {}) };
  }
  function saved(channel: Channel) {
    if ("bannerId" in channel) {
      originalBanner = channel.bannerId ?? null;
      banner.set(originalBanner ? { id: originalBanner, url: channel.bannerUrl ?? "" } : null);
    }
  }
  return { color, banner, pins, valid, payload, saved };
}

export function ChannelDesign(p: {
  app: AppModel; state: ReturnType<typeof channelFields>; editing: boolean; busy: boolean;
  run<T>(work: () => Promise<T>, done: (result: T) => void): Promise<void>;
}) {
  const { color, pins, banner } = p.state;
  const picker = signal(false);
  const adding = signal(false);
  const dragging = signal("");
  const offset = createAnimatedValue(0);
  let disposed = false;
  cleanup(() => { disposed = true; });
  const use = (file: DriveFile) => banner.set({ id: file.id, url: file.url });
  async function upload() {
    const cap = p.app.account()?.policies?.maxFileSizeMb;
    const [image] = await pickImages(1, cap && cap > 0 ? cap * 1024 * 1024 : undefined);
    if (!image || disposed) return;
    return p.app.rooms().upload(null, image);
  }
  function add(value: string) {
    const noteId = value.split(/[?#]/)[0].replace(/\/+$/, "").split("/").at(-1)!;
    if (!noteId) return;
    void p.run(() => p.app.withDialog(p.app.collections().note(noteId)), note =>
      pins.update(ids => [note.id, ...ids.filter(id => id !== note.id)]));
  }
  function move(id: string, steps: number) {
    const items = pins().slice();
    const index = items.indexOf(id);
    if (index === -1 || !steps) return;
    items.splice(index, 1);
    items.splice(Math.max(0, Math.min(items.length, index + steps)), 0, id);
    pins.set(items);
  }
  return (
    <View style={{ gap: 12 }}>
      <Text style={type(14, colors().title, 700)}>颜色</Text>
      <View style={[row, { gap: 10 }]}>
        <View style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: p.state.valid() ? color() : colors().bg,
          borderWidth: 1, borderColor: colors().divider }} />
        <Input accessibilityLabel="颜色" testID="channel-color" value={color()} onChange={e => color.set(e.value)}
          style={{ ...type(), width: 140, height: 40, paddingHorizontal: 10, backgroundColor: colors().bg,
            borderRadius: 8, caretColor: colors().accent, borderWidth: 1, borderColor: p.state.valid() ? colors().divider : colors().error }} />
      </View>
      <If when={banner()} else={
        <Popup trigger={open => <Button label="设置横幅" icon="plus" disabled={p.busy} testID="channel-banner" onPress={open} />}>
          {close => <View>
            <MenuAction icon="upload" label="上传" testID="channel-upload" onPress={() => {
              close();
              void p.run(upload, file => { if (file) use(file); });
            }} />
            <MenuAction icon="cloud" label="从网盘选择" testID="channel-drive" onPress={() => { close(); picker.set(true); }} />
          </View>}
        </Popup>
      }>
        <FadeIn style={{ gap: 8 }}>
          <If when={banner()?.url}><RemoteImage url={banner()!.url} alt="横幅" style={{ height: 160, borderRadius: 8 }} /></If>
          <Button label="删除横幅" icon="trash" testID="channel-no-banner" onPress={() => banner.set(null)} />
        </FadeIn>
      </If>
      <If when={picker()}>
        <BannerPicker app={p.app} choose={use} close={() => picker.set(false)} />
      </If>
      <If when={p.editing}>
        <View style={[row, { justifyContent: "space-between" }]}>
          <Text style={type(14, colors().title, 700)}>置顶帖子</Text>
          <Button round primary icon="plus" label="添加" testID="channel-add-pin" disabled={p.busy || pins().length >= 50}
            onPress={() => adding.set(true)} />
        </View>
        <If when={adding()}>
          <DialogField title="帖子 ID 或 URL" id="channel-note" close={() => adding.set(false)} accept={add} />
        </If>
        <View style={{ gap: 6 }}>
          <Each of={pins()} key={id => id}>{(item, index) => (
            <View style={[row, fade(), { paddingHorizontal: 10, height: 42, borderRadius: 8, backgroundColor: colors().bg,
              gap: 8, translate: [0, dragging() === item() ? offset : 0], zIndex: dragging() === item() ? 1 : 0 }]}>
              <View accessibilityLabel="拖动排序" testID={"channel-drag-" + item()} style={{ cursor: "grab", padding: 6 }}
                onPanStart={() => dragging.set(item())} pan={{ y: offset }}
                onPanEnd={e => {
                  dragging.set("");
                  offset.set(0);
                  if (!e.cancelled) move(item(), Math.round(e.translation.y / 48));
                }}>
                <Icon name="grip-vertical" size={17} />
              </View>
              <View role="button" onPress={() => p.app.showDetail(item())} style={{ flex: 1, cursor: "pointer" }}>
                <Text style={type(14, colors().accent)}>{item()}</Text>
              </View>
              <Tool label="上移" icon="arrow-up" size={28} testID={"channel-up-" + item()} disabled={!index()}
                onPress={() => move(item(), -1)} />
              <Tool label="下移" icon="arrow-down" size={28} testID={"channel-down-" + item()} disabled={index() === pins().length - 1}
                onPress={() => move(item(), 1)} />
              <Tool label="删除" icon="x" size={28} testID={"channel-remove-" + item()}
                onPress={() => pins.update(ids => ids.filter(id => id !== item()))} />
            </View>
          )}</Each>
        </View>
      </If>
    </View>
  );
}

function BannerPicker(p: { app: AppModel; choose(file: DriveFile): void; close(): void }) {
  cleanup(keymap.bind("escape", p.close, { when: "always" }));
  return <DrivePicker app={p.app} close={p.close} single={p.choose} />;
}
