// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Picker, Scroll, signal, Text, View, type JSX } from "nsh";
import { Dialog } from "nsh/base";
import type { AdminEmoji, BulkAction, Ornament } from "../camp/administration";
import type { DriveFile } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Button, Empty, MenuAction, RemoteImage, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { Choice, dataset, Entry, Folder, Group, Status } from "./AccountSettingsControls";
import { PageControls, pages, type Panel } from "./AdministrationControls";
import { uploadLimits } from "./Rooms";
import { ChooseDrive } from "./RoomsChat";

function Editor(p: Panel & { title: string; editing: boolean; close(): void; children: JSX.Element;
  save(): void; remove(): void; invalid: boolean }) {
  function close() { if (!p.s.busy()) p.close(); }
  return <Dialog testID="asset-editor" accessibilityLabel={p.title} onCancel={close} backdropStyle={{ backgroundColor: colors().modal }}
    style={{ ...sheet(), width: 400, height: 500, maxHeight: "92%", maxWidth: "94%", margin: "auto", overflow: "hidden" }}>
    <View style={[row, { gap: 8, paddingVertical: 8, paddingHorizontal: 16 }]}>
      <Text style={[type(15, colors().title, 700), { flex: 1, numberOfLines: 1 }]}>{p.title}</Text>
      <Tool icon="x" label="关闭" testID="asset-close" disabled={p.s.busy()} onPress={close} />
    </View>
    <Scroll testID="asset-body" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} contentStyle={{ padding: 18, gap: 8 }}>
      {p.children}
      <If when={p.editing}>
        <Button danger icon="trash" label="删除" testID="asset-delete" disabled={p.s.busy()} onPress={p.remove} />
      </If>
    </Scroll>
    <View style={[row, center, { padding: 12 }]}>
      <Button primary round icon="check" testID="asset-save" label={p.editing ? "更新" : "创建"} disabled={p.invalid || p.s.busy()} onPress={p.save} />
    </View>
  </Dialog>;
}

function RoleList(p: Panel & { ids: string[]; change(ids: string[]): void }) {
  const roles = dataset(p.s, p.s.admin.roles);
  return <View style={{ gap: 6 }}>
    <Status source={roles} />
    <If when={roles.value()}>{all => <View style={{ gap: 8 }}>
      <Choice id="asset-roles-add" label="添加" hiddenLabel search disabled={p.s.busy()} value={null}
        options={Object.fromEntries(all().filter(r => r.isPublic && !p.ids.includes(r.id)).map(r => [r.id, r.name]))}
        change={id => { if (!p.ids.includes(id)) p.change([...p.ids, id]); }} />
      <Each of={all().filter(r => p.ids.includes(r.id))} key={r => r.id}>{r =>
        <View style={[row, { gap: 6 }]}>
          <Text style={[type(), { flex: 1 }]}>{r().name}</Text>
          <Tool icon={r().target === "manual" ? "x" : "ban"} label="取消分配" disabled={p.s.busy() || r().target !== "manual"}
            onPress={() => p.change(p.ids.filter(id => id !== r().id))} />
        </View>
      }</Each>
    </View>}</If>
  </View>;
}

function RolePicker(p: Panel & { ids: string[]; emoji?: boolean; change(ids: string[]): void }) {
  return <If when={p.s.app.account()?.isAdmin || p.s.app.account()?.isModerator}>
    <Folder id="asset-roles" label={p.emoji ? "可以使用表情作为回应的角色" : "可用角色"} hint={p.ids.length ? String(p.ids.length) : "全部"}>
      {() => <View style={{ gap: 8 }}>
        <RoleList s={p.s} ids={p.ids} change={p.change} />
        <If when={p.emoji}>
          <Text style={type(12, colors().navText)}>在没有指定角色的情况下，任何人都可以使用表情作为回应。</Text>
          <Text style={type(12, colors().warning)}>角色必须是公开的。</Text>
        </If>
      </View>}
    </Folder>
  </If>;
}

