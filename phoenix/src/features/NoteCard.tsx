// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Clipboard, computed, Scroll, signal, Text, View, windowSize } from "nsh";
import { CampError } from "../camp/errors";
import { display } from "../camp/model";
import type { AppModel } from "../app/model";
import type { Note, Visibility } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Button, ControlPrefix, Icon, MenuAction, Tip, Tool, type IconName } from "../ui/control";
import { Popup } from "../ui/Popup";
import { Confirm } from "../ui/Confirm";
import { isWordMuted } from "../ui/wordMute";
import { notePresentation, safeTarget, visibleMfm } from "../ui/mfm";
import { RichText } from "../ui/RichText";
import { colors, contentWidth, focus, font, row, scrollbar, textWeight, type } from "../ui/theme";
import { absoluteTime, relativeTime } from "../ui/time";
import { Media } from "./Media";
import { NotePoll } from "./NotePoll";
import { ChannelPin, EmbedNote, ReportNote } from "./PostActions";
import { ReactAction, Reactions } from "./Reactions";
import { UrlPreview } from "./UrlPreview";

export const visibility: Record<Visibility, { label: string; icon: IconName; hint: string }> = {
  public: { label: "公开", icon: "world", hint: "所有人可见，显示在全站首页" },
  home: { label: "不在首页展示", icon: "home", hint: "所有人可见，可从关注动态或个人主页查看" },
  followers: { label: "仅关注者", icon: "lock", hint: "仅关注者可见" },
  specified: { label: "指定魔王", icon: "mail", hint: "仅发送至指定魔王" },
};

export { display };

type QuoteProps = { app: AppModel; note: Note; guest?: boolean; parent?: boolean };

function QuoteContent(p: QuoteProps) {
  const prefix = ControlPrefix();
  const text = () => p.note.text ?? "";
  const parsed = visibleMfm({ get text() { return text(); } });
  const info = computed(() => notePresentation(parsed(), text()));
  const gallery = computed(() => (p.note.files ?? []).filter((_, i) => !info().used.has(i + 1)));
  const more = signal("");
  const files = signal("");
  const poll = signal("");
  const folded = () => info().long && more() !== p.note.id;
  const go = (id: string) => p.guest ? p.app.openExternal(p.app.origin() + "/notes/" + id) : p.app.showDetail(id);
  return (
    <View style={{ gap: 4 }}>
      <If when={p.note.replyId}>
        <View role="button" accessibilityLabel="回复目标" onPress={() => go(p.note.replyId!)} style={{ alignSelf: "flex-start" }}>
          <Icon name="arrow-back-up" size={14} color={colors().accent} />
        </View>
      </If>
      <If when={text()}>
        <RichText origin={p.app.origin()} open={p.app.openPage} size={13} lines={folded() ? 5 : undefined}
          text={text()} parsed={parsed} files={p.note.files} grouped author={p.note.user}
          viewer={p.app.account()?.username} emojis={p.note.emojis} />
      </If>
      <If when={!folded()}>
        <If when={p.note.renoteId}>
          <Text style={type(13, colors().renote)} onPress={() => go(p.note.renoteId!)}>RN: ...</Text>
        </If>
        <If when={gallery().length > 0}>
          <Button flat testID={prefix() + "files"} label={"(" + gallery().length + " 个文件)"}
            icon={files() === p.note.id ? "chevron-down" : "chevron-right"}
            style={{ alignSelf: "flex-start", height: 26, paddingHorizontal: 0 }} textStyle={{ fontSize: 13 }}
            onPress={() => files.set(files() === p.note.id ? "" : p.note.id)} />
          <If when={files() === p.note.id}><Media app={p.app} files={gallery()} compact /></If>
        </If>
        <If when={p.note.poll}>
          <Button flat testID={prefix() + "poll"} label="投票" icon={poll() === p.note.id ? "chevron-down" : "chevron-right"}
            style={{ alignSelf: "flex-start", height: 26, paddingHorizontal: 0 }} textStyle={{ fontSize: 13 }}
            onPress={() => poll.set(poll() === p.note.id ? "" : p.note.id)} />
          <If when={poll() === p.note.id}><NotePoll app={p.app} note={p.note} size={13} guest={p.guest} /></If>
        </If>
      </If>
      <If when={info().long}>
        <Button round testID={prefix() + "more"} label={folded() ? "查看更多" : "收起"}
          style={{ alignSelf: "center", height: 28 }} onPress={() => more.set(folded() ? p.note.id : "")} />
      </If>
    </View>
  );
}

