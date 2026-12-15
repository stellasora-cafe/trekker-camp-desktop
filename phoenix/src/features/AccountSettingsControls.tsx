// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, signal, Text, View, type JSX } from "nsh";
import { Input, Select } from "nsh/base";
import type { AppModel } from "../app/model";
import { CampError } from "../camp/errors";
import type { Changes, SettingsData } from "../camp/accountSettings";
import { Confirm } from "../ui/Confirm";
import { Button, FadeIn, Icon, Loading, RemoteImage, Switch, type IconName } from "../ui/control";
import { colors, fade, focus, row, sheet, type } from "../ui/theme";

export function settingsError(e: unknown) {
  if (!(e instanceof CampError)) return "出错了";
  if (e.code === "YOUR_NAME_CONTAINS_PROHIBITED_WORDS") return "魔王昵称内含有违禁词。若想使用此魔王昵称，请联系服务器管理员。";
  if (e.code === "AVATAR_IS_SENSITIVE" || e.code === "BANNER_IS_SENSITIVE") return "无法选择敏感媒体";
  if (e.code === "INVALID_REGEXP") return "正则表达式错误";
  return e.message;
}

type Question = { id: string; text: string; ok(): void };
export function accountScope(app: AppModel, path: string) {
  const id = app.account()!.id;
  const origin = app.origin();
  const api = app.accountSettings();
  const data = signal<SettingsData | null>(null);
  const busy = signal(false);
  const question = signal<Question | null>(null);
  let alive = true;
  cleanup(() => { alive = false; });
  const owns = () => alive && app.origin() === origin && app.account()?.id === id;
  const current = () => owns() && ((app.browsePath() === path && app.page() === "browse") ||
    (path === "/settings/profile" && app.page() === "settings"));
  async function change<T>(work: () => Promise<T>, after: (result: T) => void, dialog = false) {
    if (!current() || busy()) return;
    busy.set(true);
    try {
      const result = await (dialog ? app.withDialog(work()) : work());
      if (owns()) after(result);
    } catch (e) {
      if (current()) app.inform(settingsError(e));
    } finally {
      if (alive) busy.set(false);
    }
  }
  function save(patch: Changes, dialog = true, refresh = false) {
    return change(() => api.update(id, patch), result => {
      data.set(result);
      if (refresh) void app.refreshAccount().catch(e => { if (current()) app.inform(settingsError(e)); });
    }, dialog);
  }
  const ask = (id: string, text: string, ok: () => void) => { if (current()) question.set({ id, text, ok }); };
  return { app, id, api, data, me: () => data()!, owns, current, busy, change, save, ask, question };
}
export type Scope = ReturnType<typeof accountScope>;
export type Section = { s: Scope };
export function QuestionDialog(p: Section) {
  const close = () => p.s.question.set(null);
  return <If when={p.s.question()}>{q =>
    <Confirm id={q().id} label={q().text} description={q().text} cancel={close}
      confirm={() => { const run = q().ok; close(); if (p.s.current()) run(); }}>
      <Text style={[type(15), { textAlign: "center" }]}>{q().text}</Text>
    </Confirm>
  }</If>;
}

export function dataset<T>(s: Scope, fetch: () => Promise<T>) {
  const value = signal<T | null>(null);
  const pending = signal(false);
  const error = signal("");
  let rev = 0;
  cleanup(() => { rev++; });
  async function reload() {
    const token = ++rev;
    pending.set(true);
    error.set("");
    try {
      const result = await fetch();
      if (token === rev && s.owns()) value.set(result);
    } catch (e) {
      if (token === rev && s.owns()) error.set(settingsError(e));
    } finally {
      if (token === rev) pending.set(false);
    }
  }
  void reload();
  return { value, pending, error, reload };
}

export function Status(p: { source: { pending(): boolean; error(): string; reload(): void } }) {
  return <View>
    <If when={p.source.pending()}><Loading /></If>
    <If when={p.source.error()}>
      <View style={{ alignItems: "center", gap: 8, paddingVertical: 10 }}>
        <Text style={type(14, colors().error)}>{p.source.error()}</Text>
        <Button icon="refresh" label="重试" onPress={p.source.reload} />
      </View>
    </If>
  </View>;
}

