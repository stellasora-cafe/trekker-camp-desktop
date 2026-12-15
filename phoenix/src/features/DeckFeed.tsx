// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { batch, cleanup, effect, List, signal, untracked, View, type ListRef } from "nsh";
import type { DeckColumn } from "../app/interface";
import type { AppModel } from "../app/model";
import type { Note, Page } from "../camp/types";
import { mergePage, mergeRecent, PAGE, WINDOWS } from "../app/window";
import { Button, ControlPrefix, Empty, Loading } from "../ui/control";
import { MediaActive, mediaHidden } from "../ui/media";
import { colors, scrollbar } from "../ui/theme";
import { DateSeparator } from "../ui/DateSeparator";
import { NoteCard } from "./NoteCard";
import { incomingRows, NewNotes } from "./StreamingTimeline";

export interface ColumnTarget { id: string; name: string }
export async function columnTargets(app: AppModel, column: DeckColumn): Promise<ColumnTarget[]> {
  const api = app.collections();
  switch (column.type) {
    case "tl": return [{ id: "local", name: "首页" }, { id: "home", name: "关注" }];
    case "list": return api.lists({ limit: 100 });
    case "antenna": return api.antennas({ limit: 100 });
    case "channel": return api.channels("following", { limit: 100 });
    case "clip": {
      const [mine, favorites] = await Promise.all([api.clips(false, { limit: 100 }), api.clips(true, { limit: 100 })]);
      return Array.from(new Map([...mine, ...favorites].map(clip => [clip.id, clip])).values());
    }
    case "roleTimeline": {
      const data = await app.discovery().page({ kind: "roles" });
      return data.rows.flatMap(row => row.role ? [{ id: row.role.id, name: row.role.name }] : []);
    }
    default: return [];
  }
}

export function watchDeckFeed(app: Pick<AppModel, "watchFeed" | "sound">, column: () => DeckColumn, accept: (note: Note) => boolean) {
  const { type, target } = column();
  if (type === "clip" || !target) return;
  const channel = type === "roleTimeline" ? "role" :
    type === "list" || type === "antenna" || type === "channel" ? type : target === "home" ? "home" : "local";
  return app.watchFeed(channel, type === "tl" ? "" : target, note => {
    if (!accept(note) || type !== "tl") return;
    // Only tl-column.vue passes both sound and customSound to MkStreamingNotesTimeline.
    const choice = column().soundSetting;
    if (choice?.type) void app.sound.play(choice);
  });
}