export function Quote(p: QuoteProps) {
  const prefix = ControlPrefix();
  const local = () => prefix() + (p.parent ? "parent-" : "quote-") + p.note.id + "-";
  const go = () => p.guest ? p.app.openExternal(p.app.origin() + "/notes/" + p.note.id) : p.app.showDetail(p.note.id);
  const profile = () => p.app.openPage("/@" + encodeURIComponent(p.note.user.username));
  const warning = () => p.note.cw != null || p.note.channel?.isSensitive;
  const expanded = signal("");
  const opened = () => expanded() === p.note.id;
  return (
    <ControlPrefix.Provider value={local}>
      <View role="button" testID={local() + "card"} onPress={go} hoverStyle={{ backgroundColor: colors().highlight }}
        style={[row, { alignItems: "flex-start", padding: p.parent ? 0 : 16, borderWidth: p.parent ? 0 : 1,
          borderStyle: "dashed", borderColor: colors().renote, borderRadius: 8, gap: 10,
          opacity: p.parent ? 0.7 : 1, cursor: "pointer" }]} focusVisibleStyle={focus()}>
        <View role="button" onPress={profile}><Avatar user={p.note.user} size={p.parent ? 38 : 34} /></View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={[row, { gap: 6 }]}>
            <View style={{ flexShrink: 1, minWidth: 0 }} onPress={profile}>
              <RichText plain bold size={13} lines={1} origin={p.app.origin()} open={p.app.openPage}
                text={p.note.user.name || p.note.user.username} author={p.note.user} emojis={p.note.user.emojis} />
            </View>
            <Text style={[type(12), { opacity: 0.7, numberOfLines: 1, flex: 1 }]}>{"@" + p.note.user.username}</Text>
            <Text style={type(12, colors().navText)}>{relativeTime(p.note.createdAt)}</Text>
          </View>
          <If when={p.note.isHidden || p.note.deletedAt} else={
            <View>
              <If when={p.note.cw}>
                <RichText text={p.note.cw!} origin={p.app.origin()} open={p.app.openPage} size={13} author={p.note.user}
                  emojis={p.note.emojis} viewer={p.app.account()?.username} />
              </If>
              <If when={warning()}>
                <Expand note={p.note} size={13} opened={opened()} toggle={() => expanded.set(opened() ? "" : p.note.id)} />
              </If>
              <If when={!warning() || opened()}><QuoteContent {...p} /></If>
            </View>
          }>
            <Text style={type(13, colors().navText)}>{p.note.deletedAt ? "已删除的帖子" : "这条帖子不可见"}</Text>
          </If>
        </View>
      </View>
    </ControlPrefix.Provider>
  );
}

interface BodyProps {
  app: AppModel;
  note: Note;
  size: number;
  compact: boolean;
  guest?: boolean;
  detail?: boolean;
}

function emojiAction(p: BodyProps) {
  if (p.guest || !p.app.account()) return () => p.app.login();
  if (p.note.myReaction || p.note.reactionAcceptance === "likeOnly" ||
      (p.note.reactionAcceptance === "likeOnlyForRemote" && p.app.account()?.host)) {
    return undefined;
  }
  return (code: string) => p.app.react(p.note, code);
}

function summary(note: Note) {
  const parts = [];
  if (note.text) parts.push(note.text.length + " 个字符");
  if (note.renote) parts.push("引用");
  if (note.files?.length) parts.push(note.files.length + " 个文件");
  if (note.poll) parts.push("投票");
  return parts.length ? " (" + parts.join(" / ") + ")" : "";
}

function Expand(p: { note: Note; size: number; opened: boolean; toggle(): void }) {
  const prefix = ControlPrefix();
  return (
    <Button round label={p.opened ? "隐藏" : "查看更多"} suffix={p.opened ? "" : summary(p.note)} testID={prefix() + "cw-" + p.note.id}
      style={{ height: Math.round(p.size * 1.215) + 12, marginVertical: 4 }}
      textStyle={{ fontSize: p.size * 0.9, fontWeight: textWeight(font(), 700) }} onPress={p.toggle} />
  );
}

/** Mounted only after a warning is opened. One tree determines the fold,
 * the inline media references and the text itself. */
