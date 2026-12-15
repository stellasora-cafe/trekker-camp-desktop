// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, colorScheme, createMotion, effect, keymap, network, platform, Scroll, signal, Text, untracked, View, windowSize, type InputRef, type ViewRef } from "nsh";
import { reduceMotion, blurEffect } from "../ui/preferences";
import { Input } from "nsh/base";
import { postText } from "../app/composer";
import { insertEmojiAt } from "../app/emojiPalette";
import type { AppModel } from "../app/model";
import type { User, Visibility } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Ellipsis } from "../ui/Feedback";
import { Icon, MenuAction, RemoteImage, Tip, Tool } from "../ui/control";
import { Confirm } from "../ui/Confirm";
import { absoluteTime } from "../ui/time";
import { Acceptance, acceptanceLabel, DraftList, Schedule } from "./ComposerDrafts";
import { DecorationPicker, DrivePicker, MentionPicker, PasteTablePrompt, TableEditor } from "./ComposerDialogs";
import { PollEditor } from "./ComposerPoll";
import { spreadsheet, tableAt, tableSource, type Selection, type Table } from "./ComposerText";
import { Popup } from "../ui/Popup";
import { RichText } from "../ui/RichText";
import { accent, center, colors, fade, fill, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { Quote, visibility } from "./NoteCard";
import { EmojiPopup } from "./EmojiPicker";
import { ComposerTour } from "./ComposerTour";

function pastedNote(text: string, origin: string) {
  if (!text.startsWith(origin + "/notes/") || /\s/.test(text)) return;
  const url = URL.parse(text);
  if (url?.origin !== origin) return;
  return /^\/notes\/([a-zA-Z0-9_-]+)\/?$/.exec(url.pathname)?.[1];
}

function VisibilityMenu(p: { app: AppModel; locked: boolean; onVisible(visible: boolean): void; anchor(node: ViewRef): void }) {
  const app = p.app;
  const options: Visibility[] = ["public", "home", "followers", "specified"];
  const current = () => app.draft().visibility;
  const original = () => (app.draft().reply ?? app.draft().quote)?.visibility;
  const blocked = (value: Visibility) => (
    (value === "public" && app.account()?.policies?.canPublicNote === false)
    || (original() !== undefined && options.indexOf(value) < options.indexOf(original()!))
  );
  return (
    <Popup width={310} onVisible={p.onVisible} trigger={toggle => (
      <View style={[row, fade(), { height: 34, gap: 6, borderRadius: 6, cursor: "pointer", paddingHorizontal: 8 }]}
        ref={p.anchor} role="button" accessibilityLabel="可见性" onPress={toggle} testID="post-visibility" disabled={p.locked}
        hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
        <Icon name={visibility[current()].icon} size={16} />
        <Text style={type(12.6)}>{visibility[current()].label}</Text>
      </View>
    )}>
      {close => (
        <Each of={options} key={v => v}>
          {v => (
            <MenuAction icon={visibility[v()].icon} testID={"visibility-" + v()} label={visibility[v()].label}
              hint={visibility[v()].hint} active={current() === v()} disabled={blocked(v())}
              onPress={() => { app.setVisibility(v()); close(); }} />
          )}
        </Each>
      )}
    </Popup>
  );
}

function Uploads(p: { app: AppModel; locked: boolean }) {
  const app = p.app;
  return (
    <View>
      <If when={app.draft().files.length > 0}>
        <View style={[row, { flexWrap: "wrap", gap: 8, padding: 16 }]}>
          <Each of={app.draft().files} key={file => file.id}>
            {file => (
              <View>
                <RemoteImage url={file().thumbnailUrl || file().url} alt={file().name} style={{ width: 84, height: 72, borderRadius: 6 }} />
                <Tool label={"移除图片 " + file().name} icon="x" glyph={15} size={24} testID={"remove-" + file().id} disabled={p.locked}
                  style={{ position: "absolute", right: 4, top: 4, backgroundColor: colors().panel }} onPress={() => app.removeFile(file().id)} />
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={app.uploading()}>
        <View accessibilityLiveRegion="polite" style={[row, { marginHorizontal: 20, gap: 10 }]}>
          <Icon name="loader-2" spin color={colors().accent} />
          <Text style={[type(13), { flex: 1 }]}>正在上传图片…</Text>
          <Tool label="取消上传" icon="x" testID="post-cancel-upload" onPress={app.cancelUpload} />
        </View>
      </If>
    </View>
  );
}

export function Composer(p: { app: AppModel; fixed?: boolean; detailReply?: boolean }) {
  const app = p.app;
  const focused = signal(false);
  if (p.fixed && !p.detailReply) {
    // A modal reply may finish sending as the list header remounts.
    let activated = false;
    effect(() => {
      if (activated || app.sending() || app.uploading() || app.page() === "compose") return;
      activated = true;
      untracked(app.activateInlinePost);
    });
  }
  const draft = app.draft;
  const preview = signal(false);
  const composing = signal(false);
  const anchors: ViewRef[] = [];
  const showContent = signal(false);
  const closeTip = () => app.setUi({ postFormTipClosed: true });
  const authors = () => [app.account()!, ...app.accounts().filter(user => user.id !== app.account()?.id)];
  const height = signal(0);
  const resize = signal(0);
  const editorHeight = () => Math.max(106, Math.min(resize() || height(), Math.max(500, windowSize().height * 0.6)));
  const prompts = ["最近怎么样？", "有什么新鲜事吗？", "在想些什么呢？", "想说些什么？", "写些什么吧", "期待您的发文…"];
  const placeholder = prompts[Math.floor(Math.random() * prompts.length)];
  const dialog = signal<"tour" | "table" | "paste" | "quote" | "mention" | "recipient" | "drive" | "mfm" | "drafts" | "scheduled" | "acceptance" | "schedule" | "reset" | null>(null);
  const recipients = signal<User[]>([]);
  const ids = () => draft().visibleUserIds ?? [];
  let lastRecipients = "";
  effect(() => {
    const visible = draft().visibility === "specified" ? ids() : [];
    const key = visible.join(",");
    if (key === lastRecipients) return;
    lastRecipients = key;
    const users = untracked(recipients).filter(it => visible.includes(it.id));
    const missing = visible.filter(id => !users.some(it => it.id === id));
    recipients.set(users);
    if (missing.length) void app.postActions().usersById(missing).then(found => {
      if (lastRecipients === key) recipients.set([...users, ...found]);
    }).catch(() => {});
  });
  cleanup(() => { lastRecipients = ""; });
  const autosaveText = {
    idle: "", pending: "有未保存的修改", saving: "正在保存到服务器草稿…", saved: "已自动保存到服务器草稿",
    full: "服务器草稿已满，仅保存在本地", error: "自动保存失败，已保存在本地",
  };
  const warn = () => app.draftSaveState() === "full" || app.draftSaveState() === "error";
  const closing = signal(false);
  const sent = signal(false);
  const menuOpen = signal(false);
  const inlineError = signal("");
  const tags = signal(!!draft().hashtags);
  let hiddenTags = "";
  let hiddenWarning = "";
  const marked = signal(0);
  const locked = () => closing() || app.sending() || app.verifyPost();
  const remaining = () => app.site().maxNoteTextLength - postText(draft()).length - marked();
  const channel = () => draft().channel?.name || draft().reply?.channel?.name || (draft().reply?.channelId ? "频道" : "");
  const sendLabel = () => draft().scheduledAt != null ? "定时" : draft().quote ? "引用" : draft().reply ? "回复" : "发帖";
  const backdrop = createMotion({ enter: { duration: 200, keyframes: { opacity: [0, 1] } } });
  const sheetMotion = createMotion({ enter: { duration: 200, keyframes: { opacity: [0, 1], scale: [0.9, 1] } } });
  let editor: InputRef | undefined;
  let first: ViewRef | undefined;
  let last: ViewRef | undefined;
  const edge = signal<"first" | "last" | null>(null);
  // Keep native Tab order inside the editor and leave the window controls clickable.
  effect(() => {
    if (p.fixed || dialog() || menuOpen()) return;
    if (edge() === "first") return keymap.bind("shift+tab", () => (locked() ? editor : last)?.focus(), { forFocus: true });
    if (edge() === "last") return keymap.bind("tab", () => first?.focus(), { forFocus: true });
  });
  let selection: Selection | undefined;
  let table: Table = { rows: [] };
  let clipboard = "";
  let ended = false;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  const composition = (e: { composing: boolean }) => {
    if (composing() === e.composing) return;
    composing.set(e.composing);
    clearTimeout(endTimer);
    ended = !e.composing;
    if (ended) endTimer = setTimeout(() => { ended = false; }, 0);
  };
  cleanup(() => clearTimeout(endTimer));
  const animateOut = async (posted: boolean) => {
    if (p.fixed) {
      restored();
      return;
    }
    sent.set(posted);
    closing.set(true);
    if (reduceMotion()) return;
    const duration = posted ? 300 : 200;
    await Promise.all([
      backdrop.play({ duration, keyframes: { opacity: [1, 0] } }),
      sheetMotion.play(posted ? { duration, easing: [0.5, -0.5, 1, 0.5], keyframes: { opacity: [1, 0], translateY: [0, -300] } }
        : { duration, keyframes: { opacity: [1, 0], scale: [1, 0.9] } }),
    ]);
  };
  const closePanel = () => { dialog.set(null); editor?.focus(); };
  const restored = () => {
    tags.set(!!draft().hashtags);
    hiddenTags = hiddenWarning = "";
    selection = undefined;
    resize.set(0);
    inlineError.set("");
  };
  const close = async () => {
    if (closing() || app.sending() || composing() || ended || menuOpen()) return;
    if (dialog() === "tour") closeTip();
    if (dialog() === "quote") return finishPaste(false);
    if (dialog()) return closePanel();
    if (p.fixed) return;
    if (app.uploading()) app.cancelUpload();
    await animateOut(false);
    if (app.page() === "compose") app.back();
  };
  const send = () => {
    if (!closing() && !composing() && !ended && !dialog() && !menuOpen() && app.canSend()) app.send(() => animateOut(true));
  };
  effect(() => {
    if (app.verifyPost() && network().online) untracked(send);
  });
  const insert = (text: string, replace = selection, caret?: number) => {
    if (locked()) return;
    editor?.focus();
    if (replace) editor?.setSelection(replace.start, replace.end);
    editor?.insertText(text);
    if (caret != null) editor?.setSelection(caret);
  };
  let pendingQuote: { id: string; link: string; range: Selection; request?: AbortController } | undefined;
  cleanup(() => { pendingQuote?.request?.abort(); pendingQuote = undefined; });
  function finishPaste(attached: boolean) {
    const pending = pendingQuote;
    if (!pending) return;
    pendingQuote = undefined;
    pending.request?.abort();
    closePanel();
    selection = pending.range;
    if (attached) editor?.setSelection(selection.start, selection.end);
    else insert(pending.link, pending.range);
  }
  async function attachQuote() {
    const pending = pendingQuote;
    if (!pending || pending.request) return;
    const request = pending.request = new AbortController();
    const attached = await app.pasteQuote(pending.id, request.signal);
    if (pending === pendingQuote && !request.signal.aborted) finishPaste(attached);
  }
  function pasteText(text: string) {
    if (!text || dialog()) return;
    if (spreadsheet(text)) { clipboard = text; dialog.set("paste"); return; }
    const d = draft();
    const id = !d.quote && !d.quoteId && pastedNote(text, app.origin());
    if (!id) { editor?.insertText(text); return; }
    pendingQuote = { id, link: text, range: selection ?? { start: d.text.length, end: d.text.length } };
    dialog.set("quote");
  }
  const openTable = () => {
    table = tableAt(draft().text, selection?.start ?? draft().text.length) ?? { rows: [["", ""], ["", ""]] };
    dialog.set("table");
  };
  let emojiCursor: Selection | undefined;
  let insertedEmoji = false;
  const emojiVisible = (open: boolean) => {
    menuOpen.set(open);
    if (open) {
      insertedEmoji = false;
      emojiCursor = selection ?? { start: draft().text.length, end: draft().text.length };
    } else if (emojiCursor) {
      const { start, end } = emojiCursor;
      selection = emojiCursor;
      emojiCursor = undefined;
      if (!insertedEmoji) { last?.focus(); return; }
      editor?.focus();
      editor?.setSelection(start, end);
    }
  };
  const insertEmoji = (code: string) => {
    if (locked() || !emojiCursor) return;
    const updated = insertEmojiAt(draft().text, emojiCursor, code);
    insertedEmoji = true;
    app.setText(updated.text);
    emojiCursor = updated.selection;
  };
  const decorate = (tag: string) => {
    const { text } = draft();
    const range = selection ?? { start: text.length, end: text.length };
    closePanel();
    insert("$[" + tag + " " + text.slice(range.start, range.end) + "]", range, range.start + tag.length + 3);
  };
  const toggleWarning = () => {
    const current = draft().cw;
    if (current != null) hiddenWarning = current;
    app.setCw(current == null ? hiddenWarning : null);
  };
  const toggleTags = () => {
    if (tags()) hiddenTags = draft().hashtags ?? "";
    tags.update(value => !value);
    app.setHashtags(tags() ? hiddenTags : "");
  };
  const shortcut = platform.os === "macos" ? "⌘ + Enter" : "Ctrl + Enter";
  // Align the native editor's first MiSans baseline with MkPostForm.
  // Keep total vertical padding constant so composing and resizing stay stable.
  const editorTop = platform.os === "windows" ? 19 : platform.os === "linux" ? 16 : 15;
  const footer = () => windowSize().width < 530 ? 8 : 16;
  const toolWidth = () => {
    const available = Math.min(windowSize().width * 0.95, 520) - footer() * 2 - 42;
    return available / Math.max(1, Math.floor(available / (windowSize().width < 365 ? 38 : 42)));
  };
  const toolStyle = () => ({ width: toolWidth(), minWidth: 0, borderRadius: 6 });
  effect(() => {
    if (p.fixed && !focused()) return;
    return keymap.bind("mod+enter", send, { when: "always" });
  });
  effect(() => {
    if (p.fixed && !dialog()) return;
    return keymap.bind("escape", () => void close(), { when: "always" });
  });
  return (
    <View style={p.fixed ? { paddingBottom: 16 } : [fill, { alignItems: "center", paddingVertical: 32 }]}
      onFocusIn={() => focused.set(true)} onFocusOut={() => focused.set(false)}>
      <If when={!p.fixed}>
        <View style={[fill, backdrop.style, { backgroundColor: colors().modal, backdropFilter: blurEffect(4) }]}
          focusable={false} onPress={close} />
      </If>
      <View role={p.fixed ? undefined : "dialog"} testID={p.fixed ? "post-fixed" : "post-dialog"} accessibilityLabel={draft().reply ? "回复" : draft().quote ? "引用" : "发帖"}
        style={[p.fixed ? { width: "100%", borderRadius: 12, backgroundColor: colors().panel } : sheet(),
          p.fixed ? {} : sheetMotion.style, { width: p.fixed ? "100%" : 520, maxWidth: p.fixed ? "100%" : "95%", maxHeight: windowSize().height - 64, overflow: "hidden",
        pointerEvents: closing() || dialog() ? "none" : "auto" }]}>
        <View style={[row, { height: 58, paddingHorizontal: 12, gap: 6 }]}>
          <If when={!p.fixed}>
          <View onFocusIn={() => edge.set("first")} onFocusOut={() => edge.set(null)}>
            <Tool buttonRef={ref => { first = ref; }} label="关闭发帖窗口" icon="x" testID="post-close"
              size={34} disabled={app.sending()} onPress={close} />
          </View>
          </If>
          <Popup onVisible={menuOpen.set} trigger={toggle =>
            <View ref={node => { anchors[2] = node; }} role="button" accessibilityLabel="账户" tooltip={<Tip text="账户" />}
              testID="post-account" disabled={locked() || app.uploading()}
              onPress={toggle} style={{ cursor: "pointer", borderRadius: 14 }} focusVisibleStyle={focus()}>
              <View testID={"post-author-" + app.postAccount().id}><Avatar size={28} user={app.postAccount()} /></View>
            </View>}>
            {dismiss => <View>
              <MenuAction icon="cloud-download" label="草稿列表" testID="post-drafts"
                onPress={() => { dismiss(); dialog.set("drafts"); }} />
              <MenuAction icon="clock-down" label="定时发布列表" testID="post-scheduled"
                onPress={() => { dismiss(); dialog.set("scheduled"); }} />
              <View style={{ height: 1, backgroundColor: colors().divider, marginVertical: 5 }} />
              <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: Math.min(280, windowSize().height * 0.45) }}>
                <Each of={authors()} key={user => user.id}>{user => {
                  const current = () => user().id === app.postAccount().id;
                  return <View role="radio" accessibilityLabel={"@" + user().username} accessibilityState={{ checked: current() }}
                    testID={"post-account-" + user().id} onPress={() => { const id = user().id; dismiss(); app.setPostAccount(id); }}
                    focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().tinted }}
                    style={[row, fade(), { gap: 10, paddingHorizontal: 12, paddingVertical: 7, minHeight: 40, cursor: "pointer", borderRadius: 6 }]}>
                    <Avatar size={24} user={user()} />
                    <View style={{ flex: 1 }}>
                      <RichText text={user().name || user().username} plain lines={1} origin={app.origin()} open={app.openPage}
                        color={current() ? colors().accent : colors().fg} />
                    </View>
                    <If when={current()}><Icon name="check" size={15} color={colors().accent} /></If>
                  </View>;
                }}</Each>
              </Scroll>
            </View>}
          </Popup>
          <View style={{ flex: 1 }} />
          <If when={channel()} else={<VisibilityMenu app={app} locked={locked()} onVisible={menuOpen.set} anchor={node => { anchors[3] = node; }} />}>
            <View ref={node => { anchors[3] = node; }} style={[row, { gap: 5, maxWidth: 160 }]} testID="post-channel">
              <Icon name="device-tv" size={16} />
              <Text style={[type(12.6), { flexShrink: 1, numberOfLines: 1 }]}>{channel()}</Text>
            </View>
          </If>
          <Popup onVisible={menuOpen.set} trigger={toggle => <Tool buttonRef={node => { anchors[4] = node; }}
            label="更多选项" icon="dots" size={34} testID="post-more" onPress={toggle} />}>
            {dismiss => (
              <View>
                <Text style={[type(12, colors().navText), { textAlign: "right", padding: 8 }]}>{postText(draft()).length + " / " + app.site().maxNoteTextLength}</Text>
                <MenuAction icon={draft().reactionAcceptance === "likeOnly" ? "heart" : "icons"} label="接受表情回应"
                  hint={acceptanceLabel(draft().reactionAcceptance)} testID="post-acceptance" disabled={locked()}
                  onPress={() => { dismiss(); dialog.set("acceptance"); }} />
                <MenuAction icon="cloud-upload" label="保存到草稿" testID="post-save-draft" disabled={locked() || app.uploading()}
                  onPress={() => { dismiss(); void app.saveDraft(); }} />
                <If when={(app.account()?.policies?.scheduledNoteLimit ?? 0) > 0}>
                  <MenuAction icon="calendar-time" label="定时发布..." testID="post-schedule" disabled={locked()}
                    onPress={() => { dismiss(); dialog.set("schedule"); }} />
                </If>
                <MenuAction icon="eye" testID="post-preview" label={preview() ? "隐藏预览" : "显示预览"} onPress={() => { preview.update(v => !v); dismiss(); }} />
                <MenuAction icon="writing-sign" testID="post-mfm" label="添加 MFM 装饰" disabled={locked()}
                  onPress={() => { dismiss(); dialog.set("mfm"); }} />
                <MenuAction icon="eye-off" label={draft().cw == null ? "添加内容提示" : "移除内容提示"}
                  onPress={() => { toggleWarning(); dismiss(); }} disabled={locked()} />
                <MenuAction icon="trash" testID="post-discard" label="重置" danger disabled={app.sending()}
                  onPress={() => { dismiss(); dialog.set("reset"); }} />
              </View>
            )}
          </Popup>
          <View ref={node => { anchors[5] = node; }} role="button" accessibilityLabel={sendLabel()} onPress={send} testID="post-send"
            disabled={!app.canSend() || composing() || closing()} tooltip={<Tip text={shortcut} />}
            style={[row, center, fade(), accent(), { minWidth: 90, paddingHorizontal: 12, height: 34, gap: 6,
              borderRadius: 6, cursor: "pointer" }]} hoverStyle={{ opacity: 0.9 }} focusVisibleStyle={focus()}
            activeStyle={{ scale: 0.96 }} disabledStyle={{ opacity: 0.65, cursor: "default" }}>
            <If when={!sent()}>
              <If when={app.sending()} else={<Text style={type(12.6, colors().onAccent, 700)}>{sendLabel()}</Text>}>
                <Ellipsis />
              </If>
            </If>
            <Icon name={sent() ? "check" : draft().scheduledAt != null ? "calendar-time" : draft().reply ? "arrow-back-up" : draft().quote ? "quote" : "send"}
              size={16} color={colors().onAccent} />
          </View>
        </View>
        <Scroll scrollbar={scrollbar()} style={{ flexShrink: 1 }} smoothWheel>
          <If when={draft().quoteId}>
            <View testID="post-quote-attached" style={[row, { gap: 6, marginHorizontal: 20, marginBottom: 8 }]}>
              <Icon name="quote" size={15} color={colors().accent} />
              <Text style={type(14, colors().accent)}>已引用</Text>
              <Tool icon="x" label="删除" testID="post-quote-remove" size={24} glyph={14} color={colors().accent}
                disabled={locked()} onPress={() => { app.removePastedQuote(); editor?.focus(); }} />
            </View>
          </If>
          <If when={draft().visibility === "specified"}>
            <View style={[row, { gap: 6, flexWrap: "wrap", marginHorizontal: 20, marginBottom: 10 }]}>
              <Text style={type(13)}>收件人</Text>
              <Each of={ids()} key={id => id}>{id => (
                <View style={[row, { gap: 2, borderRadius: 8, paddingLeft: 8, backgroundColor: colors().tinted }]}>
                  <Text style={type(13, colors().accent)}>{"@" + (recipients().find(it => it.id === id())?.username ?? id())}</Text>
                  <Tool icon="x" glyph={13} size={26} label="删除" testID={"recipient-remove-" + id()} disabled={locked()}
                    onPress={() => app.setVisibleUserIds(ids().filter(value => value !== id()))} />
                </View>
              )}</Each>
              <Tool icon="plus" size={28} glyph={16} label="添加其他魔王" testID="recipient-add" disabled={locked()}
                color={colors().onAccent} style={{ ...accent(), borderRadius: 8 }} onPress={() => dialog.set("recipient")} />
            </View>
          </If>
          <If when={(!p.fixed && draft().reply) || draft().quote}>
            <View style={{ marginHorizontal: 20, marginBottom: 10 }}><Quote app={app} note={(p.fixed ? draft().quote : draft().reply ?? draft().quote)!} /></View>
          </If>
          <If when={!app.ui().postFormTipClosed}>
            <View style={{ marginHorizontal: 20, borderRadius: 12, backgroundColor: colors().infoBg, paddingHorizontal: 14 }}>
              <View style={[row, { gap: 6, height: 49 }]}>
                <Icon name="info-circle" size={16} color={colors().info} />
                <View style={{ flex: 1, cursor: "pointer" }} role="button" focusVisibleStyle={focus()}
                  accessibilityLabel="显示窗口说明" testID="post-tour" onPress={() => dialog.set("tour")}>
                  <Text style={type(12, colors().accent, 700)}>显示窗口说明</Text>
                </View>
                <Tool icon="x" size={28} glyph={15} label="关闭说明" testID="post-tour-close" color={colors().info} onPress={closeTip} />
              </View>
            </View>
          </If>
          <If when={draft().scheduledAt != null}>
            <View style={[row, { marginHorizontal: 20, gap: 8, padding: 10, backgroundColor: colors().infoBg, borderRadius: 10 }]}>
              <Icon name="calendar-time" color={colors().info} />
              <Text style={[type(13, colors().info), { flex: 1 }]}>{"预定在 " + absoluteTime(draft().scheduledAt!) + " 发出"}</Text>
              <Tool icon="x" size={28} label="取消定时" testID="post-schedule-cancel" disabled={locked()} onPress={() => app.setSchedule(null)} />
            </View>
          </If>
          <If when={app.draftSaveState() !== "idle"}>
            <View accessibilityLiveRegion="polite" testID="post-autosave" style={[row, { paddingHorizontal: 20, gap: 8, paddingVertical: 6 }]}>
              <Icon name={warn() ? "cloud-off" : app.draftSaveState() === "saved" ? "cloud-check" : "cloud-upload"} size={14} />
              <Text style={[type(12, warn() ? colors().warning : colors().navText), { flex: 1 }]}>{autosaveText[app.draftSaveState()]}</Text>
              <If when={app.draftSaveState() === "full"}>
                <View role="button" accessibilityLabel="管理草稿" onPress={() => dialog.set("drafts")} style={{ cursor: "pointer" }}>
                  <Text style={type(12, colors().accent)}>管理草稿</Text>
                </View>
              </If>
            </View>
          </If>
          <If when={draft().cw != null}>
            <Input placeholder="内容提示" accessibilityLabel="内容提示" testID="post-cw-text" value={draft().cw ?? ""}
              readonly={locked()} onChange={e => app.setCw(e.value)} onCompositionChange={composition}
              style={{ ...type(), marginHorizontal: 20, height: 46, paddingHorizontal: 4,
                caretColor: colors().accent, borderBottomWidth: 1, borderBottomColor: colors().divider }} />
            <If when={(draft().cw?.length ?? 0) > 80}>
              <Text style={[type(12, (draft().cw?.length ?? 0) > 100 ? colors().error : colors().navText), { alignSelf: "flex-end", marginRight: 20 }]}>
                {100 - (draft().cw?.length ?? 0)}
              </Text>
            </If>
          </If>
          <View>
          <Input ref={node => { editor = node; anchors[0] = node; }} multiline testID="post-text" accessibilityLabel="帖子正文"
            accessibilityHint={"按 Enter 换行，" + shortcut + " 发送"} autoFocus={!p.fixed && !locked()} readonly={locked()}
            placeholder={draft().quote ? "引用该贴…" : draft().reply ? "回复该帖…" : channel() ? "发布到频道…" : placeholder}
            value={draft().text} submitBehavior="newline" onChange={e => app.setText(e.value)}
            onCompositionChange={e => { composition(e); marked.set(e.text.length); }}
            onSelectionChange={e => { if (!dialog() && !menuOpen()) selection = e; }}
            pasteBehavior="report" pasteMaxSize={30 * 1024 * 1024}
            onPaste={e => {
              if (locked()) return;
              inlineError.set("");
              if (e.tooLarge.length) { inlineError.set("单张图片不得超过 30 MiB"); return; }
              if (e.files.length) { app.attachFiles(e.files); return; }
              pasteText(e.text);
            }}
            onContentSizeChange={e => height.set(e.size.height)}
            style={{ ...type(15.4), lineHeight: 20, marginHorizontal: 20, paddingTop: editorTop, paddingBottom: 23 - editorTop, paddingHorizontal: 4,
              height: editorHeight(), textAlignVertical: "top", caretColor: colors().accent,
              placeholderColor: colorScheme() === "dark" ? "#a8a8a8" : "#757575", backgroundColor: "transparent" }} />
          <View testID="post-resize" focusable={false} accessibilityLabel="拖动调整正文高度"
            onPanEnd={e => { if (!e.cancelled) resize.set(Math.max(106, Math.min(editorHeight() + e.translation.y, Math.max(500, windowSize().height * 0.6)))); }}
            onPress={() => resize.set(0)} style={{ position: "absolute", right: 0, bottom: 0, width: 16, height: 16, cursor: "ns-resize" }}>
            <View style={{ position: "absolute", right: 1, bottom: 4, height: 1, width: 9, rotate: "-45deg", opacity: 0.55, backgroundColor: colors().navText }} />
            <View style={{ position: "absolute", right: 1, bottom: 2, height: 1, width: 5, rotate: "-45deg", opacity: 0.55, backgroundColor: colors().navText }} />
          </View>
          </View>
          <If when={remaining() < 100}>
            <Text style={[type(12, remaining() < 0 ? colors().error : colors().navText), { alignSelf: "flex-end", marginRight: 20 }]}>{remaining()}</Text>
          </If>
          <If when={inlineError()}>
            <Text style={[type(13, colors().warning), { marginHorizontal: 20 }]}>{inlineError()}</Text>
          </If>
          <If when={tags()}>
            <Input placeholder="话题标签" accessibilityLabel="话题标签" testID="post-hashtags" value={draft().hashtags ?? ""}
              readonly={locked()} onChange={e => app.setHashtags(e.value)} onCompositionChange={composition}
              style={{ ...type(), marginHorizontal: 20, height: 40, caretColor: colors().accent }} />
          </If>
          <Uploads app={app} locked={locked()} />
          <If when={draft().poll}><PollEditor app={app} locked={locked()} composition={composition} /></If>
          <If when={preview() && postText(draft())}>
            <View style={[row, { alignItems: "flex-start", gap: 10, padding: 14, marginHorizontal: 20, borderRadius: 8 }]}>
              <View testID={"post-preview-author-" + app.postAccount().id}><Avatar size={36} user={app.postAccount()} /></View>
              <View style={{ flex: 1, gap: 4 }}>
                <RichText plain bold text={app.postAccount().name || app.postAccount().username} origin={app.origin()} open={app.openPage} />
                <If when={draft().cw != null}>
                  <RichText text={draft().cw ?? ""} author={app.postAccount()} origin={app.origin()} open={app.openExternal} />
                  <View role="button" testID="post-preview-cw" onPress={() => showContent.update(v => !v)} style={{ cursor: "pointer" }}>
                    <Text style={type(12, colors().accent)}>{showContent() ? "隐藏" : "查看更多"}</Text>
                  </View>
                </If>
                <If when={draft().cw == null || showContent()}>
                  <RichText text={postText(draft()).trim()} files={draft().files} author={app.postAccount()} origin={app.origin()} open={app.openExternal} />
                </If>
              </View>
            </View>
          </If>
        </Scroll>
        <If when={!p.fixed && app.error()}>
          <Text testID="post-feedback" accessibilityLiveRegion="polite"
            style={[type(13, colors().warning), { marginHorizontal: 20, paddingVertical: 6, textAlign: "center" }]}>
            {app.error()}
          </Text>
        </If>
        <View ref={node => { anchors[1] = node; }} role="toolbar" accessibilityLabel="发帖工具栏" testID="post-toolbar"
          style={[row, { alignItems: "flex-start", paddingHorizontal: footer(), paddingBottom: footer() }]}>
          <View style={[row, { flex: 1, flexWrap: "wrap" }]}>
            <Tool icon={app.uploading() ? "x" : "photo-plus"} size={40} style={toolStyle()}
              label={app.uploading() ? "取消上传" : "添加图片"} testID="post-attach"
              disabled={locked() || (!app.uploading() && !network().online)}
              onPress={() => app.uploading() ? app.cancelUpload() : app.pickImages()} />
            <Tool icon="cloud-download" size={40} style={toolStyle()} label="从网盘选择图片" testID="post-drive"
              disabled={locked() || app.uploading() || !network().online} onPress={() => dialog.set("drive")} />
            <Tool icon="chart-arrows" size={40} style={toolStyle()} label="投票" testID="post-poll" disabled={locked()} active={!!draft().poll}
              onPress={() => app.setPoll(draft().poll ? undefined : { choices: ["", ""], multiple: false })} />
            <Tool icon="eye-off" size={40} style={toolStyle()} label="内容提示" testID="post-cw" disabled={locked()} active={draft().cw != null} onPress={toggleWarning} />
            <Tool icon="hash" size={40} style={toolStyle()} label="话题标签" testID="post-tags" disabled={locked()} active={tags()}
              onPress={toggleTags} />
            <Tool icon="at" size={40} style={toolStyle()} label="提及" testID="post-at" disabled={locked()} onPress={() => dialog.set("mention")} />
            <Popup placement="top" width={268} onVisible={menuOpen.set} trigger={toggle => <Tool icon="photo-down" size={40} style={toolStyle()}
              label="在正文中插入图片" testID="post-inline" disabled={locked()} onPress={toggle} />}>
              {dismiss => <Scroll scrollbar={scrollbar()} style={{ maxHeight: 234 }}>
                <Text style={[type(12, colors().navText), { padding: 8 }]}>{draft().files.length ? "选择要插入的附件" : "请先添加附件，再插入到正文中"}</Text>
                <Each of={draft().files} key={file => file.id}>
                  {(file, index) => <MenuAction label={index() + 1 + ". " + file().name} icon="photo" testID={"post-inline-" + file().id}
                    onPress={() => { dismiss(); insert("\n$[img " + (index() + 1) + "]\n"); }} />}
                </Each>
              </Scroll>}
            </Popup>
            <Tool icon="table" size={40} style={toolStyle()} label="插入表格" testID="post-table" disabled={locked()} onPress={openTable} />
          </View>
          <EmojiPopup app={app} composing select={insertEmoji} onVisible={emojiVisible}
            trigger={toggle => <View onFocusIn={() => edge.set("last")} onFocusOut={() => edge.set(null)}>
              <Tool buttonRef={ref => { last = ref; }} icon="mood-happy" size={40} style={{ width: 42, borderRadius: 6 }}
                testID="post-emoji" label="表情符号" disabled={locked()} onPress={toggle} />
            </View>} />
        </View>
      </View>
      <If when={dialog() === "tour"}><ComposerTour anchors={anchors} done={() => { closeTip(); closePanel(); }} /></If>
      <If when={dialog() === "drafts" || dialog() === "scheduled"}>
        <DraftList app={app} scheduled={dialog() === "scheduled"} close={closePanel} restored={restored} />
      </If>
      <If when={dialog() === "acceptance"}><Acceptance app={app} close={closePanel} /></If>
      <If when={dialog() === "schedule"}><Schedule app={app} close={closePanel} /></If>
      <If when={dialog() === "reset"}>
        <Confirm id="post-reset" label="重置" description="确定要重置吗？" cancel={closePanel}
          confirm={() => {
            app.restorePost({ ...draft(), text: "", cw: null, files: [], hashtags: "", quoteId: undefined, scheduledAt: null, poll: undefined, serverDraftId: undefined });
            restored();
            closePanel();
          }}><Text style={type()}>确定要重置吗？</Text></Confirm>
      </If>
      <If when={dialog() === "table"}>
        <TableEditor initial={table} close={closePanel} composition={composition}
          done={value => { closePanel(); insert(table.replace ? value : "\n" + value + "\n", table.replace ?? selection); }} />
      </If>
      <If when={dialog() === "quote"}>
        <Confirm id="post-paste-quote" label="引用" description="是否引用此链接内容？"
          cancel={() => finishPaste(false)} confirm={() => { void attachQuote(); }}>
          <Text style={type()}>是否引用此链接内容？</Text>
        </Confirm>
      </If>
      <If when={dialog() === "paste"}>
        <PasteTablePrompt close={closePanel} choose={asTable => {
          closePanel();
          insert(asTable ? tableSource(spreadsheet(clipboard)!) : clipboard);
          clipboard = "";
        }} />
      </If>
      <If when={dialog() === "drive"}><DrivePicker app={app} close={closePanel} /></If>
      <If when={dialog() === "mfm"}><DecorationPicker close={closePanel} pick={decorate} /></If>
      <If when={dialog() === "mention"}>
        <MentionPicker app={app} close={closePanel} composition={composition} pick={text => { closePanel(); insert(text); }} />
      </If>
      <If when={dialog() === "recipient"}>
        <MentionPicker app={app} recipient close={closePanel} composition={composition} pick={(text, user) => {
          if (!ids().includes(user.id)) {
            recipients.update(all => [...all, user]);
            app.setVisibleUserIds([...ids(), user.id]);
          }
          if (!draft().text.toLowerCase().includes(text.trim().toLowerCase())) app.setText(text + draft().text);
          closePanel();
        }} />
      </If>
    </View>
  );
}