type Edit = Panel & { close(): void; reload(): void };
function EmojiEditor(p: Edit & { item?: AdminEmoji }) {
  const item = p.item;
  const s = p.s;
  const name = signal(item?.name ?? "");
  const category = signal(item?.category ?? "");
  const aliases = signal(item?.aliases?.join(" ") ?? "");
  const license = signal(item?.license ?? "");
  const sensitive = signal(!!item?.isSensitive);
  const roles = signal(item?.roleIdsThatCanBeUsedThisEmojiAsReaction ?? []);
  const file = signal<DriveFile | null>(null);
  const drive = signal(false);
  const url = () => file()?.url || item?.url;
  function pick(selected: DriveFile) {
    if (!s.current()) return;
    drive.set(false);
    file.set(selected);
    const candidate = selected.name.replace(/\.(.+)$/, "");
    if (/^[a-z0-9_]+$/.test(candidate)) name.set(candidate);
  }
  function upload() {
    const maxSize = uploadLimits(s.app.account()?.policies?.maxFileSizeMb).maxSize;
    void s.change(async () => {
      const files = await Picker.pickFiles({ multiple: false, limit: 1, maxSize });
      if (!s.current() || !files.length) return;
      if (!files[0].file) { s.app.inform("无法上传文件，超过文件大小限制。"); return; }
      return s.app.rooms().upload(null, files[0].file);
    }, chosen => { if (chosen) pick(chosen); });
  }
  function save() {
    const data = { name: name(), category: category() || null, license: license() || null,
      aliases: aliases().split(" ").filter(Boolean), isSensitive: sensitive(), localOnly: item?.localOnly ?? false,
      roleIdsThatCanBeUsedThisEmojiAsReaction: roles() };
    const id = file()?.id;
    if (item) void s.change(() => s.admin.updateEmoji(item.id, data, id), p.reload, true);
    else if (id) void s.change(() => s.admin.addEmoji(data, id), p.reload, true);
  }
  function remove() {
    if (item) s.ask("asset-delete", "要删掉「" + name() + "」吗？", () => void s.change(() => s.admin.deleteEmoji(item.id), p.reload));
  }
  return <View>
    <Editor s={s} title={item ? ":" + item.name + ":" : "New emoji"} editing={!!item} close={p.close}
      save={save} remove={remove} invalid={(!item && !file()) || !/^[a-zA-Z0-9_]+$/.test(name())}>
      <If when={url()}>{src =>
        <View style={[row, { borderRadius: 8, overflow: "hidden" }]}>
          <Each of={["#000000", "#222222", "#dddddd", "#ffffff"]} key={bg => bg}>{bg =>
            <View style={[center, { flex: 1, backgroundColor: bg(), height: 62 }]}>
              <RemoteImage url={src()} mode="contain" alt={name()} style={{ width: "90%", height: 38, backgroundColor: "transparent" }} />
            </View>
          }</Each>
        </View>
      }</If>
      <Popup trigger={toggle => <Button round label="选择文件" testID="asset-file" disabled={s.busy()} onPress={toggle} />}>
        {close => <View>
          <MenuAction icon="upload" label="本地上传" testID="asset-upload" onPress={() => { close(); upload(); }} />
          <MenuAction icon="cloud" label="从网盘中" testID="asset-choose" onPress={() => { close(); drive.set(true); }} />
        </View>}
      </Popup>
      <Text style={type()}>名称</Text>
      <Entry label="名称" id="asset-name" value={name()} set={name.set} locked={s.busy()} />
      <Text style={type()}>类别</Text>
      <Entry label="类别" id="asset-category" value={category()} set={category.set} locked={s.busy()} />
      <Text style={type()}>标签</Text>
      <Entry label="标签" id="asset-tags" value={aliases()} set={aliases.set} locked={s.busy()} />
      <Text style={type(12, colors().navText)}>这将是搜索自定义表情符号时的关键词。您可以使用空格分隔多个项目。</Text>
      <Text style={type()}>许可信息</Text>
      <Entry label="许可信息" id="asset-license" value={license()} set={license.set} locked={s.busy()} />
      <RolePicker s={s} emoji ids={roles()} change={roles.set} />
      <Switch label="敏感内容" enabled={sensitive()} disabled={s.busy()} onPress={() => sensitive.update(v => !v)} />
    </Editor>
    <If when={drive()}><ChooseDrive id="asset" s={s} pick={pick} close={() => drive.set(false)} /></If>
  </View>;
}