function VisibleContent(p: BodyProps & { warning: boolean }) {
  const prefix = ControlPrefix();
  const expanded = signal("");
  const parsed = visibleMfm({ get text() { return p.note.text ?? ""; } });
  const info = computed(() => notePresentation(parsed(), p.note.text ?? ""));
  const long = () => !p.detail && !!p.note.text && info().long;
  const opened = () => expanded() === p.note.id;
  const folded = () => long() && !opened();
  const moreId = () => prefix() + (p.warning ? "more-" : "cw-") + p.note.id;
  const links = computed(() => info().links.filter(link =>
    link !== p.note.renote?.url && link !== p.note.renote?.uri && !!safeTarget(link, p.app.origin())));
  const gallery = computed(() => {
    const files = p.note.files ?? [];
    if (!files.length || !p.note.text || !info().used.size) return files;
    return files.filter((_, i) => !info().used.has(i + 1));
  });
  return (
    <View style={{ maxHeight: folded() ? p.size * 9 : undefined, minHeight: folded() ? 64 : undefined,
      overflow: folded() ? "hidden" : "visible" }}>
      <If when={p.note.text}>
        <RichText text={p.note.text!} parsed={parsed} author={p.note.user} files={p.note.files}
          origin={p.app.origin()} open={p.app.openPage} viewer={p.app.account()?.username} emojiMenu onEmoji={emojiAction(p)} size={p.size}
          grouped={!p.detail} emojis={p.note.emojis} lines={folded() ? 7 : undefined} />
      </If>
      <If when={!folded()}>
        <If when={gallery().length > 0}><Media app={p.app} files={gallery()} compact={p.compact} /></If>
        <If when={p.note.poll}><NotePoll app={p.app} note={p.note} guest={p.guest} size={p.size} /></If>
        <Each of={links()} key={href => href}>
          {(href, index) => <UrlPreview app={p.app} href={href()} compact={!p.detail}
            testID={prefix() + "preview-" + p.note.id + "-" + index()} />}
        </Each>
        <If when={p.note.renoteId || p.note.renote}>
          <View style={{ paddingVertical: 8 }}>
            <If when={p.note.renote} else={<Text style={type(13, colors().navText)}>已删除的帖子</Text>}>
              <Quote app={p.app} note={p.note.renote!} guest={p.guest} />
            </If>
          </View>
        </If>
        <If when={long()}>
          <Button round label="收起" icon="chevron-up" testID={moreId()} style={{ alignSelf: "center", marginTop: 6, height: 30 }}
            textStyle={{ fontSize: p.size * 0.8 }} onPress={() => expanded.set("")} />
        </If>
      </If>
      <If when={folded()}>
        <View role="button" testID={moreId()} accessibilityLabel="查看更多" onPress={() => expanded.set(p.note.id)}
          style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 64, alignItems: "center",
            justifyContent: "flex-end", paddingBottom: 8, cursor: "pointer",
            backgroundImage: "linear-gradient(0deg, " + colors().panel + ", " + colors().panel + "00)" }}
          focusVisibleStyle={focus()}>
          <Text style={[type(p.size * 0.8), { backgroundColor: colors().panel, paddingVertical: 6, paddingHorizontal: 10,
            borderRadius: 999, boxShadow: "0 2px 6px rgba(0,0,0,0.2)" }]}
            hoverStyle={{ backgroundColor: colors().highlight }}>查看更多</Text>
        </View>
      </If>
    </View>
  );
}

function Body(p: BodyProps) {
  const expanded = signal("");
  const warning = () => p.note.cw != null || !!p.note.channel?.isSensitive;
  const opened = () => p.note.id === expanded();
  return (
    <If when={p.note.isHidden || p.note.deletedAt} else={
      <View>
        <If when={p.note.cw}>
          <RichText text={p.note.cw!} author={p.note.user} origin={p.app.origin()} open={p.app.openPage}
            viewer={p.app.account()?.username} emojiMenu onEmoji={emojiAction(p)} size={p.size} grouped={!p.detail} emojis={p.note.emojis} />
        </If>
        <If when={warning()}>
          <Expand note={p.note} size={p.size} opened={opened()} toggle={() => expanded.set(opened() ? "" : p.note.id)} />
        </If>
        <If when={!warning() || opened()}>
          <VisibleContent {...p} warning={warning()} />
        </If>
      </View>
    }>
      <Text style={[type(p.size), { opacity: 0.65 }]}>{p.note.deletedAt ? "这条帖子已删除" : "这条帖子不可见"}</Text>
    </If>
  );
}

type CollectionActions = { onUnfavorite?: () => void; unclip?: () => void; removeFromAntenna?: () => void };

