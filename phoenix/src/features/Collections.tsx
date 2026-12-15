// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import {
  batch, cleanup, Clipboard, computed, effect, List, Scroll, signal, Storage, Text, untracked, View,
  type Accessor, type JSX, type ListRef, type ViewToken,
} from "nsh";
import { Input } from "nsh/base";
import type { AppModel } from "../app/model";
import { mergePage, PAGE, WINDOWS } from "../app/window";
import type { Note, Page, User } from "../camp/types";
import type {
  Announcement, Antenna, AntennaSettings, Channel, ChannelTab, Clip, CollectionsApi, UserList,
} from "../camp/collections";
import { CampError } from "../camp/errors";
import { Avatar } from "../ui/Avatar";
import { Confirm } from "../ui/Confirm";
import { incomingRows, NewNotes } from "./StreamingTimeline";
import { Button, ControlPrefix, Empty, Icon, Loading, MenuAction, RemoteImage, Switch, Tool, type IconName } from "../ui/control";
import { MediaActive, mediaHidden } from "../ui/media";
import { Popup } from "../ui/Popup";
import { RichText } from "../ui/RichText";
import { colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime, relativeTime } from "../ui/time";
import { NoteCard } from "./NoteCard";
import { ChannelDesign, channelFields, DialogField } from "./CollectionsManage";
import { EmbedDialog } from "./PostActions";
import { MentionPicker } from "./ComposerDialogs";
import { inset } from "./Reading";

type Kind = "channel" | "list" | "antenna" | "clip";
type Named = Channel | UserList | Antenna | Clip;
type Base = { app: AppModel; api: CollectionsApi };
const labels = { channel: "频道", list: "列表", antenna: "天线", clip: "便签" };
const icons: Record<Kind, IconName> = { channel: "device-tv", list: "list", antenna: "antenna", clip: "paperclip" };
const feeds = { channel: "/channels/", list: "/timeline/list/", antenna: "/timeline/antenna/", clip: "/clips/" };
const editors = { channel: "/channels/", list: "/my/lists/", antenna: "/my/antennas/", clip: "/my/clips/" };
const roots: Record<string, Kind> = { "/channels": "channel", "/my/lists": "list", "/my/antennas": "antenna", "/my/clips": "clip" };
type Route =
  | { page: "directory" | "edit" | "feed"; kind: Kind; id?: string; title: string }
  | { page: "publicList"; id: string; title: string }
  | { page: "clipNote"; noteId: string; create: boolean; title: string }
  | { page: "favorites" | "requests" | "news"; id?: string; title: string };

function match(path: string): Route | undefined {
  if (!path.startsWith("/")) return;
  const clipNote = /^\/my\/clips(\/create)?\?noteId=([\w-]+)$/.exec(path);
  if (clipNote) return { page: "clipNote", noteId: clipNote[2], create: !!clipNote[1], title: "添加到便签" };
  if (roots[path]) return { page: "directory", title: labels[roots[path]], kind: roots[path] };
  if (/^\/list\/[\w-]+$/.test(path)) return { page: "publicList", title: "列表", id: path.split("/")[2] };
  if (path === "/my/favorites") return { page: "favorites", title: "收藏" };
  if (path === "/my/follow-requests") return { page: "requests", title: "关注请求" };
  if (/^\/announcements(\/[\w-]+)?$/.test(path)) return { page: "news", title: "公告", id: path.split("/")[2] };
  if (path === "/channels/new") return { page: "edit", kind: "channel", title: "创建频道" };
  if (/^\/channels\/[\w-]+\/edit$/.test(path)) return { page: "edit", kind: "channel", id: path.split("/")[2], title: "编辑频道" };
  for (const kind of Object.keys(feeds) as Kind[]) {
    if (path.startsWith(feeds[kind])) {
      const id = path.slice(feeds[kind].length);
      if (/^[\w-]+$/.test(id)) return { page: "feed", kind, id, title: labels[kind] };
    }
    if (kind !== "channel" && path.startsWith(editors[kind])) {
      const id = path.slice(editors[kind].length);
      if (/^[\w-]+$/.test(id)) return { page: "edit", kind, id: id === "create" ? undefined : id,
        title: (id === "create" ? "创建" : "管理") + labels[kind] };
    }
  }
}

export function collectionsTitle(path: string) { return match(path)?.title; }

function mayCreateChannel(app: AppModel) {
  return app.account()?.policies?.canCreateChannel === true;
}

export function Collections(p: { app: AppModel; path: string }) {
  const route = match(p.path);
  if (!route) return null;
  const app = p.app;
  const api = app.collections();
  if (route.page === "edit" && route.kind === "channel" && !route.id && !mayCreateChannel(app)) {
    return <Empty icon="lock" label="当前账号没有创建频道的权限" action="返回" onPress={app.back} />;
  }
  switch (route.page) {
    case "publicList": return <PublicList app={app} api={api} id={route.id} />;
    case "clipNote": return <ClipPicker app={app} api={api} noteId={route.noteId} create={route.create} />;
    case "directory": return <Directory app={app} api={api} kind={route.kind} />;
    case "edit": return <Edit app={app} api={api} kind={route.kind} id={route.id} />;
    case "feed": return <Feed app={app} api={api} kind={route.kind} id={route.id!} />;
    case "favorites": return <Feed app={app} api={api} kind="favorites" id="" />;
    case "news": return <News app={app} api={api} id={route.id} />;
    case "requests": return <Requests app={app} api={api} />;
  }
}

function message(e: unknown) {
  if (!(e instanceof CampError)) return "操作失败，请重试";
  if (e.code === "TOO_MANY_CLIP_NOTES") return "无法再往此便签内添加更多帖子";
  if (e.code === "NO_SUCH_CLIP") return "便签不存在或无权访问，请刷新。";
  if (e.code === "NO_SUCH_LIST") return "列表不存在或无权访问，请刷新。";
  if (e.code === "NO_SUCH_ANTENNA") return "天线不存在，请刷新。";
  if (e.code === "NO_SUCH_CHANNEL") return "未找到该频道，请刷新。";
  return e.message;
}
type Side = "older" | "newer" | "first";

function windowRows<T extends { id: string }>(fetch: (page: Page) => Promise<T[]>, budget = WINDOWS.notifications) {
  const rows = signal<T[]>([]);
  const loading = signal<Side | null>(null);
  const failure = signal("");
  const older = signal(false);
  const newer = signal(false);
  const atTop = signal(true);
  let list: ListRef | undefined;
  let generation = 0;
  let failed: Side = "first";
  let disposed = false;
  cleanup(() => { disposed = true; generation++; });
  async function load(side: Side) {
    if (disposed || (side !== "first" && (loading() || !(side === "older" ? older() : newer())))) return;
    const id = ++generation;
    const page: Page = { limit: PAGE };
    if (side === "older") page.untilId = rows().at(-1)?.id;
    if (side === "newer") page.sinceId = rows()[0]?.id;
    batch(() => {
      loading.set(side);
      failure.set("");
      if (side === "first") {
        older.set(false);
        newer.set(false);
        atTop.set(true);
        rows.set([]);
        list?.scrollToOffset({ offset: 0, animated: false });
      }
    });
    try {
      const items = await fetch(page);
      if (generation !== id) return;
      const result = mergePage(rows(), items, side === "newer" ? "newer" : "older", budget);
      batch(() => {
        const more = result.added > 0 && items.length >= PAGE;
        (side === "newer" ? newer : older).set(more);
        if (result.trimmed) (side === "newer" ? older : newer).set(true);
        rows.set(result.rows);
      });
    } catch (e) {
      if (generation === id) { failed = side; failure.set(message(e)); }
    } finally {
      if (generation === id) loading.set(null);
    }
  }
  const refresh = () => void load("first");
  refresh();
  return { rows, loading, failure, older, newer, refresh, atTop,
    prepend(item: T) {
      const next = mergePage(rows(), [item], "newer", budget);
      if (next.trimmed) older.set(true);
      rows.set(next.rows);
      list?.scrollToOffset({ offset: 0, animated: false });
    },
    bind: (ref: ListRef) => { list = ref; },
    more: () => { if (!failure()) void load("older"); },
    previous: () => { if (!failure()) void load("newer"); },
    retry: () => void load(failed),
  };
}