const actions: [BulkAction, string][] = [
  ["set-category", "Set category"], ["set-aliases", "Set tag"], ["add-aliases", "Add tag"],
  ["remove-aliases", "Remove tag"], ["set-license", "Set License"], ["delete", "Delete"],
];
function Bulk(p: Panel & { selected: string[]; toggleAll(): void; done(): void }) {
  const input = signal<BulkAction | null>(null);
  const value = signal("");
  function submit(action: BulkAction) {
    if (!p.selected.length) return;
    const ids = p.selected.slice();
    void p.s.change(() => p.s.admin.bulk(action, ids, value()), () => { input.set(null); p.done(); }, true);
  }
  function begin(action: BulkAction) {
    if (action === "delete") p.s.ask("emoji-bulk-delete", "确定删除?", () => submit(action));
    else { value.set(""); input.set(action); }
  }
  const title = () => input() === "set-license" ? "License" : input() === "set-category" ? "Category" : "Tag";
  return <View style={[row, { gap: 6, flexWrap: "wrap" }]}>
    <Button testID="emoji-select-all" label="Select all" onPress={p.toggleAll} disabled={p.s.busy()} />
    <Each of={actions} key={a => a[0]}>{a =>
      <Button label={a()[1]} testID={"emoji-bulk-" + a()[0]} danger={a()[0] === "delete"}
        disabled={p.s.busy() || !p.selected.length} onPress={() => begin(a()[0])} />
    }</Each>
    <If when={input()}>{action =>
      <Dialog testID="emoji-bulk-input" accessibilityLabel={title()} onCancel={() => input.set(null)}
        backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), width: 330, maxWidth: "90%", margin: "auto", padding: 18, gap: 12 }}>
        <Text style={type(15, colors().title, 700)}>{title()}</Text>
        <Entry label={title()} id="emoji-bulk-value" value={value()} set={value.set} locked={p.s.busy()} />
        <View style={[row, center, { gap: 8 }]}>
          <Button label="取消" disabled={p.s.busy()} onPress={() => input.set(null)} />
          <Button label="确定" primary testID="emoji-bulk-ok" disabled={p.s.busy()} onPress={() => submit(action())} />
        </View>
      </Dialog>
    }</If>
  </View>;
}

export function Emojis(p: Panel & { beta?: boolean }) {
  const query = signal("");
  const category = signal("");
  const aliases = signal("");
  const license = signal("");
  const sort = signal("");
  const mode = signal(false);
  const selected = signal<string[]>([]);
  const editing = signal<AdminEmoji | "new" | null>(null);
  const maximum = signal(1);
  let revision = 0;
  const pager = pages(p.s, async (cursor, offset) => {
    if (!p.beta) return p.s.admin.emojis(query(), cursor);
    const token = ++revision;
    const result = await p.s.admin.emojisV2(query(), 1 + offset / 100, category(), aliases(), license(), sort());
    if (p.s.current() && token === revision) maximum.set(result.allPages);
    return result.rows;
  }, p.beta ? 100 : 30);
  const list = { ...pager, hasMore: () => p.beta ? pager.index() + 1 < maximum() : pager.hasMore(),
    prev() { selected.set([]); pager.prev(); }, next() { selected.set([]); pager.next(); } };
  function reload() { selected.set([]); editing.set(null); list.reload(); }
  function search() { selected.set([]); list.search(); }
  function choose(item: AdminEmoji) {
    if (!mode()) editing.set(item);
    else selected.update(ids => ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids, item.id]);
  }
  return <View style={{ gap: 12 }}>
    <Group>
      <View style={row}><Button primary label={p.beta ? "注册表情符号" : "添加表情符号"} icon="plus" testID="emoji-new" onPress={() => editing.set("new")} /></View>
      <Entry label="搜索" id="emoji-query" placeholder="搜索" value={query()}
        set={v => { query.set(v); search(); }} />
      <If when={p.beta}>
        <Folder id="emojis-v2-filter" label="筛选" icon="filter">{() => <View style={{ gap: 8 }}>
          <Entry label="类别" id="emoji-filter-category" placeholder="类别" value={category()} set={v => { category.set(v); search(); }} />
          <Entry label="标签" id="emoji-filter-tags" placeholder="标签" value={aliases()} set={v => { aliases.set(v); search(); }} />
          <Entry label="许可信息" id="emoji-filter-license" placeholder="许可信息" value={license()} set={v => { license.set(v); search(); }} />
          <Choice id="emoji-filter-sort" label="排序" value={sort()} change={v => { sort.set(v); search(); }}
            options={{ "": "默认", "+name": "名称 (升序)", "-name": "名称 (降序)", "+category": "类别 (升序)", "-category": "类别 (降序)" }} />
        </View>}</Folder>
      </If>
      <Switch testID="emoji-select" enabled={mode()} label="Select mode" onPress={() => { selected.set([]); mode.update(v => !v); }} />
      <If when={mode()}><Bulk s={p.s} selected={selected()} done={reload}
        toggleAll={() => selected.set(selected().length ? [] : list.rows().map(e => e.id))} /></If>
    </Group>
    <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
      <Each of={list.rows()} key={e => e.id}>{item =>
        <View role="button" accessibilityLabel={item().name} testID={"admin-emoji-" + item().id}
          onPress={() => choose(item())} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().tinted }}
          style={[row, fade(), { ...sheet(), minWidth: 148, flexBasis: "31%", flexGrow: 1, padding: 10, cursor: "pointer", gap: 10,
            borderWidth: 2, borderColor: selected().includes(item().id) ? colors().accent : "transparent" }]}>
          <RemoteImage url={item().url} alt={item().name} mode="contain" style={{ width: 43, height: 38, backgroundColor: "transparent" }} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[type(14), { numberOfLines: 1 }]}>{item().name}</Text>
            <Text style={[type(12, colors().navText), { numberOfLines: 1 }]}>{item().category ?? ""}</Text>
          </View>
        </View>
      }</Each>
    </View>
    <PageControls id="emojis" list={list} />
    <If when={editing()}>{item => <EmojiEditor s={p.s} item={item() === "new" ? undefined : item() as AdminEmoji}
      close={() => editing.set(null)} reload={reload} />}</If>
  </View>;
}

