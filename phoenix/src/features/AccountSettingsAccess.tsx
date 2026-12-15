// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { effect, signal, Text, untracked, View } from "nsh";
import { parseWordRules, type ClientSession, type Member, type NoticeRule, type Relation } from "../camp/accountSettings";
import { Avatar } from "../ui/Avatar";
import { Button, Empty, MenuAction, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { colors, focus, row, type } from "../ui/theme";
import { absoluteTime, relativeTime } from "../ui/time";
import { Choice, dataset, Entry, Feature, Folder, Group, settingsError, Status, type Section } from "./AccountSettingsControls";
import { MutedEmojis } from "./MutedEmojis";

function WordMute(p: Section & { field: "mutedWords" | "hardMutedWords" }) {
  const render = () => p.s.me()[p.field].map(item => Array.isArray(item) ? item.join(" ") : item).join("\n");
  const draft = signal(render());
  const error = signal("");
  const composing = signal(false);
  function save() {
    if (composing()) return;
    try {
      const rules = parseWordRules(draft());
      void p.s.save({ [p.field]: rules }, true, true).then(() => {
        if (p.s.owns() && JSON.stringify(rules) === JSON.stringify(p.s.me()[p.field])) draft.set(render());
      });
    } catch (e) { error.set(e instanceof Error ? e.message : "正则表达式错误"); }
  }
  return <View style={{ gap: 8 }}>
    <Text style={type(13, colors().info)}>{p.field === "mutedWords" ? "折叠包含指定关键词的帖子。被折叠的帖子可单击展开。" :
      "屏蔽包含指定关键词的帖子。与折叠关键词不同，帖子将完全不会被显示。"}</Text>
    <Text style={type()}>要折叠的词</Text>
    <Entry id={"settings-" + p.field} label="要折叠的词" value={draft()} multiline locked={p.s.busy()} composition={composing.set}
      set={text => { draft.set(text); error.set(""); }} />
    <Text style={type(12, colors().navText)}>AND 条件用空格分隔，OR 条件用换行符分隔。正则表达式用斜线包裹</Text>
    <If when={error()}><Text style={type(13, colors().error)}>{error()}</Text></If>
    <Button icon="device-floppy" primary label="保存" testID={"save-" + p.field} style={{ alignSelf: "flex-start" }}
      disabled={p.s.busy() || composing() || draft() === render()} onPress={save} />
  </View>;
}

const actions = { "renote-mute": "取消隐藏转帖", mute: "取消隐藏", blocking: "取消屏蔽", following: "关闭发帖通知" };
function MemberRow(p: Section & { kind: Relation; item: Member; remove(): void }) {
  const expanded = signal(false);
  const user = () => p.item.user;
  const acct = () => "@" + user().username + (user().host ? "@" + user().host : "");
  const name = () => user().name || user().username;
  const action = actions[p.kind];
  const id = () => p.kind + "-" + user().id;
  return <View style={{ gap: 5 }}>
    <View style={[row, { gap: 6 }]}>
      <View role="button" accessibilityLabel={name()} style={[row, { flex: 1, gap: 10, cursor: "pointer" }]}
        focusVisibleStyle={focus()} onPress={() => p.s.app.openPage("/" + acct())}>
        <Avatar user={user()} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={[type(14, colors().title, 600), { numberOfLines: 1 }]}>{name()}</Text>
          <Text style={[type(12, colors().navText), { numberOfLines: 1 }]}>{acct()}</Text>
        </View>
      </View>
      <If when={p.kind !== "following"}>
        <Tool icon={expanded() ? "chevron-up" : "chevron-down"} label="详情" size={32} onPress={() => expanded.update(v => !v)} />
      </If>
      <Popup trigger={toggle => <Tool icon={p.kind === "following" ? "dots" : "x"} label={action}
        testID={"manage-" + id()} size={32} disabled={p.s.busy()} onPress={toggle} />}>
        {close => <MenuAction label={action} icon="x" testID={"remove-" + id()} onPress={() => { close(); p.remove(); }} />}
      </Popup>
    </View>
    <If when={expanded()}>
      <Text style={type(12, colors().navText)}>{(p.kind === "blocking" ? "Blocked at: " : "Muted at: ") + absoluteTime(p.item.createdAt)}</Text>
      <If when={p.kind === "mute"}>
        <Text style={type(12, colors().navText)}>{"Period: " + (p.item.expiresAt ? absoluteTime(p.item.expiresAt) : "永久")}</Text>
      </If>
    </If>
  </View>;
}

function Members(p: Section & { kind: Relation }) {
  const cursors = signal<string[]>([]);
  const more = signal(false);
  const source = dataset(p.s, async () => {
    const result = await p.s.api.members(p.kind, cursors().at(-1));
    more.set(result.length === 10);
    return result;
  });
  function page(next: boolean) {
    const id = source.value()?.at(-1)?.id;
    if (next && !id) return;
    cursors.set(next ? [...cursors(), id!] : cursors().slice(0, -1));
    source.value.set(null);
    void source.reload();
  }
  function remove(user: Member) {
    void p.s.change(() => p.s.api.remove(p.kind, user.user.id), () => {
      const rows = source.value()?.filter(item => item.id !== user.id) ?? [];
      if (!rows.length && cursors().length) page(false);
      else if (!rows.length && more()) void source.reload();
      else source.value.set(rows);
    }, true);
  }
  return <View style={{ gap: 10 }}>
    <Status source={source} />
    <If when={source.value()?.length === 0}><Empty icon="users" label="无魔王" /></If>
    <Each of={source.value() ?? []} key={m => m.id}>{m =>
      <MemberRow s={p.s} item={m()} kind={p.kind} remove={() => remove(m())} />
    }</Each>
    <If when={cursors().length || more()}>
      <View style={[row, { justifyContent: "center", gap: 8 }]}>
        <Tool label="上一页" icon="chevron-left" disabled={source.pending() || !cursors().length || p.s.busy()} onPress={() => page(false)} />
        <Tool label="下一页" icon="chevron-right" disabled={source.pending() || !more() || !source.value()?.length || p.s.busy()} onPress={() => page(true)} />
      </View>
    </If>
  </View>;
}

export function Moderation(p: Section) {
  return <View style={{ gap: 10 }}>
    <Feature s={p.s} image="1f6ab" color="#ff2600" text="可在此设置隐藏内容，或限制指定魔王能进行的操作。" />
    <Folder icon="message-off" id="settings-word-mute" label="折叠关键词">{() => <WordMute s={p.s} field="mutedWords" />}</Folder>
    <Folder icon="message-off" id="settings-hard-mute" label="屏蔽关键词">{() => <WordMute s={p.s} field="hardMutedWords" />}</Folder>
    <MutedEmojis app={p.s.app} />
    <Folder icon="repeat-off" id="settings-renote-mute" label="已隐藏的魔王 (转发)">{() => <Members s={p.s} kind="renote-mute" />}</Folder>
    <Folder icon="eye-off" id="settings-mute" label="已隐藏的魔王">{() => <Members s={p.s} kind="mute" />}</Folder>
    <Folder icon="ban" id="settings-blocking" label="已屏蔽的魔王">{() => <Members s={p.s} kind="blocking" />}</Folder>
  </View>;
}

const noticeTypes = {
  follow: "关注中", mention: "提及", reply: "回复", renote: "转贴", quote: "引用", reaction: "回应", pollEnded: "问卷调查结束",
  scheduledNotePosted: "定时发送成功", scheduledNotePostFailed: "定时发送失败", receiveFollowRequest: "收到关注请求",
  app: "关联应用的通知", chatRoomInvitationReceived: "您已被邀请加入群聊", achievementEarned: "达成的成就", login: "登录", createToken: "创建访问令牌",
};
const scopes = { all: "全部", following: "关注中", follower: "关注者", mutualFollow: "互相关注", followingOrFollower: "关注中或关注者", list: "列表", never: "无" };
const binary = ["app", "achievementEarned", "login", "createToken", "scheduledNotePosted", "scheduledNotePostFailed"];
function Rule(p: Section & { name: string; lists: Record<string, string> }) {
  const rule = p.s.me().notificationRecieveConfig[p.name];
  const mode = signal<NoticeRule["type"]>(rule?.type ?? "all");
  const list = signal(rule?.type === "list" ? rule.userListId : "");
  function save() {
    const choice = mode();
    if (choice === "list" && !list()) return;
    const patch: NoticeRule = choice === "list" ? { type: choice, userListId: list() } : { type: choice };
    void p.s.save({ notificationRecieveConfig: { ...p.s.me().notificationRecieveConfig, [p.name]: patch } });
  }
  return <View style={{ gap: 12 }}>
    <Choice hiddenLabel label="通知接收设置" id={"rule-" + p.name} value={mode()} disabled={p.s.busy()}
      options={binary.includes(p.name) ? { all: "全部", never: "无" } : scopes} change={v => mode.set(v as NoticeRule["type"])} />
    <If when={mode() === "list"}><Choice id={"list-" + p.name} label="列表" value={list() || null} options={p.lists} change={list.set} /></If>
    <Button icon="check" label="保存" primary testID={"save-notice-" + p.name} onPress={save}
      style={{ alignSelf: "flex-start" }} disabled={p.s.busy() || (mode() === "list" && !list())} />
  </View>;
}
export function Notices(p: Section) {
  const lists = dataset(p.s, async () => Object.fromEntries((await p.s.api.lists()).map(l => [l.id, l.name])));
  const flush = () => p.s.ask("flush", "确定要重置吗？", () => void p.s.change(p.s.api.flush, () => {
    void p.s.app.refreshAccount().catch(e => { if (p.s.current()) p.s.app.inform(settingsError(e)); });
  }, true));
  return <View style={{ gap: 12 }}>
    <Feature s={p.s} image="1f514" color="#ffff00" text="可在此设置从服务器接收的通知的种类和范围，以及推送通知的设置。" />
    <Text style={type(15, colors().title, 700)}>通知接收设置</Text>
    <Status source={lists} />
    <Each of={Object.entries(noticeTypes)} key={item => item[0]}>{item =>
      <Folder label={item()[1]} id={"notice-" + item()[0]} hint={scopes[p.s.me().notificationRecieveConfig[item()[0]]?.type ?? "all"]}>
        {() => <Rule s={p.s} name={item()[0]} lists={lists.value() ?? {}} />}
      </Folder>
    }</Each>
    <Folder label="已开启发帖通知的魔王" id="settings-following">{() => <Members s={p.s} kind="following" />}</Folder>
    <Group>
      <MenuAction label="设置通知声音" icon="volume" onPress={() => p.s.app.openPage("/settings/sounds")} />
      <Button label="将所有通知标为已读" testID="settings-mark-read" onPress={() => p.s.app.markRead(true)} />
      <Button label="发送测试通知" testID="settings-test-notice" disabled={p.s.busy()} onPress={() => void p.s.change(p.s.api.testNotification, () => {})} />
      <Button label="重置通知历史" testID="settings-flush-notice" disabled={p.s.busy()} onPress={flush} />
    </Group>
  </View>;
}

function Detail(p: { label: string; value?: string | null }) {
  return <If when={p.value}>
    <View style={[row, { flexWrap: "wrap", gap: 8, justifyContent: "space-between" }]}>
      <Text style={type(13, colors().navText)}>{p.label}</Text>
      <Text style={type()}>{p.value}</Text>
    </View>
  </If>;
}

export function Devices(p: Section) {
  const devices = dataset(p.s, p.s.api.sessions);
  let last = p.s.app.connection();
  effect(() => {
    const next = p.s.app.connection();
    if (next === "online" && last !== next && p.s.current()) untracked(() => { void devices.reload(); });
    last = next;
  });
  function revoke(device: ClientSession) {
    p.s.ask("device-revoke", "确定退出「" + device.name + "」吗？此设备将需要重新登录。", () => {
      if (device.isCurrent) { p.s.app.logout(); return; }
      void p.s.change(() => p.s.api.revokeSession(device.id), () => devices.value.update(rows => rows?.filter(d => d.id !== device.id) ?? []));
    });
  }
  return <View style={{ gap: 14 }}>
    <Text style={type(14, colors().info)}>管理网页登录与旅人营地客户端的登录设备。第三方应用授权请前往已授权应用。</Text>
    <Status source={devices} />
    <If when={devices.value()?.length === 0}><Empty icon="devices" label="无" /></If>
    <Each of={devices.value() ?? []} key={d => d.id}>{d =>
      <Folder open icon={d().kind === "desktop" ? "device-desktop" : "browser"} label={d().name}
        id={"session-" + d().id} hint={d().isCurrent ? "当前设备" : undefined}>
        {() => <View style={{ gap: 10 }}>
          <Text style={type(13, colors().navText)}>{d().kind === "desktop" ? "旅人营地客户端" : "网页浏览器"}</Text>
          <Detail label="系统" value={d().platform} />
          <Detail label="登录时间" value={absoluteTime(d().createdAt)} />
          <Detail label="最近活动" value={absoluteTime(d().lastActiveAt)} />
          <Detail label="登录地址" value={d().ip} />
          <Button danger icon="logout" label="退出此设备" style={{ alignSelf: "flex-start" }} disabled={p.s.busy() || devices.pending()}
            testID={"revoke-" + d().id} onPress={() => revoke(d())} />
        </View>}
      </Folder>
    }</Each>
  </View>;
}

export function Connections(p: Section) {
  const hooks = dataset(p.s, p.s.api.webhooks);
  const external = (path: string) => p.s.app.openExternal(p.s.app.origin() + path);
  return <View style={{ gap: 16 }}>
    <Feature s={p.s} image="1f517" color="#ff0088" text="可在此管理用于连接外部应用或服务的访问令牌及 Webhook。" />
    <Group label="API">
      <Button label="生成访问令牌" primary onPress={() => external("/settings/connect")} />
      <MenuAction icon="plug" label="管理访问令牌" testID="settings-apps" onPress={() => p.s.app.openPage("/settings/apps")} />
      <MenuAction icon="external-link" label="营地开放平台" onPress={() => external("/platform")} />
      <MenuAction icon="external-link" label="API console" onPress={() => external("/api-console")} />
    </Group>
    <Group label="Webhook">
      <MenuAction icon="plus" label="创建 Webhook" testID="settings-hook-new" onPress={() => p.s.app.openPage("/settings/webhook/new")} />
      <Folder open id="settings-webhooks" label="管理">{() => <View>
        <Status source={hooks} />
        <If when={hooks.value()?.length === 0}><Empty icon="link" label="无" /></If>
        <Each of={hooks.value() ?? []} key={h => h.id}>{h =>
          <MenuAction label={h().name} hint={h().latestSentAt ? relativeTime(h().latestSentAt!) : undefined}
            icon={!h().active ? "minus" : h().latestStatus == null ? "clock" : [200, 201, 204].includes(h().latestStatus!) ? "check" : "alert-triangle"}
            testID={"settings-hook-" + h().id} onPress={() => p.s.app.openPage("/settings/webhook/edit/" + encodeURIComponent(h().id))} />
        }</Each>
      </View>}</Folder>
    </Group>
  </View>;
}

const permissions: Record<string, string> = {
  "read:account": "查看账户信息", "write:account": "更改帐户信息",
  "read:blocks": "查看屏蔽列表", "write:blocks": "编辑屏蔽列表",
  "read:drive": "查看网盘", "write:drive": "管理网盘文件",
  "read:favorites": "查看收藏夹", "write:favorites": "编辑收藏夹",
  "read:following": "查看关注信息", "write:following": "关注/取消关注",
  "read:messaging": "查看心链", "write:messaging": "撰写或删除心链",
  "read:mutes": "查看已隐藏魔王列表", "write:mutes": "编辑已隐藏魔王列表",
  "write:notes": "撰写或删除帖子", "read:notifications": "查看通知",
  "write:notifications": "管理通知", "read:reactions": "查看回应",
  "write:reactions": "编辑回应", "write:votes": "投票",
  "read:pages": "查看页面", "write:pages": "编辑页面",
  "read:page-likes": "查看喜欢的页面", "write:page-likes": "管理喜欢的页面",
  "read:user-groups": "查看魔王组", "write:user-groups": "编辑魔王组",
  "read:channels": "查看频道", "write:channels": "管理频道",
  "read:gallery": "浏览相册", "write:gallery": "管理相册",
  "read:gallery-likes": "浏览喜欢的相册", "write:gallery-likes": "管理喜欢的相册",
  "read:flash": "查看 Play", "write:flash": "编辑 Play",
  "read:flash-likes": "查看喜欢的 Play", "write:flash-likes": "编辑 Play 的点赞列表",
};
export function Applications(p: Section) {
  const apps = dataset(p.s, p.s.api.applications);
  return <View style={{ gap: 12 }}>
    <Status source={apps} />
    <If when={apps.value()?.length === 0}><Empty icon="plug" label="无" /></If>
    <Each of={apps.value() ?? []} key={a => a.id}>{a =>
      <Folder open id={"app-" + a().id} icon="plug" label={a().name || "未命名"} hint={a().lastUsedAt ? relativeTime(a().lastUsedAt!) : undefined}>
        {() => <View style={{ gap: 10 }}>
          <If when={a().description}><Text style={type()}>{a().description}</Text></If>
          <Detail label="授权日期" value={absoluteTime(a().createdAt)} />
          <Detail label="最近使用" value={a().lastUsedAt ? absoluteTime(a().lastUsedAt!) : undefined} />
          <Folder id={"permissions-" + a().id} label="权限" hint={String(a().permission.length || "无")}>{() =>
            <View style={{ gap: 6 }}>
              <Each of={a().permission} key={perm => perm}>{perm => <Text style={type()}>{permissions[perm()] ?? perm()}</Text>}</Each>
            </View>}
          </Folder>
          <Button label="删除" icon="trash" danger testID={"revoke-app-" + a().id} style={{ alignSelf: "flex-start" }}
            disabled={p.s.busy() || apps.pending()} onPress={() => void p.s.change(() => p.s.api.revokeApp(a().id), () => void apps.reload())} />
        </View>}
      </Folder>
    }</Each>
  </View>;
}
