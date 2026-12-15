// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import { Input, Slider } from "nsh/base";
import type { Policies, RolePolicy } from "../camp/admin-roles";
import { FadeIn, Icon, Switch } from "../ui/control";
import { colors, fade, focus, row, sheet, type } from "../ui/theme";
import { Choice, Entry } from "./AccountSettingsControls";

type PolicyField = {
  key: string; label: string; kind: "switch" | "number" | "types" | "chat" | "rate";
  alias?: string; suffix?: string; min?: number; max?: number;
};

// These are the controls shown in the camp's roles.policy-editor.vue, in display order.
const fields: PolicyField[] = [
  { key: "rateLimitFactor", label: "速率限制", kind: "rate", min: 0.3, max: 3 },
  { key: "agentPostIntervalSec", label: "Agent 发帖间隔（秒）", kind: "number", min: 1, max: 86400 },
  { key: "ltlAvailable", label: "查看本地时间线", kind: "switch" },
  { key: "canPublicNote", label: "允许公开发帖", kind: "switch" },
  { key: "chatAvailability", label: "允许心链", kind: "chat" },
  { key: "mentionLimit", label: "帖子内最多提及数", kind: "number" },
  { key: "canInvite", label: "发放服务器邀请码", kind: "switch" },
  { key: "inviteLimit", label: "可生成邀请码的数量", kind: "number" },
  { key: "inviteLimitCycle", label: "邀请码的发行间隔", kind: "number", suffix: "分钟" },
  { key: "inviteExpirationTime", label: "邀请码的有效日期", kind: "number", suffix: "分钟" },
  { key: "canManageAvatarDecorations", label: "管理头像挂件", kind: "switch" },
  { key: "canManageCustomEmojis", label: "管理自定义表情符号", kind: "switch" },
  { key: "canSearchNotes", label: "是否可以搜索帖子", kind: "switch" },
  { key: "canSearchUsers", label: "使用用户检索", kind: "switch" },
  { key: "canUseTranslator", label: "使用翻译功能", kind: "switch" },
  { key: "canCreateChannel", label: "创建频道", kind: "switch" },
  { key: "driveCapacityMb", label: "网盘容量", kind: "number", suffix: "MB" },
  { key: "maxFileSizeMb", label: "可上传的最大文件大小", kind: "number", suffix: "MB" },
  { key: "uploadableFileTypes", label: "可上传的文件类型", kind: "types" },
  { key: "alwaysMarkNsfw", label: "总是将文件标记为 NSFW", kind: "switch" },
  { key: "canUpdateBioMedia", label: "允许更新头像和横幅", kind: "switch" },
  { key: "pinLimit", label: "帖子置顶数量限制", kind: "number" },
  { key: "antennaLimit", label: "可创建的天线数量", kind: "number" },
  { key: "wordMuteLimit", label: "折叠词的字数限制", kind: "number", suffix: "chars" },
  { key: "webhookLimit", label: "可创建的 Webhook 的数量", kind: "number" },
  { key: "clipLimit", label: "可创建的便签数量", kind: "number" },
  { key: "noteEachClipsLimit", label: "便签内贴文的最大数量", kind: "number" },
  { key: "userListLimit", label: "可创建的用户列表数量", kind: "number" },
  { key: "userEachUserListsLimit", label: "单个用户列表内用户数量限制", kind: "number" },
  { key: "canHideAds", label: "可以隐藏广告", kind: "switch" },
  { key: "avatarDecorationLimit", label: "可添加头像挂件的最大个数", kind: "number", min: 0, max: 16 },
  { key: "canImportAntennas", label: "允许导入天线", kind: "switch" },
  { key: "canImportBlocking", label: "允许导入屏蔽列表", kind: "switch" },
  { key: "canImportFollowing", label: "允许导入关注列表", kind: "switch" },
  { key: "canImportMuting", label: "允许导入隐藏列表", kind: "switch" },
  { key: "canImportUserLists", label: "允许导入用户列表", kind: "switch", alias: "canImportUserList" },
  { key: "noteDraftLimit", label: "可在服务器上创建的草稿数量", kind: "number", min: 0 },
  { key: "scheduledNoteLimit", label: "可同时创建的定时帖子数量", kind: "number", min: 0 },
  { key: "watermarkAvailable", label: "能否使用水印功能", kind: "switch" },
];

