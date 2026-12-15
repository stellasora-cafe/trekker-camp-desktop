// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, cleanup, colorScheme, createMotion, effect, keymap, network, Picker, platform, Scroll,
  signal, Text, untracked, View, windowSize, type InputRef, type ScrollRef } from "nsh";
import { Dialog, Input } from "nsh/base";
import type { AppModel } from "../app/model";
import { CampError } from "../camp/errors";
import { fitsRoom, maxSelected, validDriveName, type Attachment, type Conversation, type Folder, type Message, type Target } from "../camp/rooms";
import type { User } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Button, ControlPrefix, Empty, FadeIn, Icon, Loading, MenuAction, RemoteImage, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { RichText } from "../ui/RichText";
import { mediaHidden } from "../ui/media";
import { center, colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime, relativeTime } from "../ui/time";
import { FileTile } from "./Media";
import { DriveFileMenu, DriveFilePage } from "./RoomsDrive";
import { ChatDirectory, ChatTools, MessageActions, RoomPanel, roomTabs, SingleMessage, StartChat } from "./RoomsChat";

function parse(path: string): Target | undefined {
  const parts = /^\/chat\/(room|user)\/([a-zA-Z0-9_-]{1,128})$/.exec(path);
  return parts ? { kind: parts[1] === "room" ? "room" : "user", id: parts[2] } : undefined;
}
const directoryRoute = /^\/my\/drive\/folder\/([a-zA-Z0-9_-]{1,128})$/;
const fileRoute = /^\/my\/drive\/file\/([a-zA-Z0-9_-]{1,128})$/;
const messageRoute = /^\/chat\/messages\/([a-zA-Z0-9_-]{1,128})$/;
export function roomsTitle(path: string): string | undefined {
  if (path === "/my/drive" || directoryRoute.test(path)) return "网盘";
  if (fileRoute.test(path)) return "文件信息";
  if (path === "/chat" || parse(path) || messageRoute.test(path)) return "心链";
  return undefined;
}

function scope(app: AppModel, path: string, me: string, column = false) {
  const origin = app.origin();
  let disposed = false;
  cleanup(() => { disposed = true; });
  const owns = () => !disposed && app.account()?.id === me && app.origin() === origin && (column || app.browsePath() === path);
  const current = () => owns() && app.page() === (column ? "timeline" : "browse");
  return { app, path, me, current, owns, api: app.rooms(), web: () => { if (current()) app.openExternal(origin + path); } };
}
export type Scope = ReturnType<typeof scope>;

const explain = (error: unknown) => error instanceof CampError ? error.message : "暂时无法加载，请重试。";

// Retain cursors rather than previously rendered pages or image data. Ignore a
// late response when changing folders, refreshing or switching account/site.
function pager<T extends { next?: string }>(s: Scope, read: (untilId?: string) => Promise<T>) {
  const data = signal<T | undefined>(undefined);
  const busy = signal(false);
  const error = signal("");
  const index = signal(0);
  let cursors: string[] = [];
  let generation = 0;
  async function load(stack = cursors) {
    if (!s.current()) return;
    const ticket = ++generation;
    busy.set(true);
    error.set("");
    try {
      const response = await read(stack[stack.length - 1]);
      if (s.owns() && ticket === generation) {
        cursors = stack;
        index.set(stack.length);
        data.set(response);
      }
    } catch (e) {
      if (s.owns() && ticket === generation) error.set(explain(e));
    } finally {
      if (s.owns() && ticket === generation) busy.set(false);
    }
  }
  function reset() {
    cursors = [];
    index.set(0);
    data.set(undefined);
    return load();
  }
  return {
    data, busy, error, index, reset,
    refresh: () => load(),
    first: () => load([]),
    prev: () => { if (!busy() && cursors.length) void load(cursors.slice(0, -1)); },
    next: () => {
      const after = data()?.next;
      if (!busy() && after && !cursors.includes(after)) void load([...cursors, after]);
    },
  };
}

type Paging = {
  busy(): boolean; index(): number; data(): { next?: string } | undefined;
  prev(): void; next(): void;
};
function Pages(p: { page: Paging; id: string; chat?: boolean }) {
  const page = () => p.page;
  return (
    <If when={page().index() > 0 || !!page().data()?.next}>
      <View style={[row, center, { gap: 10 }]}>
        <Button testID={p.id + "-prev"} label={p.chat ? "较新消息" : "上一页"} icon="chevron-left" flat
          onPress={() => page().prev()} disabled={page().busy() || !page().index()} />
        <Text style={type(12, colors().navText)}>{page().index() + 1}</Text>
        <Button testID={p.id + "-next"} label={p.chat ? "更早消息" : "下一页"} icon="chevron-right" flat
          onPress={() => page().next()} disabled={page().busy() || !page().data()?.next} />
      </View>
    </If>
  );
}

function Problem(p: { message: string; retry(): void; id: string }) {
  return (
    <If when={p.message}>
      <View style={[row, { gap: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors().warningBg }]}>
        <Text style={[type(13, colors().warning), { flex: 1 }]}>{p.message}</Text>
        <Button label="重试" testID={p.id + "-retry"} flat onPress={p.retry} />
      </View>
    </If>
  );
}

export type DriveAction =
  | { kind: "create" }
  | { kind: "renameFile" | "renameFolder"; item: Folder }
  | { kind: "moveFiles"; ids: string[] }
  | { kind: "moveFile"; id: string }
  | { kind: "moveFolder"; id: string };

