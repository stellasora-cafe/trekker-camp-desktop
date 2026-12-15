// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import type { Recipient, WebhookRow } from "../camp/admin-webhooks";
import { Button, FadeIn, Icon, Tool } from "../ui/control";
import { colors, fade, focus, row, sheet, type } from "../ui/theme";
import { relativeTime } from "../ui/time";
import { Choice, dataset, Entry, Status } from "./AccountSettingsControls";
import type { Panel } from "./AdministrationControls";
import { mayEdit, methods, moderatorLabel, RecipientEditor, WebhookEditor } from "./AdministrationWebhookEditor";

function Hook(p: { item: WebhookRow; busy: boolean; edit(): void; remove(): void }) {
  const expanded = signal(false);
  const id = () => "system-webhook-" + p.item.id;
  const title = () => p.item.name || p.item.url;
  const status = () => {
    if (!p.item.isActive) return { icon: "player-pause" as const, color: colors().fg };
    if (p.item.latestStatus == null) return { icon: "circle" as const, color: colors().fg };
    if ([200, 201, 204].includes(p.item.latestStatus)) return { icon: "check" as const, color: colors().success };
    return { icon: "alert-triangle" as const, color: colors().error };
  };
  return <View style={{ ...sheet(), overflow: "hidden" }}>
    <View role="button" testID={id()} accessibilityLabel={title()} onPress={() => expanded.update(v => !v)}
      style={[row, fade(), { minHeight: 52, paddingHorizontal: 16, paddingVertical: 12, cursor: "pointer", gap: 12 }]}
      hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
      <Icon name={status().icon} color={status().color} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[type(14, colors().title, 600), { numberOfLines: 1 }]}>{title()}</Text>
        <If when={p.item.name}><Text style={[type(12, colors().navText), { numberOfLines: 1 }]}>{p.item.url}</Text></If>
      </View>
      <Text style={type(13, colors().navText)}>{p.item.latestSentAt ? relativeTime(p.item.latestSentAt) : "-"}</Text>
      <Icon name={expanded() ? "chevron-up" : "chevron-down"} size={16} />
    </View>
    <If when={expanded()}><FadeIn>
      <View style={{ gap: 6, padding: 16, borderTopWidth: 0.5, borderTopColor: colors().divider }}>
        <Text style={type(12, colors().navText)}>latestStatus</Text>
        <Text style={type()}>{String(p.item.latestStatus ?? "-")}</Text>
      </View>
      <View style={[row, { gap: 8, padding: 12, borderTopWidth: 0.5, borderTopColor: colors().divider }]}>
        <Button label="编辑" icon="settings" testID={id() + "-edit"} disabled={p.busy} onPress={p.edit} />
        <Button label="删除" icon="trash" testID={id() + "-delete"} danger disabled={p.busy} onPress={p.remove} />
      </View>
    </FadeIn></If>
  </View>;
}

export function SystemWebhooks(p: Panel) {
  const s = p.s;
  const api = s.admin.webhooks;
  const editor = signal<{ id?: string } | null>(null);
  const list = dataset(s, async () => (await api.list()).sort((a, b) => a.id.localeCompare(b.id)));
  function finish() {
    editor.set(null);
    if (mayEdit(s)) void list.reload();
  }
  function remove(id: string) {
    s.ask("system-webhook-remove", "要删除 webhook 吗？", () => {
      if (mayEdit(s)) void s.change(() => api.remove(id), () => { if (mayEdit(s)) void list.reload(); });
    });
  }
  return <View style={{ gap: 16, maxWidth: 900, width: "100%", alignSelf: "center" }}>
    <Button label="创建 Webhook" icon="plus" primary testID="system-webhook-create" style={{ alignSelf: "flex-start" }}
      disabled={s.busy()} onPress={() => editor.set({})} />
    <View style={{ height: 0.5, backgroundColor: colors().divider }} />
    <Status source={list} />
    <Each of={list.value() ?? []} key={item => item.id}>{item =>
      <Hook item={item()} busy={s.busy()} edit={() => editor.set({ id: item().id })} remove={() => remove(item().id)} />
    }</Each>
    <If when={editor()}>{entry => <WebhookEditor s={s} id={entry().id} done={finish} />}</If>
  </View>;
}

