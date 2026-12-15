// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import {
  computed, createAnimatedValue, createMotion, effect, Scroll, signal, Text, untracked, View,
} from "nsh";
import type { AppModel } from "../app/model";
import { marqueeTime, noteSummary, statusbarSizes, type Statusbar } from "../app/statusbar";
import { Icon, Tip } from "../ui/control";
import { ManagedImage } from "../ui/ManagedImage";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { RichText } from "../ui/RichText";
import { asset, center, colors, fill, focus, row, type } from "../ui/theme";

interface Article {
  label: string; link?: string; noteId?: string; avatar?: string; emojis?: Record<string, string>; host?: string | null;
}
type Layer = { id: number; items: Article[] };
type Source = { app: AppModel; bar: Statusbar; index: number };

async function articles(app: AppModel, bar: Statusbar): Promise<Article[]> {
  if (bar.type === "rss" && bar.props.url) {
    const items = (await app.widgetData().rss(bar.props.url, app.origin())).map(item => ({ label: item.title, link: item.link }));
    if (bar.props.shuffle) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
    }
    return items;
  }
  if (bar.type === "userList" && bar.props.userListId) {
    // The Web call supplies only listId. The endpoint's default is ten notes.
    return (await app.collections().listNotes(bar.props.userListId, {})).slice(0, 10).map(note => ({
      label: noteSummary(note), noteId: note.id, avatar: note.user.avatarUrl, emojis: note.emojis, host: note.user.host,
    }));
  }
  return [];
}

function Strip(p: Source & { items: Article[]; shadow: boolean; measure(width: number): void; leaving: boolean }) {
  const size = () => statusbarSizes[p.bar.size];
  const ink = () => p.bar.black ? "#ffffff" : colors().fg;
  const muted = () => p.shadow || p.leaving;
  const prefix = () => "statusbar-" + p.index + (p.leaving ? "-old" : "") + (p.shadow ? "-repeat-" : "-item-");
  return (
    <View style={[row, { flexShrink: 0, height: size().height }]} accessibilityElementsHidden={muted()}
      onLayout={e => { if (!p.shadow) p.measure(e.bounds.size.width); }}>
      <Each of={p.items} key={(_, index) => index}>{(item, index) => (
        <View style={[row, { flexShrink: 0 }]}>
          <If when={item().avatar}>{url => (
            <ManagedImage src={asset(url())} accessibilityElementsHidden style={{
              width: size().height, height: size().height, marginRight: 8, objectFit: "cover",
            }} />
          )}</If>
          <View role="link" accessibilityLabel={item().label} focusable={!muted()} testID={prefix() + index()}
            onPress={() => {
              const article = item();
              if (article.link) p.app.openExternal(article.link);
              else if (article.noteId) p.app.openPage("/notes/" + encodeURIComponent(article.noteId));
            }}
            tooltip={item().link ? <Tip text={item().label} /> : undefined}
            style={[center, { flexShrink: 0, cursor: "pointer", height: size().height }]}
            focusVisibleStyle={focus()} hoverStyle={{ opacity: 0.7 }}>
            <View style={{ pointerEvents: "none" }} accessibilityElementsHidden>
              <If when={item().noteId} else={
                <Text style={[type(size().font, ink()), { lineHeight: size().height, numberOfLines: 1 }]}>{item().label}</Text>
              }>
                <RichText text={item().label} size={size().font} color={ink()} lines={1} plain
                  origin={p.app.origin()} author={{ host: item().host }} emojis={item().emojis} open={p.app.openPage} />
              </If>
            </View>
          </View>
          <View style={{ width: 0.5, height: size().height, backgroundColor: ink(), marginHorizontal: size().font * 3,
            opacity: item().link ? 0.3 : 0 }} />
        </View>
      )}</Each>
    </View>
  );
}