function EditDrive(p: {
  s: Scope; trail: Folder[]; action: DriveAction;
  close(): void; done(path: Folder[]): void;
}) {
  const action = p.action;
  const path = p.trail;
  const s = scope(p.s.app, p.s.path, p.s.me);
  const moving = action.kind === "moveFiles" || action.kind === "moveFolder" || action.kind === "moveFile";
  const file = action.kind === "renameFile";
  const origin = (action.kind === "moveFolder" ? path.at(-2) : path.at(-1))?.id ?? null;
  const initial = "item" in action ? action.item.name : "";
  const name = signal(initial);
  const saving = signal(false);
  const composing = signal(false);
  const error = signal("");
  const destination = signal<Folder[]>([]);
  const parent = () => destination().at(-1)?.id ?? null;
  const folders = pager(s, after => s.api.folders(parent(), after));
  const title = moving ? "选择文件夹" : action.kind === "create" ? "新建文件夹" : file ? "重命名文件" : "重命名文件夹";
  const valid = () => moving ? origin !== parent() && !!folders.data() && !folders.busy() :
    validDriveName(name(), file) && name().trim() !== initial && !composing();
  const close = () => { if (!saving()) p.close(); };
  let list: ScrollRef;
  if (moving) void folders.reset();
  function enter(next: Folder[]) {
    if (saving()) return;
    destination.set(next);
    error.set("");
    list?.scrollTo({ y: 0, animated: false });
    void folders.reset();
  }
  async function save() {
    if (!valid() || saving() || !network().online || !s.current()) return;
    saving.set(true);
    error.set("");
    let next = path;
    try {
      if (action.kind === "moveFiles") await s.app.withDialog(s.api.moveFiles(action.ids, parent()));
      else if (action.kind === "moveFile") await s.api.editFile(action.id, { folderId: parent() });
      else if (action.kind === "moveFolder") {
        await s.app.withDialog(s.api.moveFolder(action.id, parent()));
        next = path.slice(0, -1);
      } else if (action.kind === "create") await s.app.withDialog(s.api.createFolder(origin, name()));
      else {
        const item = await s.app.withDialog(s.api.rename(file ? "file" : "folder", action.item.id, name()));
        if (!file) next = [...path.slice(0, -1), { id: item.id, name: item.name }];
      }
      if (s.owns()) p.done(next);
    } catch (e) {
      if (!s.owns()) return;
      saving.set(false);
      error.set(e instanceof CampError && e.code === "RECURSIVE_NESTING" ? "目标文件夹是要移动的文件夹的子文件夹。" : explain(e));
    }
  }
  return (
    <Dialog testID="drive-dialog" animation="none" accessibilityLabel={title} closeOnEscape={!saving() && !composing()}
      onOpenChange={close} backdropStyle={{ backgroundColor: colors().modal }}
      style={{ ...center, margin: "auto", width: 420, maxWidth: "95%" }}>
      <FadeIn popup style={{ ...sheet(), width: "100%", gap: 14, padding: 18, boxShadow: "0 4px 32px " + colors().shadow }}>
        <Text style={type(16, colors().title, 700)}>{title}</Text>
        <If when={moving} else={
          <View style={{ gap: 6 }}>
            <Input autoFocus value={name()} testID="drive-name" accessibilityLabel="名称" readonly={saving()}
              placeholder={action.kind === "create" ? "文件夹名称" : file ? "请输入新文件名" : "请输入新文件夹名"}
              onChange={e => { name.set(e.value); error.set(""); }} onCompositionChange={e => composing.set(e.composing)}
              onSubmit={() => void save()} style={{ ...type(), paddingHorizontal: 10, height: 42, backgroundColor: colors().bg,
                borderWidth: 1, borderColor: colors().divider, borderRadius: 8, caretColor: colors().accent }}
              focusStyle={{ borderColor: colors().accent }} />
          </View>
        }>
          <View style={[row, { gap: 6 }]}>
            <Tool icon="cloud" testID="drive-target-root" label="网盘根目录" onPress={() => enter([])} />
            <Tool icon="arrow-left" testID="drive-target-up" label="上一级" disabled={!parent()} onPress={() => enter(destination().slice(0, -1))} />
            <Text style={[type(14, colors().title, 600), { flex: 1, numberOfLines: 1 }]}>{destination().at(-1)?.name || "网盘"}</Text>
          </View>
          <Scroll ref={r => { list = r; }} style={{ height: Math.max(70, Math.min(312, windowSize().height - 280)) }} smoothWheel scrollbar={scrollbar()}>
            <If when={folders.busy()}><Loading /></If>
            <Problem message={folders.error()} retry={folders.refresh} id="drive-target" />
            <Each of={folders.data()?.rows ?? []} key={f => f.id}>{f =>
              <MenuAction icon="folder" label={f().name} testID={"drive-target-" + f().id}
                disabled={saving() || (action.kind === "moveFolder" && f().id === action.id)}
                onPress={() => enter([...destination(), { id: f().id, name: f().name }])} />
            }</Each>
            <If when={!folders.busy() && folders.data()?.rows.length === 0}>
              <Text style={[type(13, colors().navText), { textAlign: "center", padding: 14 }]}>{parent() ? "此文件夹为空" : "网盘中无文件"}</Text>
            </If>
            <Pages id="drive-targets" page={folders} />
          </Scroll>
        </If>
        <If when={error()}><Text style={type(13, colors().error)}>{error()}</Text></If>
        <View style={[row, { justifyContent: "flex-end", gap: 8 }]}>
          <Button label="取消" testID="drive-cancel" disabled={saving()} onPress={close} />
          <Button label="OK" testID="drive-ok" primary busy={saving()}
            disabled={!valid() || !network().online} onPress={() => void save()} />
        </View>
      </FadeIn>
    </Dialog>
  );
}

