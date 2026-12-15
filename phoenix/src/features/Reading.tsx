// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, Clipboard, computed, List, signal, Text, View, type ListRef, type ViewToken } from "nsh";
import type { Note } from "../camp/types";
import { MediaActive } from "../ui/media";
import type { AppModel } from "../app/model";
import { Button, Empty, Icon, Loading, MenuAction, Tip, Tool, type IconName } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, contentWidth, fade, fill, focus, hasWidgets, row, scrollbar, type } from "../ui/theme";
import { pageTitle } from "./Browse";
import { discoveryTag } from "./Discovery";
import { EmbedDialog } from "./PostActions";
import { ThemeEditorActions } from "./ThemeEditor";
import { webTitle } from "../app/web";
import { NewNotes, timelineViewport } from "./StreamingTimeline";
import { NoteCard } from "./NoteCard";
import { NotificationFilter } from "./NotificationFilter";
import { TimelineOptions, TimelineSources } from "./TimelineFilter";
import { Composer } from "./Composer";
import { DateSeparator } from "../ui/DateSeparator";

export function Paper() {
  return (
    <Canvas style={[fill, { pointerEvents: "none" }]} draw={(cx, { width, height }) => {
      const c = colors();
      cx.fillStyle = c.bg;
      cx.fillRect(0, 0, width, height);
      cx.fillStyle = c.grid;
      for (let x = 0; x < width; x += 32) cx.fillRect(x, 0, 1, height);
      for (let y = 0; y < height; y += 32) cx.fillRect(0, y, width, 1);
      const radius = Math.hypot(width, height);
      const sky = cx.createRadialGradient(width, 0, 0, width, 0, radius * 0.42);
      sky.addColorStop(0, c.glow);
      sky.addColorStop(1, "rgba(10,190,197,0)");
      cx.fillStyle = sky;
      cx.fillRect(0, 0, width, height);
      if (c.trekkerLight) {
        const gold = cx.createRadialGradient(0, height, 0, 0, height, radius * 0.38);
        gold.addColorStop(0, "rgba(255,222,109,0.14)");
        gold.addColorStop(1, "rgba(255,222,109,0)");
        cx.fillStyle = gold;
        cx.fillRect(0, 0, width, height);
      }
    }} />
  );
}

function Tab(p: { icon: IconName; label: string; testID?: string; active?: boolean; onPress(): void }) {
  return (
    <View testID={p.testID} role="button" accessibilityLabel={p.label} accessibilityState={{ selected: p.active }}
      tooltip={<Tip text={p.label} />} onPress={p.onPress}
      style={[row, center, fade(), { height: 50, paddingHorizontal: 10.5, cursor: "pointer", gap: 4,
        opacity: p.active ? 1 : 0.7 }]} focusVisibleStyle={focus()} hoverStyle={{ opacity: 1 }} activeStyle={{ scale: 0.95 }}>
      <Icon name={p.icon} size={13.5} color={colors().title} />
      <If when={p.active}>
        <Text style={type(11.5, colors().title, 600)}>{p.label}</Text>
        <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 3, borderRadius: 4, backgroundColor: colors().accent }} />
      </If>
    </View>
  );
}

function TagActions(p: { app: AppModel; tag: string }) {
  const embed = signal(false);
  const copy = async (value: string) => {
    if (await Clipboard.writeText(value) === "written") p.app.inform("已复制到剪贴板");
  };
  return (
    <View>
      <Popup placement="bottom" trigger={toggle =>
        <Tool icon="dots" testID="tag-more" label="更多" onPress={toggle} />}>
        {close => <MenuAction testID="tag-embed" icon="code" label="嵌入" onPress={() => {
          close();
          embed.set(true);
        }} />}
      </Popup>
      <If when={embed()}>
        <EmbedDialog app={p.app} kind="tags" id={p.tag} title={"#" + p.tag} body=""
          close={() => embed.set(false)} copy={copy} />
      </If>
    </View>
  );
}

