// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Scroll, signal, Text, View, windowSize } from "nsh";
import { Dialog, Editor, type EditorRef } from "nsh/base";
import type { AppModel } from "../app/model";
import { CampError } from "../camp/errors";
import {
  formatRegistryValue, parseRegistryValue, registryPath, registryRoute,
  type RegistryGroup, type RegistryItem, type RegistryScope,
} from "../camp/registry";
import { Button, Icon, Loading, Tool } from "../ui/control";
import { reduceMotion } from "../ui/preferences";
import { center, colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime, relativeTime } from "../ui/time";
import { Entry } from "./AccountSettingsControls";

export function registryTitle(path: string) {
  return registryRoute(path) ? "注册表" : undefined;
}

const domainLabel = (domain: string | null) => domain === null ? "系统" : domain.toUpperCase();
const message = (e: unknown) => e instanceof CampError ? e.message : "出错了";

function Field(p: { label: string; value: string }) {
  return <View style={{ flexGrow: 1, flexBasis: 0, gap: 3 }}>
    <Text style={[type(12), { opacity: 0.75 }]}>{p.label}</Text>
    <View selectable><Text style={type()}>{p.value}</Text></View>
  </View>;
}

function Address(p: { target: RegistryScope; item?: string }) {
  return <View style={[row, { alignItems: "flex-start", gap: 16 }]}>
    <Field label="域" value={domainLabel(p.target.domain)} />
    <Field label="范围" value={p.target.scope.join("/")} />
    <If when={p.item}><Field label="键" value={p.item!} /></If>
  </View>;
}

function Link(p: { id: string; name: string; suffix?: string; open(): void }) {
  return <View role="link" testID={p.id} accessibilityLabel={p.name} onPress={p.open}
    style={[row, fade(), { minHeight: 42, paddingVertical: 10, paddingHorizontal: 14, cursor: "pointer",
      borderRadius: 6, gap: 10, backgroundColor: colors().button }]}
    hoverStyle={{ backgroundColor: colors().buttonHover }} activeStyle={{ opacity: 0.8 }} focusVisibleStyle={focus()}>
    <Text style={[type(13), { fontFamily: "monospace", flex: 1, numberOfLines: 1 }]}>{p.name}</Text>
    <If when={p.suffix}><Text style={[type(12, colors().navText), { fontFamily: "monospace" }]}>{p.suffix}</Text></If>
    <Icon name="chevron-right" size={15} color={colors().navText} />
  </View>;
}

function CreateKey(p: { initial: string; close(): void; save(key: string, text: string, scope: string): void }) {
  const key = signal("");
  const text = signal("");
  const scope = signal(p.initial);
  const fields = [
    { name: "键", id: "registry-new-key", data: key },
    { name: "值", id: "registry-new-value", data: text },
    { name: "范围", id: "registry-new-scope", data: scope },
  ];
  return <Dialog testID="registry-new" accessibilityLabel="创建键" onCancel={p.close}
    animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal }}
    style={{ ...sheet(), width: 450, maxWidth: "95%", maxHeight: "95%", margin: "auto", overflow: "hidden" }}>
    <View style={[row, { paddingHorizontal: 6, height: 50, borderBottomColor: colors().divider, borderBottomWidth: 1 }]}>
      <Tool testID="registry-new-cancel" label="取消" icon="x" onPress={p.close} />
      <Text style={[type(15, colors().title, 700), { flex: 1, textAlign: "center" }]}>创建键</Text>
      <Tool testID="registry-new-ok" label="OK" icon="check" color={colors().accent}
        onPress={() => p.save(key(), text(), scope())} />
    </View>
    <Scroll scrollbar={scrollbar()} smoothWheel style={{ maxHeight: Math.max(160, windowSize().height * 0.9 - 50) }}>
      <View style={{ padding: 24, gap: 20 }}>
        <Each of={fields} key={item => item.id}>{field => <View style={{ gap: 6 }}>
          <Text style={type(13)}>{field().name}</Text>
          <Entry id={field().id} label={field().name} value={field().data()}
            set={value => field().data.set(value)} multiline={field().id === "registry-new-value"} />
        </View>}</Each>
      </View>
    </Scroll>
  </Dialog>;
}

