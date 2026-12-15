// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { effect, List, signal, Text, View } from "nsh";
import type { AppModel, NotificationTab } from "../app/model";
import type { CampNotification, Note, User } from "../camp/types";
import { WINDOWS } from "../app/window";
import { Avatar } from "../ui/Avatar";
import { Button, ControlPrefix, Empty, Icon, Loading, RemoteImage, type IconName } from "../ui/control";
import { RichText } from "../ui/RichText";
import { center, colors, contentWidth, focus, row, scrollbar, type } from "../ui/theme";
import { relativeTime } from "../ui/time";
import { achievements } from "./achievements";
import { ReactionLabel } from "./Reactions";
import { inset } from "./Reading";
import { DateSeparator } from "../ui/DateSeparator";
import { notificationFeed, type InboxItem } from "./NotificationFeed";
import { incomingRows } from "./StreamingTimeline";
import { NoteCard } from "./NoteCard";

const captions: Record<string, string> = {
  achievementEarned: "获得成就", follow: "你有新的关注者", receiveFollowRequest: "您收到了关注请求",
  followRequestAccepted: "您的关注请求被通过了", mention: "提到了你", reply: "回复了你的帖子",
  reaction: "回应了你的帖子", renote: "转发了你的帖子", quote: "引用了你的帖子",
  pollEnded: "问卷调查结果已生成。", login: "有新的登录", createToken: "访问令牌已创建", roleAssigned: "授予的角色",
  exportCompleted: "导出完成", scheduledNotePosted: "定时帖子已发布", scheduledNotePostFailed: "定时帖子发布失败",
  test: "测试通知", chatRoomInvitationReceived: "您已被邀请加入群聊",
};
const badges: Record<string, IconName> = {
  achievementEarned: "medal", follow: "plus", receiveFollowRequest: "clock", followRequestAccepted: "check",
  mention: "at", reply: "arrow-back-up", renote: "repeat", quote: "quote", login: "login-2", createToken: "key",
  pollEnded: "chart-arrows", scheduledNotePosted: "send", scheduledNotePostFailed: "alert-triangle",
  exportCompleted: "archive", chatRoomInvitationReceived: "messages", roleAssigned: "badges",
};
const events: Record<string, string> = {
  follow: "#36aed2", followRequestAccepted: "#36aed2", receiveFollowRequest: "#36aed2",
  renote: "#36d298", quote: "#36d298", reply: "#007aff", login: "#007aff", achievementEarned: "#cb9a11",
};
const exportsByName: Record<string, string> = {
  antenna: "天线", blocking: "已屏蔽的魔王", clip: "便签", customEmoji: "自定义表情符号", favorite: "收藏",
  following: "关注中", muting: "已隐藏的魔王", note: "帖子", userList: "列表",
};

export function notificationTitle(item: CampNotification) {
  if (item.type === "reaction:grouped") {
    const count = new Set(item.reactions?.map(r => r.user.id)).size;
    return count + (item.note?.reactionAcceptance === "likeOnly" ? "人赞了你的帖子" : " 人回应了");
  }
  if (item.type === "renote:grouped") return (item.users?.length ?? 0) + " 人转发了";
  if (item.type === "note") return "新的帖子: " + (item.note?.user.name || item.note?.user.username || "");
  if (item.type === "exportCompleted" && item.exportedEntity && exportsByName[item.exportedEntity]) {
    return "已完成 " + exportsByName[item.exportedEntity] + " 的导出";
  }
  if (item.type === "chatRoomInvitationReceived") return captions[item.type];
  return item.header || item.user?.name || item.user?.username || captions[item.type] || "旅人营地";
}

function summary(note: Note | null | undefined): string {
  if (!note) return "";
  if (note.deletedAt) return "(已删除的帖子)";
  if (note.isHidden) return "(隐藏的帖子)";
  if (note.channel?.isSensitive) return note.cw || "内容预警";
  let text = note.cw ?? note.text ?? "";
  if (note.files?.length) text += " (" + note.files.length + " 个文件)";
  if (note.poll) text += " (投票)";
  if (note.replyId) text += "\n\nRE: " + (note.reply ? summary(note.reply) : "...");
  if (note.renoteId) text += "\n\nRN: " + (note.renote ? summary(note.renote) : "...");
  return text;
}