function Records<T extends { id: string }>(p: {
  data: ReturnType<typeof windowRows<T>>; render: (item: Accessor<T>) => JSX.Element;
  empty: string; estimate?: number; header?(): JSX.Element; overlay?(): JSX.Element;
}) {
  const data = p.data;
  const active = MediaActive();
  const range = signal<[string, string] | null>(null);
  const nearby = computed(() => {
    const bounds = range();
    if (!bounds) return null;
    const rows = data.rows();
    const a = rows.findIndex(r => r.id === bounds[0]);
    const b = rows.findIndex(r => r.id === bounds[1]);
    return a < 0 || b < a ? null : new Set(rows.slice(Math.max(0, a - 4), b + 5).map(r => r.id));
  });
  function visible(items: ViewToken<T>[]) {
    range.set(items.length ? [items[0].item.id, items.at(-1)!.item.id] : null);
  }
  return (
    <View style={{ flex: 1 }}>
      <If when={data.failure()}>
        <View style={[row, { backgroundColor: colors().warningBg, paddingHorizontal: inset(), gap: 12 }]}>
          <Text accessibilityLiveRegion="polite" style={[type(13, colors().warning), { flex: 1 }]}>{data.failure()}</Text>
          <Button testID="collection-retry" label="重试" flat onPress={data.retry} />
        </View>
      </If>
      <List testID="collection-rows" ref={data.bind} each={data.rows()} keyExtractor={item => item.id}
        onViewableItemsChange={e => visible(e.viewableItems)} viewabilityConfig={{ itemVisibleThreshold: 0.25 }}
        onScroll={e => data.atTop.set(e.offset.y <= 0)} estimatedItemSize={p.estimate ?? 98}
        smoothWheel scrollbar={scrollbar()}
        style={{ flex: 1 }} contentStyle={{ paddingHorizontal: inset(), paddingVertical: 16 }}
        onLoadMore={() => { if (active()) data.more(); }} onLoadMoreAtStart={() => { if (active()) data.previous(); }}
        loadMoreThreshold={0.75} loadMoreAtStartThreshold={0.75}
        header={() => (
          <View>
            {p.header?.()}
            <If when={data.newer()}>
              <Button label="查看较新内容" flat testID="collection-newer" busy={!!data.loading()} onPress={data.previous} />
            </If>
          </View>
        )}
        empty={() => (
          <If when={!data.failure() && (p.empty || data.loading())}>
            <If when={data.loading()} else={<View testID="collection-empty"><Empty label={p.empty} icon="messages" /></View>}>
              <Loading />
            </If>
          </If>
        )}
        footer={() => (
          <If when={data.older() && !data.failure()}>
            <Button label="加载更多" flat testID="collection-more" busy={!!data.loading()} onPress={data.more} />
          </If>
        )}>
        {item => {
          const enabled = computed(() => active() && (nearby()?.has(item().id) ?? true));
          return <MediaActive.Provider value={enabled}>{p.render(item)}</MediaActive.Provider>;
        }}
      </List>
      {p.overlay?.()}
    </View>
  );
}

function command() {
  const busy = signal(false);
  const error = signal("");
  let alive = true;
  cleanup(() => { alive = false; });
  async function run<T>(job: () => Promise<T>, done: (value: T) => void) {
    if (busy() || !alive) return;
    busy.set(true);
    error.set("");
    try {
      const value = await job();
      if (alive) done(value);
    } catch (e) {
      if (alive) error.set(message(e));
    } finally {
      if (alive) busy.set(false);
    }
  }
  return { busy, error, run };
}

function ErrorText(p: { value: string }) {
  return (
    <If when={p.value}>
      <View testID="collection-error" accessibilityLiveRegion="polite" style={{ padding: 12, backgroundColor: colors().warningBg }}>
        <Text style={type(13, colors().warning)}>{p.value}</Text>
      </View>
    </If>
  );
}

function Tabs<T extends string>(p: { options: [T, string][]; tab: T; change(value: T): void; refresh(): void; add?(): void }) {
  return (
    <View style={[row, { paddingHorizontal: inset(), gap: 4, paddingTop: 9, flexWrap: "wrap" }]}>
      <Each of={p.options} key={t => t[0]}>{t => (
        <Button round testID={"collection-tab-" + t()[0]} label={t()[1]} primary={p.tab === t()[0]}
          flat={p.tab !== t()[0]} style={{ height: 32, paddingHorizontal: 12 }} onPress={() => p.change(t()[0])} />
      )}</Each>
      <View style={{ flex: 1 }} />
      <Tool testID="collection-refresh" icon="refresh" label="刷新" onPress={p.refresh} />
      <If when={p.add}><Tool testID="collection-create" icon="plus" label="创建" onPress={() => p.add?.()} /></If>
    </View>
  );
}

function Field(p: { value: string; set(value: string): void; id: string; label: string; multiline?: boolean; submit?(): void }) {
  let composing = false;
  return (
    <Input accessibilityLabel={p.label} testID={p.id} placeholder={p.label} multiline={p.multiline}
      value={p.value} onChange={e => p.set(e.value)} onCompositionChange={e => { composing = e.composing; }}
      onSubmit={() => { if (!composing) p.submit?.(); }}
      style={{ ...type(), height: p.multiline ? 96 : 40, borderRadius: 9, backgroundColor: colors().bg,
        paddingHorizontal: 12, paddingVertical: 8, borderColor: colors().divider, borderWidth: 1 }} />
  );
}

function Search(p: { label: string; submit(value: string): void; children?: JSX.Element }) {
  const draft = signal("");
  const submit = () => p.submit(draft().trim());
  return (
    <View style={[row, { paddingHorizontal: inset(), paddingTop: 10, gap: 10 }]}>
      <View style={{ flex: 1 }}>
        <Field id="collection-query" label={p.label} value={draft()} set={draft.set} submit={submit} />
      </View>
      {p.children}
      <Button testID="collection-search" label="搜索" icon="search" primary round onPress={submit} />
    </View>
  );
}

const channelTabs: [ChannelTab, string][] = [
  ["featured", "热门"], ["favorites", "收藏"], ["following", "已关注"], ["owned", "我的频道"], ["search", "搜索"],
];
const clipTabs: [ChannelTab, string][] = [["owned", "我的便签"], ["favorites", "收藏"]];

function summary(item: Named, clipLimit?: number) {
  if ("usersCount" in item) return item.usersCount + " 人参与  ·  " + item.notesCount + " 帖" +
    (item.lastNotedAt ? "  ·  " + relativeTime(item.lastNotedAt) : "");
  if ("userIds" in item) return (item.userIds?.length ?? 0) + " 位成员" + (item.isPublic ? "  ·  公开" : "");
  if ("src" in item) return (item.isActive === false ? "已停用  ·  " : "") +
    (item.keywords.map(group => group.join(" ")).join(" / ") || "全部关键词");
  if (clipLimit != null && item.notesCount != null) {
    return "帖子数 " + item.notesCount + " / " + clipLimit + "（剩余 " + Math.max(0, clipLimit - item.notesCount) + "）";
  }
  return (item.notesCount !== undefined ? item.notesCount + " 帖  ·  " : "") +
    (item.isPublic ? "公开" : "私密") + (item.lastClippedAt ? "  ·  " + relativeTime(item.lastClippedAt) : "");
}

const readKey = (app: AppModel) => "phoenix.channels.read." + app.origin() + "/" + app.account()?.id;
type ReadTimes = [string, number][];
export async function readTimes(app: AppModel): Promise<ReadTimes> {
  try {
    const items = JSON.parse(await Storage.getItem(readKey(app)) ?? "[]");
    return Array.isArray(items) ? items.slice(0, WINDOWS.timeline) : [];
  } catch { return []; }
}