export function policyFields(query: string) {
  if (!query.trim()) return fields;
  const q = query.toLowerCase();
  return fields.filter(f => f.label.toLowerCase().includes(q) || (f.alias ?? f.key).toLowerCase().includes(q));
}

export function policySummary(field: PolicyField, value: unknown) {
  if (field.kind === "types") return "...";
  if (field.kind === "switch") return value ? "是" : "否";
  if (field.kind === "chat") return value === "available" ? "是" : value === "readonly" ? "只读" : "否";
  if (value == null) return "";
  if (field.kind === "rate") return Math.floor(Number(value) * 100) + "%";
  return String(value) + (field.suffix === "chars" ? "" : field.suffix ?? "");
}

export function RoleNumber(p: { id: string; label: string; value: number; locked: boolean; change(value: number): void;
  suffix?: string; min?: number; max?: number }) {
  const text = signal(Number.isFinite(p.value) ? String(p.value) : "");
  function update(next: string) {
    if (!/^-?\d*\.?\d*$/.test(next)) return;
    text.set(next);
    const n = Number.parseFloat(next);
    if (!Number.isFinite(n)) return;
    const bounded = Math.max(p.min ?? -Infinity, Math.min(p.max ?? Infinity, n));
    if (bounded !== n) text.set(String(bounded));
    p.change(bounded);
  }
  return <View style={[row, { gap: 8 }]}>
    <View style={{ flex: 1 }}>
      <Entry id={p.id} label={p.label} value={text()} set={update} locked={p.locked} />
    </View>
    <If when={p.suffix}><Text style={type(14, colors().navText)}>{p.suffix}</Text></If>
  </View>;
}

function Range(p: { id: string; label: string; value: number; locked: boolean; priority?: boolean; change(n: number): void }) {
  return <View style={{ gap: 4 }}>
    <View style={[row, { justifyContent: "space-between" }]}>
      <Text style={type()}>{p.priority ? p.label : ""}</Text>
      <Text style={type(13, colors().navText)}>{p.priority ? ["低", "中", "高"][p.value] : Math.round(p.value * 100) + "%"}</Text>
    </View>
    <Slider testID={p.id} accessibilityLabel={p.label} disabled={p.locked} min={p.priority ? 0 : 0.3}
      max={p.priority ? 2 : 3} step={p.priority ? 1 : 0.1} value={p.value}
      trackStyle={{ height: 32, paddingHorizontal: 16, justifyContent: "center" }}
      indicatorStyle={{ height: 3, borderRadius: 2, backgroundColor: colors().border }}
      rangeStyle={{ height: 3, borderRadius: 2, backgroundColor: colors().accent }}
      thumbStyle={{ width: 19, height: 19, borderRadius: 10, backgroundColor: colors().accent }}
      onChange={event => { if (typeof event.value === "number") p.change(event.value); }} />
  </View>;
}

function ValueEditor(p: { id: string; field: PolicyField; value: unknown; locked: boolean; maxFileSize: number; set(v: unknown): void }) {
  const f = p.field;
  if (f.kind === "switch") return <Switch testID={p.id} label="启用" enabled={p.value === true} disabled={p.locked}
    onPress={() => p.set(!p.value)} />;
  if (f.kind === "chat") return <Choice id={p.id} label={f.label} hiddenLabel value={String(p.value)}
    options={{ available: "已启用", readonly: "只读", unavailable: "已禁用" }} disabled={p.locked} change={p.set} />;
  if (f.kind === "rate") return <View style={{ gap: 6 }}>
    <Range id={p.id} label={f.label} value={Number(p.value ?? 1)} locked={p.locked} change={p.set} />
    <Text style={type(12, colors().navText)}>值越小限制越少，值越大限制越多。</Text>
  </View>;
  const mime = f.kind === "types";
  return <View style={{ gap: 6 }}>
    <If when={mime} else={<RoleNumber id={p.id} label={f.label} value={Number(p.value)} locked={p.locked}
      change={p.set} suffix={f.suffix} min={f.min} max={f.max} />}>
      <Entry id={p.id} label={f.label} multiline value={Array.isArray(p.value) ? p.value.join("\n") : ""}
        locked={p.locked} set={v => p.set(v.split("\n"))} />
    </If>
    <If when={f.key === "agentPostIntervalSec"}>
      <Text style={type(12, colors().navText)}>同一账号的所有 Agent 共用间隔，范围为 1 至 86400 秒。包括原创、回复、引用和转发。</Text>
    </If>
    <If when={mime || f.key === "maxFileSizeMb"}>
      <Text style={type(12, colors().navText)}>{mime
        ? "指定 MIME 类型。可用换行指定多个类型，也可以用星号（*）作为通配符。（如 image/*）"
        : "服务器整体的最大文件大小限制为 " + Math.floor(p.maxFileSize / 1048576) + "MB。若要允许上传大于此限制的文件，请在 Misskey 配置文件中放宽此设置。"}</Text>
      <View style={[row, { gap: 5 }]}>
        <Icon name="alert-triangle" size={14} color="#f5a623" />
        <Text style={[type(12, colors().navText), { flex: 1 }]}>{mime
          ? "文件根据文件的不同，可能无法判断其类型。若要允许此类文件，请在指定中添加 application/octet-stream。"
          : "可能在反向代理或 CDN 等前端存在其它设定值。"}</Text>
      </View>
    </If>
  </View>;
}

