// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, computed, createAnimatedValue, effect, Scroll, signal, Text, untracked, View, type Accessor } from "nsh";
import { Input } from "nsh/base";
import type { AppModel } from "../app/model";
import type { DriveFile } from "../camp";
import type { FeedItem } from "../camp/widgets";
import { rssDefaults } from "../platform/widgets";
import { Avatar } from "../ui/Avatar";
import { Button, ControlPrefix, Icon, RemoteImage } from "../ui/control";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { RichText } from "../ui/RichText";
import { center, colors, fade, fill, focus, row, scrollbar, type } from "../ui/theme";
import { FileTile } from "./Media";

export function ProfileBadge(p: { app: AppModel; instance: boolean }) {
  const account = () => p.app.account()!;
  const site = p.app.site;
  const host = () => new URL(p.app.origin()).host;
  const title = () => p.instance ? site().name || host() : account().name || account().username;
  const banner = () => p.instance ? site().backgroundImageUrl : account().bannerUrl;
  const url = () => p.instance ? "/about" : "/@" + encodeURIComponent(account().username);
  const handle = () => p.instance ? host() : "@" + account().username + "@" + host();
  return (
    <View testID={p.instance ? "widget-about" : "widget-own-profile"} role="link" accessibilityLabel={title() + " " + handle()}
      onPress={() => p.app.openPage(url())} style={[row, fade(), { flex: 1, cursor: "pointer", gap: 12, padding: 16 }]}
      focusVisibleStyle={focus()} hoverStyle={{ opacity: 0.9 }} activeStyle={{ opacity: 0.75 }}>
      <If when={banner()}>{image => <RemoteImage url={image()} alt="" style={fill} />}</If>
      <If when={p.instance} else={<Avatar user={account()} size={56} />}>
        <RemoteImage url={site().iconUrl || p.app.origin() + "/favicon.ico"} alt="" style={{ width: 56, height: 56, borderRadius: 12 }} />
      </If>
      <View style={{ flex: 1, gap: 3, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, pointerEvents: "none",
        backgroundColor: colors().panel }}>
        <If when={p.instance} else={<RichText plain bold lines={1} origin={p.app.origin()} open={p.app.openPage}
          author={account()} text={title()} emojis={account().emojis} size={15} />}>
          <Text style={[type(15, colors().title, 700), { numberOfLines: 1 }]}>{title()}</Text>
        </If>
        <Text style={[type(12, colors().navText), { numberOfLines: 1 }]}>{handle()}</Text>
      </View>
    </View>
  );
}

export function Memo(p: { app: AppModel }) {
  const api = p.app.widgetData();
  const owner = p.app.account()?.id;
  const text = signal("");
  const saved = signal("");
  const ready = signal(false);
  const busy = signal(false);
  const failed = signal(false);
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queued = false;
  let composing = false;
  const dirty = () => ready() && saved() !== text();
  async function load() {
    failed.set(false);
    try {
      const value = await api.memo();
      if (disposed) return;
      text.set(value);
      saved.set(value);
      ready.set(true);
    } catch { if (!disposed) failed.set(true); }
  }
  function schedule() {
    clearTimeout(timer);
    if (!composing && (dirty() || busy())) timer = setTimeout(save, 1000);
  }
  async function save() {
    clearTimeout(timer);
    if (p.app.account()?.id !== owner || p.app.widgetData() !== api || composing) return;
    if (busy()) { queued = true; return; }
    if (!dirty()) return;
    const value = text();
    busy.set(true);
    failed.set(false);
    try {
      await api.saveMemo(value);
      saved.set(value);
    } catch { if (!disposed) failed.set(true); }
    finally {
      busy.set(false);
      if (queued) { queued = false; void save(); }
    }
  }
  cleanup(() => {
    disposed = true;
    clearTimeout(timer);
    if (dirty() || busy()) void save();
  });
  void load();
  return (
    <View style={{ flex: 1, padding: 12, gap: 7 }}>
      <If when={ready()} else={<Retry failed={failed()} retry={load} />}>
        <Input testID="widget-memo-input" multiline accessibilityLabel="便签" placeholder="备注" value={text()}
          submitBehavior="newline" onChange={e => { text.set(e.value); schedule(); }}
          onCompositionChange={e => { composing = e.composing; schedule(); }}
          style={{ ...type(14), flex: 1, caretColor: colors().accent, borderRadius: 6, padding: 8, backgroundColor: colors().bg }} />
        <Button label={failed() ? "重试" : "保存"} testID="widget-memo-save" busy={busy()} disabled={!dirty()}
          primary onPress={save} style={{ height: 32 }} />
      </If>
    </View>
  );
}