function Preview(p: Panel & { url: string }) {
  return <Avatar size={60} user={{ ...p.s.app.account()!, avatarDecorations: p.url ? [{ id: "preview", url: p.url }] : [] }} />;
}

function DecorationEditor(p: Edit & { item?: Ornament }) {
  const item = p.item;
  const s = p.s;
  const name = signal(item?.name ?? "");
  const url = signal(item?.url ?? "");
  const category = signal(item?.category ?? "");
  const description = signal(item?.description ?? "");
  const roles = signal(item?.roleIdsThatCanBeUsedThisDecoration ?? []);
  function save() {
    const data = { name: name(), url: url(), category: category(), description: description(), roleIdsThatCanBeUsedThisDecoration: roles() };
    void s.change<unknown>(() => item ? s.admin.updateDecoration(item.id, data) : s.admin.createDecoration(data), p.reload, true);
  }
  function remove() {
    if (item) s.ask("asset-delete", "要删掉「" + name() + "」吗？", () => void s.change(() => s.admin.deleteDecoration(item.id), p.reload));
  }
  return <Editor s={s} title={item?.name ?? "New decoration"} editing={!!item} close={p.close}
    save={save} remove={remove} invalid={!name().trim() || !url().trim()}>
    <View style={[row, { borderRadius: 8, overflow: "hidden" }]}>
      <Each of={["#ffffff", "#222222"]} key={bg => bg}>{bg =>
        <View style={[center, { flex: 1, backgroundColor: bg(), height: 125 }]}>
          <Preview s={s} url={url()} />
        </View>
      }</Each>
    </View>
    <Text style={type()}>名称</Text>
    <Entry label="名称" id="asset-name" value={name()} set={name.set} locked={s.busy()} />
    <Text style={type()}>图片 URL</Text>
    <Entry label="图片 URL" id="asset-url" value={url()} set={url.set} locked={s.busy()} />
    <Text style={type()}>类别</Text>
    <Entry label="类别" id="asset-category" value={category()} set={category.set} locked={s.busy()} />
    <Text style={type()}>描述</Text>
    <Entry label="描述" id="asset-description" value={description()} set={description.set} multiline locked={s.busy()} />
    <RolePicker s={s} ids={roles()} change={roles.set} />
  </Editor>;
}

export function Decorations(p: Panel) {
  const source = dataset(p.s, p.s.admin.decorations);
  const editing = signal<Ornament | "new" | null>(null);
  const categories = () => [...new Set((source.value() ?? []).map(d => d.category ?? ""))];
  function reload() { editing.set(null); void source.reload(); }
  return <View style={{ gap: 12 }}>
    <View style={row}><Button primary label="添加" icon="plus" testID="decoration-new" onPress={() => editing.set("new")} /></View>
    <Status source={source} />
    <If when={source.value()?.length === 0}><Empty icon="sparkles" label="无" /></If>
    <Each of={categories()} key={c => c}>{category =>
      <Folder open id={"ornaments-" + category()} label={category() || "其他"}>{() =>
        <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
          <Each of={(source.value() ?? []).filter(d => (d.category ?? "") === category())} key={d => d.id}>{item =>
            <View role="button" testID={"admin-decoration-" + item().id} accessibilityLabel={item().name} onPress={() => editing.set(item())}
              style={[center, fade(), { backgroundColor: colors().button, padding: 14, width: 126, height: 144, gap: 20,
                borderRadius: 10, cursor: "pointer", overflow: "hidden" }]} hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
              <Text style={[type(13), { numberOfLines: 1 }]}>{item().name}</Text>
              <Preview s={p.s} url={item().url} />
            </View>
          }</Each>
        </View>
      }</Folder>
    }</Each>
    <If when={editing()}>{item =>
      <DecorationEditor s={p.s} item={item() === "new" ? undefined : item() as Ornament} close={() => editing.set(null)} reload={reload} />
    }</If>
  </View>;
}