function SavedActions(p: CollectionActions & { app: AppModel; noteId: string; prefix: string; close(): void }) {
  const api = p.app.collections();
  const id = p.noteId;
  const state = signal<Awaited<ReturnType<typeof api.noteState>> | null>(null);
  const failed = signal(false);
  const busy = signal(false);
  let active = true;
  cleanup(() => { active = false; });
  async function refresh() {
    failed.set(false);
    try {
      const current = await api.noteState(id);
      if (active) state.set(current);
    } catch {
      if (active) failed.set(true);
    }
  }
  void refresh();
  async function toggle(kind: "favorite" | "mute") {
    const current = state();
    if (!current || busy() || !active || id !== p.noteId) return;
    const favorite = kind === "favorite";
    const on = !(favorite ? current.isFavorited : current.isMutedThread);
    busy.set(true);
    try {
      await p.app.withDialog(favorite ? api.setFavorite(id, on) : api.setThreadMuted(id, on));
      if (active) {
        if (favorite && !on) p.onUnfavorite?.();
        p.close();
      }
    } catch (error) {
      if (active) {
        busy.set(false);
        p.app.inform(error instanceof CampError ? error.message : "操作失败，请重试。");
        state.set(null);
        void refresh();
      }
    }
  }
  return (
    <View>
      <If when={failed()} else={
        <MenuAction icon={state()?.isFavorited ? "star-off" : "star"} disabled={!state() || busy()}
          label={state()?.isFavorited ? "取消收藏" : "收藏"} testID={p.prefix + "favorite-" + id}
          onPress={() => void toggle("favorite")} />
      }>
        <MenuAction icon="refresh" label="重试获取收藏和静音状态" testID={p.prefix + "state-retry-" + id} onPress={refresh} />
      </If>
      <MenuAction icon="paperclip" label="便签" testID={p.prefix + "clip-" + id}
        onPress={() => { p.close(); p.app.openPage("/my/clips?noteId=" + encodeURIComponent(id)); }} />
      <If when={!failed()}>
        <MenuAction icon="message-off" disabled={!state() || busy()}
          label={state()?.isMutedThread ? "取消帖文串静音" : "静音帖文串"} testID={p.prefix + "mute-thread-" + id}
          onPress={() => void toggle("mute")} />
      </If>
    </View>
  );
}

function copyText(app: AppModel, value: string) {
  void Clipboard.writeText(value).then(result => {
    if (result === "written") app.inform("已复制到剪贴板");
  });
}