const notices = { invalid: "无效值。", save: "确定保存？", delete: "确定删除?" };
type Notice = { kind: "invalid" | "delete" } | { kind: "save"; value: unknown };

export function Registry(p: { app: AppModel; path: string }) {
  const app = p.app;
  const path = p.path;
  const target = registryRoute(path)!;
  const api = app.registry();
  const account = app.account()?.id;
  const loading = signal(true);
  const error = signal("");
  const groups = signal<RegistryGroup[]>([]);
  const keys = signal<[string, string][]>([]);
  const detail = signal<{ text: string; updatedAt: string } | null>(null);
  const creating = signal(false);
  const notice = signal<Notice | null>(null);
  const busy = signal(false);
  let editor: EditorRef | undefined;
  let mounted = true;
  cleanup(() => { mounted = false; editor = undefined; });
  const active = () => mounted && app.page() === "browse" && app.browsePath() === path &&
    app.account()?.id === account && app.registry() === api;

  async function load() {
    try {
      if (target.page === "index") {
        const entries = await api.groups();
        if (active()) groups.set(entries);
      } else if (target.page === "keys") {
        const entries = await api.keys(target);
        if (active()) keys.set(entries);
      } else {
        const result = await api.detail(target);
        if (active()) detail.set({ text: formatRegistryValue(result.value), updatedAt: result.updatedAt });
      }
      if (active()) error.set("");
    } catch (e) { if (active()) error.set(message(e)); }
    finally { if (active()) loading.set(false); }
  }
  void load();

  async function write(item: RegistryItem, action: "create" | "save" | "delete", value?: unknown) {
    if (!active() || busy()) return;
    busy.set(true);
    try {
      await app.withDialog(action === "delete" ? api.remove(item) : api.save(item, value));
      if (!active()) return;
      if (action === "create") await load();
      if (action === "delete") app.back();
    } catch (e) { if (active()) app.inform(message(e)); }
    finally { if (mounted) busy.set(false); }
  }
  function create(key: string, source: string, scope: string) {
    const parts = scope ? scope.split("/") : [];
    if (!key || parts.some(part => !/^[A-Za-z0-9_]+$/.test(part))) return notice.set({ kind: "invalid" });
    let value: unknown;
    try { value = parseRegistryValue(source); }
    catch { notice.set({ kind: "invalid" }); return; }
    creating.set(false);
    void write({ scope: parts, domain: target.page === "index" ? null : target.domain, key }, "create", value);
  }
  async function save() {
    if (!editor || !active() || busy()) return;
    try {
      const text = await editor.value();
      if (active()) notice.set({ kind: "save", value: parseRegistryValue(text) });
    } catch { if (active()) notice.set({ kind: "invalid" }); }
  }
  function confirm() {
    const item = notice();
    notice.set(null);
    if (target.page !== "value" || !item || item.kind === "invalid") return;
    if (item.kind === "delete") void write(target, "delete");
    else if (item.kind === "save") void write(target, "save", item.value);
  }
  return <Scroll testID="registry-page" style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel>
    <View style={{ alignSelf: "center", width: Math.min(600, contentWidth() - 32), maxWidth: "95%", paddingVertical: 24, gap: 24 }}>
      <If when={target.page === "value"}>
        <View style={[row, { backgroundColor: colors().warningBg, borderRadius: 6, padding: 12, gap: 10 }]}>
          <Icon name="alert-triangle" color={colors().warning} />
          <Text style={[type(13, colors().warning), { flex: 1 }]}>编辑这些设置可以会损坏您的账号</Text>
        </View>
      </If>
      {target.page === "keys" && <Address target={target} />}
      <If when={target.page !== "value"}>
        <Button testID="registry-create" label="创建键" primary onPress={() => creating.set(true)}
          disabled={busy()} style={{ alignSelf: "flex-start" }} />
      </If>
      <If when={loading()}><Loading /></If>
      <If when={error()}><Text style={type(14, colors().error)}>{error()}</Text></If>
      {target.page === "index" && <Each of={groups()} key={group => group.domain ?? "@"}>
        {(group, domainIndex) => <View style={{ gap: 8 }}>
          <Text style={type(14, colors().title, 600)}>{domainLabel(group().domain)}</Text>
          <Each of={group().scopes} key={scope => scope.join("/")}>{(scope, index) =>
            <Link id={"registry-scope-" + domainIndex() + "-" + index()} name={scope().join("/") || "(root)"}
              open={() => app.openPage(registryPath({ domain: group().domain, scope: scope() }))} />}
          </Each>
        </View>}
      </Each>}
      {target.page === "keys" && <View style={{ gap: 8 }}>
        <Text style={type(14, colors().title, 600)}>键</Text>
        <Each of={keys()} key={entry => entry[0]}>{(entry, index) =>
          <Link id={"registry-key-" + index()} name={entry()[0]} suffix={entry()[1].toUpperCase()}
            open={() => app.openPage(registryPath(target, entry()[0]))} />}
        </Each>
      </View>}
      {target.page === "value" && <If when={detail()}>{record => <View style={{ gap: 24 }}>
        <Address target={target} item={target.key} />
        <View style={{ gap: 6 }}>
          <View testID="registry-editor-label" role="button" accessibilityLabel="值 (JSON)"
            onPress={() => editor?.focus()} style={{ cursor: "text" }}>
            <Text style={type(13)}>值 (JSON)</Text>
          </View>
          <Editor ref={node => { editor = node; }} accessibilityLabel="值 (JSON)" testID="registry-editor"
            defaultValue={record().text} language="json5" hardTabs lineNumbers={false} folding={false} autoClose={false}
            softWrap={false} indentGuides={false} activeLine={false} scrollBeyondLastLine={false}
            style={{ height: Math.min(330, Math.max(160, windowSize().height * 0.3)), backgroundColor: colors().panel,
              borderRadius: 6, borderWidth: 1, borderColor: colors().border, overflow: "hidden" }}
            styles={{ content: { padding: 12, color: colors().fg, backgroundColor: colors().panel } }} />
        </View>
        <Button icon="device-floppy" testID="registry-save" primary label="保存" disabled={busy()}
          onPress={() => void save()} style={{ alignSelf: "flex-start" }} />
        <View style={row}><Field label="更新日期" value={absoluteTime(record().updatedAt) + " (" + relativeTime(record().updatedAt) + ")"} /></View>
        <Button icon="trash" testID="registry-delete" danger label="删除" disabled={busy()}
          onPress={() => notice.set({ kind: "delete" })} style={{ alignSelf: "flex-start" }} />
      </View>}</If>}
      <If when={creating()}>
        <CreateKey initial={target.page === "keys" ? target.scope.join("/") : ""} close={() => creating.set(false)} save={create} />
      </If>
      <If when={notice()}>{item =>
        <Dialog testID={"registry-" + item().kind + "-dialog"} role="alertdialog"
          accessibilityLabel={notices[item().kind]} onCancel={() => notice.set(null)}
          animation={reduceMotion() ? "none" : "fade"} backdropStyle={{ backgroundColor: colors().modal }}
          style={{ ...sheet(), width: 340, maxWidth: "95%", margin: "auto", gap: 16, padding: 28 }}>
          <View style={center}><Icon name={item().kind === "invalid" ? "alert-circle" : "alert-triangle"}
            size={42} color={item().kind === "invalid" ? colors().error : colors().warn} /></View>
          <Text style={[type(15), { textAlign: "center" }]}>{notices[item().kind]}</Text>
          <View style={[row, center, { gap: 8 }]}>
            <Button testID="registry-confirm" label="OK" round primary onPress={confirm} />
            <If when={item().kind !== "invalid"}>
              <Button testID="registry-cancel" label="取消" round onPress={() => notice.set(null)} />
            </If>
          </View>
        </Dialog>}
      </If>
    </View>
  </Scroll>;
}