export function uploadLimits(limitMb?: number) {
  // Picker returns all selections in memory. Limit the aggregate before
  // reading bytes and then dispatch one multipart request at a time.
  const mb = limitMb && Number.isFinite(limitMb) && limitMb > 0 ? Math.min(512, limitMb) : 30;
  return { maxSize: Math.max(1, Math.floor(mb * 1024 * 1024)), limit: Math.min(8, Math.floor(512 / mb)) };
}

function Directory(p: { s: Scope; id: string }) {
  const folder = signal<Folder[] | null>(null);
  const problem = signal("");
  async function load() {
    problem.set("");
    try {
      const trail = await p.s.api.folder(p.id);
      if (p.s.owns()) folder.set(trail);
    } catch (e) {
      if (p.s.owns()) problem.set(explain(e));
    }
  }
  void load();
  return <If when={folder()} else={<View>
    <If when={!problem()}><Loading /></If>
    <Problem message={problem()} retry={load} id="drive-directory" />
  </View>}>{items => <Drive s={p.s} trail={items()} />}</If>;
}

function Drive(p: { s: Scope; trail?: Folder[] }) {
  const { s } = p;
  const trail = signal<Folder[]>(p.trail ?? []);
  const folderId = () => trail().at(-1)?.id ?? null;
  const folders = pager(s, after => s.api.folders(folderId(), after));
  const files = pager(s, after => s.api.files(folderId(), after));
  const uploading = signal(false);
  const editing = signal(false);
  const selected = signal<Folder[]>([]);
  const action = signal<DriveAction | null>(null);
  const failure = signal("");
  const width = signal(480);
  const tile = () => Math.max(1, Math.floor((width() + 10) / Math.max(1, Math.floor((width() + 10) / 148))) - 10);
  const busy = () => folders.busy() || files.busy();
  const checked = (id: string) => selected().some(entry => entry.id === id);
  const currentRows = () => files.data()?.rows ?? [];
  const all = () => !!currentRows().length && currentRows().every(f => checked(f.id));
  const close = () => action.set(null);
  function select(items: Folder[]) {
    failure.set("");
    const ids = new Set(items.map(item => item.id));
    const uncheck = items.every(item => checked(item.id));
    const next = selected().filter(f => !ids.has(f.id));
    if (!uncheck) for (const { id, name } of items) next.push({ id, name });
    if (next.length > maxSelected) { failure.set("一次最多可选择 " + maxSelected + " 个文件"); return; }
    selected.set(next);
  }
  let scroll: ScrollRef;
  function enter(path: Folder[]) {
    if (uploading()) return;
    selected.set([]);
    trail.set(path);
    failure.set("");
    scroll?.scrollTo({ y: 0, animated: false });
    void folders.reset();
    void files.reset();
  }
  function done(path: Folder[]) {
    close();
    editing.set(false);
    enter(path);
  }
  function refresh() {
    void folders.refresh();
    void files.refresh();
  }
  async function removeFolder(id: string) {
    if (uploading() || !s.current()) return;
    uploading.set(true);
    try {
      await s.api.deleteFolder(id);
      if (!s.owns() || folderId() !== id) return;
      uploading.set(false);
      done(trail().slice(0, -1));
    } catch (e) {
      if (s.owns()) failure.set(e instanceof CampError && e.code === "HAS_CHILD_FILES_OR_FOLDERS" ? "此文件夹中有文件，无法删除。" : "无法删除");
    } finally { if (s.owns()) uploading.set(false); }
  }
  effect(() => {
    if (s.current() && !mediaHidden() && network().online) untracked(refresh);
  });
  async function upload() {
    if (uploading() || !network().online || !s.current()) return;
    const id = folderId();
    const limits = uploadLimits(s.app.account()?.policies?.maxFileSizeMb);
    uploading.set(true);
    failure.set("");
    try {
      const queue = await Picker.pickFiles({ ...limits, multiple: limits.limit > 1 });
      let refreshFiles = false;
      let issue = "";
      while (queue.length) {
        if (!s.current() || folderId() !== id) return;
        const item = queue.shift()!;
        if (!item.file) { issue = "无法上传文件，超过文件大小限制。"; continue; }
        try {
          const result = await s.api.upload(id, item.file);
          if (result.folderId === undefined || result.folderId === id) refreshFiles = true;
        } catch (e) {
          if (!s.current()) return;
          if (e instanceof CampError && (e.status === 413 || e.code === "MAX_FILE_SIZE_EXCEEDED")) issue = "无法上传文件，超过文件大小限制。";
          else if (e instanceof CampError && e.code === "UNALLOWED_FILE_TYPE") issue = "因文件类型被禁止而无法上传。";
          else if (e instanceof CampError && e.code === "INAPPROPRIATE") issue = "因为可能含有不适宜的内容，无法上传。";
          else if (e instanceof CampError && e.code === "NO_FREE_SPACE") { issue = "因为已无可用空间，无法上传。"; break; }
          else if (e instanceof CampError && e.code === "NO_SUCH_FOLDER") { issue = "无法上传到目标目录。请确认默认上传目录的设置。"; break; }
          else { issue = explain(e); break; }
        }
      }
      if (!s.current()) return;
      failure.set(issue);
      if (refreshFiles) await files.first();
    } catch {
      if (s.current()) failure.set("上传失败");
    } finally {
      if (s.owns()) uploading.set(false);
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors().panel }} testID="drive">
      <View style={[row, { padding: 9, gap: 4, borderBottomWidth: 1, borderColor: colors().divider }]}>
        <Tool icon="cloud" label="网盘根目录" testID="drive-root" onPress={() => enter([])} disabled={uploading()} />
        <If when={trail().length > 0}>
          <Tool icon="arrow-left" label="上一级" testID="drive-up" onPress={() => enter(trail().slice(0, -1))} disabled={uploading()} />
        </If>
        <Text style={[type(14, colors().title, 600), { flex: 1, numberOfLines: 1 }]}>{trail().at(-1)?.name || "网盘"}</Text>
        <If when={contentWidth() > 410}>
          <Tool testID="drive-refresh" icon="refresh" label="刷新网盘" onPress={refresh} disabled={busy() || uploading()} spin={busy()} />
        </If>
        <Tool icon={editing() ? "x" : "circle-check"} label={editing() ? "退出多选" : "多选"} active={editing()}
          testID="drive-select" disabled={uploading()} onPress={() => { selected.set([]); editing.set(!editing()); }} />
        <Popup placement="bottom" trigger={toggle =>
          <Tool icon="dots" label="网盘操作" testID="drive-menu" disabled={uploading()} onPress={toggle} />}>
          {hide => (
            <View>
              <If when={contentWidth() <= 410}>
                <MenuAction icon="refresh" label="刷新网盘" testID="drive-refresh" onPress={() => { hide(); refresh(); }} />
              </If>
              <MenuAction icon="plus" label="新建文件夹" testID="drive-create"
                onPress={() => { hide(); action.set({ kind: "create" }); }} />
              <If when={trail().at(-1)}>{folder => (
                <View>
                  <MenuAction icon="pencil" label="重命名当前文件夹" testID="drive-rename-folder"
                    onPress={() => { hide(); action.set({ kind: "renameFolder", item: folder() }); }} />
                  <MenuAction icon="folder" label="移动当前文件夹" testID="drive-move-folder"
                    onPress={() => { hide(); action.set({ kind: "moveFolder", id: folder().id }); }} />
                  <MenuAction icon="trash" label="删除文件夹" testID="drive-delete-folder" danger
                    onPress={() => { const id = folder().id; hide(); void removeFolder(id); }} />
                </View>
              )}</If>
            </View>
          )}
        </Popup>
        <If when={!editing()}>
          <Button testID="drive-upload" primary round label="上传" icon="cloud-upload" busy={uploading()}
            disabled={!network().online} onPress={() => void upload()} />
        </If>
      </View>
      <Scroll ref={r => { scroll = r; }} style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
        contentStyle={{ padding: 14, gap: 12 }} testID="drive-scroll">
        <If when={trail().length > 1}>
          <View style={[row, { flexWrap: "wrap" }]}>
            <Each of={trail().slice(0, -1)} key={f => f.id}>{(f, i) =>
              <Button testID={"drive-ancestor-" + f().id} label={f().name} icon="chevron-right" flat
                style={{ maxWidth: "100%" }} disabled={uploading()} onPress={() => enter(trail().slice(0, i() + 1))} />
            }</Each>
          </View>
        </If>
        <If when={failure()}><Text testID="drive-error" style={type(13, colors().error)}>{failure()}</Text></If>
        <Problem id="drive-folders" message={folders.error()} retry={folders.refresh} />
        <View style={[row, { flexWrap: "wrap", gap: 10 }]} onLayout={e => width.set(e.bounds.size.width)}>
          <Each of={folders.data()?.rows ?? []} key={f => f.id}>{f =>
            <View role="button" testID={"drive-folder-" + f().id} accessibilityLabel={f().name} disabled={uploading()}
              style={[row, fade(), { width: tile(), gap: 9, padding: 12, borderRadius: 8, backgroundColor: colors().highlight, cursor: "pointer" }]}
              hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()} activeStyle={{ scale: 0.97 }}
              onPress={() => enter([...trail(), { id: f().id, name: f().name }])}>
              <Icon name="folder" size={23} color={colors().accent} />
              <Text style={[type(14), { flex: 1, numberOfLines: 1 }]}>{f().name}</Text>
            </View>
          }</Each>
        </View>
        <Pages page={folders} id="drive-folders" />
        <Problem id="drive-files" message={files.error()} retry={files.refresh} />
        <ControlPrefix.Provider value={() => "drive-"}>
          <View style={[row, { flexWrap: "wrap", gap: 10, alignItems: "flex-start" }]}>
            <Each of={currentRows()} key={f => f.id}>{f =>
              <View style={{ width: tile(), gap: 5, paddingBottom: 8 }}>
                <If when={editing()} else={<FileTile app={s.app} file={f()} height={Math.min(150, tile() * 0.78)} />}>
                  <View role="checkbox" testID={"drive-mark-" + f().id} accessibilityLabel={f().name}
                    accessibilityState={{ checked: checked(f().id) }} onPress={() => select([f()])}
                    style={[center, fade(), { height: Math.min(150, tile() * 0.78), overflow: "hidden", borderRadius: 8,
                      borderWidth: 2, borderColor: checked(f().id) ? colors().accent : colors().divider,
                      cursor: "pointer", backgroundColor: colors().bg }]} hoverStyle={{ opacity: 0.84 }} focusVisibleStyle={focus()}>
                    <If when={!f().isSensitive && (f().thumbnailUrl || f().type.startsWith("image/"))}
                      else={<Icon name={f().isSensitive ? "eye-off" : "file"} size={27} />}>
                      <RemoteImage url={f().thumbnailUrl || f().url} alt={f().name} mode="contain" style={{ width: "100%", height: "100%" }} />
                    </If>
                    <View style={[center, { position: "absolute", top: 6, right: 6, borderRadius: 12, height: 22, width: 22,
                      backgroundColor: checked(f().id) ? colors().accent : colors().panel, borderWidth: 1, borderColor: colors().border }]}>
                      <If when={checked(f().id)}><Icon name="check" color={colors().onAccent} size={16} /></If>
                    </View>
                  </View>
                </If>
                <If when={editing()} else={
                  <DriveFileMenu s={s} file={f()} edit={action.set} changed={refresh} />
                }>
                  <Text style={[type(13), { textAlign: "center", numberOfLines: 1 }]}>{f().name}</Text>
                </If>
              </View>
            }</Each>
          </View>
        </ControlPrefix.Provider>
        <Pages page={files} id="drive-files" />
        <If when={busy() && !files.data()}><Loading /></If>
        <If when={!busy() && files.data()?.rows.length === 0 && folders.data()?.rows.length === 0}>
          <Empty icon="folder" label={folderId() ? "此文件夹为空" : "网盘中无文件"} />
        </If>
      </Scroll>
      <If when={editing()}>
        <View style={[row, { gap: 6, flexWrap: "wrap", borderTopWidth: 1, borderColor: colors().divider, padding: 9 }]}>
          <Button label={all() ? "取消本页" : "全选本页"} testID="drive-page-all" flat disabled={!currentRows().length}
            onPress={() => select(currentRows())} />
          <Text style={[type(13, colors().navText), { flex: 1 }]}>{selected().length + "/100"}</Text>
          <Tool icon="pencil" label="重命名文件" testID="drive-rename" disabled={selected().length !== 1}
            onPress={() => action.set({ kind: "renameFile", item: selected()[0] })} />
          <Button icon="folder" label="移动" testID="drive-move" primary round disabled={!selected().length || !network().online}
            onPress={() => action.set({ kind: "moveFiles", ids: selected().map(f => f.id) })} />
        </View>
      </If>
      <If when={action()}>{edit => <EditDrive s={s} trail={trail()} action={edit()} close={close} done={done} />}</If>
    </View>
  );
}

