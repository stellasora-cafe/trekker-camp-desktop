// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, computed, effect, List, signal, Text, untracked, View, type ViewToken } from "nsh";
import type { AppModel, DetailTab } from "../app/model";
import { mergePage, WINDOWS } from "../app/window";
import type { Note, Page, User } from "../camp";
import { display } from "../camp/model";
import { Button, Empty, FadeIn, Icon, Loading, type IconName } from "../ui/control";
import { MediaActive } from "../ui/media";
import { center, colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { NoteCard, noteWordMuted } from "./NoteCard";
import { Composer } from "./Composer";
import { Adjacent, LinkedClips, Parents, Person } from "./NoteDetailContext";
import { createThreads } from "./NoteDetailThreads";
import { ReactionLabel } from "./Reactions";
import { inset } from "./Reading";

type Entry = { id: string; kind: "reply" | "child" | "toggle" | "quote" | "people";
  note?: Note; root?: string; people?: { id: string; user: User }[] };
const tabs: [DetailTab, string, IconName][] = [
  ["replies", "回复", "arrow-back-up"], ["renotes", "转贴", "repeat"], ["reactions", "回应", "icons"],
];

function details(app: AppModel, note: () => Note, visible: () => boolean) {
  const api = app.postActions();
  const selected = signal("");
  const rows = signal<{ id: string; user: User; note?: Note }[]>([]);
  const busy = signal(false);
  const more = signal(false);
  const previous = signal(false);
  const failed = signal(false);
  let run = 0;
  let last: Page = {};
  const filter = computed(() => {
    if (app.detailTab() !== "reactions") return "";
    const value = selected();
    return value && note().reactions[value] ? value : "";
  });
  const source = computed(() => {
    if (!visible()) return "";
    const tab = app.detailTab();
    return tab === "replies" || (tab === "reactions" && !filter()) ? "" : note().id + "/" + tab + "/" + filter();
  });
  async function load(page: Page) {
    if (busy() || !source()) return;
    const job = ++run;
    last = page;
    busy.set(true);
    failed.set(false);
    try {
      const items = filter()
        ? (await api.reactions(note().id, filter(), page)).map(item => ({ id: item.id, user: item.user }))
        : (await api.renotes(note().id, page)).map(item => ({ id: item.id, user: item.user,
          note: item.text || item.cw || item.poll || item.files?.length ? item : undefined }));
      if (run !== job) return;
      const newer = !!page.sinceId;
      const next = mergePage(rows(), items, newer ? "newer" : "older", WINDOWS.replies);
      rows.set(next.rows);
      (newer ? previous : more).set(items.length === 10 && next.added > 0);
      if (next.trimmed) (newer ? more : previous).set(true);
    } catch {
      if (run === job) failed.set(true);
    } finally {
      if (run === job) busy.set(false);
    }
  }
  effect(() => {
    const current = source();
    untracked(() => {
      run++;
      busy.set(false);
      failed.set(false);
      more.set(false);
      previous.set(false);
      rows.set([]);
      if (current) void load({});
    });
  });
  cleanup(() => { run++; });
  cleanup(app.watchNotes(map => rows.update(items => items.map(item =>
    item.note ? { ...item, note: map(item.note) } : item).filter(item => !item.note?.deletedAt))));
  return {
    rows, filter, busy, more, previous, failed, source, select: selected.set,
    older: () => void load({ untilId: rows().at(-1)?.id }), newer: () => void load({ sinceId: rows()[0]?.id }),
    retry: () => void load(last),
  };
}

function ReplyForm(p: { app: AppModel; note: Note }) {
  const session = untracked(() => p.app.inlineReply(p.note));
  cleanup(session.release);
  const editor: AppModel = { ...p.app, ...session };
  return <If when={p.app.page() === "detail"}>
    <View testID="detail-reply" style={{ borderTopWidth: 0.5, borderTopColor: colors().divider }}>
      <Composer app={editor} fixed detailReply />
    </View>
  </If>;
}

function Article(p: { app: AppModel; initial: Note }) {
  const { app } = p;
  const original = () => app.detail() ?? p.initial;
  const note = () => display(original());
  const revealed = signal(false);
  const muted = computed(() => !revealed() && noteWordMuted(app, note()));
  const visible = () => !muted() && !note().isHidden && !note().deletedAt;
  const comments = createThreads(app);
  const people = details(app, note, visible);
  const hasClips = () => (note().clippedCount ?? 0) > 0 || Date.parse(note().createdAt) < Date.UTC(2023, 9, 1);
  const replies = () => app.detailTab() === "replies";
  const twoColumns = () => contentWidth() - 2 * inset() > 582;
  const entries = computed<Entry[]>(() => {
    if (!visible()) return [];
    const items: Entry[] = [];
    if (!replies()) {
      for (const entry of people.rows()) {
        if (entry.note) { items.push({ id: "quote-" + entry.id, kind: "quote", note: entry.note }); continue; }
        const previous = items.at(-1);
        if (twoColumns() && previous?.people?.length === 1) previous.people.push(entry);
        else items.push({ id: "person-" + entry.id, kind: "people", people: [entry] });
      }
      return items;
    }
    for (const root of app.replies()) {
      if (root.deletedAt || (root.replyId && root.replyId !== note().id)) continue;
      items.push({ id: "reply-" + root.id, kind: "reply", note: root });
      const thread = comments.get(root.id);
      if (!thread) continue;
      for (const child of comments.visible(thread)) {
        if (!child.deletedAt) items.push({ id: "child-" + root.id + "-" + child.id, kind: "child", note: child, root: root.id });
      }
      if (comments.showToggle(thread)) items.push({ id: "toggle-" + root.id, kind: "toggle", root: root.id });
    }
    return items;
  });
  const range = signal<[string, string] | null>(null);
  const nearby = computed(() => {
    const bounds = range();
    if (!bounds) return null;
    const values = entries();
    const a = values.findIndex(item => item.id === bounds[0]);
    const b = values.findIndex(item => item.id === bounds[1]);
    return a < 0 || b < a ? null : new Set(values.slice(Math.max(0, a - 3), b + 4).map(item => item.id));
  });
  function viewable(items: ViewToken<Entry>[]) {
    range.set(items.length ? [items[0].item.id, items.at(-1)!.item.id] : null);
  }
  const header = () => (
    <FadeIn style={{ gap: 8 }}>
      <If when={visible()}><Adjacent app={app} note={original()} newer /></If>
      <View style={{ ...sheet(), overflow: "hidden" }}>
        <If when={!muted()} else={
          <Button flat testID={"muted-detail-" + note().id}
            label={(note().user.name || note().user.username) + " 说了些什么，但被屏蔽词过滤了"} onPress={() => revealed.set(true)} />
        }>
          <If when={visible() && note().replyId}><Parents app={app} note={note()} /></If>
          <NoteCard app={app} note={original()} hideReplyTo detail />
          <If when={visible()}>
            <If when={app.account() && note().user.host == null}>
              <ReplyForm app={app} note={note()} />
            </If>
            <View style={[row, { borderTopWidth: 1, borderTopColor: colors().divider, borderBottomWidth: 1, borderBottomColor: colors().divider }]}>
              <Each of={tabs} key={it => it[0]}>{it => (
                <View role="button" accessibilityLabel={it()[1]} accessibilityState={{ selected: app.detailTab() === it()[0] }}
                  testID={"detail-tab-" + it()[0]} onPress={() => app.showDetail(original().id, it()[0])}
                  style={[row, center, fade(), { flex: 1, paddingVertical: 12, gap: 6, cursor: "pointer",
                    borderBottomWidth: 2, borderBottomColor: app.detailTab() === it()[0] ? colors().accent : "transparent" }]}
                  focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}>
                  <Icon name={it()[2]} size={16} /><Text style={type(14)}>{it()[1]}</Text>
                </View>
              )}</Each>
            </View>
            <If when={app.detailTab() === "reactions"}>
              <FadeIn style={{ ...row, flexWrap: "wrap", gap: 8, padding: 16 }}>
                <Each of={Object.keys(note().reactions)} key={name => name}>{(name, i) =>
                  <View role="button" accessibilityLabel={name()} accessibilityState={{ selected: name() === people.filter() }}
                    testID={"detail-reaction-" + i()} onPress={() => people.select(name())}
                    style={[row, fade(), { paddingHorizontal: 6, paddingVertical: 4, gap: 4, borderRadius: 6,
                      borderWidth: 1, borderColor: name() === people.filter() ? colors().accent : colors().divider, cursor: "pointer" }]}
                    hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
                    <ReactionLabel app={app} name={name()} note={note()} size={18} />
                    <Text style={type(14)}>{note().reactions[name()]}</Text>
                  </View>
                }</Each>
              </FadeIn>
            </If>
          </If>
        </If>
      </View>
      <If when={visible() && (replies() ? app.newerReplies() : people.previous())}>
        <Button label={replies() ? "查看较新回复" : "查看较新内容"} round testID="detail-newer"
          onPress={() => replies() ? app.loadNewerReplies() : people.newer()} busy={replies() ? app.detailLoading() : people.busy()} />
      </If>
    </FadeIn>
  );
  const footer = () => (
    <If when={visible()}>
      <If when={replies()} else={
        <If when={people.failed()} else={
          <If when={people.more()}>
            <Button label="查看更多" round testID="detail-more" onPress={people.older} busy={people.busy()} />
          </If>
        }>
          <Button label="重试" round testID="detail-retry" onPress={people.retry} />
        </If>
      }>
        <If when={app.moreReplies()}>
          <Button label="加载更多回复" round testID="detail-more-replies" onPress={app.loadReplies} busy={app.detailLoading()} />
        </If>
      </If>
      <If when={hasClips()}><LinkedClips app={app} note={note()} /></If>
      <Adjacent app={app} note={original()} />
    </If>
  );
  const nest = () => contentWidth() - 2 * inset() <= 500 ? 24 : 72;
  return (
    <List testID="detail" style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel
      each={entries()} keyExtractor={item => item.id} estimatedItemSize={146}
      maintainVisibleContentPosition={{}} contentStyle={{ paddingVertical: 24, paddingHorizontal: inset() }}
      header={header} footer={footer} onViewableItemsChange={evt => viewable(evt.viewableItems)}
      viewabilityConfig={{ itemVisibleThreshold: 0.1 }}
      empty={() => <If when={visible()}>
        <If when={replies() ? app.detailLoading() : people.busy()} else={
          <If when={replies() || (people.source() && !people.failed())}>
            <Text style={[type(14, colors().navText), { padding: 32, textAlign: "center" }]}>{replies() ? "还没有回复" : "无"}</Text>
          </If>
        }><Loading /></If>
      </If>}>
      {item => {
        const enabled = () => nearby()?.has(item().id) ?? true;
        const nested = () => item().kind === "child" || item().kind === "toggle";
        const thread = () => comments.get(item().root!);
        const target = () => item().note?.reply;
        effect(() => {
          const comment = item().kind === "reply" && enabled() && item().note;
          if (comment) untracked(() => comments.mounted(comment));
        });
        return (
          <MediaActive.Provider value={enabled}>
            <View style={{ overflow: "hidden", backgroundColor: colors().panel,
              borderTopWidth: nested() ? 0 : 1, borderTopColor: colors().divider }}>
              <View style={{ marginLeft: nested() ? nest() : 0, marginRight: nested() ? 16 : 0,
                borderLeftWidth: nested() ? 2 : 0, borderLeftColor: colors().divider }}>
                <If when={item().kind === "people"}>
                  <FadeIn style={{ ...row, gap: 12, padding: 8 }}>
                    <Each of={item().people ?? []} key={person => person.id}>{person =>
                      <Person app={app} user={person().user} testID={"detail-person-" + person().id} />
                    }</Each>
                    <If when={twoColumns() && item().people?.length === 1}><View style={{ flex: 1 }} /></If>
                  </FadeIn>
                </If>
                <If when={item().kind === "toggle" && thread()}>
                  <Button flat busy={thread()?.busy} testID={"thread-toggle-" + item().root}
                    label={thread()?.failed ? "重试" : thread()?.expanded ? "收起回复" : "共 " + thread()?.count + " 条回复，点击查看"}
                    icon={thread()?.expanded ? "chevron-up" : "chevron-down"} onPress={() => comments.toggle(item().root!)}
                    style={{ justifyContent: "flex-start" }} textStyle={{ color: colors().accent }} />
                </If>
                <If when={item().kind === "child" && target() && item().note?.replyId !== item().root}>
                  <View role="button" onPress={() => app.openPage("/@" + encodeURIComponent(target()!.user.username))}
                    style={[row, { gap: 4, paddingTop: 8, paddingHorizontal: 16, cursor: "pointer" }]}>
                    <Icon name="arrow-back-up" size={13} />
                    <Text style={type(12, colors().navText)}>回复</Text>
                    <Text style={type(12, colors().accent)}>{target()!.user.name || target()!.user.username}</Text>
                  </View>
                </If>
                <If when={item().note}>
                  <NoteCard app={app} note={item().note!} compact={nested()} hideReplyTo={item().kind !== "quote"} />
                </If>
              </View>
            </View>
          </MediaActive.Provider>
        );
      }}
    </List>
  );
}

export function Detail(p: { app: AppModel }) {
  return (
    <If when={p.app.detail()} else={
      <If when={p.app.detailLoading()} else={<Empty icon="alert-circle" label={p.app.error() || "帖子暂时无法查看"}
        action="返回" onPress={p.app.back} />}><Loading /></If>
    }>
      <Each of={p.app.detail() ? [p.app.detail()!] : []} key={item => item.id}>
        {item => <Article app={p.app} initial={item()} />}
      </Each>
    </If>
  );
}
