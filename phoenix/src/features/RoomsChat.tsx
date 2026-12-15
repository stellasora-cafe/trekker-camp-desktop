// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Clipboard, effect, network, Picker, Scroll, signal, Text, untracked, View, type JSX } from "nsh";
import { Dialog, Input } from "nsh/base";
import { CampError } from "../camp/errors";
import type { Attachment, Folder, Message, Room, RoomList, Target } from "../camp/rooms";
import type { DriveFile, User } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Confirm } from "../ui/Confirm";
import { Button, Empty, Icon, Loading, MenuAction, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { RichText } from "../ui/RichText";
import { mediaHidden } from "../ui/media";
import { center, colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { EmojiPopup } from "./EmojiPicker";
import type { Scope } from "./Rooms";

type Section = { s: Scope };
const readable = (e: unknown) => e instanceof CampError ? e.code === "UPGRADE_REQUIRED" ? "心链状态已更新，请重试。" : e.message : "出错了";
type PageScope = Pick<Scope, "app" | "current" | "owns">;
const available = (s: PageScope) => (s.app.account()?.policies?.chatAvailability ?? "available") === "available";
const active = (s: PageScope) => s.current() && !mediaHidden() && network().online && available(s);

function local(s: PageScope) {
  let mounted = true;
  cleanup(() => { mounted = false; });
  const current = () => mounted && s.current();
  const enabled = () => mounted && active(s);
  const busy = signal(false);
  const error = signal("");
  async function request<T>(run: () => Promise<T>, done: (result: T) => void, dialog = false) {
    if (!current() || busy()) return;
    busy.set(true);
    error.set("");
    try {
      const result = await (dialog ? s.app.withDialog(run()) : run());
      if (mounted && s.owns()) done(result);
    } catch (e) {
      if (current()) error.set(readable(e));
    } finally { if (mounted) busy.set(false); }
  }
  return { current, enabled, busy, error, request };
}

function tabs<T extends string>(options: [T, string][], id: string) {
  const selected = signal(options[0][0]);
  const controls = () => <View style={[row, { flexWrap: "wrap", paddingHorizontal: 8, gap: 2, backgroundColor: colors().panel }]}>
    <Each of={options} key={entry => entry[0]}>{entry =>
      <View role="button" testID={id + "-" + entry()[0]} accessibilityLabel={entry()[1]}
        style={[center, fade(), { paddingHorizontal: 8, height: 42, minWidth: 46, cursor: "pointer",
          borderBottomWidth: 3, borderColor: selected() === entry()[0] ? colors().accent : "transparent" }]}
        focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().tinted }} onPress={() => selected.set(entry()[0])}>
        <Text style={type(13, selected() === entry()[0] ? colors().accent : colors().navText, 600)}>{entry()[1]}</Text>
      </View>
    }</Each>
  </View>;
  return { selected, controls };
}

function Entry(p: { label: string; id: string; value: string; set(v: string): void; disabled?: boolean;
  multiline?: boolean; max?: number; compose?(v: boolean): void; submit?(): void }) {
  let composing = false;
  return <Input accessibilityLabel={p.label} testID={p.id} value={p.value} placeholder={p.label}
    multiline={p.multiline} readonly={p.disabled} maxLength={p.max}
    onChange={e => p.set(e.value)} onCompositionChange={e => { composing = e.composing; p.compose?.(composing); }}
    onSubmit={() => { if (!composing) p.submit?.(); }}
    style={{ ...type(), minHeight: p.multiline ? 112 : 40, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: colors().panel,
      borderWidth: 1, borderColor: colors().border, borderRadius: 8, caretColor: colors().accent }} focusStyle={{ borderColor: colors().accent }} />;
}

