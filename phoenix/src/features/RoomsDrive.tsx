// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Clipboard, Scroll, signal, Text, View, type JSX } from "nsh";
import { Dialog, Input } from "nsh/base";
import { CampError } from "../camp/errors";
import { folderPath, type DriveInfo, type Folder } from "../camp/rooms";
import type { DriveFile, Note } from "../camp/types";
import { Confirm } from "../ui/Confirm";
import { Button, Empty, Icon, Loading, MenuAction, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";
import { FileTile } from "./Media";
import { NoteCard } from "./NoteCard";
import type { DriveAction, Scope } from "./Rooms";

type Actions = { s: Scope; file: DriveFile; edit(action: DriveAction): void; changed(): void; detail?: boolean };

function tools(p: Actions) {
  const remove = signal(false);
  const caption = signal<string | null>(null);
  const composing = signal(false);
  const pending = signal(false);
  const fileId = () => p.file.id;
  async function apply(action: "delete" | "sensitive" | "caption") {
    if (!p.s.current() || pending()) return;
    pending.set(true);
    const id = fileId();
    const comment = caption();
    remove.set(false);
    caption.set(null);
    try {
      const call = action === "delete" ? p.s.api.deleteFile(id) : p.s.api.editFile(id,
        action === "sensitive" ? { isSensitive: !p.file.isSensitive } : { comment: comment || null });
      if (p.detail || action === "delete") await p.s.app.withDialog<unknown>(call);
      else await call;
      if (!p.s.owns()) return;
      if (p.detail && action === "delete") p.s.app.openPage("/my/drive");
      else p.changed();
    } catch (error) {
      if (p.s.current()) p.s.app.inform(error instanceof CampError ? error.message : "出错了");
    } finally { if (p.s.owns()) pending.set(false); }
  }
  const post = () => {
    if (!p.s.current() || p.s.app.uploading() || p.s.app.sending()) return;
    p.s.app.showComposer();
    if (p.s.owns() && p.s.app.page() === "compose") p.s.app.addDriveFiles([p.file]);
  };
  const dialogs = () => <View>
    <If when={remove()}>
      <Confirm id="drive-file-delete" label="删除文件" description={p.file.name} cancel={() => remove.set(false)}
        confirm={() => void apply("delete")}>
        <Text style={[type(15), { textAlign: "center" }]}>{"确认删除文件 “" + p.file.name + "” 吗？使用此文件的帖子也将被删除。"}</Text>
      </Confirm>
    </If>
    <If when={caption() != null}>
      <Dialog testID="file-caption" accessibilityLabel="添加描述" onCancel={() => caption.set(null)} closeOnEscape={!composing()}
        backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), margin: "auto", width: 480, maxWidth: "95%", padding: 18, gap: 12 }}>
        <Text style={type(16, colors().title, 600)}>添加描述</Text>
        <Input multiline autoFocus testID="file-comment" accessibilityLabel="描述文本" value={caption() ?? ""}
          onChange={e => caption.set(e.value)} onCompositionChange={e => composing.set(e.composing)}
          style={{ ...type(), padding: 12, minHeight: 120, borderRadius: 8, backgroundColor: colors().bg, caretColor: colors().accent }} />
        <View style={[row, center, { gap: 8 }]}>
          <Button primary label="OK" disabled={composing()} onPress={() => void apply("caption")} testID="file-comment-ok" />
          <Button label="取消" onPress={() => caption.set(null)} />
        </View>
      </Dialog>
    </If>
  </View>;
  return {
    dialogs, pending, post,
    sensitiveLabel: () => p.file.isSensitive ? "取消标记为敏感内容" : "标记为敏感内容",
    sensitive: () => void apply("sensitive"), remove: () => remove.set(true),
    caption: () => caption.set(p.file.comment || ""),
    rename: () => p.edit({ kind: "renameFile", item: { id: fileId(), name: p.file.name } }),
    move: () => p.edit({ kind: "moveFile", id: fileId() }),
    download: () => p.s.app.openExternal(p.file.url), copy: () => void Clipboard.writeText(p.file.url),
  };
}

export function DriveFileMenu(p: Actions) {
  const file = tools(p);
  return <View>
    <Popup trigger={toggle =>
      <View role="button" disabled={file.pending()} testID={"drive-menu-" + p.file.id} accessibilityLabel={p.file.name}
        onPress={toggle} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().tinted }}
        style={[row, { gap: 5, height: 30, cursor: "pointer", borderRadius: 6, paddingHorizontal: 5 }]}>
        <Text style={[type(13), { flex: 1, numberOfLines: 1 }]}>{p.file.name}</Text>
        <Icon name="dots" size={15} />
      </View>
    }>{close => {
      const use = (f: () => void) => () => { close(); f(); };
      return <Scroll style={{ maxHeight: 360 }} smoothWheel scrollbar={scrollbar()}>
        <MenuAction icon="info-circle" testID={"drive-info-" + p.file.id} label="文件信息" onPress={use(() => p.s.app.openPage("/my/drive/file/" + p.file.id))} />
        <MenuAction icon="pencil" label="重命名" onPress={use(file.rename)} />
        <MenuAction icon="folder" label="移动" onPress={use(file.move)} />
        <MenuAction icon={p.file.isSensitive ? "eye" : "eye-off"} label={file.sensitiveLabel()} onPress={use(file.sensitive)} />
        <MenuAction icon="file-text" label="添加描述" onPress={use(file.caption)} />
        <If when={p.file.type.startsWith("image/")}><MenuAction icon="pencil" label="使用该文件发帖" onPress={use(file.post)} /></If>
        <MenuAction icon="link" label="复制链接" onPress={use(file.copy)} />
        <MenuAction icon="download" label="下载" onPress={use(file.download)} />
        <MenuAction icon="trash" danger label="删除" testID={"drive-delete-" + p.file.id} onPress={use(file.remove)} />
      </Scroll>;
    }}</Popup>
    {file.dialogs()}
  </View>;
}