function ChannelPreview(p: { channel: Channel; app: AppModel; readAt?: number }) {
  const compact = () => contentWidth() - 2 * inset() <= 550;
  return (
    <View style={{ pointerEvents: "none" }}>
      <View style={{ height: compact() ? 80 : 200, backgroundColor: "#4c5e6d" }}>
        <If when={p.channel.bannerUrl}>
          <RemoteImage url={p.channel.bannerUrl!} alt={p.channel.name} style={{ flex: 1 }} />
        </If>
        <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 64,
          backgroundImage: "linear-gradient(0deg, " + colors().panel + ", transparent)" }} />
        <View style={[row, { position: "absolute", left: 16, top: 16, paddingHorizontal: 16, paddingVertical: 12,
          gap: 8, maxWidth: "90%", backgroundColor: "rgba(0,0,0,0.7)" }]}>
          <Icon name="device-tv" color="#ffffff" size={19} />
          <Text style={[type(16, "#ffffff", 700), { flexShrink: 1, numberOfLines: 1 }]}>{p.channel.name}</Text>
          <If when={p.channel.isSensitive}><Text style={type(13, "#ffca6b")}>敏感内容</Text></If>
        </View>
        <If when={!compact()}>
          <View style={{ position: "absolute", bottom: 16, right: 16, paddingVertical: 8, paddingHorizontal: 12,
            gap: 3, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.7)" }}>
            <Text style={type(12, "#ffffff")}>{p.channel.usersCount + " 人参与"}</Text>
            <Text style={type(12, "#ffffff")}>{p.channel.notesCount + " 帖"}</Text>
            <If when={p.channel.userId === p.app.account()?.id}><Text style={type(12, "#ffca6b")}>你是管理员</Text></If>
          </View>
        </If>
      </View>
      <If when={p.channel.description}>
        <Text style={[type(14), { margin: 16, numberOfLines: 3 }]}>
          {p.channel.description!.length > 85 ? p.channel.description!.slice(0, 85) + "…" : p.channel.description}
        </Text>
      </If>
      <If when={p.channel.lastNotedAt && !compact()}>
        <View style={{ borderTopColor: colors().divider, borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 12 }}>
          <Text style={type(12, colors().navText)}>{"更新于 " + relativeTime(p.channel.lastNotedAt!)}</Text>
        </View>
      </If>
      <If when={p.channel.lastNotedAt && (p.channel.isFollowing || p.channel.isFavorited) &&
        Date.parse(p.channel.lastNotedAt!) > (p.readAt ?? 0)}>
        <View testID={"channel-unread-" + p.channel.id} style={{ position: "absolute", top: 6, right: 6, width: 12,
          height: 12, borderRadius: 6, borderColor: colors().panel, borderWidth: 2, backgroundColor: colors().indicator }} />
      </If>
    </View>
  );
}

function ListFaces(p: { app: AppModel; ids: string[] }) {
  const active = MediaActive();
  const members = signal<User[]>([]);
  effect(() => {
    const ids = p.ids.slice(0, 10);
    if (!active() || !ids.length) return;
    let current = true;
    void p.app.postActions().usersById(ids).then(users => {
      if (current) members.set(users.filter(user => ids.includes(user.id)).slice(0, 10));
    }).catch(() => {});
    return () => { current = false; members.set([]); };
  });
  return (
    <If when={members().length}>
      <View style={[row, { flexWrap: "wrap", gap: 8, pointerEvents: "none" }]}>
        <Each of={members()} key={member => member.id}>{member => <Avatar user={member()} size={32} />}</Each>
        <If when={p.ids.length > 10}><Text style={type(13)}>…</Text></If>
      </View>
    </If>
  );
}

function Directory(p: Base & { kind: Kind }) {
  const { api, kind, app } = p;
  const tab = signal<ChannelTab>(kind === "channel" ? "featured" : "owned");
  const nameOnly = signal(false);
  const read = signal(new Map<string, number>());
  if (kind === "channel") void readTimes(app).then(items => read.set(new Map(items))).catch(() => {});
  const query = signal("");
  const data = windowRows<Named>(page => {
    switch (kind) {
      case "list": return api.lists(page);
      case "antenna": return api.antennas(page);
      case "clip": return api.clips(tab() === "favorites", page);
      case "channel": return tab() === "search" && !query() ? Promise.resolve([]) : api.channels(tab(), page, query(), nameOnly());
    }
  });
  const create = () => app.openPage(kind === "channel" ? "/channels/new" : editors[kind] + "create");
  return (
    <View style={{ flex: 1 }}>
      <Tabs options={kind === "channel" ? channelTabs : kind === "clip" ? clipTabs : []}
        tab={tab()} change={t => { tab.set(t); data.refresh(); }} refresh={data.refresh}
        add={kind === "channel" ? (mayCreateChannel(app) ? create : undefined) : kind === "clip" && tab() === "favorites" ? undefined : create} />
      <If when={tab() === "search"}>
        <Search label="搜索频道" submit={text => { query.set(text); data.refresh(); }}>
          <Switch label="仅名称" testID="collection-name-only" enabled={nameOnly()}
            onPress={() => { nameOnly.set(!nameOnly()); if (query()) data.refresh(); }} />
        </Search>
      </If>
      <Records data={data} empty={tab() === "search" && !query() ? "" : "无"}
        estimate={kind === "channel" ? 240 : 86}
        render={item => {
          const description = () => (item() as Channel | Clip).description;
          return (
            <View role="button" testID={"collection-open-" + item().id} accessibilityLabel={item().name}
              onPress={() => app.openPage(feeds[kind] + item().id)}
              style={[sheet(), fade(), { overflow: "hidden", marginBottom: 10, cursor: "pointer" }]}
              hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()} activeStyle={{ scale: 0.99 }}>
              <If when={kind !== "channel"} else={<ChannelPreview channel={item() as Channel} app={app} readAt={read().get(item().id)} />}>
              <View style={[row, { padding: 16, gap: 14 }]}>
                <Icon name={icons[kind]} color={colors().accent} size={23} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[type(16, colors().title, 700), { numberOfLines: 1 }]}>{item().name}</Text>
                  <If when={kind === "list" && (item() as UserList).userIds?.length}>
                    <ListFaces app={app} ids={(item() as UserList).userIds} />
                  </If>
                  <If when={description()}>
                    <RichText plain lines={1} size={13} text={description()!} origin={app.origin()} open={app.openPage} />
                  </If>
                  <If when={kind === "clip" && (item() as Clip).lastClippedAt}>
                    <Text style={type(12, colors().navText)}>{"更新于 " + absoluteTime((item() as Clip).lastClippedAt!)}</Text>
                  </If>
                  <Text style={[type(12, colors().navText), { numberOfLines: 1 }]}>
                    {summary(item(), app.account()?.policies?.noteEachClipsLimit)}
                  </Text>
                </View>
                <Icon name="chevron-right" color={colors().navText} size={16} />
              </View>
              </If>
            </View>
          );
        }} />
    </View>
  );
}

function info(api: CollectionsApi, kind: Kind, id: string): Promise<Named> {
  switch (kind) {
    case "channel": return api.channel(id);
    case "list": return api.list(id);
    case "antenna": return api.antenna(id);
    case "clip": return api.clip(id);
  }
}

function ClipPicker(p: Base & { noteId: string; create: boolean }) {
  const creating = signal(p.create);
  const duplicate = signal<Clip | null>(null);
  const write = command();
  const data = windowRows(page => creating() ? Promise.resolve([]) : p.api.clips(false, page));
  const question = (clip: Clip) => "本帖已包含在便签 “" + clip.name + "” 里。您想要将本帖从该便签中移除吗？";
  function add(clip: Clip) {
    void write.run(async () => {
      try {
        await p.app.withDialog(p.api.setClipNote(clip.id, p.noteId, true));
        return true;
      } catch (e) {
        if (e instanceof CampError && e.code === "ALREADY_CLIPPED") return false;
        throw e;
      }
    }, added => { if (added) p.app.back(); else duplicate.set(clip); });
  }
  function remove(clip: Clip) {
    duplicate.set(null);
    void write.run(() => p.app.withDialog(p.api.setClipNote(clip.id, p.noteId, false)), p.app.back);
  }
  return (
    <View style={{ flex: 1 }}>
      <If when={creating()} else={
        <View style={{ flex: 1 }}>
          <View style={[row, { paddingHorizontal: inset(), paddingTop: 12, gap: 8 }]}>
            <Button testID="clip-create" label="新建" icon="plus" primary round
              disabled={write.busy() || !!duplicate()} onPress={() => creating.set(true)} />
          </View>
          <ErrorText value={write.error()} />
          <If when={duplicate()}>{clip => (
            <Confirm id="clip-duplicate" label="移除便签" description={question(clip())}
              cancel={() => duplicate.set(null)} confirm={() => remove(clip())}>
              <Text style={type()}>{question(clip())}</Text>
            </Confirm>
          )}</If>
          <Records data={data} empty="" render={clip => (
            <View style={[row, sheet(), { padding: 16, marginBottom: 8, gap: 12 }]}>
              <Icon name={clip().isPublic ? "lock-open" : "lock"} color={colors().accent} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[type(15, colors().title, 700), { numberOfLines: 2 }]}>{clip().name}</Text>
                <Text style={type(12, colors().navText)}>{summary(clip(), p.app.account()?.policies?.noteEachClipsLimit)}</Text>
              </View>
              <Button label="添加" round icon="paperclip" testID={"clip-add-" + clip().id}
                disabled={write.busy() || !!duplicate()} onPress={() => add(clip())} />
            </View>
          )} />
        </View>
      }>
        <Form app={p.app} api={p.api} kind="clip" noteId={p.noteId} />
      </If>
    </View>
  );
}