function Person(p: Section & { user: User; choose?(): void }) {
  return <View role="button" accessibilityLabel={p.user.name || p.user.username} testID={"chat-person-" + p.user.id}
    style={[row, { gap: 10, minHeight: 52, paddingHorizontal: 10, borderRadius: 8, cursor: "pointer" }]}
    hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}
    onPress={() => p.choose ? p.choose() : p.s.app.openPage("/@" + encodeURIComponent(p.user.username))}>
    <Avatar user={p.user} size={36} />
    <View style={{ flex: 1 }}>
      <Text style={[type(14, colors().title, 600), { numberOfLines: 1 }]}>{p.user.name || p.user.username}</Text>
      <Text style={type(12, colors().navText)}>{"@" + p.user.username}</Text>
    </View>
  </View>;
}

function PersonDialog(p: Section & { choose(id: string): void; close(): void }) {
  const text = signal("");
  const rows = signal<User[]>([]);
  const busy = signal(false);
  const error = signal("");
  const composing = signal(false);
  effect(() => {
    const query = text().trim().replace(/^@/, "");
    rows.set([]);
    busy.set(false);
    error.set("");
    if (!query || composing() || !p.s.current()) return;
    let live = true;
    busy.set(true);
    const timer = setTimeout(() => {
      void p.s.app.searchLocalUsers(query).then(users => {
        if (live && p.s.owns()) rows.set(users.filter(u => u.id !== p.s.me && !u.host));
      }).catch(e => { if (live) error.set(readable(e)); }).finally(() => { if (live) busy.set(false); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  });
  return <Dialog testID="chat-people" accessibilityLabel="选择其他魔王" onCancel={p.close} closeOnEscape={!composing()}
    backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), width: 400, maxWidth: "92%", margin: "auto", gap: 12, padding: 18 }}>
    <View style={[row, { justifyContent: "space-between" }]}>
      <Text style={type(15, colors().title, 600)}>选择其他魔王</Text><Tool icon="x" label="关闭" onPress={p.close} />
    </View>
    <Entry label="搜索其他魔王" id="chat-person-query" value={text()} set={text.set} compose={composing.set} />
    <If when={busy()}><Loading /></If>
    <If when={error()}><Text style={type(13, colors().error)}>{error()}</Text></If>
    <Scroll style={{ maxHeight: 300 }} scrollbar={scrollbar()} smoothWheel>
      <If when={!busy() && text() && !rows().length && !error()}><Empty icon="users" label="无魔王" /></If>
      <Each of={rows()} key={u => u.id}>{user =>
        <Person s={p.s} user={user()} choose={() => p.choose(user().id)} />
      }</Each>
    </Scroll>
  </Dialog>;
}

export function StartChat(p: Section) {
  const state = local(p.s);
  const person = signal(false);
  const creating = signal(false);
  const name = signal("");
  const composing = signal(false);
  function create() {
    if (!name().trim() || composing() || !state.enabled()) return;
    void state.request(() => p.s.api.createRoom(name()), room => p.s.app.openPage("/chat/room/" + room.id));
  }
  return <If when={available(p.s)} else={<Text style={type(13, colors().info)}>此服务器或者账户内的心链为只读。无法发布新信息或创建及加入群聊。</Text>}>
    <View style={{ alignSelf: "center", paddingVertical: 6 }}>
      <Popup trigger={toggle => <Button primary round icon="plus" testID="chat-start" label="开始聊天" onPress={toggle} />}>
        {close => <View>
          <MenuAction icon="user" label="心链" hint="与其他魔王单独交流。" testID="chat-start-user" onPress={() => { close(); person.set(true); }} />
          <MenuAction icon="users" label="创建群聊" hint="支持多人同时交流。" testID="chat-start-room"
            onPress={() => { close(); name.set(""); state.error.set(""); creating.set(true); }} />
        </View>}
      </Popup>
      <If when={person()}><PersonDialog s={p.s} close={() => person.set(false)}
        choose={id => { person.set(false); p.s.app.openPage("/chat/user/" + id); }} /></If>
      <If when={creating()}>
        <Dialog accessibilityLabel="名称" testID="chat-create" onCancel={() => creating.set(false)} closeOnEscape={!composing() && !state.busy()}
          backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), width: 380, maxWidth: "92%", margin: "auto", gap: 12, padding: 20 }}>
          <Text style={type(15, colors().title, 600)}>名称</Text>
          <Entry label="名称" id="new-room-name" max={256} value={name()} set={name.set} compose={composing.set} disabled={state.busy()} />
          <If when={state.error()}><Text style={type(13, colors().error)}>{state.error()}</Text></If>
          <View style={[row, center, { gap: 8 }]}>
            <Button label="OK" primary round testID="new-room-ok" disabled={!name().trim() || composing()} busy={state.busy()} onPress={create} />
            <Button label="取消" round disabled={state.busy()} onPress={() => creating.set(false)} />
          </View>
        </Dialog>
      </If>
    </View>
  </If>;
}

