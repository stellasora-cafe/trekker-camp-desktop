// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Clipboard, Scroll, signal, Text, View } from "nsh";
import { Dialog } from "nsh/base";
import type { Invite, ManagedRole } from "../camp/administration";
import type { User } from "../camp/types";
import { Button, MenuAction, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";
import { Choice, dataset, Entry, Folder, Group, Status } from "./AccountSettingsControls";
import { handle, PageControls, pages, Person, type Panel } from "./AdministrationControls";
import { archiveTime } from "./AdministrationReports";
import { BaseRole, RoleInfo } from "./AdministrationRoleEditor";

export function Lookup(p: Panel) {
  const kind = signal<"user" | "file" | null>(null);
  const query = signal("");
  const label = () => kind() === "user" ? "魔王昵称或魔王 ID" : "文件 ID 或者 URL";
  function lookup() {
    const target = kind();
    const q = query().trim();
    if (!q || !target) return;
    void p.s.change(() => target === "user" ? p.s.admin.lookupUser(q) : p.s.admin.lookupFile(q), id => {
      if (p.s.current() && kind() === target) p.s.app.openPage("/admin/" + target + "/" + id);
    });
  }
  return <View>
    <Popup trigger={toggle => <MenuAction icon="search" label="查找其他魔王" testID="admin-lookup" onPress={toggle} />}>
      {close => <View>
        <MenuAction icon="user" label="魔王" testID="lookup-user" onPress={() => { close(); query.set(""); kind.set("user"); }} />
        <MenuAction icon="file" label="文件" testID="lookup-file" onPress={() => { close(); query.set(""); kind.set("file"); }} />
      </View>}
    </Popup>
    <If when={kind()}>
      <Dialog testID="admin-lookup-dialog" accessibilityLabel={label()} onCancel={() => kind.set(null)}
        backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), width: 360, maxWidth: "94%", margin: "auto", padding: 18, gap: 12 }}>
        <Text style={type(15, colors().title, 700)}>{label()}</Text>
        <Entry label={label()} id="admin-lookup-query" value={query()} set={query.set} locked={p.s.busy()} />
        <View style={[row, center, { gap: 10 }]}>
          <Button label="取消" onPress={() => kind.set(null)} />
          <Button primary label="确定" testID="admin-lookup-submit" disabled={!query().trim() || p.s.busy()} onPress={lookup} />
        </View>
      </Dialog>
    </If>
  </View>;
}

function Ticket(p: Panel & { item: Invite; reload(): void }) {
  const ticket = p.item;
  const expired = () => !!ticket.expiresAt && Date.parse(ticket.expiresAt) < Date.now();
  function remove() { void p.s.change(() => p.s.admin.deleteInvite(ticket.id), p.reload, true); }
  return <Folder label={ticket.code} id={"invite-" + ticket.id} hint={ticket.used ? "已使用" : expired() ? "已过期" : "未使用"}>
    {() => <View style={{ gap: 10 }}>
      <Text style={type()}>{"邀请码    " + ticket.code}</Text>
      <Text style={type(12, colors().navText)}>生成邀请码的用户</Text>
      <If when={ticket.createdBy} else={<Text style={type()}>system</Text>}>{user =>
        <Person s={p.s} user={user()} detail={user().id} id={"invite-creator-" + ticket.id} />
      }</If>
      <If when={ticket.used}>
        <Text style={type(12, colors().navText)}>使用了邀请码的用户</Text>
        <If when={ticket.usedBy} else={<Text style={type()}>未知 (等待验证电子邮件)</Text>}>{user =>
          <Person s={p.s} user={user()} detail={user().id} id={"invite-user-" + ticket.id} />
        }</If>
      </If>
      <If when={!!ticket.expiresAt && !ticket.used}><Text style={type()}>{"有效日期    " + absoluteTime(ticket.expiresAt!)}</Text></If>
      <If when={ticket.usedAt}><Text style={type()}>{"邀请码被使用的日期和时间    " + absoluteTime(ticket.usedAt!)}</Text></If>
      <Text style={type()}>{"创建日期    " + absoluteTime(ticket.createdAt)}</Text>
      <View style={[row, { gap: 8 }]}>
        <If when={!ticket.used && !expired()}>
          <Button primary icon="copy" label="复制" onPress={() => void Clipboard.writeText(ticket.code)} />
        </If>
        <Button danger label="删除" testID={"delete-invite-" + ticket.id} icon="trash" disabled={p.s.busy()} onPress={remove} />
      </View>
    </View>}
  </Folder>;
}