const muteTimes: [string, number][] = [
  ["10 分钟", 10], ["1 小时", 60], ["1 天", 1440], ["1 周", 10080], ["无限期", 0],
];
const channelSections = ["时间线", "概览", "热门", "搜索"];

// At the top, insert directly. While reading older posts, retain IDs only.
export function watchCollection(app: Pick<AppModel, "watchFeed">, kind: "channel" | "list" | "antenna", id: string,
  rows: () => { id: string }[], changed: (count: number, overflow: boolean) => void, prepend?: (note: Note) => boolean) {
  const pending = new Set<string>();
  let overflow = false;
  let active = true;
  const stop = app.watchFeed(kind, id, note => {
    if (!active || overflow || !note.id || pending.has(note.id) || rows().some(item => item.id === note.id)) return;
    if (!pending.size && prepend?.(note)) return;
    if (pending.size === WINDOWS.pending) overflow = true;
    else pending.add(note.id);
    changed(pending.size, overflow);
  });
  function reset() {
    pending.clear();
    overflow = false;
    changed(0, false);
  }
  return {
    reset,
    reconcile(items: { id: string }[]) {
      if (!active || overflow || !pending.size) return;
      const before = pending.size;
      for (const item of items) pending.delete(item.id);
      if (pending.size !== before) changed(pending.size, false);
    },
    dispose() {
      if (!active) return;
      active = false;
      stop();
      reset();
    },
  };
}