function RoomListPage(p: Section & { kind: RoomList }) {
  const state = local(p.s);
  const rooms = signal<Room[]>([]);
  function refresh() { void state.request(() => p.s.api.rooms(p.kind), rooms.set); }
  effect(() => {
    const ready = p.s.current() && !mediaHidden() && network().online;
    p.s.app.roomsRevision();
    if (ready) untracked(refresh);
  });
  function accept(room: Room, act: "join" | "ignore") {
    if (!state.enabled()) return;
    void state.request(() => p.s.api.manage(room.id, act, state.enabled), () => {
      rooms.update(rows => rows.filter(r => r.id !== room.id));
      if (act === "join") p.s.app.openPage("/chat/room/" + room.id);
    }, act === "ignore");
  }
  return <Scroll style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} contentStyle={{ padding: 14, gap: 10 }}>
    <If when={state.busy() && !rooms().length}><Loading /></If>
    <If when={state.error()}><Empty icon="alert-circle" label={state.error()} action="重试" onPress={refresh} /></If>
    <If when={!state.busy() && !rooms().length && !state.error()}>
      <Empty icon="messages" label={p.kind === "invitations" ? "没有邀请" : "没有群聊"} />
    </If>
    <Each of={rooms()} key={room => room.id}>{room =>
      <View style={{ ...sheet(), gap: 10, padding: 14 }}>
        <View role="button" testID={"open-room-" + room().id} accessibilityLabel={room().name}
          onPress={() => p.s.app.openPage("/chat/room/" + room().id)} focusVisibleStyle={focus()}
          style={[row, { gap: 10, cursor: "pointer" }]}>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={type(15, colors().title, 600)}>{room().name || "群聊"}</Text>
            <If when={room().description}><Text style={type(13)}>{room().description}</Text></If>
          </View>
          <If when={room().owner}>{owner => <Avatar user={owner()} size={36} />}</If>
        </View>
        <If when={p.kind === "invitations" && available(p.s)}>
          <If when={room().protocolVersion === 0} else={
            <Button label="在浏览器中打开" icon="external-link" onPress={p.s.web} />
          }>
            <View style={[row, { gap: 8 }]}>
              <Button testID={"join-" + room().id} label="加入" primary icon="plus" disabled={state.busy()} onPress={() => accept(room(), "join")} />
              <Button testID={"ignore-" + room().id} label="忽略" danger icon="x" disabled={state.busy()} onPress={() => accept(room(), "ignore")} />
            </View>
          </If>
        </If>
      </View>
    }</Each>
  </Scroll>;
}

export function ChatDirectory(p: Section & { history: () => JSX.Element }) {
  const menu = tabs<"home" | RoomList>([["home", "首页"], ["invitations", "邀请"], ["joining", "已加入的群聊"], ["owned", "已创建的群聊"]], "chat");
  return <View style={{ flex: 1 }}>
    {menu.controls()}
    <Each of={[menu.selected()]} key={id => id}>{tab =>
      tab() === "home" ? p.history() : <RoomListPage s={p.s} kind={tab() as RoomList} />
    }</Each>
  </View>;
}

