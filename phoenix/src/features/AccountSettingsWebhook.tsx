// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import type { Hook, HookEvent } from "../camp/accountSettings";
import { Button, Icon, Switch, Tool } from "../ui/control";
import { colors, row, type } from "../ui/theme";
import { dataset, Entry, Group, Status, type Section } from "./AccountSettingsControls";

const events: [HookEvent, string][] = [
  ["follow", "关注时"], ["followed", "被关注时"], ["note", "发布帖文时"], ["reply", "收到回复时"],
  ["renote", "被转发时"], ["reaction", "被回应时"], ["mention", "被提及时"],
];

function Editor(p: Section & { hook?: Hook }) {
  const original = p.hook;
  const name = signal(original?.name ?? "");
  const url = signal(original?.url ?? "");
  const secret = signal(original?.secret ?? "");
  const active = signal(original?.active ?? true);
  const selected = signal<HookEvent[]>(original?.on ?? events.map(([event]) => event));
  const enabled = (event: HookEvent) => selected().includes(event);
  function toggle(event: HookEvent) {
    if (event === "reaction") return;
    selected.update(list => enabled(event) ? list.filter(v => v !== event) : [...list, event]);
  }
  function save() {
    const on = events.map(([event]) => event).filter(enabled);
    // Web has no unfollow toggle. Preserve any existing server subscription.
    if (enabled("unfollow")) on.push("unfollow");
    const draft = { name: name(), url: url(), secret: secret(), on };
    void p.s.change(() => original ? p.s.api.updateWebhook(original.id, draft, active()) :
      p.s.api.createWebhook(draft), () => {}, true);
  }
  function test(event: HookEvent) {
    if (!original || !active() || !enabled(event)) return;
    void p.s.change(() => p.s.api.testWebhook(original.id, event, { url: url(), secret: secret() }), () => {}, true);
  }
  function remove() {
    if (!original) return;
    p.s.ask("hook-delete", "要删掉「" + original.name + "」吗？", () =>
      void p.s.change(() => p.s.api.deleteWebhook(original.id), () => {
        if (p.s.current()) p.s.app.openPage("/settings/connect");
      }, true));
  }
  return <View style={{ gap: 16 }}>
    <Group>
      <Text style={type()}>名称</Text>
      <Entry id="hook-name" label="名称" value={name()} set={name.set} max={100} locked={p.s.busy()} />
      <Text style={type()}>URL</Text>
      <Entry id="hook-url" label="URL" value={url()} set={url.set} max={1024} locked={p.s.busy()} />
      <View style={[row, { gap: 6 }]}><Icon name="lock" size={16} /><Text style={type()}>密钥</Text></View>
      <Entry id="hook-secret" label="密钥" value={secret()} set={secret.set} max={1024} masked locked={p.s.busy()} />
    </Group>
    <Group label="触发">
      <View style={{ gap: 4 }}>
        <Each of={events} key={e => e[0]}>{e =>
          <View style={[row, { gap: 8 }]}>
            <Switch label={e()[1]} testID={"hook-" + e()[0]} enabled={enabled(e()[0])} style={{ flex: 1 }}
              disabled={e()[0] === "reaction" || p.s.busy()} onPress={() => toggle(e()[0])} />
            <If when={!!original}>
              <Tool icon="send" label={"测试 Webhook · " + e()[1]} testID={"hook-test-" + e()[0]}
                disabled={p.s.busy() || !active() || !enabled(e()[0])} onPress={() => test(e()[0])} />
            </If>
          </View>
        }</Each>
      </View>
      <If when={!!original}>
        <Text style={type(12, colors().navText)}>点击开关右侧的按钮，可以发送使用假数据的测试 Webhook。</Text>
      </If>
    </Group>
    <If when={!!original}>
      <Switch testID="hook-active" label="已启用" enabled={active()} disabled={p.s.busy()} onPress={() => active.update(v => !v)} />
    </If>
    <View style={[row, { gap: 8 }]}>
      <Button testID="hook-save" primary label={original ? "保存" : "创建"} icon="check" disabled={p.s.busy()} onPress={save} />
      <If when={!!original}><Button testID="hook-delete" danger icon="trash" label="删除" disabled={p.s.busy()} onPress={remove} /></If>
    </View>
  </View>;
}

export function Webhook(p: Section & { id?: string }) {
  if (!p.id) return <Editor s={p.s} />;
  const data = dataset(p.s, () => p.s.api.webhook(p.s.id, p.id!));
  return <View>
    <Status source={data} />
    <If when={data.value()}>{hook => <Editor s={p.s} hook={hook()} />}</If>
  </View>;
}
