// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Clipboard, computed, effect, Scroll, signal, Text, View, windowSize, type ScrollRef } from "nsh";
import { reduceMotion, blurEffect } from "../ui/preferences";
import { Dialog, Input } from "nsh/base";
import type { AppModel } from "../app/model";
import type { Antenna, UserList } from "../camp/collections";
import { canViewReactions, type Profile, type ProfileAction } from "../camp/discovery";
import { canAdminister, type ManagedRole } from "../camp/administration";
import { EmbedDialog } from "./PostActions";
import { Avatar } from "../ui/Avatar";
import { Confirm } from "../ui/Confirm";
import { Button, Empty, Icon, MenuAction, Switch, Tool, type IconName } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, fade, fill, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";

type Tab = { key: string; title: string; icon: IconName; id?: string };

export function ProfileTabs(p: { app: AppModel; user: Profile; section?: string }) {
  const current = () => p.section || "home";
  const base = () => "/@" + encodeURIComponent(p.user.username) + (p.user.host ? "@" + encodeURIComponent(p.user.host) : "");
  const tabs = computed(() => {
    const items: Tab[] = [
      { key: "home", title: "概览", icon: "home" },
      { key: "notes", title: "帖子", icon: "pencil", id: "tab-notes" },
      { key: "files", title: "文件", icon: "photo" },
      { key: "activity", title: "活动", icon: "chart-line" },
    ];
    if (!p.user.host) items.push({ key: "achievements", title: "成就", icon: "medal" });
    if (canViewReactions(p.app.account(), p.user)) items.push({ key: "reactions", title: "回应", icon: "mood-happy" });
    items.push({ key: "clips", title: "便签", icon: "paperclip" }, { key: "lists", title: "列表", icon: "list", id: "tab-lists" });
    if (!p.user.host) items.push(
      { key: "pages", title: "页面", icon: "news" },
      { key: "flashs", title: "Play", icon: "player-play", id: "play" },
      { key: "gallery", title: "相册", icon: "icons" },
    );
    items.push({ key: "raw", title: "Raw", icon: "code" });
    return items;
  });
  const width = signal(0);
  const offset = signal(0);
  const cell = () => width() < 580 ? 64 : 76;
  const end = () => Math.max(0, cell() * tabs().length - width());
  let scroll: ScrollRef | undefined;
  function move(direction: number) {
    scroll?.scrollTo({ x: Math.max(0, Math.min(end(), offset() + direction * (width() - cell()))), animated: !reduceMotion() });
  }
  effect(() => {
    if (width() < 1) return;
    const x = tabs().findIndex(tab => tab.key === current()) * cell();
    const frame = requestAnimationFrame(() => scroll?.scrollTo({
      x: Math.min(end(), Math.max(0, x + cell() * 1.5 - width())), animated: false,
    }));
    return () => cancelAnimationFrame(frame);
  });
  return (
    <View style={{ height: 46, backgroundColor: colors().panel, borderBottomWidth: 1, borderBottomColor: colors().divider }}>
      <Scroll horizontal testID="profile-tabs" ref={ref => { scroll = ref; }} scrollbar={false} style={fill}
        onLayout={e => width.set(e.bounds.size.width)} onScroll={e => offset.set(e.offset.x)}
        contentStyle={{ flexDirection: "row" }}>
        <Each of={tabs()} key={item => item.key}>
          {item => {
            const selected = () => item().key === current();
            const color = () => selected() ? colors().accent : colors().navText;
            return (
              <View role="link" testID={"profile-" + (item().id ?? item().key)} accessibilityLabel={item().title}
                accessibilityState={{ selected: selected() }} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}
                style={[center, row, fade(), { gap: 4, width: cell(), height: 45, cursor: "pointer" }]}
                onPress={() => { if (!selected()) p.app.openPage(base() + (item().key === "home" ? "" : "/" + item().key)); }}>
                <Icon name={item().icon} color={color()} size={15} />
                <Text style={type(13, color(), selected() ? 700 : 500)}>{item().title}</Text>
                <If when={selected()}>
                  <View style={{ position: "absolute", bottom: 0, width: 32, height: 3, borderRadius: 2, backgroundColor: colors().accent }} />
                </If>
              </View>
            );
          }}
        </Each>
      </Scroll>
      <If when={offset() > 1}><Tool label="向左" size={26} icon="chevron-left" testID="profile-tabs-prev" onPress={() => move(-1)}
        style={{ position: "absolute", top: 10, left: 0, backgroundColor: colors().panel }} /></If>
      <If when={offset() < end() - 1}><Tool label="向右" size={26} icon="chevron-right" testID="profile-tabs-next" onPress={() => move(1)}
        style={{ position: "absolute", top: 10, right: 0, backgroundColor: colors().panel }} /></If>
    </View>
  );
}