function NoteMenu(p: CollectionActions & { app: AppModel; note: Note; size: number }) {
  const prefix = ControlPrefix();
  const url = () => p.app.origin() + "/notes/" + p.note.id;
  const modal = signal<"delete" | "edit" | "report" | "embed" | null>(null);
  const mine = () => p.app.account()?.id === p.note.userId;
  const moderator = () => p.app.account()?.isAdmin || p.app.account()?.isModerator;
  const pinned = () => p.app.account()?.pinnedNoteIds?.includes(p.note.id);
  const id = (name: string) => prefix() + name + "-" + p.note.id;
  const prompt = () => modal() === "edit" ? "要删除该帖并重新编辑吗？该帖下的所有回应、转发和回复也将被删除。" : "确定要删除该帖子吗？";
  const closeModal = () => modal.set(null);
  const busy = signal(false);
  async function remove() {
    const edit = modal() === "edit";
    const note = p.note;
    const account = p.app.account();
    closeModal();
    if (!account || (!mine() && (edit || !moderator())) || busy()) return;
    busy.set(true);
    try {
      await p.app.postActions().remove(note.id);
      if (account.id !== p.app.account()?.id) return;
      p.app.removeNote(note.id);
      if (edit) p.app.showReedit(note);
    } catch (cause) {
      if (account.id === p.app.account()?.id) p.app.inform(cause instanceof CampError ? cause.message : "操作失败，请重试。");
    } finally {
      busy.set(false);
    }
  }
  async function pin() {
    if (!mine() || busy()) return;
    busy.set(true);
    try {
      await p.app.withDialog(p.app.postActions().pin(p.note.id, !pinned()));
      await p.app.refreshAccount();
    } catch (cause) {
      p.app.inform(cause instanceof CampError ? cause.code === "PIN_LIMIT_EXCEEDED" ? "无法置顶更多了" : cause.message : "操作失败，请重试。");
    } finally {
      busy.set(false);
    }
  }
  const copy = (value: string) => copyText(p.app, value);
  return (
    <View>
    <Popup placement="top" trigger={toggle => <Tool label="更多" icon="dots" size={28} glyph={p.size} disabled={busy()}
      testID={prefix() + "note-menu-" + p.note.id}
      color={colors().navText} style={{ width: 36 }} onPress={toggle} />}>
      {close => (
        <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: Math.min(508, windowSize().height * 0.5 - 34) }}>
          <If when={p.unclip}>
            <MenuAction icon="backspace" danger label="移除便签" testID={prefix() + "unclip-" + p.note.id}
              onPress={() => { close(); p.unclip?.(); }} />
          </If>
          <MenuAction icon="info-circle" testID={id("note-details")} label="详情"
            onPress={() => { close(); p.app.account() ? p.app.showDetail(p.note.id) : p.app.openExternal(url()); }} />
          <MenuAction icon="copy" testID={id("copy-content")} label="复制内容" disabled={!p.note.text}
            onPress={() => { close(); if (p.note.text) copy(p.note.text); }} />
          <MenuAction icon="link" testID={id("copy-link")} label="复制链接" onPress={() => { close(); copy(url()); }} />
          <If when={!p.note.url && !p.note.uri && (p.note.visibility === "public" || p.note.visibility === "home")}>
            <MenuAction icon="code" label="嵌入" testID={id("embed")} onPress={() => { close(); modal.set("embed"); }} />
          </If>
          <If when={p.app.account()}>
            <SavedActions app={p.app} onUnfavorite={p.onUnfavorite} noteId={p.note.id} prefix={prefix()} close={close} />
            <If when={mine()}>
              <MenuAction icon={pinned() ? "pinned-off" : "pin"} testID={id("pin")} label={pinned() ? "取消置顶" : "置顶"}
                onPress={() => { close(); void pin(); }} />
            </If>
            <MenuAction icon="user" label="魔王" testID={id("note-user")}
              onPress={() => { close(); p.app.openPage("/@" + encodeURIComponent(p.note.user.username)); }} />
            <If when={!mine()}>
              <MenuAction icon="alert-circle" label="举报" testID={id("report")} onPress={() => { close(); modal.set("report"); }} />
            </If>
            <If when={p.note.channel && (p.note.channel.userId === p.app.account()?.id || moderator())}>
              <ChannelPin app={p.app} note={p.note} close={close} testID={id("channel-pin")} />
            </If>
            <If when={mine()}>
              <MenuAction icon="edit" label="删除并编辑" testID={id("delete-edit")} onPress={() => { close(); modal.set("edit"); }} />
            </If>
            <If when={p.removeFromAntenna}>
              <MenuAction icon="trash" danger label="从此天线中删除" testID={id("remove-antenna")}
                onPress={() => { close(); p.removeFromAntenna?.(); }} />
            </If>
            <If when={mine() || moderator()}>
              <MenuAction icon="trash" danger label="删除" testID={id("delete")} onPress={() => { close(); modal.set("delete"); }} />
            </If>
          </If>
          <MenuAction icon="external-link" label="在浏览器中打开" onPress={() => { close(); p.app.openExternal(url()); }} />
        </Scroll>
      )}
    </Popup>
    <If when={modal() === "delete" || modal() === "edit"}>
      <Confirm id={id("remove-note")} label={modal() === "edit" ? "删除并编辑" : "删除"}
        description={prompt()} cancel={closeModal} confirm={remove}><Text style={type()}>{prompt()}</Text></Confirm>
    </If>
    <If when={modal() === "report"}><ReportNote app={p.app} note={p.note} close={closeModal} /></If>
    <If when={modal() === "embed"}><EmbedNote app={p.app} note={p.note} close={closeModal} copy={copy} /></If>
    </View>
  );
}