function Feed(p: Base & { kind: Kind | "favorites"; id: string }) {
  const { api, kind, app, id } = p;
  const query = signal("");
  const section = signal("时间线");
  const canSearchNotes = () => app.account()?.policies?.canSearchNotes !== false;
  const meta = signal<Named | undefined>(undefined);
  if (kind === "channel") {
    const key = readKey(app);
    void readTimes(app).then(items => Storage.setItem(key,
      JSON.stringify([[id, Date.now()], ...items.filter(row => row[0] !== id).slice(0, WINDOWS.timeline - 1)]))).catch(() => {});
  }
  const read = command();
  const write = command();
  const refreshInfo = () => {
    if (kind !== "favorites") void read.run(() => info(api, kind, id), value => meta.set(value));
  };
  refreshInfo();
  // A favorite has a distinct row ID, even when a renote opens the same note.
  const data = windowRows<{ id: string; note: Note }>(async page => {
    if (kind === "favorites") return (await api.favorites(page)).filter(item => !!item.note);
    const notes = kind === "channel" ?
      section() === "概览" ? [] :
      section() === "热门" ? await api.channelHighlights(id, page) :
      section() === "搜索" ? query() && canSearchNotes() ? await api.searchChannelNotes(id, query(), page) : [] :
      await api.channelNotes(id, page) :
      kind === "list" ? await api.listNotes(id, page) :
      kind === "antenna" ? await api.antennaNotes(id, page) : await api.clipNotes(id, page, query());
    return notes.map(note => ({ id: note.id, note }));
  }, WINDOWS.timeline);
  const arrival = incomingRows(data.rows);
  const pending = signal({ count: 0, overflow: false });
  const following = () => app.page() === "browse" && !mediaHidden() && data.atTop() &&
    !data.newer() && !data.loading() && !data.failure();
  let live: ReturnType<typeof watchCollection> | undefined;
  effect(() => {
    if (kind === "favorites" || kind === "clip" || section() !== "时间线") return;
    const subscription = untracked(() => watchCollection(app, kind, id, data.rows,
      (count, overflow) => pending.set({ count, overflow }), note => {
        if (!following()) return false;
        data.prepend({ id: note.id, note });
        return true;
      }));
    live = subscription;
    return () => { live = undefined; subscription.dispose(); };
  });
  effect(() => {
    const rows = data.rows();
    live?.reconcile(rows);
  });
  effect(() => {
    if (pending().count && following()) untracked(refreshHead);
  });
  function refreshHead() {
    live?.reset();
    data.refresh();
  }
  cleanup(app.watchNotes(map => {
    data.rows.update(items => items.map(item => ({ ...item, note: map(item.note) })));
    meta.update(item => item && "pinnedNotes" in item && item.pinnedNotes
      ? { ...item, pinnedNotes: item.pinnedNotes.map(map) } : item);
  }));
  const channel = () => kind === "channel" ? meta() as Channel | undefined : undefined;
  const clip = () => kind === "clip" ? meta() as Clip | undefined : undefined;
  const owner = () => !!app.account() && (channel() ?? clip())?.userId === app.account()!.id;
  const canEdit = () => !!meta() && (kind === "antenna" || kind === "list" || owner() ||
    (kind === "channel" && (app.account()?.isAdmin || app.account()?.isModerator)));
  const edit = () => {
    if (kind !== "favorites") app.openPage(editors[kind] + id + (kind === "channel" ? "/edit" : ""));
  };
  function toggle(field: "isFollowing" | "isFavorited" | "isMuting", minutes = 0) {
    const on = !(meta() as Channel)[field];
    void write.run(() => field === "isFollowing" ? api.followChannel(id, on)
      : app.withDialog(field === "isMuting" ? api.muteChannel(id, on, minutes ? Date.now() + minutes * 60000 : null)
        : kind === "clip" ? api.favoriteClip(id, on) : api.favoriteChannel(id, on)),
      () => meta.update(item => {
        if (!item) return item;
        const count = (item as Clip).favoritedCount;
        return { ...item, [field]: on, ...(kind === "clip" && field === "isFavorited"
          ? { favoritedCount: Math.max(0, (count ?? 0) + (on ? 1 : -1)) } : {}) };
      }));
  }
  function removeRow(recordId: string) {
    data.rows.update(rows => rows.filter(item => item.id !== recordId));
    if (kind === "clip") refreshInfo();
    if (!data.rows().length && (data.older() || data.newer())) data.refresh();
  }
  function unclip(record: { id: string; note: Note }) {
    void write.run(() => app.withDialog(api.setClipNote(id, record.note.id, false)), () => removeRow(record.id));
  }
  const description = () => (channel() ?? clip())?.description;
  const disabled = () => write.busy() || read.busy();
  const search = signal(false);
  const unfavorite = signal(false);
  const removeNote = signal<string | null>(null);
  const removePrompt = () => "要从「" + meta()?.name + "」中删除此帖子吗？";
  const deleteClip = signal(false);
  const embed = signal(false);
  const copy = (value: string) => {
    void Clipboard.writeText(value).then(result => {
      if (result === "written") app.inform("已复制到剪贴板");
      if (result === "failed") app.inform("复制链接失败");
    }, () => app.inform("复制链接失败"));
  };
  return (
    <View style={{ flex: 1 }}>
      <If when={removeNote()}>
        <Confirm id="antenna-remove" label="从此天线中删除" description={removePrompt()} cancel={() => removeNote.set(null)}
          confirm={() => {
            const noteId = removeNote()!;
            removeNote.set(null);
            void write.run(() => app.withDialog(api.removeAntennaNote(id, noteId)), () => removeRow(noteId));
          }}><Text style={type()}>{removePrompt()}</Text></Confirm>
      </If>
      <If when={deleteClip()}>
        <RemoveCollection title={clip()!.name} close={() => deleteClip.set(false)} confirm={() =>
          void write.run(() => app.withDialog(api.deleteClip(id)), () => app.openPage("/my/clips"))} />
      </If>
      <View style={[row, { paddingHorizontal: inset(), paddingTop: 8, gap: 6, flexWrap: "wrap" }]}>
        <Icon name={kind === "favorites" ? "bookmark" : icons[kind]} color={colors().accent} />
        <Text style={[type(15, colors().title, 700), { flex: 1, numberOfLines: 1 }]}>{meta()?.name ?? (kind === "favorites" ? "收藏的帖子" : "")}</Text>
        <If when={channel()}>
          <If when={app.account() && !channel()?.isArchived}>
            <Button label="发帖" icon="pencil" primary round testID="channel-compose" style={{ height: 32, paddingHorizontal: 12 }}
              onPress={() => app.showChannelComposer({ id, name: channel()!.name })} />
          </If>
          <Button label={channel()?.isFollowing ? "取消关注" : "关注"} round primary={!channel()?.isFollowing}
            testID="channel-follow" disabled={disabled()} onPress={() => toggle("isFollowing")} style={{ height: 32 }} />
          <If when={channel()?.isMuting} else={
            <Popup width={188} trigger={open => <Tool icon="eye-off" label="静音" testID="channel-mute" disabled={disabled()} onPress={open} />}>
              {close => (
                <View>
                  <Each of={muteTimes} key={time => time[1]}>{time => (
                    <MenuAction icon="clock" label={time()[0]} testID={"channel-mute-" + time()[1]}
                      onPress={() => { const minutes = time()[1]; close(); toggle("isMuting", minutes); }} />
                  )}</Each>
                </View>
              )}
            </Popup>
          }>
            <Tool icon="eye-off" label="解除静音" active testID="channel-unmute" disabled={disabled()} onPress={() => toggle("isMuting")} />
          </If>
        </If>
        <If when={kind === "antenna" && meta()}>
          <Popup trigger={open => <Tool icon="switch-horizontal" testID="antenna-switch" label="选择天线" onPress={open} />}>
            {close => <AntennaMenu {...p} close={close} />}
          </Popup>
        </If>
        <If when={kind === "list" && (meta() as UserList | undefined)?.isPublic}>
          <Tool icon="world" testID="public-list" label="公开列表" onPress={() => app.openPage("/list/" + id)} />
        </If>
        <If when={channel() || clip()}>
          <Tool icon={kind === "clip" ? "heart" : "star"} label={(channel() ?? clip())?.isFavorited ? "取消收藏" : "收藏"}
            testID="collection-favorite" active={(channel() ?? clip())?.isFavorited}
            count={clip()?.favoritedCount}
            disabled={disabled()} onPress={() => {
              if ((channel() ?? clip())?.isFavorited) unfavorite.set(true);
              else toggle("isFavorited");
            }} />
          <If when={unfavorite()}>
            <Confirm id="collection-unfavorite" label="取消收藏" description="确定要取消收藏吗？"
              cancel={() => unfavorite.set(false)} confirm={() => { unfavorite.set(false); toggle("isFavorited"); }}>
              <Text style={type()}>确定要取消收藏吗？</Text>
            </Confirm>
          </If>
        </If>
        <If when={channel() || clip()?.isPublic}>
          <Tool icon="link" label="复制链接" testID="collection-copy"
            onPress={() => copy(app.origin() + (kind === "clip" ? feeds.clip : feeds.channel) + id)} />
        </If>
        <If when={clip()?.isPublic && owner()}>
          <Tool icon="code" label="嵌入" testID="clip-embed" onPress={() => embed.set(true)} />
          <If when={embed()}>
            <EmbedDialog app={app} copy={copy} close={() => embed.set(false)} id={id} kind="clips" title={clip()!.name}
              body={clip()!.description || data.rows().slice(0, 3).map(row => row.note.cw ?? row.note.text).join("\n")} />
          </If>
        </If>
        <If when={kind === "clip"}>
          <Tool icon="search" testID="clip-find" label="搜索便签内的帖子" active={search()} onPress={() => {
            search.set(!search());
            if (!search() && query()) { query.set(""); data.refresh(); }
          }} />
        </If>
        <If when={canEdit()}><Tool icon="settings" label="管理" testID="collection-edit" onPress={edit} /></If>
        <If when={kind === "clip" && owner()}>
          <Tool icon="trash" label="删除" color={colors().error} testID="clip-delete" disabled={disabled()} onPress={() => deleteClip.set(true)} />
        </If>
        <Tool icon="refresh" testID="collection-refresh" label="刷新" spin={data.loading() === "first"}
          disabled={!!data.loading() || disabled()} onPress={() => { refreshHead(); refreshInfo(); }} />
      </View>
      <If when={kind === "channel"}>
        <View style={[row, { paddingHorizontal: inset(), paddingTop: 8, gap: 4, flexWrap: "wrap" }]}>
          <Each of={channelSections} key={item => item}>{(item, index) => (
            <Button testID={"channel-section-" + index()} label={item()} round flat={section() !== item()} primary={section() === item()}
              style={{ height: 30, paddingHorizontal: 12 }} onPress={() => {
                if (item() === section()) return;
                section.set(item());
                query.set("");
                data.refresh();
              }} />
          )}</Each>
          <If when={channel()?.isArchived && section() === "时间线"}><Text style={type(13, colors().warning)}>该频道已被归档。</Text></If>
        </View>
      </If>
      <If when={search() || (section() === "搜索" && canSearchNotes())}>
        <Search label={kind === "clip" ? "搜索便签内的帖子" : "搜索频道内的帖子"} submit={v => { query.set(v); data.refresh(); }} />
      </If>
      <ErrorText value={read.error() || write.error()} />
      <If when={section() === "概览"} else={
        <ControlPrefix.Provider value={() => "collection-"}>
        <Records data={data} empty={section() === "搜索" && !canSearchNotes() ? "帖子检索不可用"
          : section() === "搜索" && !query() ? "" : "没有帖子"} estimate={164}
          overlay={() => (
            <If when={pending().count > 0 && section() === "时间线" && data.loading() !== "first" && !data.failure()}>
              <NewNotes count={pending().count} onPress={refreshHead} testID="collection-new-notes" />
            </If>
          )}
          header={() => (
            <If when={clip()}>{item => (
              <View style={[sheet(), { marginBottom: 12, padding: 16, gap: 12 }]}>
                <If when={description()}>
                  <RichText text={description()!} origin={app.origin()} open={app.openPage} />
                </If>
                <View style={[row, { gap: 12 }]}>
                  <Identity user={item().user} app={app} />
                  <Text style={type(12, colors().navText)}>{summary(item(), app.account()?.policies?.noteEachClipsLimit)}</Text>
                </View>
              </View>
            )}
            </If>
          )}
          render={item => {
            const motion = arrival(item().id);
            return (
              <View style={[sheet(), motion, { overflow: "hidden", marginBottom: 2 }]}>
                <NoteCard app={app} note={item().note}
                  removeFromAntenna={kind === "antenna" && meta() ? () => removeNote.set(item().note.id) : undefined}
                  onUnfavorite={kind === "favorites" ? () => removeRow(item().id) : undefined}
                  unclip={kind === "clip" && owner() ? () => unclip(item()) : undefined} />
              </View>
            );
          }} />
        </ControlPrefix.Provider>
      }>
        <Scroll style={{ flex: 1 }} scrollbar={scrollbar()}>
          <If when={channel()}>{item => (
            <View style={{ marginHorizontal: inset(), marginVertical: 16, gap: 12 }}>
              <View style={[sheet(), { overflow: "hidden" }]}>
                <If when={item().bannerUrl}><RemoteImage url={item().bannerUrl!} alt={item().name} style={{ height: 156 }} /></If>
                <View style={{ padding: 16, gap: 8 }}>
                  <If when={item().isSensitive}><Text style={type(13, colors().warning)}>敏感内容</Text></If>
                  <Text style={type(13, colors().navText)}>{summary(item())}</Text>
                  <If when={description()}><RichText text={description()!} origin={app.origin()} open={app.openPage} /></If>
                </View>
              </View>
              <If when={item().pinnedNotes?.length}>
                <Text style={type(15, colors().title, 700)}>置顶帖子</Text>
                <ControlPrefix.Provider value={() => "pinned-"}>
                  <Each of={item().pinnedNotes ?? []} key={note => note.id}>{note => (
                    <View style={[sheet(), { overflow: "hidden" }]}><NoteCard app={app} note={note()} /></View>
                  )}</Each>
                </ControlPrefix.Provider>
              </If>
            </View>
          )}</If>
        </Scroll>
      </If>
    </View>
  );
}