// Both the main stream and reconnects wake this page. Collapse bursts into one
// trailing refresh. No timer, per-room socket or listener survives the page.
function sync(s: Scope, refresh: () => Promise<unknown>) {
  let running = false;
  let again = false;
  async function update() {
    if (running) { again = true; return; }
    running = true;
    do {
      again = false;
      await refresh();
    } while (again && s.current() && !mediaHidden() && network().online);
    running = false;
  }
  effect(() => {
    s.app.roomsRevision();
    if (s.current() && !mediaHidden() && network().online) untracked(() => void update());
  });
}

const preview = (m: Message) => m.deleted ? "消息已撤回" : m.locked ? "加密消息" : m.text || m.file?.name || "消息";
function HistoryRow(p: { s: Scope; item: Conversation }) {
  const target = () => p.item.target;
  const person = () => p.item.peer ?? p.item.message.sender;
  const unread = () => p.item.unread && !p.item.message.mine;
  const scale = () => contentWidth() <= 450 ? 0.8 : contentWidth() <= 500 ? 0.9 : 1;
  return (
    <View testID={"chat-" + target().kind + "-" + target().id} role="button" accessibilityLabel={p.item.title}
      style={[row, sheet(), fade(), { paddingHorizontal: 40 * scale() - 16, paddingVertical: 20 * scale() - 4,
        gap: 16, opacity: unread() ? 1 : 0.8, cursor: "pointer" }]}
      hoverStyle={{ backgroundColor: colors().highlight }} activeStyle={{ scale: 0.985 }} focusVisibleStyle={focus()}
      onPress={() => p.s.app.openPage("/chat/" + target().kind + "/" + target().id)}>
      <If when={person()} else={<Icon name="users" size={40} />}>{user => <Avatar user={user()} size={50 * scale()} status />}</If>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[row, { gap: 6 }]}>
          <If when={target().kind === "room"}><Icon name="users" size={16} /></If>
          <Text style={[type(14 * scale(), colors().title, 700), { flexShrink: 1, numberOfLines: 1 }]}>{p.item.title}</Text>
          <If when={p.item.peer}>
            <Text style={[type(12, colors().navText), { flexShrink: 2, numberOfLines: 1 }]}>{"@" + p.item.peer?.username}</Text>
          </If>
          <View style={{ flex: 1 }} />
          <Text style={type(12, colors().navText)}>{relativeTime(p.item.message.createdAt)}</Text>
        </View>
        <View style={[row, { gap: 5 }]}>
          <If when={p.item.message.mine}><Text style={type(13, colors().accent)}>你</Text></If>
          <If when={p.item.message.locked}><Icon name="lock" size={14} /></If>
          <If when={p.item.peer && !p.item.message.locked}>
            <Icon name="lock-open" size={13} /><Text style={type(11, colors().navText)}>未加密</Text>
          </If>
          <Text style={[type(15.4 * scale()), { flex: 1, numberOfLines: 2 }]}>{preview(p.item.message)}</Text>
        </View>
      </View>
      <If when={unread()}>
        <View accessibilityLabel="未读" style={{ position: "absolute", right: 8, top: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: colors().accent }} />
      </If>
    </View>
  );
}