type InfoProps = Section & { room: Room; refresh(): void };
function Members(p: InfoProps) {
  const state = local(p.s);
  const inviting = signal(false);
  const roster = signal<Awaited<ReturnType<typeof p.s.api.members>> | null>(null);
  const owner = () => p.room.ownerId === p.s.me;
  function refresh() {
    void state.request(() => p.s.api.members(p.room.id, owner()), roster.set);
  }
  refresh();
  function invite(userId: string) {
    inviting.set(false);
    if (!owner() || !state.enabled()) return;
    void state.request(() => p.s.api.manage(p.room.id, "invite", state.enabled, { userId }),
      () => { void Promise.resolve().then(refresh); }, true);
  }
  return <Scroll style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} contentStyle={{ padding: 14, gap: 10 }}>
    <If when={owner() && available(p.s)}>
      <Button icon="plus" primary round testID="room-invite" style={{ alignSelf: "center" }} label="邀请其他魔王"
        disabled={state.busy()} onPress={() => inviting.set(true)} />
    </If>
    <If when={inviting()}><PersonDialog s={p.s} choose={invite} close={() => inviting.set(false)} /></If>
    <If when={state.busy()}><Loading /></If>
    <If when={state.error()}><Empty icon="info-triangle" label={state.error()} action="重试" onPress={refresh} /></If>
    <If when={p.room.owner}>{user => <Person s={p.s} user={user()} />}</If>
    <Each of={roster()?.members ?? []} key={member => member.id}>{member => <Person s={p.s} user={member().user} />}</Each>
    <If when={owner()}>
      <Text style={type(14, colors().title, 600)}>已发送的邀请</Text>
      <Each of={roster()?.invitations ?? []} key={entry => entry.id}>{entry => <Person s={p.s} user={entry().user} />}</Each>
    </If>
  </Scroll>;
}
function RoomInfo(p: InfoProps) {
  const state = local(p.s);
  const name = signal(p.room.name);
  const description = signal(p.room.description ?? "");
  const muted = signal(!!p.room.isMuted);
  const owner = () => p.room.ownerId === p.s.me;
  const canEdit = () => owner() && available(p.s) && !state.busy();
  const remove = signal(false);
  const leave = signal(false);
  const composition = signal(false);
  const cancel = () => { remove.set(false); leave.set(false); };
  function save() {
    if (!canEdit() || !name().trim() || composition()) return;
    void state.request(() => p.s.api.manage(p.room.id, "update", state.enabled, { name: name(), description: description() }), p.refresh, true);
  }
  function exit() {
    const action = remove() ? "delete" : "leave";
    cancel();
    void state.request(() => p.s.api.manage(p.room.id, action, state.enabled), () => p.s.app.openPage("/chat"), action === "delete");
  }
  function toggle() {
    const mute = !muted();
    void state.request(() => p.s.api.manage(p.room.id, "mute", state.enabled, { mute }), () => { muted.set(mute); p.refresh(); }, true);
  }
  return <Scroll style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel contentStyle={{ padding: 18, gap: 12 }}>
    <Text style={type()}>名称</Text>
    <Entry id="room-name" label="名称" max={256} value={name()} set={name.set} disabled={!canEdit()} compose={composition.set} />
    <Text style={type()}>描述</Text>
    <Entry id="room-description" label="描述" max={1024} value={description()} set={description.set} multiline disabled={!canEdit()} compose={composition.set} />
    <If when={state.error()}><Text style={type(13, colors().error)}>{state.error()}</Text></If>
    <If when={owner() && available(p.s)}>
      <Button label="保存" testID="room-save" primary disabled={!canEdit() || !name().trim() || composition()} onPress={save} />
    </If>
    <If when={available(p.s) && (owner() || p.s.app.account()?.isAdmin || p.s.app.account()?.isModerator)}>
      <Button danger label="删除群聊" testID="room-delete" disabled={state.busy()} onPress={() => remove.set(true)} />
    </If>
    <If when={!owner() && available(p.s)}>
      <Switch label="心链免打扰" enabled={muted()} testID="room-mute" disabled={state.busy()} onPress={toggle} />
      <Button label="退出群聊" danger testID="room-leave" disabled={state.busy()} onPress={() => leave.set(true)} />
    </If>
    <If when={remove() || leave()}>
      <Confirm id="room-exit" label={remove() ? "删除群聊" : "退出群聊"} description={p.room.name} cancel={cancel} confirm={exit}>
        <Text style={type(15)}>{remove() ? "要删掉「" + name() + "」吗？" : "你确定吗？"}</Text>
      </Confirm>
    </If>
  </Scroll>;
}

