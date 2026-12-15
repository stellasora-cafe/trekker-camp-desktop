// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, effect, signal, Text, untracked, View } from "nsh";
import type { AppModel } from "../app/model";
import type { Note, Page, User } from "../camp";
import type { Clip } from "../camp/collections";
import { Avatar } from "../ui/Avatar";
import { Button, ControlPrefix, FadeIn, Icon, Loading, Tool } from "../ui/control";
import { RichText } from "../ui/RichText";
import { center, colors, fade, focus, row, sheet, type } from "../ui/theme";
import { relativeTime } from "../ui/time";
import { isWordMuted } from "../ui/wordMute";
import { NoteCard } from "./NoteCard";

type Props = { app: AppModel; note: Note };

export function Person(p: { app: AppModel; user: User; testID: string }) {
  const profile = () => p.app.openPage("/@" + encodeURIComponent(p.user.username));
  return (
    <View style={[row, sheet(), fade(), { flex: 1, gap: 12, padding: 14, minWidth: 0, cursor: "pointer" }]}
      role="button" testID={p.testID} accessibilityLabel={"@" + p.user.username} onPress={profile}
      focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}>
      <Avatar user={p.user} size={46} />
      <View style={{ flex: 1, gap: 4 }}>
        <RichText plain bold text={p.user.name || p.user.username} author={p.user} emojis={p.user.emojis}
          size={14} lines={1} origin={p.app.origin()} open={p.app.openPage} />
        <Text style={[type(13, colors().navText), { numberOfLines: 1 }]}>{"@" + p.user.username}</Text>
      </View>
    </View>
  );
}

function Parent(p: Props) {
  const visible = signal(false);
  const hidden = () => p.note.cw != null || p.note.channel?.isSensitive;
  const muted = () => isWordMuted(p.note, p.app.account());
  const expanded = signal(false);
  const open = () => p.app.showDetail(p.note.id);
  return (
    <If when={!muted() || visible()} else={
      <Button flat label={(p.note.user.name || p.note.user.username) + " 说了些什么，但被屏蔽词过滤了"} onPress={() => visible.set(true)} />
    }>
      <View testID={"detail-parent-" + p.note.id} role="button" onPress={open}
        style={[row, fade(), { alignItems: "flex-start", gap: 8, paddingHorizontal: 24, paddingVertical: 16,
          borderBottomWidth: 1, borderBottomColor: colors().divider, cursor: "pointer" }]}
        hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
        <If when={p.note.channel}>
          <View style={{ position: "absolute", left: 8, top: 8, bottom: 8, width: 5, borderRadius: 4,
            backgroundColor: p.note.channel!.color }} />
        </If>
        <View onPress={() => p.app.openPage("/@" + encodeURIComponent(p.note.user.username))} role="button">
          <Avatar user={p.note.user} size={38} />
        </View>
        <View style={{ flex: 1, gap: 5 }}>
          <View style={[row, { gap: 8 }]}>
            <View style={{ flexShrink: 1 }}>
              <RichText plain bold text={p.note.user.name || p.note.user.username} size={13} lines={1} author={p.note.user}
                emojis={p.note.user.emojis} origin={p.app.origin()} open={p.app.openPage} />
            </View>
            <Text style={[type(12, colors().navText), { flex: 1, numberOfLines: 1 }]}>{"@" + p.note.user.username}</Text>
            <Text style={type(12, colors().navText)}>{relativeTime(p.note.createdAt)}</Text>
          </View>
          <If when={!p.note.deletedAt && !p.note.isHidden} else={
            <Text style={type(13, colors().navText)}>{p.note.deletedAt ? "已删除的帖子" : "这条帖子不可见"}</Text>
          }>
            <If when={hidden()}>
              <If when={p.note.cw}><RichText text={p.note.cw!} origin={p.app.origin()} open={p.app.openPage} author={p.note.user} size={13} /></If>
              <Button round label={expanded() ? "隐藏" : "查看更多"} testID={"parent-cw-" + p.note.id}
                style={{ alignSelf: "flex-start", height: 28 }} onPress={() => expanded.update(old => !old)} />
            </If>
            <If when={!hidden() || expanded()}>
              <RichText text={p.note.text ?? (p.note.poll ? "投票" : "附件")} size={13} lines={4}
                author={p.note.user} emojis={p.note.emojis} files={p.note.files}
                origin={p.app.origin()} open={p.app.openPage} viewer={p.app.account()?.username} />
            </If>
          </If>
        </View>
      </View>
    </If>
  );
}

export function Parents(p: Props) {
  const rows = signal<Note[]>([]);
  const busy = signal(false);
  const failed = signal(false);
  const offset = signal(0);
  const more = signal(false);
  let run = 0;
  let current = "";
  async function load(skip: number) {
    const id = p.note.reply?.id;
    if (!id || !p.note.reply?.replyId) return;
    const job = ++run;
    busy.set(true);
    failed.set(false);
    try {
      const notes = await p.app.postActions().conversation(id, skip);
      if (job !== run) return;
      if (notes.length) { offset.set(skip); rows.set(notes); }
      more.set(notes.length === 10);
    } catch { if (job === run) failed.set(true); }
    finally { if (job === run) busy.set(false); }
  }
  effect(() => {
    const id = p.note.reply?.replyId ? p.note.reply.id : "";
    if (id === current) return;
    current = id;
    run++;
    rows.set([]);
    untracked(() => void load(0));
  });
  cleanup(p.app.watchNotes(map => rows.update(items => items.map(map))));
  cleanup(() => { run++; });
  return (
    <View>
      <If when={busy()}><Loading /></If>
      <If when={failed()}><Button flat label="重试" onPress={() => void load(offset())} /></If>
      <If when={more()}><Button flat label="查看更多帖子" testID="detail-older-parents"
        disabled={busy()} onPress={() => void load(offset() + 10)} /></If>
      <Each of={rows()} key={note => note.id}>{note => <Parent app={p.app} note={note()} />}</Each>
      <If when={offset() > 0}><Button flat label="查看较新回复" testID="detail-newer-parents"
        disabled={busy()} onPress={() => void load(offset() - 10)} /></If>
      <If when={p.note.reply} else={<Text style={[type(13), { textAlign: "center", padding: 18 }]}>已删除的帖子</Text>}>
        <Parent app={p.app} note={p.note.reply!} />
      </If>
    </View>
  );
}

