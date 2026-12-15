// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, createAnimatedValue, effect, Scroll, signal, Text, View } from "nsh";
import { Dialog } from "nsh/base";
import type { AppModel } from "../app/model";
import type { Folder } from "../camp/rooms";
import type { DriveFile } from "../camp/types";
import { Button, Icon, Loading, MenuAction, Tool } from "../ui/control";
import { ManagedImage } from "../ui/ManagedImage";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { asset, colors, fill, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { widgetQuery } from "./WidgetsData";

function Folders(p: { app: AppModel; choose(id: string): void; close(): void }) {
  const path = signal<Folder[]>([]);
  const selected = signal("");
  const folders = signal<Folder[]>([]);
  const next = signal<string | undefined>();
  const failed = signal(false);
  const busy = signal(false);
  let disposed = false;
  cleanup(() => { disposed = true; });
  async function open(items: Folder[], after?: string) {
    if (busy()) return;
    busy.set(true);
    failed.set(false);
    try {
      const result = await p.app.rooms().folders(items.at(-1)?.id ?? null, after);
      if (disposed) return;
      path.set(items);
      if (!after) selected.set("");
      folders.set(after ? [...folders(), ...result.rows] : result.rows);
      next.set(result.next);
    } catch { if (!disposed) failed.set(true); }
    finally { if (!disposed) busy.set(false); }
  }
  void open([]);
  return <Dialog testID="widget-slide-folders" accessibilityLabel="选择文件夹" onCancel={p.close}
    backdropStyle={{ backgroundColor: colors().modal }}
    style={{ ...sheet(), width: 800, height: 500, maxWidth: "92%", maxHeight: "90%", margin: "auto" }}>
    <View style={[row, { height: 46, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors().divider }]}>
      <Tool icon="x" label="关闭" onPress={p.close} />
      <Text style={[type(15, colors().title, 700), { flex: 1, textAlign: "center" }]}>选择文件夹</Text>
      <Button label="完成" round primary icon="check" style={{ height: 30 }} testID="widget-slide-confirm" disabled={!selected() || busy()}
        onPress={() => p.choose(selected())} />
    </View>
    <View style={[row, { gap: 10, padding: 8 }]}>
      <Tool icon="arrow-left" label="上一级" disabled={busy() || !path().length} onPress={() => void open(path().slice(0, -1))} />
      <Text style={type()}>{path().at(-1)?.name ?? "网盘"}</Text>
    </View>
    <Scroll smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }} contentStyle={{ padding: 12, gap: 6 }}>
      <Each of={folders()} key={folder => folder.id}>{folder =>
        <View style={[row, { gap: 8 }]}>
          <MenuAction testID={"widget-slide-folder-" + folder().id} label={folder().name} icon="folder" disabled={busy()}
            active={selected() === folder().id} style={{ flex: 1 }} onPress={() => selected.set(folder().id)} />
          <If when={selected() === folder().id}><Icon name="check" color={colors().accent} /></If>
          <Tool icon="chevron-right" label="打开" testID={"widget-slide-open-" + folder().id} disabled={busy()}
            onPress={() => void open([...path(), folder()])} />
        </View>
      }</Each>
      <If when={busy()}><Loading /></If>
      <If when={!busy() && !folders().length && !failed()}><Text style={{ ...type(), textAlign: "center" }}>此文件夹为空</Text></If>
      <If when={!busy() && (next() || failed())}>
        <Button label={failed() ? "重试" : "查看更多"} onPress={() => void open(path(), next())} />
      </If>
    </Scroll>
  </Dialog>;
}

function Slides(p: { images: DriveFile[] }) {
  const active = MediaActive();
  const covered = MotionCovered();
  const previous = signal<DriveFile | undefined>();
  const incoming = signal<DriveFile | undefined>();
  const opacity = createAnimatedValue(0);
  effect(() => {
    if (!active() || mediaHidden() || covered()) return;
    const files = p.images;
    if (!files.length) return;
    const instant = reduceMotion();
    let finish: ReturnType<typeof setTimeout>;
    function change() {
      const image = files[Math.floor(Math.random() * files.length)];
      if (instant) { previous.set(image); return; }
      opacity.set(0);
      incoming.set(image);
      void opacity.timing(1, { duration: 1000, easing: "ease" });
      finish = setTimeout(() => { previous.set(image); incoming.set(undefined); }, 1000);
    }
    change();
    const interval = setInterval(change, 10000);
    return () => {
      clearInterval(interval);
      clearTimeout(finish);
      void opacity.stop();
      incoming.set(undefined);
    };
  });
  return <View style={[fill, { pointerEvents: "none" }]}>
    <If when={previous()}>{file => <ManagedImage src={asset(file().url)} accessibilityLabel={file().name}
      testID="widget-slide-current" fadeDuration={0} style={[fill, { objectFit: "cover" }]} />}</If>
    <If when={incoming()}>{file => <ManagedImage src={asset(file().url)} accessibilityLabel={file().name}
      testID="widget-slide-incoming" fadeDuration={0} style={[fill, { objectFit: "cover", opacity }]} />}</If>
  </View>;
}

export function Slideshow(p: { app: AppModel }) {
  const open = signal(false);
  const revision = signal(0);
  const id = () => p.app.widgetOptions().slideshow?.folderId ?? "";
  const images = widgetQuery(() => id() ? p.app.widgetData().slideshow(id()) : Promise.resolve([]), undefined, () => id() + ":" + revision());
  return <View style={{ flex: 1 }}>
    <View role="button" accessibilityLabel="选择文件夹" testID="mkw-slideshow" onPress={() => open.set(true)}
      focusVisibleStyle={focus()} style={{ flex: 1, cursor: "pointer" }}>
      <If when={!id() || images.value()?.length === 0}>
        <Text style={[type(14, "#888888"), { margin: 14, textAlign: "center" }]}>{id() ? "无" : "文件夹"}</Text>
      </If>
      <If when={images.value()}>{files => <Slides images={files()} />}</If>
    </View>
    <If when={images.failed()}><Button label="重试" onPress={images.retry} style={{ alignSelf: "center", marginBottom: 8 }} /></If>
    <If when={open()}><Folders app={p.app} close={() => open.set(false)} choose={folderId => {
      const options = p.app.widgetOptions();
      if (folderId === id()) revision.update(n => n + 1);
      else p.app.setWidgetOptions({ ...options, slideshow: { folderId, height: options.slideshow?.height ?? 300 } });
      open.set(false);
    }} /></If>
  </View>;
}
