// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { batch, effect, Scroll, signal, Text, untracked, View } from "nsh";
import { Dialog } from "nsh/base";
import type { AppModel } from "../app/model";
import type { User } from "../camp/types";
import type { Conversation } from "../camp/rooms";
import { birthdayLimit, type Birthday } from "../camp/widgets";
import { Avatar } from "../ui/Avatar";
import { Button, Empty, Icon, Loading, MenuAction, Tool } from "../ui/control";
import { DateSeparator } from "../ui/DateSeparator";
import { MediaActive, mediaHidden } from "../ui/media";
import { RichText } from "../ui/RichText";
import { accent, center, colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { relativeTime } from "../ui/time";
import { Retry, widgetQuery } from "./WidgetsData";

const handle = (user: User) => "@" + user.username + (user.host ? "@" + user.host : "");
const profile = (app: AppModel, user: User) => app.openPage("/" + handle(user));

function Lists(p: { app: AppModel; close(): void }) {
  const lists = widgetQuery(() => p.app.widgetData().lists());
  return <Dialog testID="widget-lists" accessibilityLabel="选择列表" onCancel={p.close}
    backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), margin: "auto", width: 420, maxWidth: "92%", maxHeight: "90%", padding: 16 }}>
    <View style={[row, { marginBottom: 8 }]}>
      <Tool icon="x" label="关闭" onPress={p.close} />
      <Text style={[type(15, colors().title, 700), { flex: 1, textAlign: "center", paddingRight: 32 }]}>选择列表</Text>
    </View>
    <Scroll style={{ maxHeight: 400, flexShrink: 1 }} scrollbar={scrollbar()} smoothWheel>
      <If when={lists.value()} else={<Retry failed={lists.failed()} retry={lists.retry} />}>{items =>
        <View>
          <If when={!items().length}><Text style={[type(), { textAlign: "center" }]}>无</Text></If>
          <Each of={items()} key={item => item.id}>{item =>
            <MenuAction testID={"widget-list-" + item().id} label={item().name} onPress={() => {
              p.app.setWidgetOptions({ ...p.app.widgetOptions(), userList: { listId: item().id } });
              p.close();
            }} />
          }</Each>
        </View>
      }</If>
    </Scroll>
  </Dialog>;
}

export function UserList(p: { app: AppModel; title(name: string): void }) {
  const listId = () => p.app.widgetOptions().userList?.listId ?? "";
  const pick = signal(false);
  const users = widgetQuery(() => listId() ? p.app.widgetData().userList(listId()) : Promise.resolve(null), () => listId() ? 60000 : 0, listId);
  effect(() => p.title(users.value()?.name || "魔王列表"));
  return <View style={{ padding: 16, minHeight: 70 }}>
    <If when={listId()} else={
      <Button primary label="选择列表" testID="widget-choose-list" onPress={() => pick.set(true)} />
    }>
      <If when={users.value()} else={<Retry failed={users.failed()} retry={users.retry} />}>{list =>
        <View style={[row, center, { flexWrap: "wrap", gap: 12 }]}>
          <Each of={list().users} key={user => user.id}>{user =>
            <View testID={"widget-user-" + user().id} role="link" accessibilityLabel={user().name || handle(user())}
              onPress={() => profile(p.app, user())} focusVisibleStyle={focus()} hoverStyle={{ opacity: 0.85 }}
              style={{ cursor: "pointer", borderRadius: 20 }}>
              <Avatar user={user()} size={40} status />
            </View>
          }</Each>
        </View>
      }</If>
    </If>
    <If when={pick()}><Lists app={p.app} close={() => pick.set(false)} /></If>
  </View>;
}

export function countdown(birthday: string, today: Date) {
  const [year, month, day] = birthday.split("-").map(Number);
  const begin = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.floor((+new Date(year, month - 1, day) - +begin) / 86_400_000);
  return days === 0 ? "今天" : days > 0 ? days + "天后" : -days + "天前";
}

function congratulate(app: AppModel, user: User) {
  if (app.sending() || app.uploading()) return;
  app.showComposer();
  const mention = handle(user) + " ";
  const text = app.draft().text;
  if (!text.startsWith(mention)) app.setText(mention + text);
}