export function PageHeader(p: { app: AppModel; onTop(): void }) {
  const app = p.app;
  const timeline = () => app.page() === "timeline" || (app.page() === "compose" && !app.browsePath());
  const label = () => app.page() === "settings" ? "设置" : app.page() === "notifications" ? "通知"
    : app.page() === "detail" ? "帖子" : ((app.page() === "web" ? webTitle : pageTitle)(app.browsePath()) ?? "旅人营地");
  return (
    <View style={[row, { height: 51, paddingRight: hasWidgets() ? 0 : 132, borderBottomWidth: 1,
      borderBottomColor: colors().divider, backgroundColor: colors().bg }]}>
      <If when={timeline()} else={
        <View style={[row, { flex: 1, paddingLeft: 6, gap: 9 }]}>
          <Tool icon="arrow-left" label="返回" testID="back" onPress={app.back} color={colors().title} />
          <View desktop={{ windowDrag: true }} style={{ flex: 1, height: 50, justifyContent: "center" }}>
            <Text style={type(14, colors().title, 700)}>{label()}</Text>
          </View>
          <If when={app.page() === "browse" && app.browsePath() === "/theme-editor"}>
            <ThemeEditorActions app={app} />
          </If>
          <If when={app.page() === "browse" ? discoveryTag(app.browsePath()) : undefined}>
            {tag => <TagActions app={app} tag={tag()} />}
          </If>
          <If when={app.page() === "notifications"}>
            <Tab icon="point" label="全部" testID="inbox-all" active={app.notificationTab() === "all"}
              onPress={() => app.setNotificationTab("all")} />
            <Tab icon="at" label="提到我的" testID="inbox-mentions" active={app.notificationTab() === "mentions"}
              onPress={() => app.setNotificationTab("mentions")} />
            <Tab icon="mail" label="心链" testID="inbox-direct" active={app.notificationTab() === "directNotes"}
              onPress={() => app.setNotificationTab("directNotes")} />
            <View desktop={{ windowDrag: true }} style={{ flex: 1, height: 50 }} />
            <If when={app.notificationTab() === "all"}>
              <NotificationFilter app={app} />
              <Tool icon="check" label="全部标记为已读" testID="mark-read" onPress={() => app.markRead(true)} />
            </If>
          </If>
        </View>
      }>
        <View desktop={{ windowDrag: true }} style={{ flexGrow: 1, flexBasis: hasWidgets() ? 0 : 132, height: 50 }} />
        <If when={app.account()?.policies?.ltlAvailable !== false}>
          <Tab icon="home" label="首页" testID="nav-local" active={app.timeline() === "local"}
            onPress={() => { app.showTimeline("local"); p.onTop(); }} />
        </If>
        <Tab icon="users" label="关注" testID="nav-home" active={app.timeline() === "home"}
          onPress={() => { app.showTimeline("home"); p.onTop(); }} />
        <Popup trigger={toggle => <Tab icon="list" testID="nav-lists" label="列表" onPress={toggle} />}>
          {close => <TimelineSources app={app} kind="list" close={close} />}
        </Popup>
        <Popup trigger={toggle => <Tab icon="antenna" testID="nav-antennas" label="天线" onPress={toggle} />}>
          {close => <TimelineSources app={app} kind="antenna" close={close} />}
        </Popup>
        <Popup trigger={toggle => <Tab icon="device-tv" testID="tab-channels" label="频道" onPress={toggle} />}>
          {close => <TimelineSources app={app} kind="channel" close={close} />}
        </Popup>
        <View desktop={{ windowDrag: true }} style={{ flexGrow: 1, flexBasis: 14, height: 50 }} />
        <Tool icon="refresh" label="刷新" testID="refresh" size={42} color={colors().title}
          spin={app.loading()} disabled={app.loading()} onPress={() => { app.refresh(); p.onTop(); }} />
        <Popup width={310} trigger={toggle => <Tool icon="dots" label="选项" testID="timeline-options" size={42} color={colors().title} onPress={toggle} />}>
          {() => <TimelineOptions app={app} onTop={p.onTop} />}
        </Popup>
      </If>
    </View>
  );
}

export const inset = () => Math.max(contentWidth() < 620 ? 12 : 24, (contentWidth() - 800) / 2);