export function Invites(p: Panel) {
  const state = signal("all");
  const sort = signal("+createdAt");
  const count = signal("1");
  const noDate = signal(true);
  const expires = signal("");
  const created = signal<string[]>([]);
  const list = pages(p.s, (_, offset) => p.s.admin.invites(state(), sort(), offset));
  const date = () => noDate() ? null : archiveTime(expires());
  function create() {
    const at = date();
    const options = { count: Number(count()), expiresAt: at === null ? null : new Date(at).toISOString() };
    void p.s.change(() => p.s.admin.invite(options), tickets => {
      if (p.s.current()) { created.set(tickets.map(t => t.code)); list.reset(); }
    });
  }
  return <View style={{ gap: 12 }}>
    <Folder id="invite-create" icon="plus" label="生成邀请码">{() => <View style={{ gap: 10 }}>
      <Switch label="不设置有效日期" testID="invite-no-expiry" enabled={noDate()} onPress={() => noDate.update(v => !v)} />
      <If when={!noDate()}>
        <Text style={type()}>有效日期</Text>
        <Entry label="有效日期" id="invite-expires" value={expires()} set={expires.set} placeholder="YYYY-MM-DD HH:mm" />
      </If>
      <Text style={type()}>发行数</Text>
      <Entry label="发行数" id="invite-count" value={count()} set={count.set} />
      <Button primary round label="创建" testID="admin-create-tickets" onPress={create} disabled={p.s.busy() ||
        !/^(?:[1-9][0-9]?|100)$/.test(count()) || (!noDate() && (date() === null || !Number.isFinite(date())))} />
    </View>}</Folder>
    <Group>
      <View style={[row, { gap: 10, flexWrap: "wrap" }]}>
        <View style={{ flex: 1, minWidth: 100 }}>
          <Choice id="invites-state" label="状态" value={state()} change={v => { state.set(v); list.reset(); }}
            options={{ all: "全部", unused: "未使用", used: "已使用", expired: "已过期" }} />
        </View>
        <View style={{ flex: 1, minWidth: 144 }}>
          <Choice id="invites-sort" label="排序" value={sort()} change={v => { sort.set(v); list.reset(); }}
            options={{ "+createdAt": "创建日期 (升序)", "-createdAt": "创建日期 (降序)", "+usedAt": "使用时间 (升序)", "-usedAt": "使用时间 (降序)" }} />
        </View>
      </View>
    </Group>
    <Each of={list.rows()} key={ticket => ticket.id}>{ticket => <Ticket s={p.s} item={ticket()} reload={list.reload} />}</Each>
    <PageControls list={list} id="invites" />
    <If when={created().length > 0}>
      <Dialog testID="admin-tickets" accessibilityLabel="已生成邀请码" onCancel={() => created.set([])}
        backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), width: 360, maxWidth: "94%", maxHeight: "90%", margin: "auto", padding: 20, gap: 14 }}>
        <Text style={type(16, colors().title, 700)}>已生成邀请码</Text>
        <Scroll scrollbar={scrollbar()} style={{ maxHeight: 340, flexShrink: 1 }}><Text style={type()}>{created().join("\n")}</Text></Scroll>
        <View style={[row, center, { gap: 8 }]}>
          <Button label="复制" icon="copy" onPress={() => void Clipboard.writeText(created().join("\n"))} />
          <Button primary label="确定" testID="admin-tickets-ok" onPress={() => created.set([])} />
        </View>
      </Dialog>
    </If>
  </View>;
}

export function RoleList(p: Panel) {
  const list = dataset(p.s, p.s.admin.roles);
  return <View style={{ gap: 12 }}>
    <If when={p.s.app.account()?.isAdmin}>
      <BaseRole s={p.s} />
      <Button primary round label="创建角色" icon="plus" testID="role-create" style={{ alignSelf: "flex-start" }}
        onPress={() => p.s.app.openPage("/admin/roles/new")} />
    </If>
    <Status source={list} />
    <Each of={["manual", "conditional"]} key={v => v}>{target =>
      <Folder open label={target() === "manual" ? "手动角色" : "条件角色"} id={"roles-" + target()}>{() =>
        <View style={{ gap: 8 }}>
          <Each of={(list.value() ?? []).filter(r => r.target === target())} key={r => r.id}>{r =>
            <MenuAction testID={"role-" + r().id} label={r().name} icon={r().isPublic ? "world" : "lock"}
              hint={r().description} onPress={() => p.s.app.openPage("/admin/roles/" + r().id)} />
          }</Each>
        </View>
      }</Folder>
    }</Each>
  </View>;
}