function RenoteHeader(p: { app: AppModel; note: Note; guest?: boolean }) {
  const prefix = ControlPrefix();
  const user = () => p.note.user;
  const profile = () => p.app.openPage("/@" + encodeURIComponent(user().username));
  const report = signal(false);
  const busy = signal(false);
  const mine = () => p.app.account()?.id === p.note.userId;
  const canUndo = () => mine() || p.app.account()?.isAdmin || p.app.account()?.isModerator;
  const id = (name: string) => prefix() + name + "-" + p.note.id;
  async function undo() {
    const account = p.app.account();
    if (!account || !canUndo() || busy()) return;
    const noteId = p.note.id;
    busy.set(true);
    try {
      await p.app.postActions().remove(noteId);
      if (account.id === p.app.account()?.id) p.app.removeNote(noteId);
    } catch (cause) {
      if (account.id === p.app.account()?.id) p.app.inform(cause instanceof CampError ? cause.message : "操作失败，请重试。");
    } finally { busy.set(false); }
  }
  return (
    <View style={[row, { marginBottom: 12, gap: 6 }]}>
      <View role="button" onPress={profile} style={{ cursor: "pointer" }}><Avatar user={user()} size={28} /></View>
      <Icon name="repeat" color={colors().renote} size={16} />
      <View role="button" onPress={profile} style={{ flexShrink: 1, minWidth: 0, cursor: "pointer" }}>
        <RichText plain lines={1} bold text={user().name || user().username} size={13}
          author={user()} emojis={user().emojis} origin={p.app.origin()} open={p.app.openPage} />
      </View>
      <Text style={type(13, colors().renote)}>转发了</Text>
      <View style={{ flex: 1 }} />
      <Popup trigger={toggle =>
        <View testID={id("renote-menu")} role="button" accessibilityLabel="转帖详情" disabled={busy()}
          style={[row, { gap: 4, cursor: "pointer", height: 28 }]} focusVisibleStyle={focus()}
          onPress={() => p.guest ? p.app.login() : toggle()}>
          <Icon name="dots" size={14} color={colors().renote} />
          <Text style={type(12, colors().renote)}>{relativeTime(p.note.createdAt)}</Text>
        </View>}>
        {close => (
          <View>
            <MenuAction icon="info-circle" label="转帖详情" testID={id("renote-detail")}
              onPress={() => { close(); p.app.showDetail(p.note.id); }} />
            <If when={p.note.channelId && p.app.browsePath() !== "/channels/" + p.note.channelId}>
              <MenuAction icon="device-tv" label="查看转帖所属频道" testID={id("renote-channel")}
                onPress={() => { close(); p.app.openPage("/channels/" + p.note.channelId); }} />
            </If>
            <MenuAction icon="link" label="复制转帖链接" testID={id("renote-copy")}
              onPress={() => { close(); copyText(p.app, p.app.origin() + "/notes/" + p.note.id); }} />
            <If when={!mine()}>
              <MenuAction icon="alert-circle" label="举报转帖" testID={id("renote-report")}
                onPress={() => { close(); report.set(true); }} />
            </If>
            <If when={canUndo()}>
              <MenuAction icon="trash" danger label="取消转发" testID={id("unrenote")}
                onPress={() => { close(); void undo(); }} />
            </If>
          </View>
        )}
      </Popup>
      <If when={p.note.visibility !== "public"}>
        <Icon name={visibility[p.note.visibility].icon} size={13} color={colors().renote} />
      </If>
      <If when={p.note.channel}><Icon name="device-tv" size={13} color={colors().renote} /></If>
      <If when={report()}><ReportNote app={p.app} note={p.note} close={() => report.set(false)} /></If>
    </View>
  );
}

function renoteSummary(note: Note) {
  if (note.deletedAt) return "已删除的帖子";
  if (note.isHidden) return "这条帖子不可见";
  let text = note.cw ?? (note.channel?.isSensitive ? "内容预警" : note.text || "");
  if (note.files?.length) text += " (" + note.files.length + " 个文件)";
  if (note.poll) text += " (投票)";
  if (note.replyId) text += "\n\nRE: " + (note.reply ? renoteSummary(note.reply) : "...");
  if (note.renoteId) text += "\n\nRN: " + (note.renote ? renoteSummary(note.renote) : "...");
  return text.trim() || "内容预警";
}

function Actions(p: CollectionActions & { app: AppModel; note: Note; compact: boolean; guest?: boolean; detail?: boolean }) {
  const prefix = ControlPrefix();
  const glyph = () => p.compact ? 17 : 19.8;
  const renotable = () => p.note.visibility === "public" || p.note.visibility === "home" ||
    (p.note.visibility === "followers" && p.note.userId === p.app.account()?.id);
  return (
    <View style={[row, { gap: p.compact ? 12 : 27, opacity: p.detail ? 1 : 0.8, marginTop: 4 }]}>
      <Tool icon="arrow-back-up" label="回复" testID={prefix() + "reply-" + p.note.id} color={colors().navText}
        size={28} style={{ minWidth: p.compact ? 32 : 36 }} glyph={glyph()} count={p.note.repliesCount}
        onPress={() => p.guest ? p.app.login() : p.app.showComposer(p.note)} />
      <Popup placement="top" width={174} trigger={toggle =>
        <Tool icon={renotable() ? "repeat" : "ban"} label="转发" testID={prefix() + "renote-" + p.note.id} color={colors().navText}
          size={28} style={{ minWidth: p.compact ? 32 : 36 }} glyph={glyph()} count={p.note.renoteCount} disabled={!renotable()}
          onPress={() => p.guest ? p.app.login() : toggle()} />}>
        {close => (
          <View>
            <MenuAction icon="repeat" label="转发" testID={prefix() + "renote-send-" + p.note.id}
              onPress={() => { close(); p.app.renote(p.note); }} />
            <MenuAction icon="quote" label="引用" testID={prefix() + "quote-" + p.note.id}
              onPress={() => { close(); p.app.showQuote(p.note); }} />
          </View>
        )}
      </Popup>
      <ReactAction app={p.app} note={p.note} size={glyph()} compact={p.compact} guest={p.guest} />
      <NoteMenu app={p.app} onUnfavorite={p.onUnfavorite} unclip={p.unclip} removeFromAntenna={p.removeFromAntenna} note={p.note} size={glyph()} />
    </View>
  );
}