function detail(item: CampNotification) {
  if (item.type === "achievementEarned") return achievements[item.achievement ?? ""] || item.achievement || "";
  if (item.type === "roleAssigned") return item.role?.name || "";
  if (item.type === "test") return "通知将会这样表示";
  if (item.type === "exportCompleted") return "显示文件";
  if (item.type === "createToken") return "如果不明白其用途，请遵循 “管理访问令牌” 的指示删除访问令牌。";
  if (item.type === "chatRoomInvitationReceived") return item.invitation?.room.name || "";
  if (item.type === "renote" || item.type === "renote:grouped") return summary(item.note?.renote ?? item.note);
  if (item.note) return summary(item.note);
  return item.body || (item.user ? captions[item.type] : "") || "";
}

function profile(user: User) {
  return "/@" + user.username + (user.host ? "@" + user.host : "");
}

const requests = new WeakMap<AppModel, ReturnType<typeof requestActions>>();
function requestActions(app: AppModel) {
  const done = signal(new Set<string>());
  const key = (item: CampNotification) => app.origin() + "/" + app.account()?.id + "/" + item.id;
  const pending = (item: CampNotification) => item.type === "receiveFollowRequest" && !!item.user?.id &&
    item.user.host == null && !done().has(key(item));
  function respond(item: CampNotification, action: "accept" | "reject") {
    if (!pending(item)) return;
    const id = key(item);
    const next = new Set(done());
    if (next.size >= WINDOWS.notifications) next.delete(next.values().next().value!);
    next.add(id);
    done.set(next);
    void app.collections().respond(action, item.user!.id).catch(() => {
      if (key(item) !== id) return;
      const after = new Set(done());
      after.delete(id);
      done.set(after);
    });
  }
  return { pending, respond };
}

function Participants(p: { app: AppModel; item: CampNotification; prefix: string }) {
  const people = () => p.item.reactions ?? (p.item.users ?? []).map(user => ({ user, reaction: "" }));
  return <View testID={p.prefix + "participants"} style={{ flexDirection: "row", flexWrap: "wrap" }}>
    <Each of={people()} key={r => r.user.id + "/" + r.reaction}>{r =>
      <View role="button" testID={p.prefix + "person-" + r().user.id + "-" + r().reaction} accessibilityLabel={"@" + r().user.username}
        onPress={() => p.app.openPage(profile(r().user))} focusVisibleStyle={focus()}
        style={{ marginTop: 8, marginRight: 8, width: 38, height: 38, cursor: "pointer" }}>
        <Avatar user={r().user} size={38} />
        <If when={r().reaction}>
          <View style={[center, { position: "absolute", bottom: -5, right: -5, borderRadius: 13, width: 26, height: 26,
            backgroundColor: colors().panel, borderWidth: 3, borderColor: colors().panel }]}>
            <ReactionLabel app={p.app} name={r().reaction} note={p.item.note} size={16} />
          </View>
        </If>
      </View>
    }</Each>
  </View>;
}

