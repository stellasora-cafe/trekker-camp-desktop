// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, signal, Text, View } from "nsh";
import { fillPolicies, newRole, type Defaults, type Policies, type RoleDraft } from "../camp/admin-roles";
import type { ManagedRole } from "../camp/administration";
import { Button, FadeIn, Icon, Switch, type IconName } from "../ui/control";
import { ColorInput } from "../ui/ColorInput";
import { blurEffect } from "../ui/preferences";
import { colors, row, scrollbar, type } from "../ui/theme";
import { Choice, dataset, Entry, Folder, Status } from "./AccountSettingsControls";
import type { Panel } from "./AdministrationControls";
import { RoleFormula } from "./AdministrationRoleFormula";
import { PolicyEditor, RoleNumber } from "./AdministrationRolePolicies";

function Label(p: { icon?: IconName; label: string }) {
  return <View style={[row, { gap: 6 }]}>
    <If when={p.icon}><Icon size={16} name={p.icon!} /></If>
    <Text style={type()}>{p.label}</Text>
  </View>;
}

const permissions = { normal: "普通用户", moderator: "监察员", administrator: "管理员" };
const targets = { manual: "手动", conditional: "符合条件" };
const toggles = [
  { key: "canEditMembersByModerator", label: "允许监察员编辑成员",
    note: "如果选中，监察员和管理员都能够为用户分配/取消分配角色。如果未选中，则只有管理员可以执行此操作。" },
  { key: "isPublic", label: "角色公开", note: "任何人都可以看到分配该角色的用户。而用户的个人资料也将显示该角色。" },
  { key: "asBadge", label: "作为徽章显示", note: "开启后，用户名旁边将会出现角色图标。" },
  { key: "isExplorable", label: "公开角色时间线", note: "开启后将公开角色时间线。如果角色为非公开，则无法公开时间线。" },
] as const;

function Form(p: Panel & { role: RoleDraft; maxFileSize: number; readId?: string; set?(draft: RoleDraft): void }) {
  const locked = () => !p.set || p.s.busy() || !p.s.app.account()?.isAdmin;
  function change(patch: Partial<RoleDraft>) {
    if (!locked()) p.set?.({ ...p.role, ...patch });
  }
  return <View style={{ gap: 16 }}>
    <If when={p.readId}>
      <View style={{ gap: 6 }}>
        <Label label="ID" />
        <Entry id="role-id" label="ID" value={p.readId!} locked set={() => {}} />
      </View>
    </If>
    <View style={{ gap: 6 }}>
      <Label label="角色名称" />
      <Entry id="role-name" label="角色名称" value={p.role.name} locked={locked()} set={name => change({ name })} />
    </View>
    <View style={{ gap: 6 }}>
      <Label label="角色描述" />
      <Entry id="role-description" label="角色描述" multiline value={p.role.description} locked={locked()} set={description => change({ description })} />
    </View>
    <View style={{ gap: 8 }}>
      <Text style={type(12)}>颜色</Text>
      <ColorInput id="role-color" label="颜色" value={p.role.color} locked={locked()} change={color => change({ color })} />
    </View>
    <View style={{ gap: 6 }}>
      <Label label="图标 URL" />
      <Entry id="role-icon" label="图标 URL" value={p.role.iconUrl ?? ""} locked={locked()} set={iconUrl => change({ iconUrl })} />
    </View>
    <View style={{ gap: 6 }}>
      <Label label="显示顺序" />
      <RoleNumber id="role-order" label="显示顺序" value={p.role.displayOrder} locked={locked()} change={displayOrder => change({ displayOrder })} />
      <Text style={type(12, colors().navText)}>数字越大，显示位置越靠前。</Text>
    </View>
    <View style={{ gap: 6 }}>
      <Label label="角色权限" icon="shield-lock" />
      <Choice id="role-permission" label="角色权限" hiddenLabel disabled={locked()} options={permissions}
        value={p.role.isAdministrator ? "administrator" : p.role.isModerator ? "moderator" : "normal"}
        change={value => change({ isAdministrator: value === "administrator", isModerator: value === "moderator" })}
        note={"监察员可以执行基本的审核操作。\n管理员可以更改实例的所有设置。"} />
    </View>
    <View style={{ gap: 6 }}>
      <Label label="授权对象" icon="users" />
      <Choice id="role-target" label="授权对象" hiddenLabel value={p.role.target} disabled={locked()} options={targets}
        change={value => change({ target: value === "manual" ? "manual" : "conditional" })}
        note={"手动指手动选择谁被包括在这个角色中。\n符合条件指设置条件以自动包括符合条件的用户。"} />
    </View>
    <If when={p.role.target === "conditional"}>
      <Folder open id="role-condition" label="条件">{() =>
        <RoleFormula s={p.s} locked={locked()} value={p.role.condFormula} set={condFormula => change({ condFormula })} />
      }</Folder>
    </If>
    <Each of={toggles} key={item => item.key}>{item =>
      <Switch testID={"role-" + item().key} enabled={p.role[item().key]} label={item().label} note={item().note}
        disabled={locked()} onPress={() => change({ [item().key]: !p.role[item().key] })} />
    }</Each>
    <View style={{ gap: 6 }}>
      <Label label="策略" icon="license" />
      <PolicyEditor policies={p.role.policies} maxFileSize={p.maxFileSize} locked={locked()} set={policies => change({ policies })} />
    </View>
  </View>;
}

