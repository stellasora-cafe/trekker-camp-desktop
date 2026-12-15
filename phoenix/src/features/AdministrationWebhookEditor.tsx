// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Scroll, signal, Text, View, type JSX } from "nsh";
import { Dialog } from "nsh/base";
import { newWebhook, systemEvents, type Moderator, type RecipientDraft, type SystemEvent, type WebhookDraft } from "../camp/admin-webhooks";
import { Button, Loading, Switch, Tool } from "../ui/control";
import { blurEffect, reduceMotion } from "../ui/preferences";
import { center, colors, row, scrollbar, sheet, type } from "../ui/theme";
import { Choice, Entry, Folder, settingsError } from "./AccountSettingsControls";
import type { AdminScope, Panel } from "./AdministrationControls";

const labels: Record<SystemEvent, string> = {
  abuseReport: "当收到举报时",
  abuseReportResolved: "当举报被处理时",
  userCreated: "当用户被创建时",
  inactiveModeratorsWarning: "当管理员在一段时间内不活跃时",
  inactiveModeratorsInvitationOnlyChanged: "当因为管理员在一段时间内不活跃，导致服务器变为邀请制时",
};
export const methods = { email: "邮箱", webhook: "Webhook" };
export const moderatorLabel = (user: Moderator) => user.name ? user.name + "(" + user.username + ")" : user.username;
export function mayEdit(s: AdminScope) {
  const me = s.app.account();
  return s.current() && !!(me?.isAdmin || me?.isModerator);
}

function editorState(s: AdminScope, cancel: () => void) {
  const loading = signal(false);
  const composing = signal(false);
  let alive = true;
  cleanup(() => { alive = false; });
  const current = () => alive && mayEdit(s);
  async function run<T>(request: () => Promise<T>, finish: (value: T) => void) {
    if (!current() || loading() || s.busy()) return;
    loading.set(true);
    try {
      const result = await request();
      if (current()) finish(result);
    } catch (e) {
      if (current()) { s.app.inform(settingsError(e)); cancel(); }
    } finally {
      if (alive) loading.set(false);
    }
  }
  return { run, current, loading, composing, cancel, busy: () => loading() || s.busy() };
}

function EditorWindow(p: { state: ReturnType<typeof editorState>; hook?: boolean; title: string; disabled: boolean;
  submit(): void; children: JSX.Element }) {
  const prefix = p.hook ? "system-webhook" : "report-recipient";
  const state = p.state;
  const close = () => { if (!state.busy()) state.cancel(); };
  return <Dialog testID={prefix + "-editor"} accessibilityLabel={p.title} closeOnEscape={!state.composing()}
    animation={reduceMotion() ? "none" : "fade"} onCancel={close}
    backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }}
    style={{ ...sheet(), width: p.hook ? 450 : 400, height: p.hook ? 590 : 490, maxWidth: "94%", maxHeight: "94%",
      margin: "auto", overflow: "hidden" }}>
    <View style={[row, { height: 50, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: colors().divider }]}>
      <Tool icon="x" label="关闭" testID={prefix + "-close"} onPress={close} disabled={state.busy()} />
      <Text style={[type(15, colors().title, 700), { textAlign: "center", flex: 1, marginRight: 34, numberOfLines: 1 }]}>{p.title}</Text>
    </View>
    <Scroll testID={prefix + "-body"} style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} contentStyle={{ gap: 16, padding: 22 }}>
      <If when={state.loading()} else={p.children}><Loading /></If>
    </Scroll>
    <View style={[row, center, { gap: 8, padding: 12, borderTopWidth: 0.5, borderTopColor: colors().divider, backdropFilter: blurEffect(15) }]}>
      <Button round primary icon="check" label="OK" testID={prefix + "-save"} onPress={p.submit}
        disabled={p.disabled || state.busy() || state.composing()} />
      <Button round icon="x" label="取消" testID={prefix + "-cancel"} onPress={close} disabled={state.busy()} />
    </View>
  </Dialog>;
}