function AntennaMenu(p: Base & { id: string; close(): void }) {
  const data = windowRows(page => p.api.antennas(page), PAGE);
  return (
    <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: 300 }}>
      <If when={data.newer()}><MenuAction icon="arrow-up" label="上一页" onPress={data.previous} /></If>
      <Each of={data.rows()} key={item => item.id}>{item =>
        <MenuAction icon={item().hasUnreadNote ? "point" : "antenna"} active={item().id === p.id}
          label={item().name} testID={"antenna-switch-" + item().id} onPress={() => {
            const next = item().id;
            p.close();
            if (next !== p.id) p.app.openPage(feeds.antenna + next);
          }} />
      }</Each>
      <If when={data.loading()}><Loading /></If>
      <If when={data.failure()}><MenuAction icon="refresh" label="重试" onPress={data.retry} /></If>
      <If when={data.older()}><MenuAction icon="arrow-down" label="下一页" onPress={data.more} /></If>
      <MenuAction icon="plus" label="新建" testID="antenna-manage" onPress={() => { p.close(); p.app.openPage("/my/antennas"); }} />
    </Scroll>
  );
}

function PublicList(p: Base & { id: string }) {
  const { app, api, id } = p;
  const item = signal<UserList | null>(null);
  const write = command();
  const importing = signal(false);
  const data = windowRows<User>(async page => {
    const list = item() ?? await api.publicList(id);
    item.set(list);
    const members = list.userIds ?? [];
    const index = members.indexOf(page.sinceId ?? page.untilId ?? "");
    const ids = page.sinceId ? members.slice(Math.max(0, index - PAGE), index) : members.slice(index + 1, index + 1 + PAGE);
    if (!ids.length) return [];
    const result = await app.postActions().usersById(ids);
    return result.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  });
  function like() {
    const next = !item()?.isLiked;
    void write.run(() => app.withDialog(api.likeList(id, next)), () => item.update(old => old && {
      ...old, isLiked: next, likedCount: Math.max(0, (old.likedCount ?? 0) + (next ? 1 : -1)),
    }));
  }
  return (
    <View style={{ flex: 1 }}>
      <If when={item()}>
        <View style={[row, { paddingHorizontal: inset(), paddingTop: 16, gap: 8 }]}>
          <Text style={[type(16, colors().title, 700), { flex: 1 }]}>{item()!.name}</Text>
          <Tool icon={item()!.isLiked ? "heart-off" : "heart"} testID="public-list-like" label={item()!.isLiked ? "取消喜欢" : "喜欢"}
            count={item()!.likedCount} disabled={write.busy()} active={item()!.isLiked} onPress={like} />
          <Button round label="导入" icon="download" testID="public-list-import" disabled={write.busy()} onPress={() => importing.set(true)} />
        </View>
      </If>
      <If when={importing()}>
        <DialogField id="public-list-name" title="输入列表名称" close={() => importing.set(false)}
          accept={name => void write.run(() => app.withDialog(api.importList(id, name)), () => {})} />
      </If>
      <ErrorText value={write.error()} />
      <Records data={data} empty="无" estimate={70} render={user => (
        <View style={[row, sheet(), { marginBottom: 4, padding: 12 }]}><Identity user={user()} app={app} /></View>
      )} />
    </View>
  );
}

function Identity(p: { app: AppModel; user: User }) {
  const handle = () => "@" + p.user.username + (p.user.host ? "@" + p.user.host : "");
  return (
    <View role="button" accessibilityLabel={handle()} onPress={() => p.app.openPage("/@" + encodeURIComponent(p.user.username) +
      (p.user.host ? "@" + encodeURIComponent(p.user.host) : ""))}
      style={[row, { gap: 12, flex: 1, minWidth: 90, cursor: "pointer" }]} focusVisibleStyle={focus()}>
      <Avatar user={p.user} size={42} />
      <View style={{ flex: 1, gap: 2 }}>
        <RichText text={p.user.name || p.user.username} author={p.user} emojis={p.user.emojis} plain lines={1}
          size={15} bold origin={p.app.origin()} open={p.app.openPage} />
        <Text style={[type(13, colors().navText), { numberOfLines: 1 }]}>{handle()}</Text>
      </View>
    </View>
  );
}

function Requests(p: Base) {
  const sent = signal(!p.app.account()?.isLocked);
  const data = windowRows(page => p.api.requests(sent(), page));
  const write = command();
  function respond(action: "accept" | "reject" | "cancel", userId: string, id: string) {
    void write.run(() => p.app.withDialog(p.api.respond(action, userId)), () => {
      data.rows.update(items => items.filter(item => item.id !== id));
      if (!data.rows().length && (data.older() || data.newer())) data.refresh();
    });
  }
  return (
    <View style={{ flex: 1 }}>
      <Tabs options={[["received", "收到的请求"], ["sent", "发送的请求"]]} tab={sent() ? "sent" : "received"}
        change={value => { sent.set(value === "sent"); data.refresh(); }} refresh={data.refresh} />
      <ErrorText value={write.error()} />
      <Records data={data} empty="没有关注请求" render={item => {
        const user = () => sent() ? item().followee : item().follower;
        const question = signal(false);
        const name = () => user().name || user().username;
        const prompt = () => sent() ? "要取消申请关注" + name() + "吗？" : "要拒绝" + name() + "的关注申请吗？";
        return (
          <View testID={"collection-request-" + item().id}
            style={[row, sheet(), { padding: 16, gap: 10, marginBottom: 8, flexWrap: "wrap" }]}>
            <Identity app={p.app} user={user()} />
            <If when={!sent() && user().host == null}>
              <Button label="允许" primary round icon="check" disabled={write.busy()} testID={"request-accept-" + item().id}
                onPress={() => respond("accept", user().id, item().id)} style={{ height: 32, paddingHorizontal: 12 }} />
            </If>
            <If when={user().host == null}>
              <Button testID={"request-decline-" + item().id} label={sent() ? "取消" : "拒绝"} icon="x" danger round
                disabled={write.busy()} onPress={() => question.set(true)} style={{ height: 32, paddingHorizontal: 12 }} />
              <If when={question()}>
                <Confirm id={"request-decline-" + item().id} label={sent() ? "取消" : "拒绝"} description={prompt()}
                  cancel={() => question.set(false)} confirm={() => {
                    question.set(false);
                    respond(sent() ? "cancel" : "reject", user().id, item().id);
                  }}>
                  <Text style={type()}>{prompt()}</Text>
                </Confirm>
              </If>
            </If>
          </View>
        );
      }} />
    </View>
  );
}

const newsIcons: Record<Announcement["icon"], IconName> = {
  warning: "alert-triangle", error: "alert-circle", info: "info-circle", success: "circle-check",
};

function News(p: Base & { id?: string }) {
  const active = signal(true);
  const write = command();
  const question = signal<Announcement | null>(null);
  const prompt = (item: Announcement) => "阅读 “" + item.title + "” 的内容，并标记为已读。";
  const data = windowRows(async page => p.id ? [await p.api.announcement(p.id)] : p.api.announcements(active(), page));
  function read(id: string) {
    void write.run(() => p.api.readAnnouncement(id), () => {
      data.rows.update(items => items.map(item => item.id === id ? { ...item, isRead: true } : item));
    });
  }
  return (
    <View style={{ flex: 1 }}>
      <If when={!p.id}>
        <Tabs options={[["active", "最新公告"], ["past", "历史公告"]]} tab={active() ? "active" : "past"}
          change={value => { active.set(value === "active"); data.refresh(); }} refresh={data.refresh} />
      </If>
      <ErrorText value={write.error()} />
      <Records data={data} empty="无" estimate={220} render={item => (
        <View testID={"announcement-" + item().id} style={[sheet(), { padding: 20, gap: 12, marginBottom: 14 }]}>
          <View style={[row, { gap: 8 }]}>
            <Icon name={newsIcons[item().icon] ?? "info-circle"} color={colors().accent} />
            <View style={{ flex: 1 }}>
              <Text style={type(17, colors().title, 700)}>{item().title}</Text>
            </View>
            <If when={item().forYou}><Text style={type(12, colors().accent)}>您的</Text></If>
            <If when={!p.id}>
              <Tool testID={"announcement-open-" + item().id} icon="chevron-right" label="打开公告"
                onPress={() => p.app.openPage("/announcements/" + item().id)} />
            </If>
          </View>
          <View selectable><RichText text={item().text} origin={p.app.origin()} open={p.app.openPage} /></View>
          <If when={item().imageUrl}>
            <RemoteImage url={item().imageUrl!} alt={item().title} mode="contain" style={{ height: 210, borderRadius: 8 }} />
          </If>
          <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
            <Text style={[type(12, colors().navText), { flex: 1 }]}>{absoluteTime(item().createdAt)}</Text>
            <If when={!item().silence && !item().isRead && active()}>
              <Button testID={"announcement-read-" + item().id} label="好" primary
                disabled={write.busy()} onPress={() => item().needConfirmationToRead ? question.set(item()) : read(item().id)} />
            </If>
          </View>
        </View>
      )} />
      <If when={question()}>{item => (
        <Confirm id={"announcement-read-" + item().id} label="标记为已读？" description={prompt(item())}
          cancel={() => question.set(null)} confirm={() => { const id = item().id; question.set(null); read(id); }}>
          <Text style={type(16, colors().title, 700)}>标记为已读？</Text>
          <Text style={type()}>{prompt(item())}</Text>
        </Confirm>
      )}</If>
    </View>
  );
}

