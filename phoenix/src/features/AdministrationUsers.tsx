// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import type { AdminFile, ManagedRole, UserCommand, UserDetails } from "../camp/administration";
import { Avatar } from "../ui/Avatar";
import { Button, Icon, MenuAction, RemoteImage, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, fade, focus, row, sheet, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";
import { Choice, dataset, Entry, Folder, Group, Status } from "./AccountSettingsControls";
import { handle, NoteEditor, PageControls, pages, Person, type Panel } from "./AdministrationControls";

export function Users(p: Panel) {
  const sort = signal("+createdAt");
  const state = signal("all");
  const query = signal("");
  const list = pages(p.s, (_, offset) => p.s.admin.users(sort(), state(), query().trim(), offset));
  function reset() {
    sort.set("+createdAt");
    state.set("all");
    query.set("");
    list.reset();
  }
  return <View style={{ gap: 12 }}>
    <Group>
      <View style={[row, { justifyContent: "flex-end" }]}><Button testID="users-reset" label="重置" onPress={reset} /></View>
      <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
        <View style={{ flex: 1, minWidth: 155 }}>
          <Choice label="排序" id="users-sort" value={sort()} change={v => { sort.set(v); list.reset(); }} options={{
            "-createdAt": "注册于 (升序)", "+createdAt": "注册于 (降序)", "-updatedAt": "最后使用： (升序)", "+updatedAt": "最后使用： (降序)",
          }} />
        </View>
        <View style={{ flex: 1, minWidth: 110 }}>
          <Choice label="状态" id="users-state" value={state()} change={v => { state.set(v); list.reset(); }}
            options={{ all: "全部", available: "正常", admin: "管理员", moderator: "监察员", suspended: "冻结" }} />
        </View>
      </View>
      <Text style={type()}>魔王昵称</Text>
      <Entry label="魔王昵称" id="users-name" value={query()} set={v => { query.set(v); list.search(); }} placeholder="@" />
    </Group>
    <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
      <Each of={list.rows()} key={u => u.id}>{u =>
        <View style={{ ...sheet(), minWidth: 215, flexBasis: "47%", flexGrow: 1, padding: 4 }}>
          <Person s={p.s} user={u()} detail={u().isSuspended ? "冻结" : undefined} />
        </View>
      }</Each>
    </View>
    <PageControls id="users" list={list} />
  </View>;
}

function Roles(p: Panel & { id: string; info: UserDetails; reload(): void }) {
  const s = p.s;
  const assign = signal(false);
  const selected = signal<string | null>(null);
  const period = signal("0");
  const editable = (r: ManagedRole) => r.target === "manual" && (s.app.account()?.isAdmin || r.canEditMembersByModerator);
  const options = dataset(s, async () => {
    const roles = await s.admin.roles();
    return Object.fromEntries(roles.filter(editable).map(r => [r.id, r.name]));
  });
  function save() {
    const role = selected();
    if (!role || !Object.hasOwn(options.value() ?? {}, role)) return;
    const hours = Number(period());
    void s.change(() => s.admin.assign(p.id, role, hours ? Date.now() + hours * 3600000 : null), p.reload, true);
  }
  function expires(id: string) {
    const date = p.info.roleAssigns.find(a => a.roleId === id)?.expiresAt;
    return date ? absoluteTime(date) : "永久";
  }
  return <View style={{ gap: 12 }}>
    <Button primary icon="plus" label="分配" testID="role-assign" onPress={() => assign.update(v => !v)} />
    <If when={assign()}>
      <Status source={options} />
      <If when={options.value()}>{values => <View style={{ gap: 10 }}>
        <Choice id="admin-role" label="角色" value={selected()} change={selected.set} options={values()} />
        <Choice id="admin-role-period" label="期限" value={period()} change={period.set}
          options={{ "0": "永久", "1": "1 小时", "24": "1天", "168": "1 周", "720": "1个月" }} />
        <Button primary label="确定" disabled={s.busy() || !selected()} onPress={save} />
      </View>}</If>
    </If>
    <Each of={p.info.roles} key={role => role.id}>{role =>
      <View style={[row, { gap: 10 }]}>
        <View style={{ flex: 1 }}>
          <MenuAction icon={role().isPublic ? "world" : "lock"} label={role().name} hint={expires(role().id)}
            onPress={() => s.app.openPage("/admin/roles/" + role().id)} />
        </View>
        <Popup trigger={toggle => <Tool icon={editable(role()) ? "x" : "ban"} label="取消分配"
          disabled={s.busy() || !editable(role())} onPress={toggle} />}>
          {close => <MenuAction danger label="取消分配" icon="x"
            onPress={() => { close(); void s.change(() => s.admin.unassign(p.id, role().id), p.reload, true); }} />}
        </Popup>
      </View>
    }</Each>
  </View>;
}

export function PersonDetails(p: Panel & { id: string }) {
  const s = p.s;
  const data = dataset(s, () => s.admin.user(p.id));
  const system = () => !data.value()?.user.host && data.value()?.user.username.includes(".");
  function manage(action: UserCommand, text: string) {
    if (system() || !data.value() || (action === "suspend-user" && data.value()?.isModerator)) return;
    s.ask("admin-" + action, text, () =>
      void s.change(() => s.admin.manage(p.id, action), () => void data.reload(), action.startsWith("unset-")));
  }
  return <View style={{ gap: 14 }}>
    <Status source={data} />
    <If when={data.value()}>{info => <View style={{ gap: 14 }}>
      <Group>
        <View style={[row, { gap: 12 }]}>
          <Avatar size={60} user={info().user} />
          <View style={{ flex: 1 }}>
            <Text style={type(16, colors().title, 700)}>{info().user.name || info().user.username}</Text>
            <Text style={type()}>{handle(info().user)}</Text>
          </View>
          <Tool icon="external-link" label="个人资料" onPress={() => s.app.openPage("/" + handle(info().user))} />
        </View>
        <Text style={type()}>{"ID    " + p.id}</Text>
        <If when={!!system()} else={<View style={{ gap: 8 }}>
          <Text style={type()}>{"注册于    " + absoluteTime(info().user.createdAt)}</Text>
          <If when={info().lastActiveDate}><Text style={type()}>{"最后活跃时间    " + absoluteTime(info().lastActiveDate!)}</Text></If>
        </View>}><Text style={type(13)}>该账号由系统自动创建和管理。</Text></If>
      </Group>
      <If when={!system()}>
        <Group label="管理笔记">
          <NoteEditor s={s} id="admin-user-note" value={info().moderationNote} save={text => s.admin.userNote(p.id, text)} />
        </Group>
        <Group>
          <Switch label="冻结" testID="admin-suspend" enabled={info().isSuspended} disabled={s.busy() || info().isModerator || data.pending()}
            onPress={() => info().isSuspended ? manage("unsuspend-user", "要解除冻结吗？") : manage("suspend-user", "要冻结吗？")} />
          <Folder id="admin-policies" label="策略" icon="license">{() => <View style={{ gap: 6 }}>
            <Each of={Object.entries(info().policies)} key={entry => entry[0]}>{entry =>
              <Text style={type(13)}>{entry()[0] + " ... " + String(entry()[1] ?? "")}</Text>
            }</Each>
          </View>}</Folder>
          <View style={[row, { flexWrap: "wrap", gap: 8 }]}>
            <Button danger testID="admin-unset-avatar" label="清除头像" disabled={s.busy()} icon="user"
              onPress={() => manage("unset-user-avatar", "要清除头像吗？")} />
            <Button danger testID="admin-unset-banner" label="清除横幅" disabled={s.busy()} icon="photo"
              onPress={() => manage("unset-user-banner", "要清除横幅吗？")} />
          </View>
        </Group>
        <Folder id="admin-roles" label="角色" icon="badges">{() =>
          <Roles s={s} id={p.id} info={info()} reload={data.reload} />
        }</Folder>
        <Folder id="admin-user-files" label="文件" icon="cloud">{() => <Files s={s} userId={p.id} />}</Folder>
        <MenuAction icon="external-link" label="在浏览器中打开" onPress={() => s.web()} />
      </If>
    </View>}</If>
  </View>;
}

function Photo(p: { file: AdminFile; small?: boolean }) {
  const src = () => p.file.thumbnailUrl || (p.file.type.startsWith("image/") ? p.file.url : null);
  return <View style={[center, { height: p.small ? 96 : 188, borderRadius: 8, backgroundColor: colors().button, overflow: "hidden" }]}>
    <If when={p.file.isSensitive ? null : src()} else={
      <View style={[center, { gap: 6 }]}>
        <Icon name={p.file.isSensitive ? "eye-off" : "file"} size={24} />
        <If when={p.file.isSensitive}><Text style={type(12)}>敏感内容</Text></If>
      </View>
    }>{url => <RemoteImage url={url()} mode="contain" alt={p.file.name} style={{ width: "100%", height: "100%" }} />}</If>
  </View>;
}

export function Files(p: Panel & { userId?: string }) {
  const userId = signal(p.userId ?? "");
  const mime = signal("");
  const list = pages(p.s, cursor => p.s.admin.files(mime().trim(), userId().trim(), cursor));
  return <View style={{ gap: 12 }}>
    <If when={!p.userId}>
      <Group>
        <View style={[row, { gap: 10, flexWrap: "wrap" }]}>
          <View style={{ flex: 1, gap: 6, minWidth: 126 }}>
            <Text style={type()}>User ID</Text>
            <Entry label="User ID" id="files-user-id" value={userId()} set={v => { userId.set(v); list.search(); }} />
          </View>
          <View style={{ flex: 1, gap: 6, minWidth: 126 }}>
            <Text style={type()}>MIME type</Text>
            <Entry label="MIME type" id="files-type" value={mime()} set={v => { mime.set(v); list.search(); }} />
          </View>
        </View>
      </Group>
    </If>
    <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
      <Each of={list.rows()} key={file => file.id}>{file =>
        <View testID={"admin-file-" + file().id} role="button" accessibilityLabel={file().name}
          onPress={() => p.s.app.openPage("/admin/file/" + file().id)}
          style={[fade(), { ...sheet(), width: "30%", padding: 6, cursor: "pointer" }]}
          focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().tinted }}>
          <Photo small file={file()} />
        </View>
      }</Each>
    </View>
    <PageControls id="admin-files" list={list} />
  </View>;
}