export function ChatColumn(p: { app: AppModel }) {
  const s = scope(p.app, "/chat", p.app.account()!.id, true);
  return <History s={s} />;
}

function History(p: { s: Scope }) {
  const { s } = p;
  const showing = signal(false);
  const requests = pager(s, after => s.api.history(s.me, "requests", after));
  const history = pager(s, async after => {
    const [users, rooms] = await Promise.all([
      s.api.history(s.me, "user", after),
      after ? undefined : s.api.history(s.me, "room"),
    ]);
    const rows = [...users.rows, ...(rooms?.rows ?? [])].sort((a, b) => b.message.id > a.message.id ? 1 : -1);
    return { rows, next: users.next };
  });
  const refresh = () => Promise.all([history.refresh(), requests.refresh()]);
  sync(s, refresh);
  const page = () => showing() ? requests : history;
  const busy = () => history.busy() || requests.busy();
  return (
    <Scroll style={{ flex: 1 }} testID="chat-history"
      contentStyle={{ width: "100%", maxWidth: 700, alignSelf: "center", padding: 14, gap: 10 }} smoothWheel scrollbar={scrollbar()}>
      <StartChat s={s} />
      <View style={[row, { gap: 8 }]}>
        <If when={showing() || !!requests.data()?.rows.length} else={<View style={{ flex: 1 }} />}>
          <Button testID="chat-requests" icon={showing() ? "arrow-left" : "mail"} style={{ flex: 1, ...sheet() }}
            label={showing() ? "返回历史记录" : "私信请求 " + (requests.data()?.rows.length ?? 0) + (requests.data()?.next ? "+" : "")}
            onPress={() => showing.set(!showing())} />
        </If>
        <Tool icon="refresh" testID="chat-refresh" label="刷新心链" disabled={busy()} spin={busy()} onPress={() => void refresh()} />
        <Tool icon="external-link" testID="chat-web" label="在浏览器中打开心链" onPress={s.web} />
      </View>
      <Problem id="chat-history" message={history.error() || requests.error()} retry={() => void refresh()} />
      <If when={busy() && !page().data()}><Loading /></If>
      <If when={page().data()?.rows.length === 0 && !busy()}><Empty icon="messages" label="没有历史记录" /></If>
      <Each of={page().data()?.rows ?? []} key={item => item.message.id}>{item => <HistoryRow s={s} item={item()} />}</Each>
      <Pages id="chat-history" page={page()} />
    </Scroll>
  );
}