function RoomSearch(p: InfoProps & { render(m: Message): JSX.Element }) {
  const state = local(p.s);
  const query = signal("");
  const composing = signal(false);
  const matches = signal<Message[] | null>(null);
  function search() {
    if (!state.current() || !query().trim() || composing()) return;
    void state.request(() => p.s.api.search(p.s.me, p.room.id, query().trim(), state.current), matches.set);
  }
  return <View style={{ flex: 1, padding: 12, gap: 12 }}>
    <View style={[row, { gap: 8 }]}>
      <View style={{ flex: 1 }}>
        <Entry label="搜索心链" id="room-query" value={query()} set={query.set} compose={composing.set} submit={search} disabled={state.busy()} />
      </View>
      <Button label="搜索" primary icon="search" testID="room-search-submit" disabled={!query().trim() || composing()} busy={state.busy()} onPress={search} />
    </View>
    <If when={state.error()}><Text style={type(13, colors().error)}>{state.error()}</Text></If>
    <Scroll style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel contentStyle={{ gap: 14 }}>
      <If when={matches()?.length === 0}><Empty icon="messages" label="无" /></If>
      <Each of={matches() ?? []} key={m => m.id}>{msg => p.render(msg())}</Each>
    </Scroll>
  </View>;
}

export function roomTabs() {
  return tabs([["messages", "心链"], ["members", "成员"], ["search", "搜索"], ["info", "关于"]], "room-tab");
}
export function RoomPanel(p: InfoProps & { tab: string; render(m: Message): JSX.Element }) {
  return <Each of={[p.tab]} key={v => v}>{v => {
    if (v() === "members") return <Members s={p.s} room={p.room} refresh={p.refresh} />;
    if (v() === "info") return <RoomInfo s={p.s} room={p.room} refresh={p.refresh} />;
    return <RoomSearch s={p.s} room={p.room} refresh={p.refresh} render={p.render} />;
  }}</Each>;
}