export function DeckFeed(p: { app: AppModel; column: DeckColumn }) {
  const app = p.app;
  const api = app.collections();
  const active = MediaActive();
  const kind = p.column.type;
  const target = p.column.target!;
  const limit = kind === "roleTimeline" ? 15 : PAGE;
  const rows = signal<Note[]>([]);
  const pending = signal<Note[]>([]);
  const more = signal(false);
  const newer = signal(false);
  const loading = signal(false);
  const failed = signal(false);
  const atTop = signal(true);
  const arrival = incomingRows(rows);
  let list: ListRef | undefined;
  let closed = false;
  cleanup(() => { closed = true; });
  cleanup(app.watchNotes(map => {
    rows.update(items => items.map(map).filter(note => !note.deletedAt));
    pending.update(items => items.map(map).filter(note => !note.deletedAt));
  }));
  const page = (cursor: Page) => {
    switch (kind) {
      case "clip": return api.clipNotes(target, cursor);
      case "list": return api.listNotes(target, cursor);
      case "antenna": return api.antennaNotes(target, cursor);
      case "roleTimeline": return app.instance().roleNotes(target, cursor.untilId, cursor.sinceId);
      case "channel": return api.channelNotes(target, cursor);
      default: return app.loadTimeline(target === "home" ? "home" : "local", cursor);
    }
  };
  async function load(side: "head" | "older" | "newer" | "resume" = "head") {
    if (closed || loading()) return;
    const older = side === "older";
    const paging = older || side === "newer";
    const cursor = paging ? rows().at(older ? -1 : 0)?.id : undefined;
    if (paging && (!cursor || !(older ? more() : newer()))) return;
    loading.set(true);
    failed.set(false);
    try {
      const items = await page({ limit, untilId: older ? cursor : undefined, sinceId: !older ? cursor : undefined });
      if (closed || (cursor && rows().at(older ? -1 : 0)?.id !== cursor)) return;
      if (side === "resume") {
        // Keep a reader at the same offset while catching up after backgrounding.
        const first = rows()[0];
        const boundary = items.findIndex(note => note.id === first?.id);
        const incoming = boundary >= 0 ? items.slice(0, boundary)
          : items.filter(note => !first || note.createdAt > first.createdAt);
        if (incoming.length) batch(() => {
          if (boundary < 0 && items.length === limit) newer.set(true);
          pending.update(queue => mergeRecent(queue, incoming).slice(0, WINDOWS.pending));
        });
        return;
      }
      // A socket delivery can overtake the initial page or a reconnect response.
      const incoming = side === "head" && pending().length ? mergeRecent(items, pending()) : items;
      const next = mergePage(side === "head" ? [] : rows(), incoming, older ? "older" : "newer", WINDOWS.timeline);
      batch(() => {
        if (side === "head") {
          newer.set(false);
          pending.set([]);
        }
        (side === "newer" ? newer : more).set(items.length === limit && next.added > 0);
        if (next.trimmed) (older ? newer : more).set(true);
        rows.set(next.rows);
      });
    } catch {
      if (!closed) failed.set(true);
    } finally {
      if (!closed) loading.set(false);
    }
  }
  function prepend(items: Note[]) {
    const next = mergeRecent(rows(), items);
    if (next.length > WINDOWS.timeline) more.set(true);
    rows.set(next.slice(0, WINDOWS.timeline));
    list?.scrollToOffset({ offset: 0, animated: false });
  }
  function release() {
    if (newer() || pending().length === WINDOWS.pending) {
      void load();
      list?.scrollToOffset({ offset: 0, animated: false });
    } else {
      prepend(pending());
      pending.set([]);
    }
  }
  effect(() => {
    if (!active() || mediaHidden()) return;
    untracked(() => {
      if (!rows().length || (atTop() && !newer())) void load();
      else if (!newer()) void load("resume");
    });
    return untracked(() => watchDeckFeed(app, () => p.column, note => {
      if (closed || !active() || mediaHidden() || rows().some(row => row.id === note.id) || pending().some(row => row.id === note.id)) return false;
      if (atTop() && !newer() && !loading()) prepend([note]);
      else pending.update(items => mergeRecent(items, [note]).slice(0, WINDOWS.pending));
      return true;
    }));
  });
  effect(() => {
    if (active() && !mediaHidden() && pending().length && atTop() && !newer() && !loading() && !failed()) untracked(release);
  });
  return (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <List testID={"deck-feed-" + p.column.id} each={rows()} keyExtractor={note => note.id}
        ref={value => { list = value; }} estimatedItemSize={175} style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
        onScroll={event => atTop.set(event.offset.y <= 0)}
        onLoadMoreAtStart={() => { if (newer() && !failed()) void load("newer"); }}
        onLoadMore={() => { if (more() && !failed() && app.ui().infiniteScroll) void load("older"); }}
        empty={() => <If when={loading()} else={
          <If when={failed()} else={<Empty label="没有帖子" icon="pencil" />}>
            <Empty icon="alert-circle" label="加载失败" action="重试" onPress={() => void load()} />
          </If>
        }><Loading /></If>}
        footer={() => <If when={more()}><Button flat label={failed() ? "重试" : "查看更多"}
          busy={loading()} onPress={() => void load("older")} /></If>}>
        {(item, index) => {
          const motion = arrival(item().id);
          return (
            <View style={[motion, { borderBottomWidth: 0.5, borderBottomColor: colors().divider }]}>
              <DateSeparator previous={rows()[index() - 1]?.createdAt} next={item().createdAt} />
              <ControlPrefix.Provider value={() => "deck-" + p.column.id + "-"}>
                <NoteCard app={app} note={item()} compact />
              </ControlPrefix.Provider>
            </View>
          );
        }}
      </List>
      <NewNotes testID={"deck-new-" + p.column.id} count={pending().length} onPress={release} />
    </View>
  );
}