function Bubble(p: { s: Scope; message: Message; peer?: User; target?: Target; refresh?(): void }) {
  const user = () => p.message.sender ?? (p.message.mine ? p.s.app.account() ?? undefined : p.peer);
  const small = () => contentWidth() <= 450;
  const bg = () => !p.message.mine ? colors().panel : colorScheme() === "dark" ? "#233b4c" : "#daf2f3";
  const motion = createMotion({ enter: {
    duration: 200, easing: [0, 0.5, 0.5, 1], keyframes: { opacity: [0, 1], translateY: [80, 0] },
  } });
  return (
    <View testID={"chat-message-" + p.message.id}
      style={[motion.style, { flexDirection: p.message.mine ? "row-reverse" : "row", alignItems: "flex-start", gap: 12 }]}>
      <If when={small() && p.message.mine ? undefined : user()}>
        {person => <Avatar user={person()} size={small() ? 42 : 50} />}
      </If>
      <View style={{ maxWidth: "78%", gap: 4, paddingTop: 5, alignItems: p.message.mine ? "flex-end" : "flex-start" }}>
        <If when={!p.message.mine && p.s.app.ui().chatShowSenderName ? p.message.sender : undefined}>{author =>
          <View testID={"chat-sender-" + p.message.id} style={{ maxWidth: "100%" }}>
            <RichText plain lines={1} text={author().name || author().username} size={small() ? 10 : 11.2}
              author={author()} emojis={author().emojis} origin={p.s.app.origin()} open={p.s.app.openPage} />
          </View>
        }</If>
        <View style={[sheet(), { maxWidth: "100%", paddingHorizontal: small() ? 12 : 14,
          paddingVertical: small() ? 8 : 10, gap: 6, backgroundColor: bg() }]}>
          <Canvas accessibilityElementsHidden style={{ position: "absolute", top: -1.5, width: 14, height: 14,
            left: p.message.mine ? undefined : -1.5, right: p.message.mine ? -1.5 : undefined, pointerEvents: "none" }}
            draw={cx => {
              if (!p.message.mine) { cx.translate(14, 0); cx.scale(-1, 1); }
              cx.fillStyle = bg();
              cx.beginPath();
              cx.moveTo(13.8, 0);
              cx.bezierCurveTo(12, 2.4, 10, 3.7, 7.1, 4);
              cx.bezierCurveTo(5, 2.4, 2.5, 1.5, 0, 1.5);
              cx.lineTo(0, 14);
              cx.lineTo(12.5, 14);
              cx.bezierCurveTo(12.5, 12, 12, 10, 11, 8);
              cx.bezierCurveTo(13, 6.5, 14.5, 3.6, 13.8, 0);
              cx.fill();
            }} />
          <If when={p.message.locked || p.message.deleted} else={
            <View style={{ gap: 5 }}>
              <If when={p.message.text}>
                <RichText text={p.message.text} author={user()} size={small() ? 12.6 : 14}
                  viewer={p.s.me} origin={p.s.app.origin()} open={p.s.app.openPage} />
              </If>
              <If when={p.message.file}>{file =>
                <ControlPrefix.Provider value={() => "chat-" + p.message.id + "-"}>
                  <FileTile app={p.s.app} file={file()} height={136} width={180} />
                </ControlPrefix.Provider>
              }</If>
            </View>
          }>
            <View style={[row, { gap: 5 }]}>
              <Icon name="lock" size={15} color={colors().navText} />
              <Text style={type(13, colors().navText)}>{p.message.deleted ? "消息已撤回" : "解锁后查看加密消息"}</Text>
            </View>
          </If>
        </View>
        <View style={[row, { gap: 6, flexWrap: "wrap" }]}>
          <Text style={[type(10.5, colors().navText), { opacity: 0.75 }]}>{absoluteTime(p.message.createdAt)}</Text>
          <If when={p.target && !p.message.locked && !p.message.deleted}>
            <MessageActions s={p.s} item={p.message} target={p.target!} refresh={() => p.refresh?.()} />
          </If>
        </View>
      </View>
    </View>
  );
}