export function Feature(p: { s: Scope; image: string; color: string; text: string }) {
  return <View style={[row, { ...sheet(), gap: 16, padding: 18, overflow: "hidden", backgroundColor: p.color + "20" }]}>
    <RemoteImage url={p.s.app.asset("/fluent-emoji/" + p.image + ".png")} mode="contain" alt=""
      style={{ width: 52, height: 52, backgroundColor: "transparent" }} />
    <Text style={[type(14), { flex: 1 }]}>{p.text}</Text>
  </View>;
}

export function Group(p: { label?: string; children?: JSX.Element }) {
  return <View style={{ ...sheet(), gap: 14, padding: 18 }}>
    <If when={p.label}><Text style={type(15, colors().title, 700)}>{p.label}</Text></If>
    {p.children}
  </View>;
}

export function Folder(p: { id: string; label: string; icon?: IconName; hint?: string; open?: boolean; children: () => JSX.Element }) {
  const expanded = signal(!!p.open);
  return <View style={{ ...sheet(), overflow: "hidden" }}>
    <View role="button" accessibilityLabel={p.label} testID={p.id} onPress={() => expanded.update(v => !v)}
      style={[row, fade(), { cursor: "pointer", gap: 10, minHeight: 50, paddingHorizontal: 16, paddingVertical: 10 }]}
      hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
      <If when={p.icon}><Icon name={p.icon!} size={17} /></If>
      <Text style={[type(14, colors().title, 600), { flex: 1 }]}>{p.label}</Text>
      <If when={p.hint}><Text style={[type(13, colors().navText), { flexShrink: 1 }]}>{p.hint}</Text></If>
      <Icon name={expanded() ? "chevron-up" : "chevron-down"} size={16} />
    </View>
    <If when={expanded()}><FadeIn style={{ padding: 16, paddingTop: 6, gap: 12 }}>{p.children()}</FadeIn></If>
  </View>;
}

export function Entry(p: { id: string; value: string; label: string; set(value: string): void; multiline?: boolean; max?: number;
  locked?: boolean; masked?: boolean; placeholder?: string; composition?(value: boolean): void }) {
  return <Input testID={p.id} accessibilityLabel={p.label} value={p.value} placeholder={p.placeholder} maxLength={p.max}
    multiline={p.multiline} masked={p.masked} autoComplete={p.masked ? "off" : undefined} readonly={p.locked}
    onChange={e => p.set(e.value)} onCompositionChange={e => p.composition?.(e.composing)}
    style={{ ...type(), height: p.multiline ? 120 : 42, borderRadius: 8, backgroundColor: colors().panel,
      paddingHorizontal: 12, paddingVertical: 9, borderColor: colors().border, borderWidth: 1, caretColor: colors().accent }}
    focusStyle={{ borderColor: colors().accent }} />;
}

export function Choice(p: { id: string; value: string | null; label: string; options: Record<string, string>; note?: string;
  change(value: string): void; disabled?: boolean; search?: boolean; hiddenLabel?: boolean }) {
  return <View style={{ gap: 6 }}>
    <If when={!p.hiddenLabel}><Text style={type()}>{p.label}</Text></If>
    <Select testID={p.id} accessibilityLabel={p.label} value={p.value} placeholder="请选择" disabled={p.disabled}
      items={Object.entries(p.options).map(([value, title]) => ({ value, title }))} searchable={p.search}
      onChange={e => { if (e.value != null && e.value !== p.value) p.change(e.value); }}
      style={{ backgroundColor: colors().panel, borderColor: colors().border, borderWidth: 1, minHeight: 42, borderRadius: 8 }}
      popupStyle={{ backgroundColor: colors().popup, borderRadius: 8 }} itemStyle={type()}
      trigger={<View style={[row, { gap: 8, paddingHorizontal: 12, minHeight: 40 }]}>
        <Text style={[type(), { flex: 1 }]}>{p.value != null ? p.options[p.value] ?? p.value : "请选择"}</Text>
        <Icon name="chevron-down" size={16} />
      </View>} />
    <If when={p.note}><Text style={type(12, colors().navText)}>{p.note}</Text></If>
  </View>;
}

type ToggleKey = { [K in keyof SettingsData]: SettingsData[K] extends boolean ? K : never }[keyof SettingsData];
export function SettingSwitch(p: Section & { name: ToggleKey; label: string; note?: string; dialog?: boolean }) {
  return <Switch testID={"settings-" + p.name} label={p.label} note={p.note} disabled={p.s.busy()} enabled={!!p.s.me()[p.name]}
    onPress={() => void p.s.save({ [p.name]: !p.s.me()[p.name] }, !!p.dialog, !!p.dialog)} />;
}