export function ChooseDrive(p: { s: PageScope; id?: string; close(): void; pick(file: DriveFile): void }) {
  const state = local(p.s);
  const api = p.s.app.rooms();
  const prefix = p.id ?? "chat";
  const path = signal<Folder[]>([]);
  const files = signal<Awaited<ReturnType<typeof api.files>> | null>(null);
  const folders = signal<Awaited<ReturnType<typeof api.folders>> | null>(null);
  const filePages = signal<string[]>([]);
  const folderPages = signal<string[]>([]);
  function load(trail: Folder[], fileStack: string[] = [], folderStack: string[] = []) {
    if (state.busy()) return;
    const id = trail.at(-1)?.id ?? null;
    void state.request(() => Promise.all([api.files(id, fileStack.at(-1)), api.folders(id, folderStack.at(-1))]), ([rows, dirs]) => {
      path.set(trail);
      filePages.set(fileStack);
      folderPages.set(folderStack);
      files.set(rows);
      folders.set(dirs);
    });
  }
  load([]);
  return <Dialog testID={prefix + "-drive"} accessibilityLabel="选择文件" onCancel={p.close}
    backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), width: 440, maxWidth: "90%", maxHeight: "90%", margin: "auto", padding: 16, gap: 10 }}>
    <View style={[row, { gap: 8 }]}>
      <Tool label="上一级" icon="arrow-left" disabled={state.busy() || !path().length} onPress={() => load(path().slice(0, -1))} />
      <Text style={[type(15, colors().title, 600), { flex: 1 }]}>{path().at(-1)?.name ?? "选择文件"}</Text>
      <Tool label="关闭" icon="x" onPress={p.close} />
    </View>
    <If when={state.busy()}><Loading /></If>
    <If when={state.error()}><Empty icon="alert-circle" label={state.error()} action="重试" onPress={() => load(path())} /></If>
    <Scroll scrollbar={scrollbar()} smoothWheel style={{ maxHeight: 360, flexShrink: 1 }}>
      <Each of={folders()?.rows ?? []} key={dir => dir.id}>{dir =>
        <MenuAction icon="folder" label={dir().name} disabled={state.busy()} onPress={() => load([...path(), dir()])} />
      }</Each>
      <If when={folderPages().length || folders()?.next}>
        <View style={[row, center]}>
          <Tool label="上一页" icon="chevron-left" disabled={state.busy() || !folderPages().length} onPress={() => load(path(), filePages(), folderPages().slice(0, -1))} />
          <Tool label="下一页" icon="chevron-right" disabled={state.busy() || !folders()?.next} onPress={() => load(path(), filePages(), [...folderPages(), folders()!.next!])} />
        </View>
      </If>
      <Each of={files()?.rows ?? []} key={item => item.id}>{file =>
        <MenuAction icon={file().isSensitive ? "eye-off" : "file"} label={file().name} testID={prefix + "-pick-" + file().id} disabled={state.busy()}
          onPress={() => p.pick(file())} />
      }</Each>
      <If when={filePages().length || files()?.next}>
        <View style={[row, center]}>
          <Tool label="上一页" icon="chevron-left" disabled={state.busy() || !filePages().length} onPress={() => load(path(), filePages().slice(0, -1), folderPages())} />
          <Tool label="下一页" icon="chevron-right" disabled={state.busy() || !files()?.next} onPress={() => load(path(), [...filePages(), files()!.next!], folderPages())} />
        </View>
      </If>
      <If when={files()?.rows.length === 0 && folders()?.rows.length === 0}>
        <Empty icon="folder" label={path().length ? "此文件夹为空" : "网盘中无文件"} />
      </If>
    </Scroll>
  </Dialog>;
}

export function ChatTools(p: Section & { maxSize: number; disabled: boolean; attach(file: Attachment): void; insert(value: string): void }) {
  const drive = signal(false);
  const state = local(p.s);
  function upload() {
    void state.request(() => Picker.pickFiles({ multiple: false, limit: 1, maxSize: p.maxSize }), chosen => {
      if (!state.enabled() || p.disabled || !chosen.length) return;
      if (chosen[0].file) p.attach({ file: chosen[0].file });
      else p.s.app.inform("无法上传文件，超过文件大小限制。");
    });
  }
  return <View style={[row, { gap: 3 }]}>
    <Popup placement="top" trigger={toggle =>
      <Tool icon="photo-plus" label="添加附件" testID="chat-attach" disabled={p.disabled || state.busy()} onPress={toggle} />}>
      {close => <View>
        <MenuAction icon="upload" testID="chat-upload" label="本地上传" onPress={() => { close(); upload(); }} />
        <MenuAction icon="cloud" testID="chat-choose" label="从网盘中" onPress={() => { close(); drive.set(true); }} />
      </View>}
    </Popup>
    <EmojiPopup app={p.s.app} composing select={p.insert} trigger={toggle =>
      <Tool icon="mood-happy" label="添加表情符号" testID="chat-emoji" disabled={p.disabled} onPress={toggle} />} />
    <If when={drive()}>
      <ChooseDrive s={p.s} close={() => drive.set(false)}
        pick={file => { drive.set(false); if (state.enabled() && !p.disabled) p.attach({ drive: file }); }} />
    </If>
    <If when={state.error()}><Text style={type(12, colors().error)}>{state.error()}</Text></If>
  </View>;
}