export function Retry(p: { failed: boolean; retry(): void }) {
  return (
    <View style={[center, { flex: 1 }]}>
      <If when={p.failed} else={<Icon name="loader-2" spin size={20} color={colors().accent} />}>
        <Button label="重试" icon="refresh" flat onPress={p.retry} style={{ height: 32 }} />
      </If>
    </View>
  );
}

// Retained pages stop refreshing. A response from the previous source or
// account is ignored even when a new request finishes first.
export function widgetQuery<T>(read: () => Promise<T>, interval?: Accessor<number>, key?: Accessor<string>) {
  const value = signal<T>();
  const failed = signal(false);
  const count = signal(0);
  const active = MediaActive();
  let source = "";
  effect(() => {
    count();
    const next = key?.() ?? "";
    if (source !== next) {
      source = next;
      value.set(undefined);
    }
    if (!active() || mediaHidden()) return;
    const ms = interval?.() ?? 0;
    let live = true;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      failed.set(false);
      try {
        const rows = await untracked(read);
        if (live) value.set(rows);
      } catch { if (live) failed.set(true); }
      finally { pending = false; }
    }
    if (ms || untracked(value) === undefined) void refresh();
    const timer = ms ? setInterval(refresh, ms) : undefined;
    return () => { live = false; clearInterval(timer); };
  });
  return { value, failed, retry: () => count.update(n => n + 1) };
}

export function Photos(p: { app: AppModel }) {
  const size = signal(100);
  const active = MediaActive();
  const incoming = signal<DriveFile[]>([]);
  const { value, failed, retry } = widgetQuery(() => p.app.widgetData().photos());
  const files = computed(() => {
    const added = incoming();
    const rest = (value() ?? []).filter(file => !added.some(item => item.id === file.id));
    return [...added, ...rest].slice(0, 9);
  });
  cleanup(p.app.watchDriveFileCreated(file => {
    if (file.type.startsWith("image/")) incoming.update(previous => [file, ...previous.filter(item => item.id !== file.id)].slice(0, 9));
  }));
  return (
    <View onLayout={e => size.set(Math.max(1, Math.floor((e.bounds.size.width - 4) / 3)))}
      style={{ flex: 1, overflow: "hidden" }}>
      <If when={files().length || value()} else={<Retry failed={failed()} retry={retry} />}>
        <If when={!files().length}><View style={[center, { flex: 1 }]}><Icon name="photo" size={32} color={colors().navText} /></View></If>
        <If when={active()}>
          <ControlPrefix.Provider value={() => "widget-photo-"}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 2 }}>
              <Each of={files()} key={file => file.id}>{file => (
                <View style={{ width: size(), height: size() }}>
                  <FileTile app={p.app} file={file()} width={size()} height={size()} />
                </View>
              )}</Each>
            </View>
          </ControlPrefix.Provider>
        </If>
      </If>
    </View>
  );
}

export function OnlineUsers(p: { app: AppModel }) {
  const { value, failed, retry } = widgetQuery(() => p.app.widgetData().onlineUsers(), () => 15000);
  return (
    <View style={[center, { flex: 1 }]}>
      <If when={value() !== undefined} else={<Retry failed={failed()} retry={retry} />}>
        <Text testID="widget-online-count" style={type(13)}><Text style={type(13, "#41b781", 700)}>{String(value())}</Text> 人在线</Text>
      </If>
    </View>
  );
}