export function PublicProfileData(p: { app: AppModel; user: Profile }) {
  const u = p.user;
  const { id, username, host, name, createdAt, avatarUrl, bannerUrl, description, isLocked, isBot, isCat, isSuspended,
    notesCount, followingCount, followersCount, fields, location, birthday, roles, publicReactions } = u;
  const values = { id, username, host, name, createdAt, avatarUrl, bannerUrl, description, isLocked, isBot, isCat, isSuspended,
    notesCount, followingCount, followersCount, fields, location, birthday, roles, publicReactions };
  return (
    <View testID="profile-raw-data" style={[sheet(), { padding: 16, gap: 12 }]}>
      <View style={[row, { gap: 12 }]}>
        <Avatar user={u} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={type(16, colors().title, 700)}>{name || username}</Text>
          <Text style={type(13, colors().navText)}>{"@" + username}</Text>
        </View>
      </View>
      <View style={[row, { gap: 8 }]}>
        <Text style={type(13, colors().navText)}>ID</Text>
        <Text style={[type(), { flex: 1 }]}>{id}</Text>
        <Tool icon="copy" label="复制魔王 ID" testID="profile-copy-id" onPress={() => {
          void Clipboard.writeText(id).then(result => { if (result === "written") p.app.inform("已复制到剪贴板"); });
        }} />
      </View>
      <If when={createdAt}><Text style={type(13)}>{absoluteTime(createdAt!)}</Text></If>
      <Text style={type(16, colors().title, 700)}>Raw</Text>
      <Text style={type(13)}>{JSON.stringify(values, null, 2)}</Text>
    </View>
  );
}

const periods: [string, number][] = [
  ["永久", 0], ["10分钟", 10], ["1 小时", 60], ["1天", 1440], ["1 周", 10080],
];
const rolePeriods: [string, number][] = [["永久", 0], ["1 小时", 60], ["1天", 1440], ["1 周", 10080], ["1个月", 43200]];
const fields = { roles: "角色", assign: "截止时间", memo: "编辑备注", report: "举报", mute: "隐藏时长", lists: "添加至列表", antennas: "添加到天线" };
type Panel = keyof typeof fields;
type Entry = { id: string; icon: IconName; label: string; run(): void };

