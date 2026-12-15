// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Scroll, signal, Text, View, windowSize } from "nsh";
import { reduceMotion } from "../ui/preferences";
import { Dialog, Input } from "nsh/base";
import type { AppModel } from "../app/model";
import { CampError } from "../camp/errors";
import type { DriveFile } from "../camp/types";
import type { Folder } from "../camp/rooms";
import { pickImages } from "../platform/files";
import { Confirm } from "../ui/Confirm";
import { Button, Empty, FadeIn, Icon, Loading, MenuAction, RemoteImage, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, fade, fill, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { inset } from "./Reading";

const maxFiles = 32;
const explain = (e: unknown) => e instanceof Error ? e.message : "无法加载";
type Location = { folder: Folder | null; files?: string; folders?: string };

function ChooseFiles(p: { app: AppModel; attached: DriveFile[]; close(): void; append(files: DriveFile[]): void }) {
  const api = p.app.rooms();
  const current = signal<Location>({ folder: null });
  const history: Location[] = [];
  const next = signal<Location | null>(null);
  const files = signal<DriveFile[]>([]);
  const folders = signal<Folder[]>([]);
  const picked = signal<DriveFile[]>([]);
  const busy = signal(false);
  const error = signal("");
  const selected = (id: string) => picked().some(item => item.id === id);
  const attached = (id: string) => p.attached.some(file => file.id === id);
  let disposed = false;
  cleanup(() => { disposed = true; });

  async function load(target: Location, direction: "next" | "back" | "read" = "read") {
    if (busy() || disposed) return;
    if (direction === "next") history.push(current());
    if (direction === "back") history.pop();
    busy.set(true);
    current.set(target);
    error.set("");
    const id = target.folder?.id ?? null;
    try {
      const [dirs, images] = await Promise.all([
        target.folders === "" ? undefined : api.folders(id, target.folders),
        target.files === "" ? undefined : api.files(id, target.files),
      ]);
      if (disposed) return;
      files.set(images?.rows ?? []);
      folders.set(dirs?.rows ?? []);
      next.set(dirs?.next || images?.next ?
        { folder: target.folder, folders: dirs?.next ?? "", files: images?.next ?? "" } : null);
    } catch (err) {
      if (!disposed) error.set(explain(err));
    } finally {
      if (!disposed) busy.set(false);
    }
  }
  void load(current());
  function toggle(file: DriveFile) {
    if (selected(file.id)) picked.update(items => items.filter(item => item.id !== file.id));
    else if (!attached(file.id) && picked().length + p.attached.length < maxFiles) picked.update(items => [...items, file]);
  }

  return (
    <Dialog testID="gallery-picker" accessibilityLabel="从网盘选择" onCancel={p.close}
      animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal }}
      style={{ ...sheet(), width: Math.min(windowSize().width - 48, 640), height: Math.min(windowSize().height - 56, 620),
        margin: "auto", alignSelf: "center", overflow: "hidden" }}>
      <View style={[row, { height: 56, paddingHorizontal: 12, gap: 6 }]}>
        <Tool icon="x" label="取消" testID="gallery-picker-close" onPress={p.close} />
        <If when={!busy() && history.length > 0}>
          <Tool icon="arrow-left" label="返回" testID="gallery-picker-back" onPress={() => void load(history.at(-1)!, "back")} />
        </If>
        <Text style={[type(15, colors().title, 700), { flex: 1, textAlign: "center", numberOfLines: 1 }]}>
          {current().folder?.name || "网盘"}
        </Text>
        <Tool icon="check" label="确定" color={colors().accent} testID="gallery-picker-done" disabled={!picked().length}
          onPress={() => { p.append(picked()); p.close(); }} />
      </View>
      <If when={busy()} else={
        <If when={error()} else={
          <Scroll smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }} contentStyle={{ gap: 6, padding: 12 }}>
            <Each of={folders()} key={item => item.id}>
              {folder => <MenuAction icon="folder" testID={"gallery-folder-" + folder().id} label={folder().name}
                onPress={() => void load({ folder: folder() }, "next")} />}
            </Each>
            <Each of={files()} key={item => item.id}>
              {file => (
                <View testID={"gallery-file-" + file().id} role="checkbox" accessibilityLabel={file().name}
                  accessibilityState={{ checked: selected(file().id) || attached(file().id) }}
                  disabled={attached(file().id) || (!selected(file().id) && picked().length + p.attached.length >= maxFiles)}
                  onPress={() => toggle(file())} style={[row, fade(), { gap: 12, padding: 8, borderRadius: 8, cursor: "pointer",
                    backgroundColor: selected(file().id) ? colors().tinted : "transparent" }]}
                  hoverStyle={{ backgroundColor: colors().highlight }} disabledStyle={{ opacity: 0.5 }} focusVisibleStyle={focus()}>
                  <If when={!file().isSensitive && file().thumbnailUrl} else={<Icon name={file().isSensitive ? "eye-off" : "file"} size={36} />}>
                    <RemoteImage alt={file().name} url={file().thumbnailUrl!} style={{ width: 42, height: 42, borderRadius: 6 }} />
                  </If>
                  <Text style={[type(), { flex: 1, numberOfLines: 1 }]}>{file().name}</Text>
                  <If when={selected(file().id) || attached(file().id)}><Icon name="circle-check" color={colors().accent} /></If>
                </View>
              )}
            </Each>
            <If when={!folders().length && !files().length}><Empty icon="folder" label="此文件夹为空" /></If>
            <If when={next()}><Button label="查看更多" round onPress={() => void load(next()!, "next")} /></If>
          </Scroll>
        }>
          <Empty icon="cloud-off" label={error()} action="重试" onPress={() => void load(current())} />
        </If>
      }><Loading /></If>
    </Dialog>
  );
}