export function MessageActions(p: Section & { item: Message; target: Target; refresh(): void }) {
  const state = local(p.s);
  const room = () => available(p.s) && p.target.kind === "room";
  function react(value: string, mine = false) {
    if (!state.enabled() || !room() || (!mine && p.item.reactions.some(r => r.user.id === p.s.me && r.reaction === value))) return;
    void state.request(() => {
      if (!mine) void p.s.app.sound.play("reaction");
      return p.s.api.react(p.target.id, p.item, value, mine, state.enabled);
    }, p.refresh);
  }
  return <View style={{ gap: 4 }}>
    <View style={[row, { gap: 2, flexWrap: "wrap" }]}>
      <Each of={p.item.reactions} key={r => r.user.id + "/" + r.reaction}>{r =>
        <View role="button" accessibilityLabel={r().reaction + " @" + r().user.username} disabled={!room() || state.busy()}
          onPress={() => react(r().reaction, r().user.id === p.s.me)} focusVisibleStyle={focus()}
          style={[row, { padding: 4, gap: 2, borderRadius: 8, cursor: "pointer", backgroundColor: r().user.id === p.s.me ? colors().tinted : colors().button }]}>
          <Avatar user={r().user} size={16} />
          <RichText text={r().reaction} size={15} origin={p.s.app.origin()} open={p.s.app.openPage} />
        </View>
      }</Each>
      <If when={room() && !p.item.mine}>
        <EmojiPopup app={p.s.app} reaction select={react} trigger={toggle =>
          <Tool icon="mood-plus" label="回应" size={25} glyph={15} testID={"chat-react-" + p.item.id} disabled={state.busy()} onPress={toggle} />} />
      </If>
      <If when={p.item.text || (p.item.mine && available(p.s))}>
        <Popup trigger={toggle => <Tool icon="dots" label="更多" size={25} glyph={15} testID={"chat-more-" + p.item.id} onPress={toggle} />}>
          {close => <View>
            <If when={p.item.text}>
              <MenuAction icon="copy" label="复制内容" onPress={() => { close(); void Clipboard.writeText(p.item.text); }} />
            </If>
            <If when={p.item.mine && available(p.s)}>
              <MenuAction danger icon="trash" label="删除" testID={"chat-delete-" + p.item.id} onPress={() => {
                close();
                if (state.enabled()) void state.request(() => p.s.api.removeMessage(p.item), p.refresh);
              }} />
            </If>
          </View>}
        </Popup>
      </If>
    </View>
    <If when={state.error()}><Text style={type(12, colors().error)}>{state.error()}</Text></If>
  </View>;
}

export function SingleMessage(p: Section & { id: string; render(message: Message, target: Target): JSX.Element }) {
  const state = local(p.s);
  const value = signal<Awaited<ReturnType<typeof p.s.api.message>> | null>(null);
  const load = () => void state.request(() => p.s.api.message(p.s.me, p.id), value.set);
  load();
  return <Scroll style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} contentStyle={{ maxWidth: 700, width: "100%", alignSelf: "center", padding: 18, gap: 12 }}>
    <If when={state.busy()}><Loading /></If>
    <If when={state.error()}><Empty icon="alert-circle" label={state.error()} action="重试" onPress={load} /></If>
    <If when={value()}>{entry =>
      <View style={{ gap: 10 }}>
        {p.render(entry().message, entry().target)}
        <Button label={entry().target.kind === "room" ? "群聊" : "心链"} icon="messages"
          onPress={() => p.s.app.openPage("/chat/" + entry().target.kind + "/" + entry().target.id)} />
      </View>
    }</If>
  </Scroll>;
}