function Marquee(p: Source & { layer: Layer; first: boolean; leaving: boolean; paused: boolean; done(): void }) {
  const measured = signal(0);
  const offset = createAnimatedValue(0);
  const height = () => statusbarSizes[p.bar.size].height;
  const motion = createMotion({ enter: p.first || reduceMotion() ? undefined : {
    duration: 1000, easing: "ease", keyframes: { opacity: [0, 1], translateY: [-height(), 0] },
  } });
  let paused: ReturnType<typeof offset.stop> | undefined;
  effect(() => {
    if (!p.leaving) return;
    if (reduceMotion() || mediaHidden()) {
      p.done();
      return;
    }
    let current = true;
    void motion.play({ duration: 1000, easing: "ease", keyframes: { opacity: [1, 0], translateY: [0, height()] } })
      .then(() => { if (current) p.done(); });
    return () => { current = false; motion.stop(); };
  });
  effect(() => {
    const span = measured();
    if (reduceMotion() || !span) {
      paused = undefined;
      offset.set(0);
      return;
    }
    if (p.paused || p.leaving) return;
    const from = p.bar.props.marqueeReverse ? -span : 0;
    const end = p.bar.props.marqueeReverse ? 0 : -span;
    const duration = p.bar.props.marqueeDuration ?? 100;
    let live = true;
    async function play(value: number) {
      if (!live) return;
      paused = undefined;
      if (value > -span && value < 0) {
        const result = await offset.keyframes([value, end], {
          duration: marqueeTime(Math.abs(end - value), duration), easing: "linear",
        });
        if (!live || !result.finished) return;
      }
      void offset.keyframes([from, end], { duration: marqueeTime(span, duration), easing: "linear", iterations: "infinite" });
    }
    if (paused) void paused.then(state => play(state.value));
    else void play(from);
    return () => { live = false; paused = offset.stop(); };
  });
  return (
    <View style={[fill, motion.style, { pointerEvents: p.leaving ? "none" : "auto" }]}>
      <Scroll horizontal scrollable={reduceMotion()} scrollbar={false} style={{ flex: 1 }} contentStyle={{ alignItems: "center" }}>
        <View style={[row, { flexShrink: 0, translate: [offset, 0] }]}>
          <Strip app={p.app} bar={p.bar} index={p.index} items={p.layer.items} shadow={false} leaving={p.leaving} measure={measured.set} />
          <If when={!reduceMotion()}>
            <Strip app={p.app} bar={p.bar} index={p.index} items={p.layer.items} shadow leaving={p.leaving} measure={measured.set} />
          </If>
        </View>
      </Scroll>
    </View>
  );
}

function Content(p: Source) {
  const layers = signal<Layer[]>([]);
  const failure = signal(false);
  const retry = signal(0);
  const over = signal(false);
  const focused = signal(false);
  const active = MediaActive();
  const covered = MotionCovered();
  const idle = () => !active() || mediaHidden() || covered();
  const interval = computed(() => Math.max(5000, (p.bar.props.refreshIntervalSec ?? 120) * 1000));
  let revision = 0;
  effect(() => {
    retry();
    if (idle()) {
      over.set(false);
      return;
    }
    let current = true;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const items = await untracked(() => articles(p.app, p.bar));
        if (!current) return;
        const next = { id: ++revision, items };
        layers.update(previous => previous.length && !reduceMotion() ? [previous.at(-1)!, next] : [next]);
        failure.set(false);
      } catch {
        if (current) failure.set(true);
      } finally { pending = false; }
    }
    void refresh();
    const timer = setInterval(refresh, interval());
    return () => { current = false; clearInterval(timer); };
  });
  return (
    <View testID={"statusbar-body-" + p.index} style={{ flex: 1, minWidth: 0, height: statusbarSizes[p.bar.size].height, overflow: "hidden" }}
      onMouseEnter={() => over.set(true)} onMouseLeave={() => over.set(false)}
      onFocusIn={() => focused.set(true)} onFocusOut={() => focused.set(false)}>
      <Each of={layers()} key={layer => layer.id}>{layer => (
        <Marquee app={p.app} index={p.index} bar={p.bar} layer={layer()} first={layer().id === 1}
          leaving={layer().id !== layers().at(-1)?.id} paused={idle() || over() || focused()}
          done={() => {
            const id = layer().id;
            layers.update(rows => rows.filter(row => row.id !== id));
          }} />
      )}</Each>
      <If when={failure() && !layers().length}>
        <View role="button" accessibilityLabel="重试" testID={"statusbar-retry-" + p.index}
          style={[center, { height: "100%", width: 28, cursor: "pointer" }]} focusVisibleStyle={focus()}
          onPress={() => { failure.set(false); retry.update(value => value + 1); }}>
          <Icon name="refresh" size={14} color={p.bar.black ? "#ffffff" : colors().fg} />
        </View>
      </If>
    </View>
  );
}

function Bar(p: Source) {
  const size = () => statusbarSizes[p.bar.size];
  const target = () => p.bar.type === "rss" ? p.bar.props.url : p.bar.type === "userList" ? p.bar.props.userListId : undefined;
  return (
    <View testID={"statusbar-row-" + p.index} style={[row, { height: size().height, flexShrink: 0,
      backgroundColor: p.bar.black ? "#000000" : colors().panel, overflow: "hidden" }]}>
      <If when={p.bar.name}>
        <Text style={[type(size().font, colors().accent, 700), { numberOfLines: 1, maxWidth: "75%",
          paddingHorizontal: size().margin, lineHeight: size().height }]}>{p.bar.name}</Text>
      </If>
      <Each of={target() ? [p.bar.type + ":" + target()] : []} key={source => source}>
        {() => <Content app={p.app} bar={p.bar} index={p.index} />}
      </Each>
    </View>
  );
}

export function Statusbars(p: { app: AppModel }) {
  const rows = () => p.app.ui().statusbars;
  return (
    <If when={rows().length}>
      <View testID="statusbars" style={{ width: "100%", flexShrink: 0, backgroundColor: colors().panel }}>
        <Each of={rows()} key={bar => bar.id}>{(bar, index) => (
          <Bar app={p.app} bar={bar()} index={index()} />
        )}</Each>
      </View>
    </If>
  );
}