export function Birthdays(p: { app: AppModel; revision: number }) {
  const active = MediaActive();
  const items = signal<Birthday[]>([]);
  const today = signal(new Date());
  const busy = signal(false);
  const failed = signal(false);
  const more = signal(false);
  let version = 0;
  async function load(append = false) {
    if (!active() || mediaHidden() || (append && (busy() || !more()))) return;
    const ticket = ++version;
    const offset = append ? items().length : 0;
    if (!append) today.set(new Date());
    busy.set(true);
    failed.set(false);
    try {
      const page = await p.app.widgetData().birthdays(p.app.widgetOptions().birthdayFollowings?.period ?? "3day", today(), offset);
      if (ticket !== version) return;
      const next = append ? page.filter(user => !items().some(old => old.id === user.id)) : page;
      batch(() => { items.set(append ? [...items(), ...next] : next); more.set(page.length === birthdayLimit && !!next.length); });
    } catch { if (ticket === version) failed.set(true); }
    finally { if (ticket === version) busy.set(false); }
  }
  effect(() => {
    p.revision;
    p.app.widgetOptions().birthdayFollowings?.period;
    if (!active() || mediaHidden()) return;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      untracked(() => void load());
      const tomorrow = new Date();
      tomorrow.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, Math.max(1, +tomorrow - Date.now()));
    }
    refresh();
    return () => { version++; clearTimeout(timer); };
  });
  return <Scroll testID="widget-birthdays" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
    onScroll={e => {
      if (p.app.ui().infiniteScroll && !failed() && e.offset.y + e.size.height >= e.contentSize.height - 60) void load(true);
    }}>
    <Each of={items()} key={it => it.id}>{(item, index) =>
      <View>
        <DateSeparator previous={items()[index() - 1]?.birthday} next={item().birthday} />
        <View style={[row, { borderBottomWidth: 0.5, borderBottomColor: colors().divider }]}>
          <View role="link" testID={"widget-birthday-user-" + item().id} accessibilityLabel={handle(item().user)}
            onPress={() => profile(p.app, item().user)} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}
            style={[row, { flex: 1, padding: 16, gap: 12, cursor: "pointer" }]}>
            <Avatar user={item().user} status size={34} />
            <View style={{ flex: 1 }}>
              <RichText plain lines={1} author={item().user} text={item().user.name || item().user.username}
                emojis={item().user.emojis} size={12.6} open={p.app.openPage} origin={p.app.origin()} />
              <Text style={[type(12, colors().navText), { numberOfLines: 1 }]}>{countdown(item().birthday, today()) + " / " + handle(item().user)}</Text>
            </View>
          </View>
          <Tool testID={"widget-birthday-post-" + item().id} icon="confetti" label="发帖" color={colors().onAccent} size={40}
            style={{ ...accent(), borderRadius: 20, marginRight: 16 }} disabled={p.app.sending() || p.app.uploading()}
            onPress={() => congratulate(p.app, item().user)} />
        </View>
      </View>
    }</Each>
    <If when={busy()}><Loading /></If>
    <If when={failed()}><Button flat label="重试" onPress={() => void load(!!items().length && more())} /></If>
    <If when={!busy() && !failed() && !items().length}><Empty icon="cake" label="无" /></If>
    <If when={more() && !busy() && !failed()}>
      <Button flat label="查看更多" testID="widget-birthday-more" onPress={() => void load(true)} />
    </If>
  </Scroll>;
}