// Web matches either the selected delivery method or a case-sensitive name keyword.
export function matchRecipient(item: Recipient, method: string, query: string) {
  if (!method && !query.trim()) return true;
  if (query.trim() && [item.name, item.systemWebhook?.name, item.user?.name, item.user?.username].some(v => v?.includes(query))) return true;
  return !!method && item.method.includes(method);
}

function RecipientRow(p: { item: Recipient; busy: boolean; edit(): void; remove(): void }) {
  const id = () => "report-recipient-" + p.item.id;
  const email = () => p.item.method === "email";
  const detail = () => {
    if (email()) return p.item.user ? "通知的用户: " + moderatorLabel(p.item.user) : "";
    return p.item.systemWebhook ? "使用的 webhook: " + p.item.systemWebhook.name : "";
  };
  return <View testID={id()} style={[row, { ...sheet(), gap: 8, paddingHorizontal: 8, paddingVertical: 4 }]}>
    <View style={[row, { gap: 6, width: 80, borderRightWidth: 0.5, borderRightColor: colors().divider }]}>
      <Icon name={email() ? "mail" : "webhook"} size={14} />
      <Text style={type(13)}>{methods[p.item.method]}</Text>
    </View>
    <Text style={[type(), { flex: 0.5, paddingRight: 6, borderRightWidth: 0.5, borderRightColor: colors().divider }]}>{p.item.name}</Text>
    <Text style={[type(), { flex: 1, paddingRight: 6, borderRightWidth: 0.5, borderRightColor: colors().divider }]}>{detail()}</Text>
    <View style={[row, { marginRight: -4 }]}>
      <Tool label="编辑" icon="settings" size={32} testID={id() + "-edit"} onPress={p.edit} disabled={p.busy} />
      <Tool label="删除" icon="trash" size={32} testID={id() + "-delete"} onPress={p.remove} disabled={p.busy} />
    </View>
  </View>;
}

export function ReportRecipients(p: Panel) {
  const s = p.s;
  const api = s.admin.webhooks;
  const editor = signal<{ id?: string } | null>(null);
  const method = signal("");
  const query = signal("");
  const list = dataset(s, api.recipients);
  function finish(saved: boolean) {
    editor.set(null);
    if (saved && mayEdit(s)) void list.reload();
  }
  function remove(id: string) {
    s.ask("report-recipient-remove", "要删除通知吗？", () => {
      if (mayEdit(s)) void s.change(() => api.removeRecipient(id), () => finish(true));
    });
  }
  return <View style={{ gap: 16, maxWidth: 900, width: "100%", alignSelf: "center" }}>
    <Button label="新建举报通知" testID="report-recipient-create" icon="plus" primary disabled={s.busy()}
      style={{ alignSelf: "flex-end" }} onPress={() => editor.set({})} />
    <View style={[row, { gap: 8, alignItems: "flex-end" }]}>
      <View style={{ flex: 1 }}>
        <Choice id="report-recipient-filter" label="通知类型" options={{ "": "全部", ...methods }} value={method()} change={method.set} />
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={type()}>关键字</Text>
        <Entry id="report-recipient-query" label="关键字" value={query()} set={query.set} />
      </View>
    </View>
    <View style={{ height: 0.5, backgroundColor: colors().divider }} />
    <Status source={list} />
    <View style={{ gap: 8 }}>
      <Each of={(list.value() ?? []).filter(item => matchRecipient(item, method(), query()))} key={item => item.id}>{item =>
        <RecipientRow item={item()} busy={s.busy()} edit={() => editor.set({ id: item().id })} remove={() => remove(item().id)} />
      }</Each>
    </View>
    <If when={editor()}>{entry => <RecipientEditor s={s} id={entry().id} done={finish} />}</If>
  </View>;
}