type Editor = Base & { kind: Kind; id?: string };
function Edit(p: Editor) {
  const read = command();
  const initial = signal<Named | undefined>(undefined);
  const members = signal(p.kind === "list" && !!p.id);
  const load = () => void read.run(() => info(p.api, p.kind, p.id!), value => initial.set(value));
  if (p.id) load();
  return (
    <View style={{ flex: 1 }}>
      <If when={p.id && (p.kind === "list" || p.kind === "antenna")}>
        <View style={[row, { justifyContent: "space-between" }]}>
          <If when={p.kind === "list"} else={<View />}>
            <Tabs options={[["edit", "设置"], ["members", "成员"]]} tab={members() ? "members" : "edit"}
              change={tab => members.set(tab === "members")} refresh={load} />
          </If>
          <Tool label="时间线" icon="timeline" testID="collection-timeline" style={{ marginRight: inset() }}
            onPress={() => p.app.openPage(feeds[p.kind] + p.id)} />
        </View>
      </If>
      <If when={!p.id || initial()} else={
        <If when={read.error()} else={<Loading />}>
          <Empty icon="cloud-off" label={read.error()} action="重试" onPress={load} />
        </If>
      }>
        <View style={{ flex: 1, display: members() ? "none" : "flex", flexDirection: "column" }}><Form {...p} initial={initial()} /></View>
        <If when={members()}>
          <Members app={p.app} api={p.api} id={p.id!} />
        </If>
      </If>
    </View>
  );
}

const antennaSources: [AntennaSettings["src"], string][] = [
  ["all", "所有帖子"], ["users", "来自指定魔王的帖子"], ["users_blacklist", "过滤指定魔王后的所有帖子"],
  ["home", "已关注魔王的帖子"], ["list", "来自指定列表中的帖子"],
];
const antennaFlags = [
  ["excludeBots", "排除机器人账户"], ["withReplies", "包含回复"], ["caseSensitive", "区分大小写"],
  ["withFile", "仅包含附件的帖子"], ["excludeNotesInSensitiveChannel", "排除敏感频道的帖子"],
] as const;
const lines = (value: string) => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const keywords = (value: string) => lines(value).map(line => line.split(/\s+/));

function SelectList(p: { api: CollectionsApi; value: string | null; select(id: string): void }) {
  const data = windowRows(page => p.api.lists(page), PAGE);
  return (
    <View style={{ gap: 4 }}>
      <If when={data.newer()}><Button flat label="上一页" busy={!!data.loading()} onPress={data.previous} /></If>
      <Each of={data.rows()} key={item => item.id}>{item => (
        <Button testID={"antenna-list-" + item().id} label={item().name} icon="list" primary={p.value === item().id}
          onPress={() => p.select(item().id)} />
      )}</Each>
      <If when={data.loading()}><Loading /></If>
      <If when={data.failure()}>
        <Empty icon="cloud-off" label={data.failure()} action="重试" onPress={data.retry} />
      </If>
      <If when={data.older()}><Button flat label="下一页" busy={!!data.loading()} onPress={data.more} /></If>
    </View>
  );
}

function RemoveCollection(p: { title: string; archive?: boolean; close(): void; confirm(): void }) {
  const title = () => p.archive ? "要将 " + p.title + " 归档吗？" : "要删掉「" + p.title + "」吗？";
  const description = "归档后，不会在频道列表与搜索结果中显示，也无法发布新的帖文。";
  return (
    <Confirm id="collection-remove" label={p.archive ? "归档" : "删除"} description={p.archive ? description : title()}
      cancel={p.close} confirm={() => { p.close(); p.confirm(); }}>
      <Text style={[type(15, colors().title, p.archive ? 700 : 400), { textAlign: "center" }]}>{title()}</Text>
      <If when={p.archive}><Text style={[type(14), { textAlign: "center", marginTop: 12 }]}>{description}</Text></If>
    </Confirm>
  );
}