function FeedLinks(p: { app: AppModel; items: FeedItem[]; inline?: boolean; mirror?: boolean }) {
  return (
    <View style={p.inline ? { flexDirection: "row", flexShrink: 0, alignItems: "center" } : { gap: 8, padding: 14 }}>
      <Each of={p.items} key={(item, i) => item.link + "-" + i}>{(item, i) => (
        <View testID={"widget-" + (p.mirror ? "ticker-copy-" : p.inline ? "ticker-" : "rss-") + i()} role="link"
          accessibilityLabel={item().title} onPress={() => p.app.openExternal(item().link)}
          style={[row, { flexShrink: 0, cursor: "pointer", paddingVertical: 2, paddingRight: p.inline ? 32 : 0 }]}
          hoverStyle={{ opacity: 0.75 }} focusVisibleStyle={focus()}>
          <Text style={[type(12.6), { numberOfLines: p.inline ? 1 : 2, flexShrink: p.inline ? 0 : 1 }]}>{item().title}</Text>
        </View>
      )}</Each>
    </View>
  );
}

function Ticker(p: { app: AppModel; items: FeedItem[]; duration: number; reverse: boolean }) {
  const width = signal(0);
  const offset = createAnimatedValue(0);
  const active = MediaActive();
  const covered = MotionCovered();
  const over = signal(false);
  let last = 0;
  effect(() => {
    const span = width();
    if (!span || !active() || covered() || over() || reduceMotion() || mediaHidden()) return;
    const speed = p.duration * 1000;
    const start = p.reverse ? -span : 0;
    const end = p.reverse ? 0 : -span;
    let live = true;
    if (last && last > -span && last < 0) {
      void offset.timing(end, { duration: speed * Math.abs(last - end) / span, easing: "linear" }).then(() => {
        if (live) void offset.keyframes([start, end], { duration: speed, easing: "linear", iterations: "infinite" });
      });
    } else void offset.keyframes([start, end], { duration: speed, easing: "linear", iterations: "infinite" });
    return () => { live = false; void offset.stop().then(state => { last = state.value; }); };
  });
  return (
    <Scroll horizontal scrollbar={false} style={{ flex: 1 }} contentStyle={{ alignItems: "center" }}
      onMouseEnter={() => over.set(true)} onMouseLeave={() => over.set(false)}>
      <View style={[row, { translate: [reduceMotion() ? 0 : offset, 0] }]}>
        <View onLayout={e => width.set(e.bounds.size.width)}><FeedLinks app={p.app} items={p.items} inline /></View>
        <If when={!reduceMotion()}><View accessibilityElementsHidden><FeedLinks app={p.app} items={p.items} inline mirror /></View></If>
      </View>
    </Scroll>
  );
}

export function Rss(p: { app: AppModel; ticker: boolean }) {
  const config = () => p.app.widgetOptions();
  const options = () => (p.ticker ? config().rssTicker : config().rss) ?? rssDefaults;
  const { value, failed, retry } = widgetQuery(() => p.app.widgetData().rss(options().url, p.app.origin()),
    () => options().refreshIntervalSec * 1000, () => options().url);
  const items = computed(() => {
    const rows = (value() ?? []).slice(0, options().maxEntries);
    if (p.ticker && config().rssTicker?.shuffle !== false) {
      for (let i = rows.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rows[i], rows[j]] = [rows[j], rows[i]];
      }
    }
    return rows;
  });
  return (
    <If when={value()} else={<Retry failed={failed()} retry={retry} />}>
      <If when={items().length} else={<View style={[center, { flex: 1 }]}><Text style={type(13)}>无</Text></View>}>
        <If when={p.ticker} else={
          <Scroll smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }}>
            <FeedLinks app={p.app} items={items()} />
          </Scroll>
        }>
          <Ticker app={p.app} items={items()} reverse={!!config().rssTicker?.reverse} duration={config().rssTicker?.duration ?? 70} />
        </If>
      </If>
    </If>
  );
}