type Table = { policies: Policies; maxFileSize: number; base?: boolean; locked: boolean; set(policies: Policies): void };

function Policy(p: Table & { field: PolicyField }) {
  const expanded = signal(false);
  const f = p.field;
  const id = "policy-" + f.key;
  const model = () => p.policies[f.key];
  function change(patch: Partial<RolePolicy>) {
    if (!p.locked) p.set({ ...p.policies, [f.key]: { ...model(), ...patch } });
  }
  return <View style={{ ...sheet(), overflow: "hidden" }}>
    <View role="button" accessibilityLabel={f.label} testID={id} onPress={() => expanded.update(v => !v)}
      style={[row, fade(), { gap: 8, cursor: "pointer", paddingHorizontal: 16, paddingVertical: 10, minHeight: 50 }]}
      hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
      <Text style={[type(14, colors().title, 600), { flex: 1 }]}>{f.label}</Text>
      <Text style={[type(13, colors().navText), { opacity: model().useDefault ? 0.7 : 1, flexShrink: 1 }]}>
        {model().useDefault ? "使用基本角色的值" : policySummary(f, model().value)}
      </Text>
      <If when={!p.base}><Icon size={16} name={model().priority === 2 ? "arrows-up" : model().priority === 1 ? "arrow-narrow-up" : "point"} /></If>
      <Icon size={16} name={expanded() ? "chevron-up" : "chevron-down"} />
    </View>
    <If when={expanded()}>
      <FadeIn style={{ padding: 16, paddingTop: 6, gap: 12 }}>
        <If when={!p.base}>
          <Switch label="使用基本角色的值" testID={id + "-default"} enabled={model().useDefault} disabled={p.locked}
            onPress={() => change({ useDefault: !model().useDefault })} />
        </If>
        <ValueEditor id={id + "-value"} field={f} value={model().value} maxFileSize={p.maxFileSize}
          locked={p.locked || model().useDefault} set={value => change({ value })} />
        <If when={!p.base}>
          <Range id={id + "-priority"} label="优先级" priority locked={p.locked} value={model().priority}
            change={priority => change({ priority })} />
        </If>
      </FadeIn>
    </If>
  </View>;
}

export function PolicyEditor(p: Table) {
  const query = signal("");
  return <View style={{ gap: 8 }}>
    <View style={[row, { borderRadius: 8, borderWidth: 1, borderColor: colors().border, backgroundColor: colors().panel,
      paddingHorizontal: 12, gap: 10 }]}>
      <Icon name="search" size={16} />
      <Input testID="role-policy-search" accessibilityLabel="搜索" value={query()} onChange={e => query.set(e.value)}
        style={{ ...type(), flex: 1, height: 42, caretColor: colors().accent }} />
    </View>
    <Each of={policyFields(query()).filter(f => p.policies[f.key] != null)} key={f => f.key}>{f =>
      <Policy field={f()} policies={p.policies} maxFileSize={p.maxFileSize} base={p.base} locked={p.locked} set={p.set} />
    }</Each>
  </View>;
}
