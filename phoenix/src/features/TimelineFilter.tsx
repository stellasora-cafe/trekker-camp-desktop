// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, List, signal, Text, View, windowSize } from "nsh";
import type { AppModel } from "../app/model";
import type { TimelineFilter } from "../camp/types";
import { Loading, MenuAction, Switch } from "../ui/control";
import { colors, scrollbar, type } from "../ui/theme";
import { readTimes } from "./Collections";

export function TimelineOptions(p: { app: AppModel; onTop(): void }) {
  const app = p.app;
  const filter = () => app.ui().timelineFilter;
  const replies = () => app.timeline() === "local" && !!app.account();
  // Following allows media-only results while the local replies preference
  // remains on. The local feed gives that saved replies choice precedence.
  const mediaOnly = () => filter().onlyFiles && !(replies() && filter().withReplies);
  const toggle = (key: keyof TimelineFilter) => {
    app.setUi({ timelineFilter: { ...filter(), [key]: !filter()[key] } });
    p.onTop();
  };
  return (
    <View style={{ paddingHorizontal: 10 }}>
      <Switch label="显示转帖" testID="timeline-renotes" enabled={filter().withRenotes} onPress={() => toggle("withRenotes")} />
      <If when={replies()}>
        <Switch label="在时间线中显示对他人的回复" testID="timeline-replies" enabled={filter().withReplies}
          disabled={mediaOnly()} onPress={() => toggle("withReplies")} />
      </If>
      <Switch label="显示包含敏感媒体的帖子" testID="timeline-sensitive" enabled={filter().withSensitive}
        onPress={() => toggle("withSensitive")} />
      <Switch label="仅限媒体" testID="timeline-media" enabled={mediaOnly()}
        disabled={replies() && filter().withReplies} onPress={() => toggle("onlyFiles")} />
      <View style={{ height: 1, marginVertical: 5, backgroundColor: colors().divider }} />
      <Switch label="在时间线顶部显示发帖框" testID="timeline-fixed" enabled={app.ui().showFixedPostForm}
        onPress={() => app.setUi({ showFixedPostForm: !app.ui().showFixedPostForm })} />
    </View>
  );
}

type Kind = "list" | "antenna" | "channel";
type Item = { id: string; name: string; unread?: boolean };

async function choices(app: AppModel, kind: Kind): Promise<Item[]> {
  const api = app.collections();
  // The three menu endpoints return a whole directory. Keep only display data while open.
  const all = { limit: Number.MAX_SAFE_INTEGER };
  if (kind === "list") return (await api.lists(all)).map(({ id, name }) => ({ id, name }));
  if (kind === "antenna") return (await api.antennas(all)).map(({ id, name, hasUnreadNote }) => ({ id, name, unread: hasUnreadNote }));
  const [channels, read] = await Promise.all([api.channels("favorites", all), readTimes(app)]);
  const times = new Map(read);
  return channels.map(({ id, name, lastNotedAt }) => ({
    id, name, unread: !!lastNotedAt && Date.parse(lastNotedAt) > (times.get(id) ?? 0),
  }));
}

export function TimelineSources(p: { app: AppModel; kind: Kind; close(): void }) {
  const rows = signal<Item[]>([]);
  const loading = signal(true);
  const error = signal("");
  const kind = p.kind;
  const create = { list: "/my/lists", antenna: "/my/antennas", channel: "/channels/new" };
  const base = kind === "channel" ? "/channels/" : "/timeline/" + kind + "/";
  const open = (path: string) => { p.close(); p.app.openPage(path); };
  let alive = true;
  cleanup(() => { alive = false; });
  void choices(p.app, kind).then(data => {
    if (alive) rows.set(data);
  }, e => {
    if (alive) error.set(e instanceof Error ? e.message : "加载失败");
  }).finally(() => { if (alive) loading.set(false); });
  return (
    <View>
      <If when={loading()}><Loading /></If>
      <If when={error()}><Text style={[type(13, colors().error), { padding: 10 }]}>{error()}</Text></If>
      <If when={rows().length > 0}>
        <List each={rows()} keyExtractor={item => item.id} estimatedItemSize={38} scrollbar={scrollbar()} smoothWheel
          style={{ height: Math.min(rows().length * 38, 380, windowSize().height - 154) }}>
          {item => <View>
            <MenuAction label={item().name} testID={"timeline-" + kind + "-" + item().id}
              onPress={() => open(base + item().id)} />
            <If when={item().unread}>
              <View style={{ position: "absolute", right: 6, top: 15, width: 7, height: 7, borderRadius: 4,
                backgroundColor: colors().accent, pointerEvents: "none" }} />
            </If>
          </View>}
        </List>
        <View style={{ height: 1, marginVertical: 5, backgroundColor: colors().divider }} />
      </If>
      <If when={kind !== "channel" || p.app.account()?.policies?.canCreateChannel !== false}>
        <MenuAction icon="plus" label="新建" testID={"timeline-new-" + kind} onPress={() => open(create[kind])} />
      </If>
    </View>
  );
}