export function Timeline(p: { app: AppModel; onList(ref: ListRef): void }) {
  const app = p.app;
  const enabled = MediaActive();
  const viewport = timelineViewport(app);
  const range = signal<[string, string] | null>(null);
  // Keep nearby media ready to fade in before it reaches the viewport.
  // IDs survive page splices. Draw normally while layout catches up.
  const nearby = computed(() => {
    const bounds = range();
    if (!bounds) return null;
    const rows = app.notes();
    const first = rows.findIndex(row => row.id === bounds[0]);
    const last = rows.findIndex(row => row.id === bounds[1]);
    return first < 0 || last < first ? null : new Set(rows.slice(Math.max(0, first - 4), last + 5).map(row => row.id));
  });
  const visible = (items: ViewToken<Note>[]) => {
    range.set(items.length ? [items[0].item.id, items.at(-1)!.item.id] : null);
  };
  function more() {
    if (app.page() === "timeline" && app.hasMore() && !app.loadingMore() && !app.loading()) app.loadMore();
  }
  const empty = () => app.loading() ? <Loading label="正在加载时间线…" /> :
    <Empty icon={app.error() ? "cloud-off" : "messages"} label={app.error() || "这里暂时还没有帖子"}
      action="刷新" onPress={app.refresh} />;
  const footer = () => (
    <If when={app.loadingMore()} else={
      <If when={app.hasMore() && app.notes().length > 0}>
        <Button flat label="加载更多" onPress={more} testID="load-more" style={{ marginTop: 8 }} />
      </If>
    }><Loading /></If>
  );
  return (
    <View style={[fill, { display: app.page() === "timeline" || (app.page() === "compose" && !app.browsePath()) ? "flex" : "none", flexDirection: "column" }]}>
      <List testID="timeline" onViewableItemsChange={e => visible(e.viewableItems)} viewabilityConfig={{ itemVisibleThreshold: 0.25 }}
        each={app.notes()} estimatedItemSize={147} keyExtractor={note => note.id}
        ref={value => { viewport.bind(value); p.onList(value); }} onLoadMore={() => { if (app.ui().infiniteScroll) more(); }} loadMoreThreshold={0.75}
        onLoadMoreAtStart={() => { if (app.page() === "timeline" && app.hasNewer()) app.loadNewer(); }}
        loadMoreAtStartThreshold={0.75} header={() => (
          <View>
          <If when={app.ui().showFixedPostForm && app.page() === "timeline" && app.account() && !app.hasNewer()}>
            <Composer app={app} fixed />
          </If>
          <If when={app.hasNewer()}>
            <Button flat label="查看较新帖子" onPress={app.loadNewer} busy={app.loadingMore()} testID="load-newer" />
          </If>
          </View>
        )}
        onScroll={e => viewport.scroll(e.offset.y)}
        empty={empty} footer={footer} smoothWheel scrollbar={scrollbar()}
        style={{ flex: 1 }} contentStyle={{ paddingHorizontal: inset(), paddingVertical: 24 }}>
        {(note, index) => {
          const active = computed(() => enabled() && (nearby()?.has(note().id) ?? true));
          const motion = viewport.arrival(note().id);
          return (
            <View style={[motion, { overflow: "hidden", backgroundColor: colors().panel, borderTopLeftRadius: index() === 0 ? 12 : 0,
              borderTopRightRadius: index() === 0 ? 12 : 0, borderBottomLeftRadius: index() === app.notes().length - 1 ? 12 : 0,
              borderBottomRightRadius: index() === app.notes().length - 1 ? 12 : 0,
              borderTopWidth: index() === 0 ? 0 : 1, borderTopColor: colors().divider }]}>
              <DateSeparator previous={app.notes()[index() - 1]?.createdAt} next={note().createdAt} />
              <MediaActive.Provider value={active}>
                <NoteCard app={app} note={note()} timeline />
              </MediaActive.Provider>
            </View>
          );
        }}
      </List>
      <NewNotes count={app.pendingCount()} testID="new-notes" onPress={viewport.release} />
    </View>
  );
}

export { Detail } from "./NoteDetail";