function Thread(p: { s: Scope; target: Target }) {
  const { s, target } = p;
  const messages = pager(s, after => s.api.thread(s.me, target, after));
  const text = signal("");
  const attachment = signal<Attachment | null>(null);
  const filename = (item: Attachment) => "file" in item ? item.file.name : item.drive.name;
  const tabs = roomTabs();
  let input: InputRef | undefined;
  const composing = signal(false);
  const focused = signal(false);
  let ending = false;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  const composition = (e: { composing: boolean }) => {
    if (composing() === e.composing) return;
    composing.set(e.composing);
    clearTimeout(endTimer);
    ending = !e.composing;
    if (ending) endTimer = setTimeout(() => { ending = false; }, 0);
  };
  cleanup(() => clearTimeout(endTimer));
  const sending = signal(false);
  const warning = signal("");
  const locked = signal(false);
  const pending = signal(false);
  const readOnly = () => {
    const availability = s.app.account()?.policies?.chatAvailability;
    return !!availability && availability !== "available";
  };
  effect(() => { if (target.kind === "room" && messages.data()?.writable === false) locked.set(true); });
  const writable = () => messages.data()?.writable && !locked() && !readOnly();
  const room = () => !locked() && messages.data()?.room?.protocolVersion === 0 ? messages.data()?.room : undefined;
  const inThread = () => !room() || tabs.selected() === "messages";
  let scroll: ScrollRef;
  let follow = true;
  let initialized = false;
  function latest() {
    pending.set(false);
    follow = true;
    scroll?.scrollToEnd({ animated: false });
    return messages.first();
  }
  sync(s, async () => {
    if (initialized && (messages.index() || !follow)) { pending.set(true); return; }
    await messages.refresh();
    initialized = true;
  });
  const canSend = () => inThread() && !!writable() && !composing() && network().online && (!!text().trim() || !!attachment()) && !sending();
  const shortcut = platform.os === "macos" ? "⌘ + Enter" : "Ctrl + Enter";
  effect(() => {
    if (!s.current() || mediaHidden() || !focused() || !writable() || !inThread() || composing()) return;
    const submit = () => { if (!ending && !composing()) void send(); };
    if (s.app.ui().chatSendOnEnter) return keymap.bind("enter", submit, { when: "always", overFocused: true });
    const keys: Record<string, () => void> = { "ctrl+enter": submit, "ctrl+shift+enter": submit };
    if (platform.os === "macos") {
      keys["cmd+enter"] = submit;
      keys["cmd+shift+enter"] = submit;
    }
    return keymap.bind(keys, { when: "always" });
  });
  async function send() {
    if (!canSend()) return;
    if (!fitsRoom(text())) { warning.set("消息过长"); return; }
    sending.set(true);
    warning.set("");
    try {
      const sent = await s.api.send(s.me, target, text(), () => s.current() && !!writable() && !mediaHidden(),
        attachment() ?? undefined, drive => attachment.set({ drive }));
      if (!s.owns()) return;
      if (!sent) { locked.set(true); return; }
      s.app.sound.play("chatMessage");
      text.set("");
      attachment.set(null);
      if (s.current()) await latest();
    } catch (e) {
      if (!s.owns()) return;
      const code = e instanceof CampError ? e.code : "";
      if (code === "RATE_LIMIT_EXCEEDED") warning.set("已超过速率限制");
      else if (code === "HEARTLINK_ACCESS_DENIED" || code === "ACCOUNT_LOCKED") warning.set("当前无法发送，请检查双方的心链权限和关注关系。");
      else if (["UPGRADE_REQUIRED", "REKEY_REQUIRED", "STALE_EPOCH", "HEARTLINK_CONFLICT"].includes(code)) warning.set("心链状态已更新，请重试。");
      else warning.set("网络连接异常，请稍后重试。");
    } finally {
      if (s.owns()) sending.set(false);
    }
  }
  return (
    <View style={{ flex: 1 }} testID="chat-thread">
      <View style={[row, { backgroundColor: colors().panel, gap: 8, padding: 10 }]}>
        <Tool label="历史记录" icon="arrow-left" testID="chat-back" onPress={() => s.app.openPage("/chat")} />
        <If when={messages.data()?.peer}>{person => <Avatar user={person()} size={30} status />}</If>
        <Text style={[type(15, colors().title, 700), { flex: 1, numberOfLines: 1 }]}>{messages.data()?.title ?? "心链"}</Text>
        <Tool label="刷新心链" icon="refresh" testID="thread-refresh" spin={messages.busy()} disabled={messages.busy()}
          onPress={() => void latest()} />
      </View>
      <Problem id="chat-thread" message={messages.error()} retry={messages.refresh} />
      <If when={messages.busy() && !messages.data()}><Loading /></If>
      <If when={room()}>{tabs.controls()}</If>
      <If when={!inThread() && !!room()}>
        <RoomPanel s={s} room={room()!} tab={tabs.selected()} refresh={messages.refresh}
          render={item => <Bubble s={s} message={item} />} />
      </If>
      <View style={{ flex: 1, display: inThread() ? "flex" : "none", flexDirection: "column" }}>
      <Scroll ref={node => { scroll = node; }} style={{ flex: 1 }} testID="chat-messages" smoothWheel scrollbar={scrollbar()}
        onScroll={e => { follow = e.contentSize.height - e.size.height - e.offset.y < 48; }}>
        <View style={{ alignSelf: "center", width: "100%", maxWidth: 700, padding: 14, gap: 14 }} onLayout={() => {
          if (follow && messages.data() && !messages.index()) scroll?.scrollToEnd({ animated: false });
        }}>
          <Pages page={messages} id="chat" chat />
          <If when={messages.data()?.rows.length === 0 && !messages.data()?.next}><Empty label="还没有心链" icon="messages" /></If>
          <Each of={messages.data()?.rows ?? []} key={m => m.id}>{m =>
            <Bubble s={s} message={m()} peer={messages.data()?.peer} target={target} refresh={messages.refresh} />
          }</Each>
        </View>
      </Scroll>
      <If when={pending() || messages.index() > 0}>
        <Button label="查看最新消息" testID="chat-latest" round style={{ alignSelf: "center", marginBottom: 8 }} onPress={() => void latest()} />
      </If>
      <View style={{ padding: 12, gap: 8, backgroundColor: colors().panel }}>
        <If when={warning()}><Text style={type(13, colors().warning)}>{warning()}</Text></If>
        <If when={messages.data()}>
          <If when={writable()} else={
            <View style={{ gap: 6 }}>
              <View style={[row, { gap: 7 }]}>
                <Icon name="lock" size={16} />
                <Text style={[type(13, colors().navText), { flex: 1 }]}>
                  {readOnly() ? "此服务器或者账户内的心链为只读。无法发布新信息或创建及加入群聊。" : "解锁心链后即可查看和发送加密消息。"}
                </Text>
              </View>
              <If when={text()}>
                <Input multiline readonly testID="chat-unsent" accessibilityLabel="未发送的文字" value={text()}
                  style={{ ...type(14), height: 64, padding: 9, borderRadius: 8, backgroundColor: colors().bg }} />
              </If>
              <If when={!readOnly()}><Button label="在浏览器中打开" icon="external-link" testID="chat-unlock" onPress={s.web} /></If>
            </View>
          }>
            <View style={{ gap: 8 }}>
              <Input ref={r => { input = r; }} multiline submitBehavior="newline" value={text()} testID="chat-input" accessibilityLabel="输入心链"
                placeholder="在此输入信息" readonly={sending()} onCompositionChange={composition}
                onFocus={() => focused.set(true)} onBlur={() => focused.set(false)}
                accessibilityHint={s.app.ui().chatSendOnEnter ? "Enter 发送，Shift + Enter 换行" : "Enter 换行，" + shortcut + " 发送"}
                onChange={e => { text.set(e.value); warning.set(""); }} style={{ ...type(15), height: 62, borderRadius: 12, padding: 10,
                  caretColor: colors().accent, placeholderColor: colors().navText, backgroundColor: colors().bg }} />
              <View style={[row, { gap: 4 }]}>
                <View style={{ flex: 1 }}>
                  <If when={attachment()}>{file =>
                    <Button label={filename(file())}
                      icon="x" testID="chat-clear-attachment" flat disabled={sending()} onPress={() => attachment.set(null)} />
                  }</If>
                </View>
                <ChatTools s={s} maxSize={uploadLimits(s.app.account()?.policies?.maxFileSizeMb).maxSize} disabled={sending() || composing()}
                  attach={attachment.set} insert={emoji => { input?.focus(); input?.insertText(emoji); }} />
                <Button label="发送" testID="chat-send" icon="send" primary round busy={sending()} disabled={!canSend()} onPress={() => void send()} />
              </View>
            </View>
          </If>
        </If>
      </View>
      </View>
    </View>
  );
}