function ChatItem(p: { app: AppModel; item: Conversation }) {
  const item = () => p.item;
  const target = () => item().target;
  const user = () => item().peer ?? item().message.sender;
  const unread = () => item().unread && !item().message.mine;
  const message = () => item().message;
  return <View role="link" testID={"widget-chat-" + target().kind + "-" + target().id} accessibilityLabel={item().title}
    onPress={() => p.app.openPage("/chat/" + target().kind + "/" + target().id)} focusVisibleStyle={focus()}
    style={[row, fade(), { paddingHorizontal: 16, paddingVertical: 12, gap: 16, opacity: unread() ? 1 : 0.8, cursor: "pointer" }]}
    hoverStyle={{ backgroundColor: colors().highlight }}>
    <If when={user()}>{person => <Avatar user={person()} status size={40} />}</If>
    <View style={{ flex: 1 }}>
      <View style={[row, { gap: 5 }]}>
        <If when={target().kind === "room"}><Icon name="users" size={12} /></If>
        <Text style={[type(11.2, colors().title, 700), { flexShrink: 1, numberOfLines: 1 }]}>{item().title}</Text>
        <If when={item().peer}>{peer =>
          <Text style={[type(10, colors().navText), { flexShrink: 2, numberOfLines: 1 }]}>{handle(peer())}</Text>
        }</If>
        <View style={{ flex: 1 }} />
        <Text style={type(9.6, colors().navText)}>{relativeTime(message().createdAt)}</Text>
      </View>
      <View style={[row, { gap: 4 }]}>
        <If when={message().mine}><Text style={type(11.2, colors().accent)}>你:</Text></If>
        <If when={message().locked}><Icon name="lock" size={12} /></If>
        <If when={item().peer && !message().locked}>
          <Icon name="lock-open" size={11} /><Text style={type(10, colors().navText)}>未加密</Text>
        </If>
        <Text style={[type(12.3), { flex: 1, numberOfLines: 2 }]}>
          {message().locked ? "加密消息" : message().deleted ? "消息已撤回" : message().text || message().file?.name}
        </Text>
      </View>
    </View>
    <If when={unread()}>
      <View style={{ position: "absolute", top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: colors().accent }} />
    </If>
  </View>;
}

export function WidgetChat(p: { app: AppModel }) {
  const active = MediaActive();
  const history = signal<Conversation[]>([]);
  const requests = signal<Conversation[]>([]);
  const showing = signal(false);
  const busy = signal(false);
  const failed = signal(false);
  const next = signal<string | undefined>();
  let revision = 0;
  async function load(append = false) {
    const me = p.app.account();
    if (!me || !active() || mediaHidden() || me.policies?.chatAvailability === "unavailable") return;
    const api = p.app.rooms();
    const run = ++revision;
    busy.set(true);
    failed.set(false);
    try {
      const [users, rooms, incoming] = await Promise.all([
        append ? undefined : api.history(me.id, "user"),
        append ? undefined : api.history(me.id, "room"),
        api.history(me.id, "requests", append ? next() : undefined),
      ]);
      if (run !== revision || me.id !== p.app.account()?.id) return;
      if (users && rooms) history.set([...users.rows, ...rooms.rows].sort((a, b) => b.message.id > a.message.id ? 1 : -1));
      requests.set(append ? [...requests(), ...incoming.rows] : incoming.rows);
      next.set(incoming.next);
      if (!requests().length) showing.set(false);
    } catch { if (run === revision) failed.set(true); }
    finally { if (run === revision) busy.set(false); }
  }
  effect(() => {
    p.app.roomsRevision();
    if (!active() || mediaHidden()) return;
    untracked(() => void load());
    return () => { revision++; };
  });
  return <View style={{ gap: 8, minHeight: 60 }}>
    <If when={requests().length}>
      <View testID="widget-chat-requests" role="button" accessibilityLabel={showing() ? "历史记录" : "私信请求"}
        style={[row, { paddingHorizontal: 20, paddingVertical: 14, gap: 10, cursor: "pointer" }]} focusVisibleStyle={focus()}
        hoverStyle={{ backgroundColor: colors().highlight }} onPress={() => showing.update(open => !open)}>
        <Icon name={showing() ? "arrow-left" : "mail"} size={16} />
        <Text style={[type(14, showing() ? colors().accent : colors().title, 700), { flex: 1 }]}>私信请求</Text>
        <Text style={type(14, colors().accent, 700)}>{requests().length + (next() ? "+" : "")}</Text>
        <If when={!showing()}><Icon name="chevron-right" size={16} /></If>
      </View>
    </If>
    <Each of={showing() ? requests() : history()} key={item => item.message.id}>{item =>
      <ChatItem item={item()} app={p.app} />
    }</Each>
    <If when={showing() && next()}><Button label="查看更多" busy={busy()} onPress={() => void load(true)} /></If>
    <If when={failed()}><Button label="重试" onPress={() => void load()} /></If>
    <If when={!history().length && !requests().length && !failed()}>
      <If when={busy()} else={<Empty icon="messages" label="没有历史记录" />}><Loading /></If>
    </If>
  </View>;
}