export function WebhookEditor(p: Panel & { id?: string; done(id?: string): void }) {
  const s = p.s;
  const api = s.admin.webhooks;
  const state = editorState(s, () => p.done());
  const draft = signal<WebhookDraft>(newWebhook());
  if (p.id) void state.run(() => api.show(p.id!), draft.set);
  const invalid = () => !draft().name || !draft().url || !draft().secret;
  const change = (patch: Partial<WebhookDraft>) => draft.update(value => ({ ...value, ...patch }));
  function submit() {
    if (!invalid() && !state.composing()) void state.run(() => api.save(draft(), p.id), p.done);
  }
  function toggle(event: SystemEvent) {
    const selected = draft().on;
    change({ on: selected.includes(event) ? selected.filter(e => e !== event) : [...selected, event] });
  }
  function test(event: SystemEvent) {
    if (!state.current() || state.busy() || !p.id || !draft().isActive || !draft().on.includes(event)) return;
    void s.change(() => api.test(p.id!, event, draft()), () => {}, true);
  }
  return <EditorWindow hook state={state} title={p.id ? "编辑 webhook" : "创建 Webhook"} disabled={invalid()} submit={submit}>
    <View style={{ gap: 6 }}>
      <Text style={type()}>名称</Text>
      <Entry id="system-webhook-name" label="名称" value={draft().name} set={name => change({ name })} composition={state.composing.set} />
    </View>
    <View style={{ gap: 6 }}>
      <Text style={type()}>URL</Text>
      <Entry id="system-webhook-url" label="URL" value={draft().url} set={url => change({ url })} composition={state.composing.set} />
    </View>
    <View style={{ gap: 6 }}>
      <Text style={type()}>密钥</Text>
      <Entry id="system-webhook-secret" label="密钥" value={draft().secret} set={secret => change({ secret })} composition={state.composing.set} />
    </View>
    <Folder id="system-webhook-trigger" label="触发" open>{() => <View style={{ gap: 8 }}>
      <Each of={systemEvents} key={event => event}>{event =>
        <View style={[row, { gap: 8 }]}>
          <Switch testID={"system-webhook-" + event()} label={labels[event()]} style={{ flex: 1 }}
            enabled={draft().on.includes(event())} onPress={() => toggle(event())} />
          <If when={p.id}>
            <Tool icon="send" label={labels[event()]} testID={"system-webhook-test-" + event()}
              disabled={state.busy() || !draft().isActive || !draft().on.includes(event())} onPress={() => test(event())} />
          </If>
        </View>
      }</Each>
      <If when={p.id}><Text style={type(12, colors().navText)}>点击开关右侧的按钮，可以发送使用假数据的测试 Webhook。</Text></If>
    </View>}</Folder>
    <Switch label="启用" testID="system-webhook-active" enabled={draft().isActive} onPress={() => change({ isActive: !draft().isActive })} />
  </EditorWindow>;
}

export function RecipientEditor(p: Panel & { id?: string; done(saved: boolean): void }) {
  const s = p.s;
  const api = s.admin.webhooks;
  const state = editorState(s, () => p.done(false));
  const draft = signal<RecipientDraft>({ isActive: true, name: "", method: "email" });
  const staff = signal<Record<string, string>>({});
  const hooks = signal<Record<string, string>>({});
  const nested = signal<{ id?: string } | null>(null);
  const change = (patch: Partial<RecipientDraft>) => draft.update(value => ({ ...value, ...patch }));
  async function loadHooks() {
    const rows = await api.list();
    return Object.fromEntries(rows.map(hook => [hook.id, hook.name]));
  }
  void state.run(async () => {
    const users = await api.moderators(state.current);
    if (!state.current()) return;
    staff.set(Object.fromEntries(users.map(user => [user.id, moderatorLabel(user)])));
    const options = await loadHooks();
    if (!state.current()) return;
    hooks.set(options);
    if (p.id) return api.recipient(p.id);
    return { ...draft(), userId: users[0]?.id };
  }, result => { if (result) draft.set(result); });
  function onHook(id?: string) {
    nested.set(null);
    if (!id) return;
    void state.run(loadHooks, options => {
      hooks.set(options);
      change({ systemWebhookId: id });
    });
  }
  const email = () => draft().method === "email";
  const invalid = () => !draft().name || !(email() ? draft().userId : draft().systemWebhookId);
  function submit() {
    if (invalid() || state.composing() || nested()) return;
    void state.run(() => api.saveRecipient(draft(), p.id), () => p.done(true));
  }
  return <View>
    <EditorWindow state={state} title={p.id ? "编辑举报通知" : "新建举报通知"} disabled={invalid()} submit={submit}>
      <View style={{ gap: 6 }}>
        <Text style={type()}>标题</Text>
        <Entry id="report-recipient-name" label="标题" value={draft().name} set={name => change({ name })} composition={state.composing.set} />
      </View>
      <Choice id="report-recipient-method" label="通知类型" value={draft().method} options={methods}
        note={email() ? "当收到新举报时，向持有监察员权限的用户发送通知邮件" : "当收到新举报及举报被处理时，使用指定的 SystemWebhook 发送通知"}
        change={value => change({ method: value === "email" ? "email" : "webhook" })} />
      <If when={email()} else={<View style={[row, { gap: 8, alignItems: "flex-end" }]}>
        <View style={{ flex: 1 }}>
          <Choice id="report-recipient-hook" label="使用的 webhook" value={draft().systemWebhookId ?? ""}
            options={{ "": "新建", ...hooks() }} change={value => change({ systemWebhookId: value || undefined })} />
        </View>
        <Tool icon={draft().systemWebhookId ? "settings" : "plus"} testID="report-recipient-hook-open"
          label={draft().systemWebhookId ? "编辑 webhook" : "创建 Webhook"} size={34}
          style={{ marginBottom: 4, backgroundColor: colors().tinted }}
          onPress={() => nested.set({ id: draft().systemWebhookId })} />
      </View>}>
        <Choice id="report-recipient-user" label="通知的用户" value={draft().userId ?? null}
          options={staff()} change={userId => change({ userId })} />
      </If>
      <View style={{ height: 0.5, backgroundColor: colors().divider }} />
      <Switch label="启用" testID="report-recipient-active" enabled={draft().isActive} onPress={() => change({ isActive: !draft().isActive })} />
    </EditorWindow>
    <If when={nested()}>{entry => <WebhookEditor s={s} id={entry().id} done={onHook} />}</If>
  </View>;
}