export function NotificationRow(p: { app: AppModel; item: CampNotification; widget?: boolean }) {
  const item = () => p.item;
  const width = signal(p.widget ? 315 : contentWidth() - 2 * inset());
  const small = () => width() <= 500;
  const pad = () => small() ? 12 : width() <= 600 ? 16 : 24;
  const size = () => small() ? 13.6 : 14.4;
  const user = () => ["pollEnded", "note"].includes(item().type) ? item().note?.user :
    item().user ?? (["roleAssigned", "achievementEarned", "exportCompleted", "login", "createToken", "scheduledNotePosted",
      "scheduledNotePostFailed"].includes(item().type) ? p.app.account() : null);
  const group = () => item().type === "reaction:grouped" || item().type === "renote:grouped";
  const renotes = () => item().type === "renote:grouped";
  const hearts = () => item().note?.reactionAcceptance === "likeOnly";
  const follow = () => ["follow", "followRequestAccepted", "receiveFollowRequest"].includes(item().type);
  const text = () => detail(item());
  const prefix = () => (p.widget ? "widget-" : "inbox-") + item().id + "-";
  const actions = requests.get(p.app) ?? requestActions(p.app);
  requests.set(p.app, actions);
  const bodyLink = () => {
    if (item().type === "achievementEarned") return "/my/achievements";
    if (item().type === "createToken") return "/settings/apps";
    if (item().type === "exportCompleted" && item().fileId) return "/my/drive/file/" + item().fileId;
    if (item().note) return "/notes/" + item().note!.id;
    return "";
  };
  const goUser = () => { if (user()) p.app.openPage(profile(user()!)); };
  const goBody = () => { if (bodyLink()) p.app.openPage(bodyLink()); };
  const quoted = () => ["reaction", "reaction:grouped", "renote", "renote:grouped", "pollEnded", "scheduledNotePosted"].includes(item().type);
  const target = () => item().type.startsWith("renote") ? item().note?.renote ?? item().note : item().note;
  return (
    <View testID={prefix() + "notification"} onLayout={e => width.set(e.bounds.size.width)}
      style={{ flexDirection: "row", paddingVertical: pad(), paddingHorizontal: width() > 600 ? 32 : pad(), gap: 8,
        backgroundColor: colors().panel, borderBottomWidth: 0.5, borderBottomColor: colors().divider }}>
      <View style={{ width: 42, height: 42 }}>
        <If when={group()}>
          <View style={[center, { width: 34, height: 34, borderRadius: 17,
            backgroundColor: renotes() ? "#36d298" : hearts() ? colors().love : "#e99a0b" }]}>
            <Icon name={renotes() ? "repeat" : hearts() ? "heart" : "plus"} size={15} color="#ffffff" />
          </View>
        </If>
        <If when={user()}>{person =>
          <View role="button" accessibilityLabel={"@" + person().username} onPress={goUser} focusVisibleStyle={focus()} style={{ cursor: "pointer" }}>
            <Avatar user={person()} size={42} />
          </View>
        }</If>
        <If when={!user() && item().icon}>
          <RemoteImage url={item().icon!} alt="" style={{ width: 42, height: 42, borderRadius: 6 }} />
        </If>
        <If when={badges[item().type] || item().reaction}>
          <View style={[center, { position: "absolute", width: 26, height: 26, borderRadius: 13, right: -5, bottom: -5,
            backgroundColor: item().reaction || item().role?.iconUrl ? colors().panel : events[item().type] ?? "#88a6b7",
            borderWidth: 3, borderColor: colors().panel }]}>
            <If when={item().reaction} else={
              <If when={item().role?.iconUrl} else={<Icon name={badges[item().type]} size={11} color="#ffffff" />}>
                <RemoteImage url={item().role!.iconUrl!} mode="contain" alt="" style={{ width: 16, height: 16 }} />
              </If>
            }>
              <ReactionLabel app={p.app} name={item().reaction!} size={16} note={item().note} />
            </If>
          </View>
        </If>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={[row, { gap: 6 }]}>
          <View role={item().user ? "button" : undefined} onPress={item().user ? goUser : undefined}
            style={{ flex: 1, minWidth: 0, cursor: item().user ? "pointer" : "default" }} focusVisibleStyle={focus()}>
            <Text style={[type(size()), { numberOfLines: 1 }]}>{notificationTitle(item())}</Text>
          </View>
          <Text style={[type(size() * 0.9), { opacity: 0.75 }]}>{relativeTime(item().createdAt)}</Text>
        </View>
        <If when={text()}>
          <View role={bodyLink() ? "button" : undefined} testID={prefix() + "body"} onPress={bodyLink() ? goBody : undefined}
            focusVisibleStyle={focus()} style={[row, { gap: 4, opacity: follow() ? 0.6 : 1, cursor: bodyLink() ? "pointer" : "default" }]}>
            <If when={quoted()}><View style={{ opacity: 0.5, transform: [{ rotate: "180deg" }] }}><Icon name="quote" size={8} /></View></If>
            <View style={{ minWidth: 0, flexShrink: 1 }}>
              <RichText text={text()} plain={item().type !== "app"} author={target()?.user} viewer={p.app.account()?.username} size={size()}
                lines={item().type === "app" ? undefined : 1} open={p.app.openPage} origin={p.app.origin()} emojis={target()?.emojis} />
            </View>
            <If when={quoted()}><View style={{ opacity: 0.5 }}><Icon name="quote" size={8} /></View></If>
          </View>
        </If>
        <If when={item().type === "followRequestAccepted" && item().message}>
          <View style={[row, { gap: 4, opacity: 0.6 }]}>
            <Icon name="quote" size={8} />
            <RichText text={item().message!} author={item().user} plain lines={1} size={size()} origin={p.app.origin()} open={p.app.openPage} />
            <Icon name="quote" size={8} />
          </View>
        </If>
        <If when={actions.pending(item())}>
          <View style={[row, { gap: 8, marginTop: 8, maxWidth: 300 }]}>
            <Button round primary testID={prefix() + "accept"} label="允许" icon="check" style={{ flex: 1 }}
              onPress={() => actions.respond(item(), "accept")} />
            <Button round danger testID={prefix() + "reject"} label="拒绝" icon="x" style={{ flex: 1 }}
              onPress={() => actions.respond(item(), "reject")} />
          </View>
        </If>
        <If when={group()}><Participants app={p.app} item={item()} prefix={prefix()} /></If>
      </View>
    </View>
  );
}

function hasCard(item: CampNotification) {
  return (item.type === "reply" || item.type === "quote" || item.type === "mention") &&
    item.note?.user?.id && item.note.reactions;
}