function Form(p: Editor & { initial?: Named; noteId?: string }) {
  const { initial, kind, id, api } = p;
  const write = command();
  const created = signal<Named | undefined>(undefined);
  let mounted = true;
  cleanup(() => { mounted = false; });
  const name = signal(initial?.name ?? "");
  const description = signal((initial as Channel | Clip | undefined)?.description ?? "");
  const isPublic = signal((initial as UserList | Clip | undefined)?.isPublic ?? false);
  const sensitive = signal((initial as Channel | undefined)?.isSensitive ?? false);
  const renote = signal((initial as Channel | undefined)?.allowRenoteToExternal ?? true);
  const archived = signal((initial as Channel | undefined)?.isArchived === true);
  const fields = channelFields(kind === "channel" ? initial as Channel | undefined : undefined);
  const removing = signal(false);
  const picking = signal(false);
  const originalName = signal(initial?.name ?? "");
  const antenna = kind === "antenna" ? initial as Antenna | undefined : undefined;
  const src = signal<AntennaSettings["src"]>(antenna?.src ?? "all");
  const list = signal(antenna?.userListId ?? null);
  const users = signal(antenna?.users.join("\n") ?? "");
  const include = signal(antenna?.keywords.map(group => group.join(" ")).join("\n") ?? "");
  const exclude = signal(antenna?.excludeKeywords.map(group => group.join(" ")).join("\n") ?? "");
  const flags = signal({
    excludeBots: antenna?.excludeBots ?? false, withReplies: antenna?.withReplies ?? false,
    caseSensitive: antenna?.caseSensitive ?? false, withFile: antenna?.withFile ?? false,
    excludeNotesInSensitiveChannel: antenna?.excludeNotesInSensitiveChannel ?? false,
  });
  const useUsers = () => src() === "users" || src() === "users_blacklist";
  const availableSources = antennaSources.filter(([source]) => (source !== "home" && source !== "list") || source === antenna?.src);
  const restrict = () => initial && (kind === "clip" || kind === "channel") &&
    (initial as Clip | Channel).userId !== p.app.account()?.id &&
    !(kind === "channel" && (p.app.account()?.isAdmin || p.app.account()?.isModerator));
  if (restrict()) return <Empty icon="lock" label="暂时没有权限执行此操作。" action="返回" onPress={p.app.back} />;
  function remove() {
    if (!id || restrict()) return;
    if (kind === "channel") {
      void write.run(() => p.app.withDialog(api.archiveChannel(id)), () => archived.set(true));
      return;
    }
    const request = () => kind === "list" ? api.deleteList(id) : kind === "clip" ? api.deleteClip(id) : api.deleteAntenna(id);
    void write.run(() => p.app.withDialog(request()), () => p.app.openPage(editors[kind].slice(0, -1)));
  }
  function save(): Promise<Named> {
    const title = name().trim();
    const text = description().trim() || null;
    switch (kind) {
      case "channel": return api.saveChannel({ name: title, description: text,
        isSensitive: sensitive(), allowRenoteToExternal: renote(), ...fields.payload() }, id);
      case "clip": return api.saveClip({ name: title, description: text, isPublic: isPublic() }, id);
      case "list": return id ? api.updateList(id, title, isPublic()) : api.createList(title);
      case "antenna": return api.saveAntenna({ name: title, src: src(), userListId: src() === "list" ? list() : null,
        keywords: keywords(include()), excludeKeywords: keywords(exclude()), users: lines(users()),
        localOnly: antenna?.localOnly ?? false, ...flags() }, id);
    }
  }
  async function submit() {
    const item = created() ?? await p.app.withDialog(save());
    if (p.noteId && mounted) {
      // Retrying a failed second request must not create the clip twice.
      created.set(item);
      try {
        await p.app.withDialog(api.setClipNote(item.id, p.noteId, true));
      } catch (e) {
        if (!(e instanceof CampError && e.code === "ALREADY_CLIPPED")) throw e;
      }
    }
    return item;
  }
  function saved(item: Named) {
    if (p.noteId) p.app.back();
    else if (kind === "antenna") p.app.openPage("/my/antennas");
    else if (id && (kind === "channel" || kind === "list")) {
      originalName.set(item.name);
      if (kind === "channel") fields.saved(item as Channel);
    }
    else p.app.openPage((kind === "list" && !id ? editors.list : feeds[kind]) + item.id);
  }
  return (
    <Scroll style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel>
      <View style={[sheet(), { marginHorizontal: inset(), marginVertical: 18, padding: 20, gap: 12 }]}>
        <If when={!created()}>
        <Text style={type(14, colors().title, 700)}>{labels[kind] + "名称"}</Text>
        <Field id="collection-name" label="名称" value={name()} set={name.set} />
        <If when={kind === "channel" || kind === "clip"}>
          <Field id="collection-description" label="说明（可选）" value={description()} set={description.set} multiline />
        </If>
        <If when={kind === "clip" || (kind === "list" && id)}>
          <Switch label="公开" testID="collection-public" enabled={isPublic()} onPress={() => isPublic.set(!isPublic())} />
        </If>
        <If when={kind === "channel"}>
          <Switch label="敏感内容" testID="channel-sensitive" enabled={sensitive()} onPress={() => sensitive.set(!sensitive())} />
          <Switch label="允许转发到频道外" testID="channel-renote" enabled={renote()} onPress={() => renote.set(!renote())} />
          <ChannelDesign app={p.app} state={fields} editing={!!id} busy={write.busy()} run={write.run} />
        </If>
        <If when={kind === "antenna"}>
          <Text style={type(14, colors().title, 700)}>接收来源</Text>
          <View style={[row, { gap: 6, flexWrap: "wrap" }]}>
            <Each of={availableSources} key={t => t[0]}>{t => (
              <Button label={t()[1]} testID={"antenna-src-" + t()[0]} round primary={src() === t()[0]}
                style={{ height: 32, paddingHorizontal: 12 }} onPress={() => src.set(t()[0])} />
            )}</Each>
          </View>
          <If when={src() === "list"}><SelectList api={api} value={list()} select={list.set} /></If>
          <If when={useUsers()}>
            <Field id="antenna-users" label="魔王" value={users()} set={users.set} multiline />
            <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
              <Text style={type(12, colors().navText)}>指定魔王昵称，用换行符进行分隔</Text>
              <Button flat label="添加其他魔王" icon="plus" testID="antenna-add-user" onPress={() => picking.set(true)} />
            </View>
            <If when={picking()}>
              <MentionPicker app={p.app} close={() => picking.set(false)} composition={() => {}}
                pick={text => {
                  users.update(current => Array.from(new Set([...lines(current), text.trim()])).join("\n"));
                  picking.set(false);
                }} />
            </If>
          </If>
          <Text style={type(13)}>AND 条件用空格分隔，OR 条件用换行符分隔。</Text>
          <Field id="antenna-keywords" label="包含关键字" value={include()} set={include.set} multiline />
          <Field id="antenna-exclude" label="排除关键词" value={exclude()} set={exclude.set} multiline />
          <Each of={antennaFlags} key={flag => flag[0]}>{flag => (
            <Switch label={flag()[1]} testID={"antenna-" + flag()[0]} enabled={flags()[flag()[0]]}
              onPress={() => flags.update(prev => ({ ...prev, [flag()[0]]: !prev[flag()[0]] }))} />
          )}</Each>
        </If>
        </If>
        <ErrorText value={write.error()} />
        <View style={[row, { gap: 12, flexWrap: "wrap" }]}>
          <Button label={id || kind === "antenna" ? "保存" : !p.noteId ? "创建" : created() ? "重试" : "OK"}
            icon="device-floppy" testID="collection-save" primary round busy={write.busy()}
            disabled={!name().trim() || (kind === "channel" && !fields.valid())}
            onPress={() => void write.run(submit, saved)} />
          <If when={id && (kind !== "channel" || !archived())}>
            <Button label={kind === "channel" ? "归档" : "删除"} icon={kind === "channel" ? "archive" : "trash"}
              testID="collection-delete" danger round disabled={write.busy()} onPress={() => removing.set(true)} />
          </If>
        </View>
        <If when={removing()}>
          <RemoveCollection title={kind === "channel" ? name() : originalName()} archive={kind === "channel"}
            close={() => removing.set(false)} confirm={remove} />
        </If>
      </View>
    </Scroll>
  );
}

function Members(p: Base & { id: string }) {
  const results = signal<User[]>([]);
  const noMatches = signal(false);
  const canSearchUsers = () => p.app.account()?.policies?.canSearchUsers !== false;
  const search = command();
  const write = command();
  const data = windowRows(page => p.api.members(p.id, page));
  function find(value: string) {
    if (search.busy() || !canSearchUsers()) return;
    results.set([]);
    noMatches.set(false);
    if (value) void search.run(() => p.app.searchLocalUsers(value), users => {
      results.set(users);
      noMatches.set(!users.length);
    });
  }
  return (
    <View style={{ flex: 1 }}>
      <If when={canSearchUsers()} else={
        <Text style={[type(13, colors().navText), { marginHorizontal: inset(), marginTop: 12 }]}>魔王检索不可用</Text>
      }>
        <Search label="搜索要添加的魔王" submit={find} />
      </If>
      <ErrorText value={search.error() || write.error()} />
      <If when={search.busy()}><Loading /></If>
      <If when={noMatches()}>
        <Text style={[type(13, colors().navText), { marginHorizontal: inset(), marginTop: 12 }]}>未找到该魔王</Text>
      </If>
      <If when={canSearchUsers() && results().length}>
        <Scroll scrollbar={scrollbar()} style={{ marginHorizontal: inset(), maxHeight: 210, flexShrink: 1 }}>
        <View style={[sheet(), { padding: 10, gap: 8 }]}>
          <Each of={results()} key={u => u.id}>{user => (
            <View style={[row, { gap: 10 }]}>
              <Identity app={p.app} user={user()} />
              <Button label="添加" primary round icon="plus" testID={"member-add-" + user().id}
                disabled={write.busy() || data.rows().some(member => member.userId === user().id)}
                onPress={() => void write.run(() => p.app.withDialog(p.api.setMember(p.id, user().id, true)),
                  () => { results.set([]); data.refresh(); })} />
            </View>
          )}</Each>
        </View>
        </Scroll>
      </If>
      <Records data={data} empty="列表中还没有成员" render={member => {
        function replies() {
          const { userId, withReplies } = member();
          void write.run(() => p.api.memberReplies(p.id, userId, !withReplies), () =>
            data.rows.update(rows => rows.map(item => item.userId === userId ? { ...item, withReplies: !withReplies } : item)));
        }
        return (
          <View style={[row, sheet(), { padding: 16, gap: 12, marginBottom: 8, flexWrap: "wrap" }]}>
            <Identity app={p.app} user={member().user} />
            <Switch testID={"member-replies-" + member().userId} label="在时间线中显示对他人的回复" enabled={member().withReplies}
              disabled={write.busy()} onPress={replies} />
            <Popup width={148} trigger={open => <Tool icon="x" label="删除" testID={"member-remove-" + member().userId}
              disabled={write.busy()} onPress={open} />}>
              {close => <MenuAction label="删除" danger icon="x" testID={"member-pull-" + member().userId} onPress={() => {
                const { userId, id } = member();
                close();
                void write.run(() => p.api.setMember(p.id, userId, false), () =>
                  data.rows.update(rows => rows.filter(item => item.id !== id)));
              }} />}
            </Popup>
          </View>
        );
      }} />
    </View>
  );
}