function withDefaults(role: RoleDraft, meta: Defaults) {
  return { ...role, policies: fillPolicies(role.policies, meta.policies) };
}

export function RoleInfo(p: Panel & { role: ManagedRole }) {
  const data = dataset(p.s, p.s.admin.roleEditor.defaults);
  return <View>
    <Status source={data} />
    <If when={data.value()}>{meta => <Form s={p.s} readId={p.role.id}
      role={withDefaults({ ...newRole(), ...p.role }, meta())} maxFileSize={meta().maxFileSize} />}</If>
  </View>;
}

export function RoleEditor(p: Panel & { roleId?: string }) {
  const s = p.s;
  const api = s.admin.roleEditor;
  const draft = signal<RoleDraft | null>(null);
  const data = dataset(s, async () => {
    const [meta, role] = await Promise.all([api.defaults(), p.roleId ? api.read(p.roleId) : newRole()]);
    return { original: role, initial: withDefaults(role, meta), maxFileSize: meta.maxFileSize };
  });
  function save() {
    const role = draft() ?? data.value()?.original;
    if (!role || !s.app.account()?.isAdmin) return;
    void s.change(() => api.save(role, p.roleId), id => {
      if (s.current()) s.app.openPage("/admin/roles/" + id);
    }, true);
  }
  return <View style={{ flex: 1 }}>
    <Scroll testID="administration" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
      contentStyle={{ paddingHorizontal: 16, paddingVertical: 24 }}>
      <FadeIn style={{ alignSelf: "center", width: "100%", maxWidth: 600 }}>
        <Status source={data} />
        <If when={data.value()}>{item => <Form s={s} role={draft() ?? item().initial}
          maxFileSize={item().maxFileSize} set={draft.set} />}</If>
      </FadeIn>
    </Scroll>
    <View style={{ padding: 16, backdropFilter: blurEffect(15) }}>
      <View style={{ alignSelf: "center", width: "100%", maxWidth: 600, alignItems: "flex-start" }}>
        <Button primary round icon="check" testID="role-save" label="保存"
          disabled={!data.value() || s.busy() || !s.app.account()?.isAdmin} onPress={save} />
      </View>
    </View>
  </View>;
}

export function BaseRole(p: Panel) {
  const s = p.s;
  const api = s.admin.roleEditor;
  const draft = signal<Policies | null>(null);
  function save() {
    const values = draft();
    if (!values || !s.app.account()?.isAdmin) return;
    const raw = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.value]));
    void s.change(() => api.saveDefaults(raw), () => { if (s.current()) void data.reload(); }, true);
  }
  const data = dataset(s, async () => {
    const meta = await api.defaults();
    const policies = Object.fromEntries(Object.entries(meta.policies).map(([key, value]) =>
      [key, { value, priority: 0, useDefault: false }]));
    if (s.owns()) draft.set(policies);
    return meta;
  });
  return <Folder id="role-base" label="基本角色">{() => <View style={{ gap: 12 }}>
    <Status source={data} />
    <If when={draft()}>
      <PolicyEditor base policies={draft()!} maxFileSize={data.value()?.maxFileSize ?? 0}
        locked={s.busy() || data.pending() || !s.app.account()?.isAdmin} set={draft.set} />
      <Button primary round label="保存" testID="role-base-save" disabled={s.busy() || data.pending() || !s.app.account()?.isAdmin}
        style={{ alignSelf: "flex-start" }} onPress={save} />
    </If>
  </View>}</Folder>;
}
