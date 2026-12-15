// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { batch, cleanup, computed, effect, List, signal, Text, untracked, View, type ListRef } from "nsh";
import { blurEffect } from "../ui/preferences";
import { Input } from "nsh/base";
import type { AppModel } from "../app/model";
import {
  canViewConnections, canViewReactions, type Cursor, type Directory, type DiscoveryFeed, type DiscoveryRow,
  type Profile, type ProfileTab, type SearchFilter, type Collection, type CatalogTab,
  type Work, type WorkDetail, type WorkTarget, type ReadingBlock,
} from "../camp/discovery";
import { CampError } from "../camp/errors";
import { mergeById } from "../camp/model";
import type { DriveFile, Note } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Confirm } from "../ui/Confirm";
import { Button, ControlPrefix, Empty, Icon, Loading, RemoteImage, Tool } from "../ui/control";
import { ManagedImage } from "../ui/ManagedImage";
import { MediaActive } from "../ui/media";
import { RichText } from "../ui/RichText";
import { asset, center, colors, contentWidth, fade, fill, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { absoluteTime, relativeTime } from "../ui/time";
import { GalleryEditor } from "./DiscoveryGallery";
import { ProfileMenu, ProfileTabs, PublicProfileData } from "./DiscoveryProfile";
import { Stats, type StatsPage } from "./DiscoveryStats";
import { Media } from "./Media";
import { NoteCard } from "./NoteCard";
import { ReactionLabel } from "./Reactions";
import { inset } from "./Reading";

type Page =
  | StatsPage
  | { kind: "catalog"; collection: Collection; tab: CatalogTab; username?: string; query?: string }
  | { kind: "work"; target: WorkTarget }
  | { kind: "profile"; username: string; host?: string; section?: "notes" | "following" | "followers" | "files" | "reactions" | "clips" | "lists" | "raw" }
  | { kind: "galleryEdit"; postId?: string }
  | { kind: "userTag"; tag: string }
  | { kind: "search"; params: URLSearchParams }
  | { kind: "tag"; tag: string }
  | { kind: "explore"; section: "featured" | "users" | "roles" | "topics" };

const catalogNames: Record<Collection, string> = { gallery: "相册", pages: "页面", play: "Play" };
const catalogTabs: Record<Collection, [CatalogTab, string][]> = {
  gallery: [["recent", "相册"], ["liked", "喜欢的相册"], ["my", "我的相册"]],
  pages: [["featured", "热门"], ["my", "我的页面"], ["liked", "喜欢的页面"]],
  play: [["featured", "热门"], ["search", "搜索"], ["my", "我的 Play"], ["liked", "喜欢的 Play"]],
};

function route(path: string): Page | undefined {
  if (!path.startsWith("/") || path.startsWith("//")) return;
  try {
    const url = new URL(path, "https://phoenix.invalid");
    const parts = url.pathname.slice(1).replace(/\/$/, "").split("/").map(part => decodeURIComponent(part));
    const [key, arg] = parts;
    if (parts.some(part => /[\x00-\x1f/\\]/.test(part))) return;
    if (key === "gallery" || key === "pages" || key === "play") {
      if (key === "gallery") {
        if (arg === "new" && parts.length === 2) return { kind: "galleryEdit" };
        if (parts.length === 3 && parts[2] === "edit" && /^[A-Za-z0-9_-]+$/.test(arg)) return { kind: "galleryEdit", postId: arg };
      }
      if (!arg) {
        const tabs = catalogTabs[key];
        return { kind: "catalog", collection: key, tab: tabs.find(([id]) => id === url.searchParams.get("tab"))?.[0] ?? tabs[0][0],
          query: url.searchParams.get("q")?.trim() };
      }
      if (parts.length === 2 && key !== "pages" && arg !== "new" && /^[A-Za-z0-9_-]+$/.test(arg)) {
        return { kind: "work", target: { collection: key, id: arg } };
      }
      return;
    }
    if (/^@[a-zA-Z0-9_.-]+$/.test(key)) {
      if (arg === "pages" && parts.length > 2 && parts.slice(2).every(Boolean)) {
        return { kind: "work", target: { collection: "pages", username: key.slice(1), name: parts.slice(2).join("/") } };
      }
      if (parts.length === 2 && (arg === "gallery" || arg === "pages" || arg === "flashs")) {
        return { kind: "catalog", collection: arg === "flashs" ? "play" : arg, tab: "my", username: key.slice(1) };
      }
    }
    if (parts.length > 2) return;
    if (key === "search" && arg == null) {
      const params = url.searchParams;
      if (!params.has("q") && params.has("query")) params.set("q", params.get("query")!);
      return { kind: "search", params };
    }
    if (key === "tags" && arg && !/[\s#]/.test(arg) && Array.from(arg).length <= 128) return { kind: "tag", tag: arg };
    if (key === "user-tags" && arg && !/[\s#]/.test(arg) && Array.from(arg).length <= 128) return { kind: "userTag", tag: arg };
    if (key === "explore") {
      const section = arg || url.hash.slice(1) || "featured";
      if (section === "featured" || section === "users" || section === "roles" || section === "topics") return { kind: "explore", section };
    }
    if (key === "my" && arg === "achievements") return { kind: "stats", section: "achievements" };
    const handle = /^@([^@\s]+)(?:@([^@\s]+))?$/.exec(key);
    if (handle && (arg === "activity" || arg === "achievements")) {
      return { kind: "stats", section: arg, username: handle[1], host: handle[2] };
    }
    if (handle && (arg == null || arg === "home" || arg === "notes" || arg === "following" || arg === "followers" ||
      arg === "files" || arg === "clips" || arg === "lists" || arg === "reactions" || arg === "raw")) {
      return { kind: "profile", username: handle[1], host: handle[2], section: arg === "home" ? undefined : arg };
    }
  } catch { /* Invalid paths stay with the enclosing router. */ }
}

export function discoveryTag(path: string) {
  const page = route(path);
  return page?.kind === "tag" ? page.tag : undefined;
}

export function discoveryTitle(path: string): string | undefined {
  const page = route(path);
  if (!page) return;
  if (page.kind === "galleryEdit") return page.postId ? "编辑" : "发布相册";
  if (page.kind === "stats") return page.section === "achievements" ? "成就" : "活动";
  if (page.kind === "work") return catalogNames[page.target.collection];
  if (page.kind === "catalog") return (page.username ? "@" + page.username + " · " : "") + catalogNames[page.collection];
  if (page.kind === "tag" || page.kind === "userTag") return "#" + page.tag;
  if (page.kind === "search") return "搜索";
  if (page.kind === "explore") return "发现";
  const suffix = page.section === "followers" ? " · 关注者" : page.section === "following" ? " · 关注中" : "";
  return "@" + page.username + (page.host ? "@" + page.host : "") + suffix;
}

function message(err: unknown) {
  if (!(err instanceof CampError)) return "加载失败，请重试。";
  if (err.code === "NO_SUCH_USER") return "未找到该魔王";
  if (err.code === "FORBIDDEN" || err.code === "ACCESS_DENIED") return "没有查看权限";
  if (err.code === "BLOCKED" || err.code === "BLOCKING") return "当前无法关注该魔王。";
  return err.message;
}

const handle = (user: Profile) => "@" + user.username + (user.host ? "@" + user.host : "");
const userPath = (user: Profile) => "/@" + encodeURIComponent(user.username) + (user.host ? "@" + encodeURIComponent(user.host) : "");
const compact = () => contentWidth() - inset() * 2 <= 500;
const tagPath = (tag: string) => "/tags/" + encodeURIComponent(tag);

function Tabs<T extends string>(p: {
  id: string;
  items: [T, string][];
  current: T;
  select(key: T): void;
}) {
  return (
    <View style={[row, { gap: 4 }]}>
      <Each of={p.items} key={item => item[0]}>
        {item => {
          const active = () => item()[0] === p.current;
          return (
            <View testID={p.id + "-" + item()[0]} role="button" accessibilityLabel={item()[1]}
              accessibilityState={{ selected: active() }} onPress={() => { if (!active()) p.select(item()[0]); }}
              style={[center, fade(), { flex: 1, height: 40, cursor: "pointer", borderRadius: 6,
                backgroundColor: active() ? colors().tinted : "transparent" }]}
              hoverStyle={{ backgroundColor: colors().tinted }} activeStyle={{ scale: 0.97 }} focusVisibleStyle={focus()}>
              <Text style={[type(compact() ? 12 : 14, active() ? colors().accent : colors().fg, active() ? 700 : 500),
                { numberOfLines: 1 }]}>{item()[1]}</Text>
              <If when={active()}>
                <View style={{ position: "absolute", bottom: 0, height: 3, width: 24, borderRadius: 3, backgroundColor: colors().accent }} />
              </If>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

export function Person(p: { app: AppModel; user: Profile }) {
  return (
    <View testID={"discovery-user-" + p.user.id} role="link" accessibilityLabel={(p.user.name || p.user.username) + " " + handle(p.user)}
      onPress={() => p.app.openPage(userPath(p.user))} style={[row, fade(), { gap: 14, cursor: "pointer", padding: compact() ? 14 : 20 }]}
      hoverStyle={{ backgroundColor: colors().highlight }} activeStyle={{ opacity: 0.8 }} focusVisibleStyle={focus()}>
      <Avatar user={p.user} size={compact() ? 44 : 58} status />
      <View style={{ flex: 1, gap: 3, minWidth: 0, pointerEvents: "none" }}>
        <RichText plain bold lines={1} origin={p.app.origin()} open={p.app.openPage} author={p.user}
          text={p.user.name || p.user.username} emojis={p.user.emojis} size={15} />
        <Text style={[type(13, colors().navText), { numberOfLines: 1 }]}>{handle(p.user)}</Text>
        <If when={p.user.description}>
          <RichText lines={2} origin={p.app.origin()} open={p.app.openPage} text={p.user.description!}
            author={p.user} emojis={p.user.emojis} viewer={p.app.account()?.username} size={13} />
        </If>
      </View>
      <Icon name="chevron-right" color={colors().navText} />
    </View>
  );
}

function ProfileHeader(p: { app: AppModel; user: Profile; refresh(user: Profile): void }) {
  const app = p.app;
  const signedIn = app.account()?.id;
  const other = () => signedIn !== p.user.id;
  const waiting = () => !!p.user.hasPendingFollowRequestFromYou;
  const action = () => p.user.isFollowing ? "unfollow" : waiting() ? "cancel" : "follow";
  const label = () => busy() ? "正在处理" : waiting() ? p.user.isLocked ? "关注请求待批准" : "正在处理" :
    p.user.isFollowing ? "正在关注" : p.user.isLocked ? "申请关注" : "关注";
  const question = signal("");
  const busy = signal(false);
  const error = signal("");
  const stale = signal(false);
  let active = true;
  cleanup(() => { active = false; });

  async function update(readOnly = false) {
    if (busy() || !active || signedIn !== app.account()?.id) return;
    question.set("");
    busy.set(true);
    error.set("");
    const id = p.user.id;
    const api = app.discovery();
    try {
      if (!readOnly) {
        await api.changeFollow(id, action());
        if (!active) return;
        stale.set(true);
      }
      const latest = await api.byId(id);
      if (active) {
        p.refresh(latest);
        stale.set(false);
      }
    } catch (err) {
      if (active) error.set(message(err));
    } finally {
      if (active) busy.set(false);
    }
  }

  function follow() {
    if (!other() || busy()) return;
    if (stale()) return void update(true);
    if (action() === "follow") return void update();
    const name = p.user.name || p.user.username;
    question.set(action() === "cancel" ? "要取消申请关注" + name + "吗？" : "要取消对 " + name + " 的关注吗？");
  }

  function Counter(c: { section: "notes" | "following" | "followers"; value?: number; label: string }) {
    return (
      <View testID={"profile-" + c.section} role="link" accessibilityLabel={c.label + " " + (c.value ?? "—")}
        style={[center, fade(), { flex: 1, borderRadius: 8, gap: 3, paddingVertical: 8, cursor: "pointer" }]}
        focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}
        onPress={() => app.openPage(userPath(p.user) + "/" + c.section)}>
        <Text style={type(17, colors().title, 700)}>{c.value ?? "—"}</Text>
        <Text style={type(12, colors().navText)}>{c.label}</Text>
      </View>
    );
  }

  function Identity() {
    const tint = () => compact() ? colors().fg : "#ffffff";
    return (
      <View style={compact() ? { ...center, paddingTop: 50, paddingBottom: 16, paddingHorizontal: 8,
        borderBottomWidth: 1, borderBottomColor: colors().divider } : { position: "absolute", top: 179, left: 154, right: 16 }}>
        <If when={compact() || p.user.name?.includes(":")} else={
          <Text style={[type(25, tint(), 700), { numberOfLines: 1 }]}>{p.user.name || p.user.username}</Text>
        }>
          <View style={{ backgroundColor: compact() ? "transparent" : colors().panel, borderRadius: 6, paddingHorizontal: 5, alignSelf: compact() ? "center" : "flex-start" }}>
            <RichText text={p.user.name || p.user.username} bold plain size={compact() ? 18 : 23} lines={1}
              emojis={p.user.emojis} author={p.user} open={app.openPage} origin={app.origin()} />
          </View>
        </If>
        <View style={[row, { gap: 8, opacity: 0.85 }]}>
          <Text style={[type(14, tint(), 600), { flexShrink: 1, numberOfLines: 1 }]}>{handle(p.user)}</Text>
          <If when={p.user.isLocked}><Icon name="lock" size={15} color={tint()} /></If>
          <If when={p.user.isBot}><Icon name="robot" size={15} color={tint()} /></If>
        </View>
      </View>
    );
  }

  return (
    <View testID="profile-card" style={[sheet(), { overflow: "hidden" }]}>
      <View style={{ height: compact() ? 140 : 250, backgroundColor: "#4c5e6d" }}>
        <If when={p.user.bannerUrl}>
          <ManagedImage src={asset(p.user.bannerUrl!)} accessibilityElementsHidden style={[fill, { objectFit: "cover" }]} />
        </If>
        <If when={!compact()}>
          <View style={{ ...fill, top: 172, backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0), rgba(0,0,0,0.7))" }} />
        </If>
        <If when={p.user.isFollowed && other()}>
          <Text style={[type(11, "#ffffff"), { position: "absolute", top: 12, left: 12, backgroundColor: "rgba(0,0,0,0.7)",
            paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }]}>正在关注你</Text>
        </If>
        <View style={[row, { position: "absolute", right: 12, top: 12, gap: 4, borderRadius: 24, padding: 8,
          backgroundColor: "rgba(0,0,0,0.2)", backdropFilter: blurEffect(8) }]}>
          <ProfileMenu app={app} user={p.user} refresh={p.refresh} />
          <If when={app.account()?.policies?.canSearchNotes !== false}>
            <Tool icon="search" label="搜索此魔王的帖子" color="#ffffff" size={32} testID="profile-search"
              onPress={() => app.openPage("/search?userId=" + encodeURIComponent(p.user.id) + "&username=" + encodeURIComponent(p.user.username))} />
          </If>
          <If when={other() && !p.user.isBlocking && !p.user.isBlocked && !p.user.isSuspended}>
            <Button testID="profile-follow" label={stale() && !busy() ? "重试" : label()} round
              onPress={follow} primary={action() !== "follow"} busy={busy()} style={{ height: 32 }}
              icon={p.user.isFollowing ? "user-check" : waiting() ? "clock" : p.user.isLocked ? "lock" : "user-plus"} />
          </If>
        </View>
      </View>
      <Identity />
      <View style={{ position: "absolute", alignSelf: compact() ? "center" : "flex-start", top: compact() ? 90 : 170,
        left: compact() ? undefined : 16, borderRadius: 60, backgroundColor: colors().panel, boxShadow: "1px 1px 3px rgba(0,0,0,0.2)" }}>
        <Avatar size={compact() ? 92 : 120} user={p.user} status />
      </View>
      <View style={{ padding: compact() ? 16 : 24, paddingLeft: compact() ? 16 : 154, gap: 12 }}>
        <If when={error()}><Text accessibilityLiveRegion="polite" style={type(13, colors().error)}>{error()}</Text></If>
        <If when={p.user.roles?.length}>
          <View style={[row, { gap: 6, flexWrap: "wrap" }]}>
            <Each of={p.user.roles ?? []} key={item => item.id}>
              {role => (
                <View testID={"profile-role-" + role().id} role="link" accessibilityLabel={role().name}
                  onPress={() => app.openPage("/roles/" + encodeURIComponent(role().id))}
                  focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}
                  style={[row, { cursor: "pointer", gap: 5, paddingVertical: 3, paddingHorizontal: 8, borderWidth: 1,
                  borderColor: role().color || colors().border, borderRadius: 15 }]}>
                  <If when={role().iconUrl}><ManagedImage src={asset(role().iconUrl!)} style={{ width: 16, height: 16, objectFit: "contain" }} /></If>
                  <Text style={type(13)}>{role().name}</Text>
                </View>
              )}
            </Each>
          </View>
        </If>
        <If when={p.user.description} else={<Text style={type(13, colors().navText)}>此魔王尚无自我介绍</Text>}>
          <RichText origin={app.origin()} author={p.user} viewer={app.account()?.username} emojis={p.user.emojis}
            open={app.openPage} text={p.user.description!} emojiMenu />
        </If>
      </View>
      <If when={p.user.location || p.user.birthday || p.user.createdAt || p.user.fields?.length}>
        <View style={{ gap: 8, padding: compact() ? 16 : 24, borderTopWidth: 1, borderTopColor: colors().divider }}>
          <If when={p.user.location}><Text style={type(13)}>{"位置　" + p.user.location}</Text></If>
          <If when={p.user.birthday}><Text style={type(13)}>{"生日　" + p.user.birthday?.replace(/-/g, "/")}</Text></If>
          <If when={p.user.createdAt}><Text style={type(13)}>{"注册于　" + absoluteTime(p.user.createdAt!).split(" ")[0]}</Text></If>
          <Each of={p.user.fields ?? []}>
            {field => (
              <View style={[row, { gap: 12 }]}>
                <View style={{ width: "30%" }}>
                  <RichText plain bold size={13} text={field().name} author={p.user} emojis={p.user.emojis} origin={app.origin()} open={app.openPage} />
                </View>
                <View style={{ flex: 1 }}>
                  <RichText size={13} text={field().value} author={p.user} emojis={p.user.emojis} origin={app.origin()} open={app.openPage} />
                </View>
                <If when={p.user.verifiedLinks?.includes(field().value)}><Icon name="circle-check" color={colors().success} /></If>
              </View>
            )}
          </Each>
        </View>
      </If>
      <View style={[row, { padding: 12, borderTopWidth: 1, borderTopColor: colors().divider }]}>
        <Counter label="帖子" value={p.user.notesCount} section="notes" />
        <If when={canViewConnections(app.account(), p.user, "following")}>
          <Counter label="关注中" value={p.user.followingCount} section="following" />
        </If>
        <If when={canViewConnections(app.account(), p.user, "followers")}>
          <Counter label="关注者" value={p.user.followersCount} section="followers" />
        </If>
      </View>
      <If when={question()}>
        <Confirm id="profile" label={action() === "cancel" ? "取消申请" : "取消关注"} description={question()} cancel={() => question.set("")} confirm={() => void update()}>
          <Text style={type()}>{question()}</Text>
        </Confirm>
      </If>
    </View>
  );
}

function parseRange(value: string, end: boolean): number | undefined {
  if (!value.trim()) return;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(value.trim());
  if (!match) return NaN;
  const [, y, m, d, h, min] = match;
  const date = new Date(+y, +m - 1, +d, h ? +h : end ? 23 : 0, min ? +min : end ? 59 : 0, end ? 59 : 0, end ? 999 : 0);
  return date.getFullYear() === +y && date.getMonth() === +m - 1 && date.getDate() === +d &&
    (!h || (date.getHours() === +h && date.getMinutes() === +min)) ? date.getTime() : NaN;
}

type SearchKind = "note" | "user";
const searchUnavailable = { note: "帖子检索不可用", user: "魔王检索不可用" };
function canSearch(app: AppModel, kind: SearchKind) {
  const policies = app.account()?.policies;
  return (kind === "note" ? policies?.canSearchNotes : policies?.canSearchUsers) !== false;
}

// An empty search can offer the available tab. A deep link with a query
// must not silently send the same data to a different endpoint.
function searchKind(app: AppModel, params: URLSearchParams): SearchKind | undefined {
  const preferred = params.get("type") === "user" ? "user" : "note";
  if (canSearch(app, preferred)) return preferred;
  if (params.get("q")?.trim() || params.get("userId") || params.get("username") || params.get("from") || params.get("to")) return;
  const other = preferred === "note" ? "user" : "note";
  if (canSearch(app, other)) return other;
}

function SearchUnavailable(p: { app: AppModel }) {
  return (
    <View testID="search-unavailable" style={[sheet(), center, { padding: 24, gap: 12 }]}>
      <Icon name="info-circle" color={colors().warning} size={24} />
      <If when={!canSearch(p.app, "note")}><Text style={type()}>{searchUnavailable.note}</Text></If>
      <If when={!canSearch(p.app, "user")}><Text style={type()}>{searchUnavailable.user}</Text></If>
      <If when={canSearch(p.app, "note") || canSearch(p.app, "user")}>
        <Button testID="search-available" round label={canSearch(p.app, "note") ? "搜索帖子" : "搜索魔王"}
          onPress={() => p.app.openPage("/search")} />
      </If>
    </View>
  );
}

function Search(p: { app: AppModel; params: URLSearchParams; refresh(): void }) {
  const app = p.app;
  const query = signal(p.params.get("q") || "");
  const kind = signal<SearchKind>(searchKind(app, p.params) ?? "note");
  const userId = signal(p.params.get("userId") || "");
  const username = signal(p.params.get("username") || "");
  const start = signal(p.params.get("from") || "");
  const end = signal(p.params.get("to") || "");
  const options = signal(!!(username() || userId() || start() || end()));
  const invalid = signal("");
  const composing = signal(false);
  const picking = signal(false);
  const nameQuery = signal("");
  const matches = signal<Profile[]>([]);
  const fetching = signal(false);
  const lookupPrompt = signal<{ target: string; message: string; fallback: string } | null>(null);
  let lookup = 0;
  cleanup(() => { lookup++; });

  function selectAuthor(id: string, name: string) {
    lookup++;
    userId.set(id);
    username.set(name);
    picking.set(false);
    fetching.set(false);
    matches.set([]);
    invalid.set("");
  }

  async function findAuthor() {
    const value = nameQuery().trim();
    if (!value || composing() || fetching() || !canSearch(app, "user")) return;
    const request = ++lookup;
    invalid.set("");
    fetching.set(true);
    try {
      const result = await app.discovery().page({ kind: "search", type: "user", query: value });
      if (request !== lookup) return;
      matches.set(result.rows.map(item => item.user!));
      if (!result.rows.length) invalid.set("未找到该魔王");
    } catch (err) {
      if (request === lookup) invalid.set(message(err));
    } finally {
      if (request === lookup) fetching.set(false);
    }
  }

  function sendSearch(path: string) {
    if (path === app.browsePath()) p.refresh();
    else app.openPage(path);
  }

  function submit(type = kind(), lookup = true) {
    if (composing() || !canSearch(app, type)) return;
    const text = query().trim();
    if (!text) return;
    const params = new URLSearchParams();
    params.set("q", text);
    params.set("type", type);
    if (type === "note") {
      const from = parseRange(start(), false);
      const to = parseRange(end(), true);
      if (Number.isNaN(from) || Number.isNaN(to) || (from != null && to != null && from > to)) {
        invalid.set("无效值。");
        options.set(true);
        return;
      }
      if (userId()) params.set("userId", userId());
      if (username()) params.set("username", username());
      if (start()) params.set("from", start().trim());
      if (end()) params.set("to", end().trim());
    }
    invalid.set("");
    const path = "/search?" + params.toString();
    if (lookup && /^@[A-Za-z0-9_.-]+$/.test(text)) {
      lookupPrompt.set({ target: "/" + text, message: "确定查找吗？", fallback: path });
    } else if (lookup && /^#[^\s/#]+$/.test(text)) {
      const tag = encodeURIComponent(text.slice(1));
      lookupPrompt.set({ target: (type === "note" ? "/tags/" : "/user-tags/") + tag,
        message: "确定打开话题标签页面？", fallback: path });
    } else sendSearch(path);
  }

  function switchTo(value: "note" | "user") {
    kind.set(value);
    invalid.set("");
    if (query().trim()) submit(value, false);
    else if (p.params.has("q")) app.openPage("/search?type=" + value);
  }

  function selectSelf() {
    const me = app.account();
    if (!me) return;
    selectAuthor(me.id, me.username);
  }

  return (
    <View style={{ gap: 12 }}>
      <Tabs id="search" current={kind()} items={canSearch(app, "note") && canSearch(app, "user")
        ? [["note", "帖子"], ["user", "魔王"]] : canSearch(app, "note") ? [["note", "帖子"]] : [["user", "魔王"]]} select={switchTo} />
      <View style={[row, sheet(), { borderRadius: 7, gap: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: colors().border }]}>
        <Icon name="search" color={colors().navText} />
        <Input testID="search-input" accessibilityLabel="搜索关键词" placeholder={kind() === "note" ? "搜索帖子" : "搜索魔王"}
          value={query()} autoFocus={!p.params.get("q")} onCompositionChange={e => composing.set(e.composing)}
          onChange={e => query.set(e.value)} onSubmit={() => submit()}
          style={{ ...type(16), flex: 1, height: 50, caretColor: colors().accent }} />
        <If when={query()}><Tool icon="x" label="清空搜索" testID="search-clear" size={30} onPress={() => {
          query.set("");
          if (p.params.has("q")) app.openPage("/search?type=" + kind());
        }} /></If>
      </View>
      <If when={kind() === "note"}>
        <View>
          <View role="button" testID="search-options" accessibilityLabel="选项" accessibilityState={{ expanded: options() }}
            focusVisibleStyle={focus()} style={[row, { height: 32, cursor: "pointer", gap: 6 }]} onPress={() => options.update(v => !v)}>
            <Icon name={options() ? "chevron-down" : "chevron-right"} size={15} /><Text style={type(14, colors().fg, 600)}>选项</Text>
          </View>
          <If when={options()}>
            <View style={{ gap: 8 }}>
              <View style={[row, { gap: 8 }]}>
                <Input testID="search-from" accessibilityLabel="开始日期" value={start()} placeholder="开始日期 YYYY-MM-DD"
                  onChange={e => start.set(e.value)} onSubmit={() => submit()}
                  style={{ ...type(13), flex: 1, backgroundColor: colors().panel, borderRadius: 6, paddingHorizontal: 12, height: 40 }} />
                <Input testID="search-to" accessibilityLabel="结束日期" value={end()} placeholder="结束日期 YYYY-MM-DD"
                  onChange={e => end.set(e.value)} onSubmit={() => submit()}
                  style={{ ...type(13), flex: 1, backgroundColor: colors().panel, borderRadius: 6, paddingHorizontal: 12, height: 40 }} />
              </View>
              <View style={[row, { gap: 8 }]}>
                <Button round primary={!userId() && !username()} label="全部" onPress={() => selectAuthor("", "")} />
                <Button round testID="search-self" label="选择自己"
                  primary={userId() === app.account()?.id} icon="user" onPress={selectSelf} style={{ flexShrink: 1 }} />
                <If when={canSearch(app, "user")}>
                  <Button round testID="search-choose" label="选择魔王" onPress={() => picking.update(value => !value)} />
                </If>
              </View>
              <If when={userId() || username()}>
                <Text testID="search-author" style={type(13, colors().link)}>{"@" + (username() || userId())}</Text>
              </If>
              <If when={canSearch(app, "user") && picking()}>
                <View style={[sheet(), { gap: 6, padding: 12 }]}>
                  <View style={[row, { gap: 8 }]}>
                    <Input testID="search-name" placeholder="用户名或昵称" accessibilityLabel="用户名或昵称"
                      value={nameQuery()} onChange={e => nameQuery.set(e.value)} onSubmit={() => void findAuthor()}
                      onCompositionChange={e => composing.set(e.composing)}
                      style={{ ...type(14), flex: 1, height: 40, backgroundColor: colors().highlight, borderRadius: 6, paddingHorizontal: 12 }} />
                    <Button round label="查找" testID="search-find" busy={fetching()} disabled={!nameQuery().trim()} onPress={() => void findAuthor()} />
                  </View>
                  <Each of={matches()} key={item => item.id}>
                    {item => (
                      <View role="button" accessibilityLabel={handle(item())} testID={"search-author-" + item().id}
                        style={[row, { padding: 6, gap: 8, cursor: "pointer" }]} hoverStyle={{ backgroundColor: colors().highlight }}
                        focusVisibleStyle={focus()} onPress={() => selectAuthor(item().id, item().username)}>
                        <Avatar user={item()} size={28} />
                        <Text style={[type(14), { flex: 1, numberOfLines: 1 }]}>{(item().name || "") + " " + handle(item())}</Text>
                      </View>
                    )}
                  </Each>
                </View>
              </If>
            </View>
          </If>
        </View>
      </If>
      <If when={invalid()}><Text accessibilityLiveRegion="polite" style={type(13, colors().error)}>{invalid()}</Text></If>
      <View style={[row, center, { gap: 10 }]}>
        <Button testID="search-submit" round primary label="搜索" icon="search" disabled={!query().trim()} onPress={() => submit()}
          style={{ minWidth: 128, height: 44 }} />
      </View>
      <If when={lookupPrompt()}>
        {prompt => (
          <Confirm id="search-lookup" label="搜索" description={prompt().message}
            cancel={() => { const path = prompt().fallback; lookupPrompt.set(null); sendSearch(path); }}
            confirm={() => { const path = prompt().target; lookupPrompt.set(null); app.openPage(path); }}>
            <Text style={type()}>{prompt().message}</Text>
          </Confirm>
        )}
      </If>
      <If when={p.params.get("q")}>
        <Text style={type(15, colors().title, 700)}>搜索结果</Text>
      </If>
    </View>
  );
}

const profileTabs: [ProfileTab, string][] = [["featured", "热门"], ["notes", "帖子"], ["all", "全部"], ["files", "附件"]];
const directoryTabs: [Directory, string][] = [["pinned", "置顶用户"], ["popular", "热门魔王"], ["active", "最近投稿的魔王"], ["recent", "最近登录的魔王"]];
type ExploreTab = Extract<Page, { kind: "explore" }>["section"];
const exploreTabs: [ExploreTab, string][] = [["featured", "热门"], ["users", "魔王"], ["roles", "角色"], ["topics", "话题"]];

function CatalogHeader(p: { app: AppModel; page: Extract<Page, { kind: "catalog" }>; refresh(): void }) {
  const { collection, tab, username } = p.page;
  const search = signal(p.page.query || "");
  function navigate(key: CatalogTab, query = "") {
    const url = "/" + collection + "?tab=" + key + (query.trim() ? "&q=" + encodeURIComponent(query.trim()) : "");
    if (url === p.app.browsePath()) p.refresh();
    else p.app.openPage(url);
  }
  function submit() {
    if (tab !== "search" || search().trim()) navigate(tab, search());
  }
  if (username) return <View />;
  return (
    <View style={{ marginBottom: 16, gap: 12 }}>
      <Tabs id={collection} items={catalogTabs[collection]} current={tab} select={key => navigate(key)} />
      <If when={tab === "my" || (collection === "gallery" && p.app.account())}>
        <Button testID={collection + "-new"} icon="plus" primary round style={{ alignSelf: "center" }}
          label={collection === "gallery" ? "发布相册" : "创建" + catalogNames[collection]}
          onPress={() => collection === "gallery" ? p.app.openPage("/gallery/new") : p.app.openWeb("/" + collection + "/new")} />
      </If>
      <If when={collection === "play" && (tab === "search" || tab === "liked")}>
        <View style={[row, { gap: 10 }]}>
          <Input testID="play-input" value={search()} accessibilityLabel="搜索 Play" placeholder="搜索 Play" maxLength={100}
            onChange={e => search.set(e.value)} onSubmit={submit}
            style={{ ...type(15), flex: 1, backgroundColor: colors().panel, borderRadius: 8, paddingHorizontal: 14, height: 44 }} />
          <Button testID="play-submit" label="搜索" icon="search" primary round onPress={submit} disabled={tab === "search" && !search().trim()} />
        </View>
      </If>
    </View>
  );
}

function workPath(work: Work) {
  if (work.collection === "pages") {
    const name = work.name?.split("/");
    if (!name || name.some(part => !part || part === "." || part === "..")) return;
    return userPath(work.user) + "/pages/" + name.map(part => encodeURIComponent(part)).join("/");
  }
  return "/" + work.collection + "/" + encodeURIComponent(work.id);
}

function GalleryHeading(p: { popular?: boolean; open: boolean; toggle(): void }) {
  const label = p.popular ? "热门投稿" : "最新发布";
  return (
    <View testID={p.popular ? "gallery-featured" : "gallery-recent-toggle"} role="button" accessibilityLabel={label}
      accessibilityState={{ expanded: p.open }} onPress={p.toggle} focusVisibleStyle={focus()}
      style={[row, fade(), { height: 46, gap: 8, borderRadius: 8, paddingHorizontal: 10, cursor: "pointer" }]}
      hoverStyle={{ backgroundColor: colors().highlight }}>
      <Icon name={p.popular ? "flame" : "clock"} />
      <Text style={[type(15, colors().title, 700), { flex: 1 }]}>{label}</Text>
      <Icon name={p.open ? "chevron-up" : "chevron-down"} />
    </View>
  );
}

function WorkPreview(p: { app: AppModel; work: Work; prefix?: string }) {
  const path = () => workPath(p.work);
  const gallery = () => p.work.collection === "gallery";
  return (
    <View role="link" testID={(p.prefix ?? "") + p.work.collection + "-work-" + p.work.id} accessibilityLabel={p.work.title}
      onPress={() => { const url = path(); if (url) p.app.openPage(url); }}
      style={[fade(), { cursor: "pointer", overflow: "hidden" }]} hoverStyle={{ backgroundColor: colors().highlight }}
      activeStyle={{ opacity: 0.85 }} focusVisibleStyle={focus()}>
      <If when={p.work.cover}>
        {file => (
          <View style={[center, { height: gallery() ? compact() ? 170 : 230 : 180, backgroundColor: "#46536a", overflow: "hidden" }]}>
            <If when={file().isSensitive} else={
              <RemoteImage alt={file().comment || p.work.title} url={file().thumbnailUrl || file().url} style={fill} />
            }>
              <Icon name="eye-off" color="#ffffff" />
              <Text style={type(13, "#ffffff")}>敏感内容</Text>
            </If>
            <If when={gallery()}>
              <View style={{ ...fill, justifyContent: "space-between", padding: 16,
                backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0.3), rgba(0,0,0,0), rgba(0,0,0,0.6))" }}>
                <Avatar user={p.work.user} size={36} />
                <Text style={[type(17, "#ffffff", 700), { numberOfLines: 1 }]}>{p.work.title}</Text>
              </View>
            </If>
          </View>
        )}
      </If>
      <If when={!gallery() || !p.work.cover}>
        <View style={{ padding: 16, gap: 7, pointerEvents: "none" }}>
          <View style={[row, { gap: 6 }]}>
            <If when={p.work.private}><Icon name="lock" size={15} /></If>
            <Text style={[type(15, colors().title, 700), { flex: 1, numberOfLines: 2 }]}>{p.work.title}</Text>
            <Icon name="heart" size={15} color={p.work.isLiked ? colors().love : colors().navText} />
            <Text style={type(12, colors().navText)}>{p.work.likedCount}</Text>
          </View>
          <If when={p.work.summary}>
            <RichText plain lines={2} size={13} text={p.work.summary!} origin={p.app.origin()} open={p.app.openPage} />
          </If>
          <View style={[row, { gap: 6 }]}>
            <Avatar user={p.work.user} size={20} />
            <Text style={[type(12, colors().navText), { flex: 1, numberOfLines: 1 }]}>{p.work.user.name || handle(p.work.user)}</Text>
          </View>
        </View>
      </If>
    </View>
  );
}

function EmbeddedNote(p: { app: AppModel; id: string; detailed?: boolean }) {
  const note = signal<Note | null>(null);
  const failure = signal("");
  const retry = signal(0);
  cleanup(p.app.watchNotes(map => note.update(value => value ? map(value) : value)));
  effect(() => {
    retry();
    let current = true;
    note.set(null);
    failure.set("");
    void p.app.discovery().embeddedNote(p.id).then(value => {
      if (current) note.set(value);
    }, err => { if (current) failure.set(message(err)); });
    return () => { current = false; };
  });
  return (
    <If when={note()} else={
      <If when={failure()} else={<Loading />}><Empty icon="cloud-off" label={failure()} action="重试" onPress={() => retry.update(n => n + 1)} /></If>
    }>
      {item => <NoteCard app={p.app} note={item()} detail={p.detailed} />}
    </If>
  );
}

function WorkView(p: { app: AppModel; path: string; target: WorkTarget }) {
  const app = p.app;
  const api = app.discovery();
  const work = signal<WorkDetail | null>(null);
  const loading = signal(false);
  const error = signal("");
  const writing = signal(false);
  const confirm = signal(false);
  const external = () => app.openExternal(app.origin() + p.path);
  let disposed = false;
  cleanup(() => { disposed = true; });

  async function read() {
    if (disposed || loading()) return;
    loading.set(true);
    error.set("");
    try {
      const value = await api.work(p.target);
      if (!disposed) work.set(value);
    } catch (err) {
      if (!disposed) error.set(message(err));
    } finally {
      if (!disposed) loading.set(false);
    }
  }
  void read();

  async function like() {
    const item = work();
    if (!item || writing() || disposed) return;
    if (item.isLiked && !confirm()) { confirm.set(true); return; }
    confirm.set(false);
    writing.set(true);
    error.set("");
    try {
      await app.withDialog(api.like(item, !item.isLiked));
      if (disposed) return;
      work.set({ ...item, isLiked: !item.isLiked, likedCount: Math.max(0, item.likedCount + (item.isLiked ? -1 : 1)) });
    } catch (err) {
      if (!disposed) error.set(message(err));
    } finally {
      if (!disposed) writing.set(false);
    }
  }

  const header = () => (
    <If when={work()} else={
      <If when={loading()} else={<Empty label={error()} icon="alert-circle" action="重试" onPress={read} />}><Loading /></If>
    }>
      {item => (
        <View style={[sheet(), { gap: 12, padding: compact() ? 14 : 22, marginBottom: 12 }]}>
          <Text testID="work-title" style={type(21, colors().title, 700)}>{item().title}</Text>
          <View style={[row, { gap: 8 }]}>
            <View testID="work-author" role="link" accessibilityLabel={handle(item().user)}
              style={[row, { gap: 8, cursor: "pointer", flex: 1 }]} focusVisibleStyle={focus()}
              onPress={() => app.openPage(userPath(item().user))}>
              <Avatar user={item().user} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={[type(14, colors().title, 700), { numberOfLines: 1 }]}>{item().user.name || handle(item().user)}</Text>
                <Text style={[type(12, colors().navText), { numberOfLines: 1 }]}>{handle(item().user)}</Text>
              </View>
            </View>
            <Button round testID="work-like" icon="heart" busy={writing()} primary={item().isLiked}
              label={item().isLiked ? "取消喜欢" : "喜欢！"} suffix={" " + item().likedCount} onPress={like} />
            <If when={item().user.id === app.account()?.id}>
              <Tool icon="pencil" testID="work-edit" label="编辑" onPress={() => {
                const id = encodeURIComponent(item().id);
                if (item().collection === "gallery") app.openPage("/gallery/" + id + "/edit");
                else app.openWeb(item().collection === "pages" ? "/pages/edit/" + id : "/play/" + id + "/edit");
              }} />
            </If>
            <If when={!item().browserOnly}>
              <Tool icon="external-link" testID="work-open" label="在浏览器中打开" onPress={external} />
            </If>
          </View>
          <If when={error()}><Text accessibilityLiveRegion="polite" style={type(13, colors().error)}>{error()}</Text></If>
          <If when={item().createdAt}>
            <Text style={type(12, colors().navText)}>{absoluteTime(item().createdAt!)}</Text>
          </If>
          <If when={item().summary}>
            <RichText size={14} plain={item().collection !== "gallery"} text={item().summary!}
              origin={app.origin()} author={item().user} viewer={app.account()?.username} open={app.openPage} />
          </If>
          <If when={item().files?.length}>
            <ControlPrefix.Provider value={() => "work-"}><Media app={app} files={item().files!} /></ControlPrefix.Provider>
          </If>
          <If when={item().collection === "pages" && !item().browserOnly ? item().cover : undefined}>
            {cover => <Media app={app} files={[cover()]} />}
          </If>
          <If when={item().browserOnly}>
            <Button round primary icon="player-play" testID="work-browser" onPress={() => app.openWeb(p.path)}
              style={{ alignSelf: "center", minWidth: 120 }} label={item().collection === "play" ? "Play" : "查看页面"} />
          </If>
        </View>
      )}
    </If>
  );
  return (
    <View style={{ flex: 1 }}>
      <List testID="work-reader" each={work()?.blocks ?? []} header={header} keyExtractor={block => block.id}
        style={{ flex: 1 }} contentStyle={{ paddingHorizontal: inset(), paddingVertical: 24 }}
        smoothWheel scrollbar={scrollbar()} estimatedItemSize={120}>
        {(block: () => ReadingBlock) => (
          <View style={{ paddingHorizontal: compact() ? 14 : 22, paddingVertical: 12, backgroundColor: colors().panel }}>
            <If when={block().heading}>
              <Text style={[type(block().level ? 16 : 20, colors().title, 700),
                { textAlign: work()?.alignCenter ? "center" : "left" }]}>{block().heading}</Text>
            </If>
            <If when={block().text}>
              <RichText size={15} text={block().text!} origin={app.origin()} open={app.openPage}
                viewer={app.account()?.username} align={work()?.alignCenter ? "center" : "left"} />
            </If>
            <If when={block().file}>{file => <Media app={app} files={[file()]} />}</If>
            <If when={block().noteId}>
              {id => <ControlPrefix.Provider value={() => block().id + "-"}><EmbeddedNote app={app} id={id()} detailed={block().detailed} /></ControlPrefix.Provider>}
            </If>
          </View>
        )}
      </List>
      <If when={confirm()}>
        <Confirm id="work" label="取消喜欢" description="取消赞？" cancel={() => confirm.set(false)} confirm={like}>
          <Text style={type(14)}>取消赞？</Text>
        </Confirm>
      </If>
    </View>
  );
}

function ProfileFile(p: { app: AppModel; file: DriveFile; note: Note; size: number }) {
  const revealed = signal(false);
  const hidden = () => !!(p.file.isSensitive || p.note.cw || p.note.channel?.isSensitive) && !revealed();
  return (
    <View testID={"profile-file-" + p.file.id} role={hidden() ? "button" : "link"}
      accessibilityLabel={hidden() ? "显示敏感内容" : p.file.comment || p.file.name}
      onPress={() => hidden() ? revealed.set(true) : p.app.openPage("/notes/" + encodeURIComponent(p.note.id))}
      style={[center, fade(), { height: p.size, margin: 4, flex: 1, cursor: "pointer", borderRadius: 8,
        overflow: "hidden", backgroundColor: colors().highlight }]}
      hoverStyle={{ opacity: 0.85 }} focusVisibleStyle={focus()}>
      <If when={!hidden()} else={
        <View style={center}><Icon name="eye-off" /><Text style={type(12)}>敏感内容</Text></View>
      }>
        <If when={p.file.thumbnailUrl || p.file.type.startsWith("image/")} else={<Icon name="file" size={32} />}>
          <RemoteImage alt={p.file.comment || p.file.name} url={p.file.thumbnailUrl || p.file.url} style={fill} />
        </If>
      </If>
    </View>
  );
}

export function Discovery(p: { app: AppModel; path: string }) {
  const app = p.app;
  const page = route(p.path);
  if (!page) return <Empty icon="alert-circle" label="未找到" />;
  if (page.kind === "galleryEdit") return <GalleryEditor app={app} postId={page.postId} />;
  if (page.kind === "stats") return <Stats app={app} page={page} />;
  if (page.kind === "work") return <WorkView app={app} path={p.path} target={page.target} />;
  if (page.kind === "search" && !searchKind(app, page.params)) {
    return <View style={{ paddingHorizontal: inset(), paddingVertical: 24 }}><SearchUnavailable app={app} /></View>;
  }
  const api = app.discovery();
  const profile = signal<Profile | null>(null);
  const selected = page.kind === "profile" ? page.section : undefined;
  const section = signal<ProfileTab>(selected === "files" ? "media" :
    !selected || selected === "notes" || selected === "raw" ? "all" : selected);
  const gallery = page.kind === "catalog" && page.collection === "gallery";
  const galleryHome = gallery && page.tab === "recent";
  const showLatest = signal(true);
  const showPopular = signal(true);
  const popular = signal<DiscoveryRow[]>();
  const popularError = signal("");
  const columns = () => selected === "files" || gallery
    ? Math.max(1, Math.floor((contentWidth() - inset() * 2) / (gallery ? 272 : 128))) : 1;
  const sort = signal<Directory>("popular");
  const polls = signal(false);
  const rows = signal<DiscoveryRow[]>([]);
  const trimmed = signal(false);
  const loading = signal(false);
  const error = signal("");
  const next = signal<Cursor | undefined>(undefined);
  const active = MediaActive();
  const range = signal<[string, string] | null>(null);
  const nearby = computed(() => {
    const bounds = range();
    if (!bounds) return null;
    const items = rows();
    const first = items.findIndex(item => item.id === bounds[0]);
    const last = items.findIndex(item => item.id === bounds[1]);
    return first < 0 || first > last ? null : new Set(items.slice(Math.max(0, first - 3), last + 4).map(item => item.id));
  });
  let list: ListRef | undefined;
  let feed: DiscoveryFeed | undefined;
  let revision = 0;
  let disposed = false;
  cleanup(() => { disposed = true; revision++; });
  async function readPopular() {
    popularError.set("");
    try {
      const result = await api.page({ kind: "catalog", collection: "gallery", tab: "featured" });
      if (!disposed) popular.set(result.rows);
    } catch (err) {
      if (!disposed) popularError.set(message(err));
    }
  }
  if (galleryHome) void readPopular();
  cleanup(app.watchNotes(map => {
    rows.update(items => items.map(item => item.note ? { ...item, note: map(item.note) } : item));
    profile.update(user => user?.pinnedNotes?.length ? { ...user, pinnedNotes: user.pinnedNotes.map(map) } : user);
  }));

  async function load(source: DiscoveryFeed, cursor?: Cursor) {
    if (disposed || (cursor != null && loading())) return;
    const request = ++revision;
    if (cursor == null) {
      const stayOnTabs = source.kind === "profile" && feed?.kind === "profile" && source.userId === feed.userId;
      feed = source;
      range.set(null);
      rows.set([]);
      next.set(undefined);
      trimmed.set(false);
      if (!stayOnTabs) list?.scrollToOffset({ offset: 0, animated: false });
    }
    loading.set(true);
    error.set("");
    try {
      const result = await api.page(source, cursor);
      if (request !== revision) return;
      const combined = mergeById(rows(), result.rows, "append");
      const advanced = combined.length > rows().length;
      if (combined.length > 120 && cursor != null) trimmed.set(true);
      rows.set(cursor == null ? combined.slice(0, 120) : combined.slice(-120));
      next.set(advanced ? result.next : undefined);
    } catch (err) {
      if (request === revision) error.set(source.kind === "search" && err instanceof CampError && err.code === "UNAVAILABLE"
        ? searchUnavailable[source.type] : message(err));
    } finally {
      if (request === revision) loading.set(false);
    }
  }

  function profileFeed(user: Profile, tab: ProfileTab) {
    section.set(tab);
    if (((tab === "followers" || tab === "following") && !canViewConnections(app.account(), user, tab)) ||
      (tab === "reactions" && !canViewReactions(app.account(), user))) {
      revision++;
      rows.set([]);
      next.set(undefined);
      loading.set(false);
      error.set("没有查看权限");
      return;
    }
    void load({ kind: "profile", userId: user.id, tab });
  }

  async function start() {
    if (disposed || !page || page.kind === "work" || page.kind === "galleryEdit" || page.kind === "stats") return;
    if (page.kind === "catalog") {
      if (page.tab === "search" && !page.query) return;
      let userId: string | undefined;
      if (page.username) {
        const request = ++revision;
        loading.set(true);
        error.set("");
        try {
          const author = await api.profile(page.username);
          if (request !== revision) return;
          profile.set(author);
          userId = author.id;
        } catch (err) {
          if (request === revision) { error.set(message(err)); loading.set(false); }
          return;
        }
      }
      void load({ kind: "catalog", collection: page.collection, tab: page.tab, query: page.query, userId });
    } else if (page.kind === "profile") {
      const request = ++revision;
      loading.set(true);
      error.set("");
      try {
        const user = await api.profile(page.username, page.host);
        if (request !== revision) return;
        profile.set(user);
        if (page.section === "raw") loading.set(false);
        else profileFeed(user, section());
      } catch (err) {
        if (request === revision) {
          error.set(message(err));
          loading.set(false);
        }
      }
    } else if (page.kind === "tag" || page.kind === "userTag") {
      void load(page);
    } else if (page.kind === "search") {
      const params = page.params;
      const query = params.get("q")?.trim();
      const type = searchKind(app, params);
      if (!query || !type) return;
      const filter: SearchFilter = {};
      const userId = params.get("userId");
      const username = params.get("username");
      if (userId) filter.userId = userId;
      else if (username && params.get("type") !== "user") {
        const request = ++revision;
        loading.set(true);
        try {
          const user = await api.profile(username);
          if (request !== revision) return;
          filter.userId = user.id;
        } catch (err) {
          if (request === revision) error.set(message(err));
          return;
        } finally {
          if (request === revision) loading.set(false);
        }
      }
      const from = parseRange(params.get("from") || "", false);
      const to = parseRange(params.get("to") || "", true);
      if (Number.isNaN(from) || Number.isNaN(to) || (from != null && to != null && from > to)) {
        error.set("无效值。");
        return;
      }
      if (from != null) filter.rangeStartAt = from;
      if (to != null) filter.rangeEndAt = to;
      void load({ kind: "search", query, type, filter });
    } else if (page.section === "users") void load({ kind: "directory", sort: sort() });
    else if (page.section === "roles") void load({ kind: "roles" });
    else if (page.section === "topics") void load({ kind: "trends" });
    else void load({ kind: polls() ? "polls" : "featured" });
  }
  void start();

  function more() {
    if (app.page() !== "browse" || app.browsePath() !== p.path) return;
    const cursor = next();
    if (feed && cursor != null && !loading() && !error()) void load(feed, cursor);
  }

  function retry() {
    if (feed && rows().length && next() != null) void load(feed, next());
    else if (feed && feed.kind !== "profile") void load(feed);
    else void start();
  }

  let postingToTag = false;
  if (page.kind === "tag") effect(() => {
    if (app.page() !== "browse" || !postingToTag || app.browsePath() !== p.path) return;
    postingToTag = false;
    untracked(() => { void load(page); });
  });
  function postToTag(tag: string) {
    if (!app.account() || app.sending() || app.uploading()) return;
    postingToTag = true;
    batch(() => {
      app.showComposer();
      const draft = app.draft();
      const tags = draft.hashtags?.trim() || "";
      if (!draft.reply && !tags.split(/\s+/).some(value => value.replace(/^#/, "") === tag)) {
        app.setHashtags(tags ? tags + " " + tag : tag);
      }
    });
  }

  const introduction = () => {
    if (page.kind === "catalog") return <CatalogHeader app={app} page={page} refresh={() => void start()} />;
    if (page.kind === "search") return (
      <View style={{ marginBottom: 16 }}>
        <Search app={app} params={page.params} refresh={() => void start()} />
      </View>
    );
    if (page.kind === "profile") return (
      <If when={profile()}>
        {user => (
          <View style={{ gap: 16, marginBottom: 12 }}>
            <If when={!page.section}>
              <ProfileHeader app={app} user={user()} refresh={updated => profile.set(updated)} />
              <Each of={user().pinnedNotes ?? []} key={item => item.id}>
                {note => (
                  <View style={[sheet(), { overflow: "hidden" }]}>
                    <View style={[row, { gap: 6, paddingTop: 16, paddingHorizontal: 24 }]}>
                      <Icon name="pin" color={colors().accent} size={15} />
                      <Text style={type(13, colors().accent, 600)}>置顶的帖子</Text>
                    </View>
                    <ControlPrefix.Provider value={() => "pinned-"}>
                      <NoteCard app={app} note={note()} />
                    </ControlPrefix.Provider>
                  </View>
                )}
              </Each>
            </If>
            <If when={page.section === "raw"}><PublicProfileData app={app} user={user()} /></If>
            <If when={!page.section || page.section === "notes"}>
              <Tabs id="user-posts" items={profileTabs} current={section()} select={tab => profileFeed(user(), tab)} />
            </If>
            <If when={page.section === "following" || page.section === "followers"}>
              <View style={[row, { gap: 10 }]}>
                <Avatar user={user()} size={40} />
                <Text style={type(16, colors().title, 700)}>{handle(user())}</Text>
              </View>
            </If>
          </View>
        )}
      </If>
    );
    if (page.kind === "explore") return (
      <View style={{ gap: 12, marginBottom: 12 }}>
        <Tabs id="explore" current={page.section} items={exploreTabs} select={key => app.openPage("/explore#" + key)} />
        <If when={page.section === "featured"}>
          <Tabs id="featured" items={[["notes", "帖子"], ["polls", "投票"]]} current={polls() ? "polls" : "notes"}
            select={key => { polls.set(key === "polls"); void start(); }} />
        </If>
        <If when={page.section === "users"}>
          <Tabs id="directory" items={directoryTabs} current={sort()} select={key => { sort.set(key); void start(); }} />
        </If>
      </View>
    );
    return <View />;
  };
  const header = () => (
    <View>
      {introduction()}
      <If when={galleryHome}>
        <GalleryHeading open={showLatest()} toggle={() => showLatest.set(!showLatest())} />
      </If>
      <If when={trimmed()}>
        <Button flat icon="arrow-up" label="回到首批结果" testID="discovery-first" busy={loading()}
          onPress={() => { if (feed) void load(feed); }} />
      </If>
    </View>
  );
  const retryPanel = () => (
    <View style={[center, { gap: 12, padding: 24 }]}>
      <Icon name="cloud-off" size={34} color={colors().navText} />
      <Text accessibilityLiveRegion="polite" style={type()}>{error()}</Text>
      <Button testID="discovery-retry" label="重试" onPress={retry} round />
    </View>
  );
  function emptyLabel() {
    if (page?.kind === "search") return page.params.get("type") === "user" ? "无魔王" : "没有帖子";
    if (page?.kind === "userTag" || (page?.kind === "explore" && page.section === "users")) return "无魔王";
    if (page?.kind === "explore" && page.section !== "featured") return "无";
    if (page?.kind === "catalog" || ["reactions", "lists", "clips", "media", "following", "followers"].includes(section())) return "无";
    return "没有帖子";
  }
  const empty = () => (
    <If when={loading()} else={
      <If when={error()} else={
        <If when={showLatest() && selected !== "raw" && (page.kind !== "search" || !!page.params.get("q")?.trim()) &&
          !(page.kind === "catalog" && page.tab === "search" && !page.query)}>
          <Empty icon="info-circle" label={emptyLabel()} />
        </If>
      }>
        {retryPanel()}
      </If>
    }>
      <Loading />
    </If>
  );
  const footer = () => (
    <View>
      <If when={showLatest() && rows().length > 0}>
        <If when={error()} else={
          <If when={next() != null}>
            <Button round label="查看更多" onPress={more} busy={loading()} testID="discovery-more" style={{ marginTop: 12 }} />
          </If>
        }>
          {retryPanel()}
        </If>
      </If>
      <If when={galleryHome}>
        <GalleryHeading popular open={showPopular()} toggle={() => showPopular.set(!showPopular())} />
        <If when={showPopular()}>
          <If when={!popularError()} else={<Empty icon="cloud-off" label={popularError()} action="重试" onPress={readPopular} />}>
            <If when={popular()} else={<Loading />}>
              {items => (
                <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                  <If when={!items().length}><Empty icon="photo" label="无" /></If>
                  <Each of={items()} key={item => item.id}>
                    {item => (
                      <View style={{ width: (contentWidth() - inset() * 2) / columns(), padding: 6 }}>
                        <View style={[sheet(), { overflow: "hidden" }]}>
                          <WorkPreview app={app} work={item().work!} prefix="featured-" />
                        </View>
                      </View>
                    )}
                  </Each>
                </View>
              )}
            </If>
          </If>
        </If>
      </If>
    </View>
  );

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If when={selected !== "following" && selected !== "followers" ? profile() : null}>
        {user => <ProfileTabs app={app} user={user()} section={page.kind === "catalog" ?
          page.collection === "play" ? "flashs" : page.collection : selected} />}
      </If>
      <List testID="discovery-list" ref={ref => { list = ref; }} each={showLatest() ? rows() : []} estimatedItemSize={gallery ? 240 : 140} numColumns={columns()}
        style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} keyExtractor={item => item.id}
        onLoadMore={galleryHome ? undefined : more} loadMoreThreshold={0.75} maintainVisibleContentPosition={{}}
        onViewableItemsChange={({ viewableItems }) => range.set(viewableItems.length ?
          [viewableItems[0].item.id, viewableItems.at(-1)!.item.id] : null)}
        contentStyle={{ paddingVertical: 24, paddingHorizontal: inset() }} header={header} empty={empty} footer={footer}>
        {(item, index) => {
          const visible = computed(() => active() && (nearby()?.has(item().id) ?? true));
          return (
            <MediaActive.Provider value={visible}>
              <View style={{ overflow: "hidden", backgroundColor: colors().panel,
                borderTopLeftRadius: index() ? 0 : 12, borderTopRightRadius: index() ? 0 : 12,
                borderBottomLeftRadius: index() === rows().length - 1 ? 12 : 0,
                borderBottomRightRadius: index() === rows().length - 1 ? 12 : 0,
                borderTopWidth: index() ? 1 : 0, borderTopColor: colors().divider }}>
                <If when={item().reaction}>
                  {reaction => (
                    <View style={[row, { gap: 8, paddingTop: 12, paddingHorizontal: 20 }]}>
                      <If when={profile()}>{user => <Avatar user={user()} size={28} />}</If>
                      <ReactionLabel app={app} name={reaction().type} note={item().note} size={18} />
                      <Text style={type(12, colors().navText)}>{relativeTime(reaction().createdAt)}</Text>
                    </View>
                  )}
                </If>
                <If when={item().shortcut}>
                  {shortcut => (
                    <View testID={"profile-" + item().id} role="link" accessibilityLabel={shortcut().name}
                      onPress={() => app.openPage(shortcut().path)} style={[fade(), { padding: 16, gap: 6, cursor: "pointer" }]}
                      hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
                      <Text style={type(15, colors().title, 700)}>{shortcut().name}</Text>
                      <If when={shortcut().description}><Text style={type(13)}>{shortcut().description}</Text></If>
                      <If when={shortcut().count != null}><Text style={type(12, colors().navText)}>{shortcut().count} 位魔王</Text></If>
                    </View>
                  )}
                </If>
                <If when={item().file}>
                  {file => <ProfileFile app={app} file={file()} note={item().note!}
                    size={(contentWidth() - inset() * 2) / columns() - 8} />}
                </If>
                <If when={item().file ? undefined : item().note}>
                  {note => <ControlPrefix.Provider value={() => "discovery-"}><NoteCard app={app} note={note()} /></ControlPrefix.Provider>}
                </If>
                <If when={item().user}>{user => <Person user={user()} app={app} />}</If>
                <If when={item().work}>{work => (
                  <View style={{ padding: gallery ? 6 : 0 }}>
                    <View style={{ borderRadius: gallery ? 10 : 0, overflow: "hidden" }}>
                      <WorkPreview app={app} work={work()} />
                    </View>
                  </View>
                )}</If>
                <If when={item().role}>
                  {role => (
                    <View role="button" testID={"role-" + role().id} accessibilityLabel={role().name}
                      style={[row, fade(), { padding: 18, gap: 12, cursor: "pointer" }]} focusVisibleStyle={focus()}
                      hoverStyle={{ backgroundColor: colors().highlight }}
                      onPress={() => app.openPage("/roles/" + encodeURIComponent(role().id))}>
                      <If when={role().iconUrl} else={<Icon name="badge" size={25} color={role().color || colors().accent} />}>
                        <RemoteImage alt={role().name} url={role().iconUrl!} mode="contain" style={{ width: 28, height: 28 }} />
                      </If>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={type(15, colors().title, 700)}>{role().name}</Text>
                        <If when={role().description}><Text style={type(13, colors().navText)}>{role().description}</Text></If>
                      </View>
                      <If when={role().usersCount != null}><Text style={type(13)}>{role().usersCount}</Text></If>
                      <Icon name="chevron-right" />
                    </View>
                  )}
                </If>
                <If when={item().trend}>
                  {trend => (
                    <View role="link" testID={"discovery-topic-" + trend().tag} accessibilityLabel={"#" + trend().tag}
                      style={[row, fade(), { padding: 18, gap: 10, cursor: "pointer" }]} focusVisibleStyle={focus()}
                      hoverStyle={{ backgroundColor: colors().highlight }} onPress={() => app.openPage(tagPath(trend().tag))}>
                      <Icon name="hash" color={colors().hashtag} />
                      <Text style={[type(15, colors().hashtag, 700), { flex: 1, numberOfLines: 1 }]}>{trend().tag}</Text>
                      <Icon name="users" size={15} color={colors().navText} />
                      <Text style={type(13, colors().navText)}>{trend().usersCount}</Text>
                    </View>
                  )}
                </If>
              </View>
            </MediaActive.Provider>
          );
        }}
      </List>
      <If when={page.kind === "tag" && app.account() ? page.tag : undefined}>
        {tag => (
          <View style={[center, { padding: 16, backdropFilter: blurEffect(15), borderTopWidth: 0.5, borderTopColor: colors().divider }]}>
            <View style={[fill, { backgroundColor: colors().bg, opacity: 0.5, pointerEvents: "none" }]} />
            <Button round primary label="发布至该话题" icon="pencil" testID="tag-post" onPress={() => postToTag(tag())} />
          </View>
        )}
      </If>
    </View>
  );
}