export function ProfileMenu(p: { app: AppModel; user: Profile; refresh(user: Profile): void }) {
  const app = p.app;
  const api = app.discovery();
  const me = app.account()?.id;
  const self = p.user.id === me;
  const userId = p.user.id;
  const canonical = "@" + p.user.username + (p.user.host ? "@" + p.user.host : "");
  const host = p.user.host ?? new URL(app.origin()).host;
  const busy = signal(false);
  const panel = signal<Panel | null>(null);
  const text = signal("");
  const period = signal(0);
  const confirm = signal<{ label: string; action: ProfileAction } | null>(null);
  const embed = signal(false);
  const roles = signal<ManagedRole[]>([]);
  const chosenRole = signal<ManagedRole | null>(null);
  const moderate = () => canAdminister(app.account(), "/admin/user/" + userId);
  const lists = signal<UserList[]>([]);
  const antennas = signal<Antenna[]>([]);
  let disposed = false;
  cleanup(() => { disposed = true; });
  const live = () => !disposed && me === app.account()?.id;
  const close = () => panel.set(null);

  async function perform(work: () => Promise<void>) {
    if (busy() || !live()) return;
    busy.set(true);
    try {
      await work();
    } catch (err) {
      if (live()) app.inform(err instanceof Error ? err.message : "操作失败");
    } finally {
      if (live()) busy.set(false);
    }
  }

  function change(action: ProfileAction) {
    confirm.set(null);
    void perform(async () => {
      const result = api.changeProfile(userId, action);
      if (action.kind === "replies") await result;
      else await app.withDialog(result);
      if (!live()) return;
      close();
      const next = { ...p.user };
      switch (action.kind) {
        case "memo": next.memo = action.memo; break;
        case "mute": next.isMuted = action.enabled; break;
        case "renote-mute": next.isRenoteMuted = action.enabled; break;
        case "notify": next.notify = action.notify; break;
        case "replies": next.withReplies = action.withReplies; break;
        case "report": app.inform("内容已发送。感谢您提交信息。"); return;
        case "blocking":
        case "removeFollower": {
          // Both can invalidate related counts and follower-only fields.
          const latest = await api.byId(userId);
          if (live()) p.refresh(latest);
          if (live()) await app.refreshAccount();
          return;
        }
      }
      p.refresh(next);
    });
  }

  function copy(value: string) {
    void perform(async () => {
      const result = await Clipboard.writeText(value);
      if (live() && result === "written") app.inform("已复制到剪贴板");
    });
  }

  function open(view: Panel) {
    void perform(async () => {
      if (view === "roles") {
        if (!moderate() || self) return;
        const items = await app.administration().roles();
        if (!live() || !moderate()) return;
        roles.set(items.filter(r => r.target === "manual"));
      }
      if (view === "memo") text.set((await api.byId(userId)).memo ?? "");
      if (view === "report") text.set("");
      if (view === "mute") period.set(0);
      if (view === "lists") lists.set(await app.collections().lists({ limit: Number.MAX_SAFE_INTEGER }));
      if (view === "antennas") {
        const items = await app.collections().antennas({ limit: Number.MAX_SAFE_INTEGER });
        if (live()) antennas.set(items.filter(a => a.src === "users"));
      }
      if (live()) panel.set(view);
    });
  }
  function membership(list: UserList) {
    const add = !list.userIds?.includes(userId);
    void perform(async () => {
      await app.withDialog(app.collections().setMember(list.id, userId, add));
      if (live()) lists.update(items => items.map(item => item.id !== list.id ? item : {
        ...item, userIds: add ? [...(item.userIds ?? []), userId] : item.userIds.filter(id => id !== userId),
      }));
    });
  }
  function addToAntenna(item: Antenna) {
    const { name, src, userListId, keywords, excludeKeywords, caseSensitive, localOnly,
      withReplies, withFile, excludeBots, excludeNotesInSensitiveChannel } = item;
    void perform(async () => {
      await app.withDialog(app.collections().saveAntenna({
        name, src, userListId, keywords, excludeKeywords, caseSensitive, localOnly,
        withReplies, withFile, excludeBots, excludeNotesInSensitiveChannel, users: [...new Set([...item.users, canonical])],
      }, item.id));
      if (live()) close();
    });
  }
  function specified() {
    app.showSpecified(p.user);
  }
  function entries() {
    const actions: Entry[] = [
      { id: "copy-name", icon: "at", label: "复制魔王昵称", run: () => copy("@" + p.user.username + "@" + host) },
      { id: "copy-link", icon: "share", label: "复制个人资料链接", run: () => copy(app.origin() + "/" + canonical) },
      { id: "copy-rss", icon: "rss", label: "复制 RSS", run: () => copy(host + "/@" + p.user.username + ".atom") },
    ];
    if (moderate()) actions.unshift({ id: "moderation", icon: "user-exclamation", label: "管理",
      run: () => app.openPage("/admin/user/" + userId) });
    actions.push({ id: "embed", icon: "code", label: "嵌入", run: () => embed.set(true) });
    if (self) actions.push({ id: "qr", icon: "qrcode", label: "二维码", run: () => app.openPage("/qr") });
    if (app.account()?.policies?.canSearchNotes !== false) actions.push({
      id: "find", icon: "search", label: "搜索此魔王的帖子", run: () => app.openPage(
        "/search?userId=" + encodeURIComponent(userId) + "&username=" + encodeURIComponent(p.user.username)),
    });
    if (!me) return actions;
    actions.push(
      { id: "memo", icon: "pencil", label: fields.memo, run: () => open("memo") },
      { id: "lists", icon: "list", label: fields.lists, run: () => open("lists") },
      { id: "antennas", icon: "antenna", label: fields.antennas, run: () => open("antennas") },
    );
    if (self) {
      actions.push({ id: "edit", icon: "pencil", label: "编辑个人资料", run: () => app.openPage("/settings/profile") });
      return actions;
    }
    if (moderate()) actions.push({ id: "roles", icon: "badges", label: fields.roles, run: () => open("roles") });
    if (!p.user.host) {
      actions.push(
        { id: "replies", icon: "messages", label: "在时间线中显示对他人的回复",
          run: () => change({ kind: "replies", withReplies: !p.user.withReplies }) },
        { id: "notify", icon: p.user.notify === "normal" ? "bell-off" : "bell",
          label: p.user.notify === "normal" ? "关闭发帖通知" : "开启发帖通知",
          run: () => change({ kind: "notify", notify: p.user.notify === "normal" ? "none" : "normal" }) },
        { id: "specified", icon: "pencil-plus", label: "提及该魔王并发帖", run: specified },
      );
      if (app.account()?.policies?.chatAvailability === "available" && p.user.canChat) {
        actions.push({ id: "chat", icon: "messages", label: "心链", run: () => app.openPage("/chat/user/" + encodeURIComponent(userId)) });
      }
    }
    actions.push(
      { id: "mute", icon: p.user.isMuted ? "eye" : "eye-off", label: p.user.isMuted ? "取消隐藏" : "屏蔽",
        run: () => p.user.isMuted ? change({ kind: "mute", enabled: false }) : open("mute") },
      { id: "renote-mute", icon: p.user.isRenoteMuted ? "repeat" : "repeat-off", label: p.user.isRenoteMuted ? "取消隐藏转帖" : "隐藏转帖",
        run: () => change({ kind: "renote-mute", enabled: !p.user.isRenoteMuted }) },
      { id: "block", icon: "ban", label: p.user.isBlocking ? "取消屏蔽" : "屏蔽",
        run: () => confirm.set({ label: p.user.isBlocking ? "确定要取消屏蔽吗？" : "确定要屏蔽吗？",
          action: { kind: "blocking", enabled: !p.user.isBlocking } }) },
    );
    if (p.user.isFollowed) actions.push({ id: "remove-follower", icon: "user-off", label: "移除关注者",
      run: () => confirm.set({ label: "你想取消关注吗？", action: { kind: "removeFollower" } }) });
    actions.push({ id: "report", icon: "flag", label: fields.report, run: () => open("report") });
    return actions;
  }
  function apply() {
    if (panel() === "assign") {
      const role = chosenRole();
      if (!role || self || !moderate()) return;
      const expiresAt = period() ? Date.now() + period() * 60000 : null;
      close();
      void perform(() => app.withDialog(app.administration().assign(userId, role.id, expiresAt)));
    } else if (panel() === "mute") change({ kind: "mute", enabled: true, expiresAt: period() ? Date.now() + period() * 60000 : null });
    else if (panel() === "memo") change({ kind: "memo", memo: text() });
    else if (panel() === "report" && text().trim()) change({ kind: "report", comment: text() });
  }
  return (
    <View>
      <Popup placement="bottom" width={Math.min(270, windowSize().width - 32)}
        trigger={toggle => <Tool icon={busy() ? "loader-2" : "dots"} spin={busy()} disabled={busy()}
          label="更多" size={32} testID="profile-menu" color="#ffffff" onPress={toggle} />}>
        {hide => (
          <Scroll testID="profile-actions" smoothWheel scrollbar={scrollbar()} style={{ maxHeight: Math.min(632, windowSize().height - 196) }}>
            <Each of={entries()} key={action => action.id}>
              {action => (
                <If when={action().id === "replies"} else={
                  <If when={action().id === "embed"} else={
                    <MenuAction testID={"profile-" + action().id} label={action().label} icon={action().icon}
                      onPress={() => { const run = action().run; hide(); run(); }} />
                  }>
                    <Popup placement="right" trigger={toggle =>
                      <MenuAction testID="profile-embed" icon="code" label="嵌入" onPress={toggle} />}>
                      {dismiss => <MenuAction testID="profile-embed-posts" label="此魔王的帖子" icon="notes"
                        onPress={() => { const run = action().run; dismiss(); hide(); run(); }} />}
                    </Popup>
                  </If>
                }>
                  <Switch testID="profile-replies" enabled={!!p.user.withReplies} label={action().label}
                    style={{ paddingHorizontal: 12 }} onPress={() => { hide(); change({ kind: "replies", withReplies: !p.user.withReplies }); }} />
                </If>
              )}
            </Each>
          </Scroll>
        )}
      </Popup>
      <If when={embed()}>
        <EmbedDialog app={app} kind="user-timeline" id={userId} title={p.user.name || canonical}
          body={p.user.description ?? canonical} close={() => embed.set(false)} copy={copy} />
      </If>
      <If when={confirm()}>
        {question => <Confirm id="profile-action" label={question().label} description={question().label}
          cancel={() => confirm.set(null)} confirm={() => change(question().action)}>
          <Text style={type()}>{question().label}</Text>
        </Confirm>}
      </If>
      <If when={panel()}>
        {view => (
          <Dialog testID="profile-panel" accessibilityLabel={fields[view()]} animation={reduceMotion() ? "none" : "fade"}
            backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }} onCancel={close}
            style={{ ...sheet(), alignSelf: "center", margin: "auto", padding: 20, gap: 16,
              width: Math.min(windowSize().width - 44, 460), maxHeight: windowSize().height - 48 }}>
            <View style={[row, { gap: 10 }]}>
              <Tool testID="profile-panel-cancel" icon="x" label="取消" onPress={close} />
              <Text style={[type(16, colors().title, 700), { flex: 1, numberOfLines: 1 }]}>
                {fields[view()]}{view() === "report" ? " " + canonical : view() === "assign" ? ": " + chosenRole()?.name : ""}
              </Text>
            </View>
            <If when={view() === "memo" || view() === "report"}>
              <Input testID="profile-panel-input" multiline readonly={busy()} value={text()} onChange={e => text.set(e.value)}
                accessibilityLabel={fields[view()]} maxLength={view() === "report" ? 2048 : undefined}
                placeholder={view() === "report" ? "请填写举报的详细原因。如果有对方发的帖子，请同时填写 URL 地址。" : "备注"}
                style={{ ...type(), height: 144, padding: 12, borderColor: colors().divider, borderWidth: 1, borderRadius: 8 }} />
            </If>
            <If when={view() === "mute" || view() === "assign"}>
              <Each of={view() === "assign" ? rolePeriods : periods}>{option => <MenuAction label={option()[0]} icon="clock" testID={"profile-duration-" + option()[1]}
                active={period() === option()[1]} onPress={() => period.set(option()[1])} />}</Each>
            </If>
            <If when={view() === "roles" || view() === "lists" || view() === "antennas"} else={
              <Button round primary label={view() === "report" ? "发送" : "OK"} testID="profile-panel-save" busy={busy()}
                onPress={apply} disabled={view() === "report" && !text().trim()} style={{ alignSelf: "center", minWidth: 96 }} />
            }>
              <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: Math.min(440, windowSize().height - 180) }}>
                <If when={view() === "roles"}>
                  <If when={!roles().length}><Empty label="无" icon="badges" /></If>
                  <Each of={roles()} key={item => item.id}>
                    {item => <MenuAction testID={"profile-role-" + item().id} label={item().name} icon="badges"
                      disabled={busy()} onPress={() => { chosenRole.set(item()); period.set(0); panel.set("assign"); }} />}
                  </Each>
                </If>
                <If when={view() === "lists"} else={<If when={view() === "antennas"}>
                  <View>
                    <If when={!antennas().length}><Empty label="无" icon="antenna" /></If>
                    <Each of={antennas()} key={item => item.id}>
                      {antenna => <MenuAction testID={"profile-antenna-" + antenna().id} label={antenna().name}
                        icon="antenna" disabled={busy()} onPress={() => addToAntenna(antenna())} />}
                    </Each>
                  </View>
                </If>}>
                  <If when={!lists().length}><Empty label="无" icon="list" /></If>
                  <Each of={lists()} key={item => item.id}>
                    {list => <Switch testID={"profile-list-" + list().id} label={list().name} enabled={!!list().userIds?.includes(userId)}
                      disabled={busy()} onPress={() => membership(list())} />}
                  </Each>
                </If>
              </Scroll>
            </If>
          </Dialog>
        )}
      </If>
    </View>
  );
}