export function LinkedClips(p: Props) {
  const clips = signal<Clip[]>([]);
  const page = signal(0);
  const failed = signal(false);
  let active = true;
  cleanup(() => { active = false; });
  async function load() {
    failed.set(false);
    try {
      const result = await p.app.postActions().clips(p.note.id);
      if (active) clips.set(result);
    } catch { if (active) failed.set(true); }
  }
  void load();
  return (
    <View>
      <If when={failed()}><Button flat label="重试" onPress={load} /></If>
      <If when={clips().length}>
        <Text style={[type(15, colors().title, 700), { padding: 12 }]}>便签</Text>
        <If when={page() > 0}><Button flat label="上一页" onPress={() => page.update(old => old - 1)} /></If>
        <Each of={clips().slice(page() * 10, page() * 10 + 10)} key={it => it.id}>{clip =>
          <View role="button" style={[sheet(), fade(), { padding: 16, gap: 8, marginBottom: 8, cursor: "pointer" }]}
            testID={"detail-clip-" + clip().id} onPress={() => p.app.openPage("/clips/" + clip().id)}
            hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
            <Text style={type(15, colors().title, 700)}>{clip().name}</Text>
            <If when={clip().description}>
              <RichText text={clip().description!} plain lines={1} origin={p.app.origin()} open={p.app.openPage} />
            </If>
            <View style={[row, { gap: 8 }]}><Avatar user={clip().user} size={32} />
              <Text style={type(13)}>{clip().user.name || clip().user.username}</Text></View>
          </View>
        }</Each>
        <If when={clips().length > (page() + 1) * 10}><Button flat label="下一页" onPress={() => page.update(old => old + 1)} /></If>
      </If>
    </View>
  );
}

export function Adjacent(p: Props & { newer?: boolean }) {
  const rows = signal<Note[]>([]);
  const busy = signal(false);
  const active = signal<"user" | "channel" | null>(null);
  const failed = signal(false);
  const next = signal(false);
  const previous = signal(false);
  const direction = p.newer ? "newer" : "older";
  let last: Page = {};
  let disposed = false;
  cleanup(() => { disposed = true; });
  cleanup(p.app.watchNotes(map => rows.update(items => items.map(map))));
  function start(source: "user" | "channel") {
    active.set(source);
    void load(p.newer ? { sinceId: p.note.id } : { untilId: p.note.id });
  }
  async function load(cursor: Page) {
    if (busy() || !active()) return;
    last = cursor;
    busy.set(true);
    failed.set(false);
    try {
      const result = await p.app.postActions().adjacent(active()!, active() === "user" ? p.note.userId : p.note.channelId!, cursor);
      if (disposed) return;
      const visible = result.filter(note => p.newer ? note.id > p.note.id : note.id < p.note.id);
      if (visible.length) rows.set(visible);
      if (cursor.sinceId) {
        next.set(visible.length === 10);
        if (visible.length) previous.set(!p.newer || cursor.sinceId !== p.note.id);
      } else {
        previous.set(visible.length === 10);
        if (visible.length) next.set(!!p.newer || cursor.untilId !== p.note.id);
      }
    } catch { if (!disposed) failed.set(true); }
    finally { if (!disposed) busy.set(false); }
  }
  return (
    <View style={{ gap: 4, paddingVertical: 8 }}>
      <If when={!active()}>
        <View style={[row, center, { gap: 8 }]}>
          <If when={p.note.channelId}>
            <Button round testID={"detail-" + direction + "-channel"} label="频道" icon={p.newer ? "chevron-up" : "chevron-down"}
              style={{ height: 32 }} onPress={() => start("channel")} />
          </If>
          <Button round testID={"detail-" + direction + "-user"} label="魔王" icon={p.newer ? "chevron-up" : "chevron-down"}
            style={{ height: 32 }} onPress={() => start("user")} />
        </View>
      </If>
      <If when={busy()}><Loading /></If>
      <If when={failed()}><Button flat label="重试" onPress={() => void load(last)} /></If>
      <If when={next()}><Button flat label="查看较新帖子" disabled={busy()} onPress={() => void load({ sinceId: rows()[0].id })} /></If>
      <ControlPrefix.Provider value={() => "detail-" + direction + "-"}>
        <Each of={rows()} key={note => note.id}>{note =>
          <FadeIn style={{ ...sheet(), overflow: "hidden" }}><NoteCard app={p.app} note={note()} /></FadeIn>
        }</Each>
      </ControlPrefix.Provider>
      <If when={previous()}><Button flat label="加载更多" disabled={busy()} onPress={() => void load({ untilId: rows().at(-1)!.id })} /></If>
      <If when={active() && !busy() && !failed() && !rows().length}>
        <View style={[row, center, { gap: 8 }]}><Icon name="point" /><Text style={type(13, colors().navText)}>无</Text>
          <Tool icon="x" label="关闭" onPress={() => active.set(null)} /></View>
      </If>
    </View>
  );
}