function card(item: InboxItem) {
  return "visibility" in item ? item : hasCard(item) ? item.note : undefined;
}

export function InboxList(p: { app: AppModel; widget?: boolean; tab: NotificationTab; filter: string; excludeTypes?: string[] }) {
  const app = p.app;
  const feed = notificationFeed(app, p.tab, p.filter, p.excludeTypes);
  const rows: () => InboxItem[] = feed.notifications;
  const arrival = incomingRows(rows);
  const failed = () => "failed" in feed && feed.failed();
  const notes = p.tab !== "all";
  const refreshing = signal(false);
  effect(() => { if (!feed.notificationsLoading()) refreshing.set(false); });
  function refresh() {
    if (feed.notificationsLoading()) return;
    feed.retry();
    refreshing.set(feed.notificationsLoading());
  }
  return (
    <List each={rows()} keyExtractor={n => n.id}
      testID={p.widget ? "widget-inbox" : "notifications"} estimatedItemSize={p.widget ? 66 : notes ? 147 : 88}
      style={{ flex: 1 }} contentStyle={p.widget ? {} : { paddingVertical: 24, paddingHorizontal: inset() }}
      smoothWheel scrollbar={scrollbar()} maintainVisibleContentPosition={{}}
      onRefresh={p.widget ? undefined : refresh} refreshing={refreshing()}
      onLoadMoreAtStart={() => { if (!p.widget && feed.newerNotifications()) feed.loadNewerNotifications(); }}
      header={() => (
        <If when={!p.widget && feed.newerNotifications()}>
          <Button flat label="查看更多" onPress={feed.loadNewerNotifications} busy={feed.notificationsLoading()} />
        </If>
      )}
      onLoadMore={() => { if (!p.widget && app.ui().infiniteScroll && feed.moreNotifications() && !feed.notificationsLoading() && !failed()) feed.loadNotifications(); }}
      empty={() => (
        <If when={feed.notificationsLoading()} else={
          <If when={failed()} else={<Empty icon={notes ? "pencil" : "bell"} label={notes ? "没有帖子" : "无通知"} />}>
            <Empty icon="alert-circle" label="加载失败" action="重试" onPress={feed.retry} />
          </If>
        }><Loading /></If>
      )}
      footer={() => (
        <If when={!p.widget && feed.moreNotifications()}>
          <Button flat label={failed() ? "重试" : "查看更多"} onPress={feed.loadNotifications} busy={feed.notificationsLoading()}
            style={{ backgroundColor: colors().panel, padding: 16, borderTopWidth: 0.5, borderTopColor: colors().divider }} />
        </If>
      )}>
      {(item, index) => {
        const motion = arrival(item().id);
        const end = () => !p.widget && !feed.moreNotifications() && index() === rows().length - 1;
        return (
          <View style={[motion, { overflow: "hidden", backgroundColor: colors().panel,
            borderTopLeftRadius: index() === 0 && !p.widget ? 12 : 0, borderTopRightRadius: index() === 0 && !p.widget ? 12 : 0,
            borderBottomLeftRadius: end() ? 12 : 0, borderBottomRightRadius: end() ? 12 : 0 }]}>
            <DateSeparator previous={rows()[index() - 1]?.createdAt} next={item().createdAt} />
            <If when={card(item())} else={<NotificationRow app={app} item={item() as CampNotification} widget={p.widget} />}>
              {note => (
                <ControlPrefix.Provider value={() => (p.widget ? "widget-" : "inbox-") + item().id + "-"}>
                  <View style={{ borderBottomWidth: 0.5, borderBottomColor: colors().divider }}>
                    <NoteCard app={app} note={note()} compact={p.widget} />
                  </View>
                </ControlPrefix.Provider>
              )}
            </If>
          </View>
        );
      }}
    </List>
  );
}

export function NotificationsPage(p: { app: AppModel; widget?: boolean; excludeTypes?: string[] }) {
  if (p.widget) return <Each of={[p.excludeTypes ?? []]} key={hidden => hidden.join(",") + "/" + p.app.ui().useGroupedNotifications}>
    {hidden => <InboxList app={p.app} tab="all" filter="" excludeTypes={hidden()} widget />}
  </Each>;
  const tab = p.app.notificationTab;
  const filter = () => tab() === "all" ? p.app.notificationFilter() : "";
  return (
    <Each of={[{ tab: tab(), filter: filter() }]} key={key => key.tab + "/" + key.filter + "/" + p.app.ui().useGroupedNotifications}>
      {key => <InboxList app={p.app} tab={key().tab} filter={key().filter} />}
    </Each>
  );
}