function Members(p: Panel & { role: ManagedRole }) {
  const s = p.s;
  const list = pages(s, cursor => s.admin.members(p.role.id, cursor), 20);
  const allowed = () => !!(s.app.account()?.isAdmin || p.role.canEditMembersByModerator);
  const adding = signal(false);
  const text = signal("");
  const users = signal<User[]>([]);
  const selected = signal<User | null>(null);
  const hours = signal("0");
  function find() {
    if (!text().trim()) return;
    const query = text().trim().replace(/^@/, "");
    void s.change(() => s.app.searchLocalUsers(query), matches => {
      if (adding() && text().trim().replace(/^@/, "") === query) users.set(matches.filter(user => !user.host));
    });
  }
  function add() {
    const user = selected();
    if (!allowed() || !user) return;
    const until = Number(hours()) ? Date.now() + Number(hours()) * 3600000 : null;
    void s.change(() => s.admin.assign(user.id, p.role.id, until), () => { adding.set(false); list.reset(); }, true);
  }
  function remove(id: string) {
    if (allowed()) void s.change(() => s.admin.unassign(id, p.role.id), list.reload, true);
  }
  return <View style={{ gap: 12 }}>
    <If when={allowed()}>
      <Button primary round label="分配" icon="plus" testID="assign-member" onPress={() => {
        text.set(""); users.set([]); selected.set(null); hours.set("0"); adding.update(v => !v);
      }} />
      <If when={adding()}>
        <View style={[row, { gap: 8 }]}>
          <View style={{ flex: 1 }}><Entry id="role-search" label="魔王昵称" value={text()} placeholder="魔王昵称"
            set={v => { text.set(v); users.set([]); selected.set(null); }} /></View>
          <Button icon="search" testID="role-find" label="搜索" disabled={s.busy()} onPress={find} />
        </View>
        <Each of={users()} key={user => user.id}>{user =>
          <MenuAction icon="user" label={handle(user())} active={user().id === selected()?.id} onPress={() => selected.set(user())}
            testID={"assign-" + user().id} />
        }</Each>
        <If when={selected()}>
          <Choice label={"截止时间 · " + p.role.name} id="assign-duration" value={hours()} change={hours.set}
            options={{ "0": "永久", "1": "1 小时", "24": "1天", "168": "1 周", "720": "1个月" }} />
          <Button primary label="确定" testID="assign-ok" disabled={s.busy()} onPress={add} />
        </If>
      </If>
    </If>
    <Each of={list.rows()} key={assignment => assignment.id}>{a =>
      <View style={[row, { gap: 8 }]}>
        <View style={{ flex: 1 }}>
          <Person s={s} user={a().user} />
          <Text style={type(12, colors().navText)}>{"Assigned: " + absoluteTime(a().createdAt)}</Text>
          <Text style={type(12, colors().navText)}>{"Period: " + (a().expiresAt ? absoluteTime(a().expiresAt!) : "永久")}</Text>
        </View>
        <If when={allowed()}>
          <Popup trigger={toggle => <Tool icon="x" label="取消分配" testID={"member-actions-" + a().id} disabled={s.busy()} onPress={toggle} />}>
            {close => <MenuAction icon="x" danger label="取消分配" testID={"unassign-" + a().id} onPress={() => { close(); remove(a().user.id); }} />}
          </Popup>
        </If>
      </View>
    }</Each>
    <PageControls id="role-members" list={list} />
  </View>;
}

export function Role(p: Panel & { id: string }) {
  const s = p.s;
  const data = dataset(s, () => s.admin.role(p.id));
  function remove() {
    const role = data.value();
    if (!role || !s.app.account()?.isAdmin) return;
    s.ask("remove-role", "要删掉「" + role.name + "」吗？", () => {
      if (s.app.account()?.isAdmin) void s.change(() => s.admin.deleteRole(role.id), () => {
        if (s.current()) s.app.openPage("/admin/roles");
      }, true);
    });
  }
  return <View style={{ gap: 12 }}>
    <Status source={data} />
    <If when={data.value()}>{r => <View style={{ gap: 12 }}>
      <Group label={r().name}>
        <If when={r().description}><Text style={type()}>{r().description}</Text></If>
        <If when={s.app.account()?.isAdmin}>
          <View style={[row, { gap: 8 }]}>
            <Button primary round testID="role-edit" icon="pencil" label="编辑" onPress={() => s.app.openPage("/admin/roles/" + p.id + "/edit")} />
            <Button round danger icon="trash" label="删除" testID="remove-role" disabled={s.busy()} onPress={remove} />
          </View>
        </If>
      </Group>
      <Folder id="role-info" label="关于" icon="info-circle">{() => <RoleInfo s={s} role={r()} />}</Folder>
      <If when={r().target === "conditional"}><Text style={type(14, colors().navText)}>这是一个条件控制的角色。</Text></If>
      <If when={r().target === "manual"}>
        <Folder open id="role-members" label="魔王" icon="users" hint={String(r().usersCount ?? 0)}>{() => <Members s={s} role={r()} />}</Folder>
      </If>
    </View>}</If>
  </View>;
}