export function Rooms(p: { app: AppModel; path: string }) {
  const account = p.app.account();
  if (!account) return <Empty icon="lock" label="请先登录" />;
  const s = scope(p.app, p.path, account.id);
  const target = parse(p.path);
  const folderId = directoryRoute.exec(p.path)?.[1];
  const fileId = fileRoute.exec(p.path)?.[1];
  const messageId = messageRoute.exec(p.path)?.[1];
  if (fileId) return <DriveFilePage s={s} id={fileId} editor={(action, trail, close, done) =>
    <EditDrive s={s} action={action} trail={trail} close={close} done={done} />} />;
  if (folderId) return <Directory s={s} id={folderId} />;
  return (
    <FadeIn style={{ flex: 1 }}>
      <If when={s.owns()}>
        <If when={p.path === "/my/drive" || p.app.account()?.policies?.chatAvailability !== "unavailable"}
          else={<Empty icon="lock" label="此服务器或者账户还未开启心链功能。" />}>
          {p.path === "/my/drive" ? <Drive s={s} /> : target ? <Thread s={s} target={target} /> :
            messageId ? <SingleMessage s={s} id={messageId} render={message => <Bubble s={s} message={message} />} /> :
              <ChatDirectory s={s} history={() => <History s={s} />} />}
        </If>
      </If>
    </FadeIn>
  );
}