export function noteWordMuted(app: AppModel, note: Note) {
  const account = app.account();
  return !!account?.mutedWords?.length && (isWordMuted(note, account) ||
    !!note.reply && isWordMuted(note.reply, account) || !!note.renote && isWordMuted(note.renote, account));
}

export function NoteCard(p: CollectionActions & { app: AppModel; note: Note; guest?: boolean; detail?: boolean; compact?: boolean; hideReplyTo?: boolean; timeline?: boolean }) {
  const prefix = ControlPrefix();
  const note = () => display(p.note);
  const user = () => note().user;
  const width = () => p.guest ? 430 : p.compact ? 420 : Math.min(800, contentWidth() - 48);
  const compact = () => width() <= 500;
  const size = () => compact() ? 12.6 : width() <= 580 ? 13.3 : 14.7;
  const avatar = () => width() <= 450 ? 46 : width() <= 580 ? 50 : 58;
  const indent = () => width() <= 480 ? 16 : compact() ? 22 : width() <= 580 ? 26 : 32;
  const top = () => width() <= 480 ? 14 : compact() ? 20 : width() <= 580 ? 24 : 28;
  const open = () => p.guest ? p.app.openExternal(p.app.origin() + "/notes/" + note().id) : p.app.showDetail(note().id);
  const profile = () => p.app.openPage("/@" + encodeURIComponent(user().username));
  const revealed = signal("");
  const sensitive = computed(() => p.timeline && !p.app.ui().timelineFilter.withSensitive && note().files?.some(file => file.isSensitive));
  const muted = computed(() => !p.detail && revealed() !== p.note.id && (noteWordMuted(p.app, note()) || sensitive()));
  const muteSuffix = () => sensitive() ? " 敏感文件的帖子" : " 说了些什么，但被屏蔽词过滤了";
  const renoted = () => p.note.id !== note().id || !!(p.note.renoteId && !p.note.text && !p.note.poll && !p.note.cw && !p.note.files?.length);
  const shown = signal("");
  const collapsed = () => renoted() && !!p.note.renote && !p.detail && shown() !== p.note.id &&
    (p.note.userId === p.app.account()?.id || note().userId === p.app.account()?.id || !!note().myReaction);
  return (
    <If when={!muted()} else={
      <View role="button" testID={prefix() + "muted-note-" + p.note.id} onPress={() => revealed.set(p.note.id)}
        accessibilityLabel={(sensitive() ? "含 " : "") + (user().name || user().username) + muteSuffix()}
        style={[row, { padding: 8, justifyContent: "center", opacity: 0.7, backgroundColor: colors().panel, cursor: "pointer" }]}
        focusVisibleStyle={focus()}>
        <If when={sensitive()}><Text style={type(12)}>含 </Text></If>
        <View role="button" onPress={profile} style={{ flexShrink: 1, cursor: "pointer" }}>
          <RichText plain lines={1} size={12} author={user()} text={user().name || user().username}
            emojis={user().emojis} origin={p.app.origin()} open={p.app.openPage} />
        </View>
        <Text style={type(12)}>{muteSuffix()}</Text>
      </View>
    }>
    <View testID={prefix() + "note-" + p.note.id} onPress={p.detail ? undefined : open} selectable
      style={{ paddingTop: renoted() ? 16 : top(), paddingBottom: Math.max(8, top() - (compact() ? 6 : 10)), paddingHorizontal: indent(),
        backgroundColor: colors().panel, cursor: p.detail ? "default" : "pointer" }}>
      <If when={note().channel || p.note.channel}>
        <View style={{ position: "absolute", top: 8, bottom: 8, left: 8, width: 5, borderRadius: 4,
          backgroundColor: (note().channel ?? p.note.channel)!.color, pointerEvents: "none" }} />
      </If>
      <If when={!p.hideReplyTo && !collapsed() && note().replyId}>
        <View style={{ marginBottom: 14 }}>
          <If when={note().reply} else={<Text style={type(13, colors().navText)}>已删除的帖子</Text>}>
            <Quote app={p.app} note={note().reply!} guest={p.guest} parent />
          </If>
        </View>
      </If>
      <If when={renoted()}><RenoteHeader app={p.app} note={p.note} guest={p.guest} /></If>
      <If when={renoted() && !p.note.renote}><Text style={type(13, colors().navText)}>已删除的帖子</Text></If>
      <If when={collapsed()}>
        <View style={[row, { gap: 8 }]}>
          <View role="button" onPress={profile}><Avatar user={user()} size={28} /></View>
          <View role="button" testID={prefix() + "renote-expand-" + p.note.id} onPress={() => shown.set(p.note.id)}
            style={{ opacity: 0.7, flex: 1, minWidth: 0, cursor: "pointer" }} focusVisibleStyle={focus()}>
            <RichText plain text={renoteSummary(note())} author={user()} viewer={p.app.account()?.username} emojis={note().emojis}
              lines={1} size={size() * 0.9} origin={p.app.origin()} open={p.app.openPage} />
          </View>
        </View>
      </If>
      <If when={!collapsed() && (!renoted() || p.note.renote)}>
      <View style={{ flexDirection: "row", gap: width() <= 450 ? 10 : 14 }}>
        <View testID={prefix() + "profile-" + p.note.id} onPress={profile} role="button" accessibilityLabel={"@" + user().username}
          style={{ cursor: "pointer", alignSelf: "flex-start" }} focusVisibleStyle={focus()}>
          <Avatar size={avatar()} user={user()} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={[row, { height: Math.round(size() * 1.35), gap: size() * 0.5 }]}>
            <View style={{ flexShrink: 1, minWidth: 0 }} onPress={profile}>
              <RichText plain author={user()} text={user().name || user().username} emojis={user().emojis} size={size()}
                bold lines={1} origin={p.app.origin()} open={p.app.openPage} />
            </View>
            <Text style={[type(size()), { flexShrink: 1, numberOfLines: 1 }]}>{"@" + user().username}</Text>
            <If when={user().isBot}><Icon name="robot" size={size()} /></If>
            <If when={user().isLocked}><Icon name="lock" size={size()} /></If>
            <View style={{ flex: 1 }} />
            <Text tooltip={<Tip text={absoluteTime(note().createdAt)} />}
              style={type(size() * 0.9)}>{relativeTime(note().createdAt)}</Text>
            <If when={note().visibility !== "public"}>
              <Icon name={visibility[note().visibility].icon} size={size()} />
            </If>
          </View>
          <Body app={p.app} note={note()} size={size()} compact={compact()} guest={p.guest} detail={p.detail} />
          <If when={note().channel && p.app.browsePath() !== "/channels/" + note().channel!.id}>
            <View role="button" testID={prefix() + "note-channel-" + p.note.id}
              onPress={() => p.app.openPage("/channels/" + encodeURIComponent(note().channel!.id))}
              style={[row, { gap: 5, alignSelf: "flex-start", cursor: "pointer", marginVertical: 3 }]} focusVisibleStyle={focus()}>
              <Icon name="device-tv" size={14} color={colors().accent} />
              <Text style={[type(13, colors().accent), { numberOfLines: 1, flexShrink: 1 }]}>{note().channel!.name}</Text>
            </View>
          </If>
          <If when={p.detail}>
            <View style={[row, { marginTop: 12, opacity: 0.7, gap: 5 }]}>
              <Text style={[type(12), { flexShrink: 1, numberOfLines: 1 }]}>{absoluteTime(note().createdAt)}</Text>
              <View style={{ width: 1, height: 13, marginHorizontal: 2, backgroundColor: colors().divider }} />
              <Icon name={visibility[note().visibility].icon} size={13} />
              <Text style={type(12)}>{visibility[note().visibility].label}</Text>
            </View>
          </If>
          <If when={note().reactionAcceptance !== "likeOnly" && Object.keys(note().reactions).length}>
            <Reactions app={p.app} note={note()} guest={p.guest} detail={p.detail} />
          </If>
          <If when={!note().isHidden && !note().deletedAt}>
            <Actions app={p.app} onUnfavorite={p.onUnfavorite} unclip={p.unclip} removeFromAntenna={p.removeFromAntenna}
              note={note()} compact={compact()} guest={p.guest} detail={p.detail} />
          </If>
        </View>
      </View>
      </If>
    </View>
    </If>
  );
}