export function GalleryEditor(p: { app: AppModel; postId?: string }) {
  const app = p.app;
  const api = app.discovery();
  const title = signal("");
  const description = signal("");
  const sensitive = signal(false);
  const files = signal<DriveFile[]>([]);
  const editing = !!p.postId;
  const ready = signal(!editing);
  const busy = signal(false);
  const error = signal("");
  const removing = signal(false);
  const choosing = signal(false);
  let disposed = false;
  cleanup(() => { disposed = true; });

  async function perform(action: () => Promise<void>) {
    if (busy() || disposed) return;
    busy.set(true);
    error.set("");
    try {
      await action();
    } catch (err) {
      if (!disposed) error.set(explain(err));
    } finally {
      if (!disposed) busy.set(false);
    }
  }
  function load() {
    void perform(async () => {
      const draft = await api.galleryDraft(p.postId!);
      if (disposed) return;
      if (draft.userId !== app.account()?.id) throw new CampError("ACCESS_DENIED");
      title.set(draft.title);
      description.set(draft.description ?? "");
      files.set(draft.files);
      sensitive.set(draft.isSensitive);
      ready.set(true);
    });
  }
  if (editing) load();

  function append(batch: DriveFile[]) {
    const existing = new Map(files().map(file => [file.id, file]));
    for (const file of batch) if (existing.size < maxFiles) existing.set(file.id, file);
    files.set([...existing.values()]);
  }
  async function upload() {
    const cap = app.account()?.policies?.maxFileSizeMb;
    const images = await pickImages(maxFiles - files().length, cap && cap > 0 ? cap * 1024 * 1024 : undefined);
    for (const image of images) {
      if (disposed) return;
      const file = await app.rooms().upload(null, image);
      if (!disposed) append([file]);
    }
  }
  async function save() {
    const id = await app.withDialog(api.saveGallery({ title: title(), description: description() || null,
      fileIds: files().map(file => file.id), isSensitive: sensitive() }, p.postId));
    if (!disposed) app.openPage("/gallery/" + encodeURIComponent(id));
  }
  async function remove() {
    removing.set(false);
    await app.withDialog(api.deleteGallery(p.postId!));
    if (!disposed) app.openPage("/gallery");
  }
  return (
    <View style={{ flex: 1 }}>
      <If when={ready()} else={
        <If when={busy()} else={<Empty icon="cloud-off" label={error()} action="重试" onPress={load} />}><Loading /></If>
      }>
        <Scroll testID="gallery-editor" smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }}
          contentStyle={{ paddingHorizontal: inset(), paddingVertical: 24, gap: 14 }}>
          <View style={{ gap: 5 }}>
            <Text style={type(13)}>标题</Text>
            <Input testID="gallery-title" accessibilityLabel="标题" value={title()} readonly={busy()} onChange={e => title.set(e.value)}
              style={{ ...type(15), height: 44, backgroundColor: colors().panel, borderRadius: 8, paddingHorizontal: 12 }} />
          </View>
          <View style={{ gap: 5 }}>
            <Text style={type(13)}>描述</Text>
            <Input testID="gallery-description" accessibilityLabel="描述" multiline maxLength={500} value={description()}
              readonly={busy()} onChange={e => description.set(e.value)}
              style={{ ...type(14), height: 104, backgroundColor: colors().panel, borderRadius: 8, padding: 12 }} />
          </View>
          <Each of={files()} key={file => file.id}>
            {file => (
              <FadeIn style={{ ...sheet(), ...center, overflow: "hidden", height: 200 }}>
                <If when={file().isSensitive || sensitive()} else={
                  <If when={file().thumbnailUrl || file().type.startsWith("image/")} else={<Icon name="file" size={32} />}>
                    <RemoteImage alt={file().name} mode="contain" url={file().thumbnailUrl || file().url} style={fill} />
                  </If>
                }>
                  <Icon name="eye-off" size={28} />
                  <Text style={type(13)}>敏感内容</Text>
                </If>
                <View style={[row, { ...fill, bottom: undefined, top: 8, left: 8, right: 8, gap: 8 }]}>
                  <Text style={[type(13), { backgroundColor: colors().panel, padding: 8, borderRadius: 8,
                    numberOfLines: 1, flexShrink: 1 }]}>{file().name}</Text>
                  <View style={{ flex: 1 }} />
                  <Tool icon="x" testID={"gallery-remove-" + file().id} disabled={busy()} label="删除" style={{ backgroundColor: colors().panel }}
                    onPress={() => files.update(items => items.filter(current => current.id !== file().id))} />
                </View>
              </FadeIn>
            )}
          </Each>
          <Popup trigger={toggle => <Button primary icon="plus" testID="gallery-attach" label="添加附件" disabled={busy() || files().length >= maxFiles}
            onPress={toggle} style={{ alignSelf: "flex-start" }} />}>
            {close => (
              <View>
                <MenuAction icon="upload" testID="gallery-upload" label="上传" onPress={() => { close(); void perform(upload); }} />
                <MenuAction icon="cloud" testID="gallery-drive" label="从网盘选择" onPress={() => { close(); choosing.set(true); }} />
              </View>
            )}
          </Popup>
          <Switch label="标记为敏感内容" enabled={sensitive()} testID="gallery-sensitive" disabled={busy()}
            onPress={() => sensitive.update(value => !value)} />
          <If when={error()}><Text accessibilityLiveRegion="polite" style={type(13, colors().error)}>{error()}</Text></If>
          <View style={[row, { gap: 10 }]}>
            <Button testID="gallery-save" primary icon="device-floppy" label={editing ? "保存" : "发布"} busy={busy()}
              disabled={!title().trim() || !files().length} onPress={() => void perform(save)} />
            <If when={editing}>
              <Button testID="gallery-delete" danger icon="trash" label="删除" disabled={busy()} onPress={() => removing.set(true)} />
            </If>
          </View>
        </Scroll>
      </If>
      <If when={choosing()}><ChooseFiles app={app} attached={files()} append={append} close={() => choosing.set(false)} /></If>
      <If when={removing()}>
        <Confirm id="gallery-delete" label="删除" description="确定删除?" cancel={() => removing.set(false)} confirm={() => void perform(remove)}>
          <Text style={type()}>确定删除?</Text>
        </Confirm>
      </If>
    </View>
  );
}