function Detail(p: Actions & { file: DriveInfo }) {
  const file = tools(p);
  const directory = () => ["网盘", ...folderPath(p.file.folder).map(f => f.name)].join(" > ");
  const bytes = () => {
    const size = p.file.size ?? 0;
    const index = size > 0 ? Math.floor(Math.log(size) / Math.log(1024)) : 0;
    return Math.round(size / 1024 ** index) + ["B", "KB", "MB", "GB", "TB"][index];
  };
  return <View style={{ ...sheet(), padding: 16, gap: 14 }}>
    <Text style={type(13, colors().info)}>此页只能被该文件的上传者查看。</Text>
    <FileTile app={p.s.app} file={p.file} height={260} />
    <View style={[row, { flexWrap: "wrap", gap: 4 }]}>
      <Button label={p.file.name} icon="pencil" flat testID="file-rename" style={{ flex: 1, minWidth: 120 }} onPress={file.rename} />
      <If when={p.file.type.startsWith("image/")}><Tool label="使用该文件发帖" icon="pencil-plus" onPress={file.post} /></If>
      <Tool label={file.sensitiveLabel()} disabled={file.pending()} icon={p.file.isSensitive ? "eye" : "eye-off"}
        testID="file-sensitive" onPress={file.sensitive} />
      <Tool label="下载" icon="download" onPress={file.download} />
      <Tool label="删除" disabled={file.pending()} icon="trash" testID="file-delete" color={colors().error} onPress={file.remove} />
    </View>
    <MenuAction icon="folder" label="文件夹" hint={directory()} testID="file-move" onPress={file.move} />
    <MenuAction icon="pencil" label="描述文本" hint={p.file.comment || "(无)"} testID="file-describe" onPress={file.caption} />
    <Text style={type()}>{"添加日期    " + absoluteTime(p.file.createdAt)}</Text>
    <Text style={type()}>{"文件类型    " + p.file.type}</Text>
    <Text style={type()}>{"文件大小    " + bytes()}</Text>
    <MenuAction icon="link" label="URL" hint={p.file.url} onPress={file.copy} />
    {file.dialogs()}
  </View>;
}

export function DriveFilePage(p: { s: Scope; id: string;
  editor: (action: DriveAction, path: Folder[], close: () => void, done: () => void) => JSX.Element }) {
  const file = signal<DriveInfo | null>(null);
  const edit = signal<DriveAction | null>(null);
  const attached = signal(false);
  const notes = signal<Note[]>([]);
  const next = signal<string | undefined>(undefined);
  const stack = signal<string[]>([]);
  const busy = signal(false);
  const error = signal("");
  let revision = 0;
  async function load(ids = stack()) {
    const ticket = ++revision;
    busy.set(true);
    error.set("");
    try {
      if (attached()) {
        const page = await p.s.api.notes(p.id, ids.at(-1));
        if (!p.s.owns() || ticket !== revision) return;
        notes.set(page.rows);
        next.set(page.next);
        stack.set(ids);
      } else {
        const item = await p.s.api.file(p.id, p.s.me);
        if (p.s.owns() && ticket === revision) file.set(item);
      }
    } catch (e) {
      if (p.s.owns() && ticket === revision) error.set(e instanceof CampError ? e.message : "出错了");
    } finally { if (p.s.owns() && ticket === revision) busy.set(false); }
  }
  const select = (value: boolean) => {
    if (value === attached()) return;
    attached.set(value);
    notes.set([]);
    next.set(undefined);
    void load([]);
  };
  const close = () => edit.set(null);
  void load();
  return <Scroll style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel testID="drive-file"
    contentStyle={{ alignSelf: "center", width: "100%", maxWidth: 800, padding: 16, gap: 12 }}>
    <View style={[row, center, { gap: 6 }]}>
      <Button label="关于" icon="info-circle" testID="file-about" flat={attached()} primary={!attached()} round onPress={() => select(false)} />
      <Button label="附加到的帖子" icon="pencil" testID="file-notes" flat={!attached()} primary={attached()} round onPress={() => select(true)} />
    </View>
    <If when={error()}><Empty icon="info-triangle" label={error()} action="重试" onPress={() => void load()} /></If>
    <If when={busy()}><Loading /></If>
    <If when={attached()} else={
      <If when={file()}>{item => <Detail s={p.s} detail file={item()} edit={edit.set} changed={() => void load()} />}</If>
    }>
      <If when={!notes().length && !busy() && !error()}><Empty icon="file" label="没有帖子" /></If>
      <Each of={notes()} key={note => note.id}>{note => <NoteCard app={p.s.app} note={note()} />}</Each>
      <If when={stack().length || next()}>
        <View style={[row, center]}>
          <Tool label="上一页" icon="chevron-left" disabled={busy() || !stack().length} onPress={() => void load(stack().slice(0, -1))} />
          <Tool label="下一页" icon="chevron-right" disabled={busy() || !next()} onPress={() => void load([...stack(), next()!])} />
        </View>
      </If>
    </If>
    <If when={edit()}>{action => p.editor(action(), folderPath(file()?.folder), close, () => { close(); void load(); })}</If>
  </Scroll>;
}