export function FileDetails(p: Panel & { id: string }) {
  const s = p.s;
  const source = dataset(s, () => s.admin.file(p.id));
  function sensitive(file: AdminFile) {
    s.ask("admin-sensitive", file.isSensitive ? "确定取消标记为敏感内容吗？" : "确定标记此媒体为敏感内容吗？", () =>
      void s.change(() => s.admin.sensitive(file.id, !file.isSensitive), () => {
        source.value.set({ ...file, isSensitive: !file.isSensitive });
      }, true));
  }
  function remove(file: AdminFile) {
    s.ask("admin-remove", "要删掉「" + file.name + "」吗？", () =>
      void s.change(() => s.admin.deleteFile(file.id), () => { if (s.current()) s.app.openPage("/admin/files"); }, true));
  }
  return <View style={{ gap: 10 }}>
    <Status source={source} />
    <If when={source.value()}>{file =>
      <Group label={file().name}>
        <View role="button" accessibilityLabel={file().name} style={{ cursor: "pointer" }} focusVisibleStyle={focus()}
          onPress={() => s.app.openExternal(file().url)}>
          <Photo file={file()} />
        </View>
        <Text style={type()}>{"MIME Type    " + file().type}</Text>
        <Text style={type()}>{"Size    " + (file().size ?? 0) + " B"}</Text>
        <Text style={type()}>{"ID    " + file().id}</Text>
        <Text style={type()}>{"MD5    " + (file().md5 ?? "")}</Text>
        <Text style={type()}>{"创建时间    " + absoluteTime(file().createdAt)}</Text>
        <If when={file().user}>{user => <Person s={s} user={user()} />}</If>
        <Switch label="敏感内容" testID="admin-sensitive" enabled={file().isSensitive} disabled={s.busy()} onPress={() => sensitive(file())} />
        <Button label="删除" danger icon="trash" testID="admin-remove" disabled={s.busy()} onPress={() => remove(file())} />
        <MenuAction icon="external-link" label="在浏览器中打开" onPress={() => s.web()} />
      </Group>
    }</If>
  </View>;
}
